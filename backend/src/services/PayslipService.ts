import { getRepository } from 'typeorm';
import { User } from '../entity/User';
import { Payslip, PayslipStatus } from '../entity/Payslip';
import { Company } from '../entity/Company';
import { PayrollDeductionConfig } from '../entity/PayrollDeductionConfig';
import { EmployeeSalaryStructure } from '../entity/EmployeeSalaryStructure';
import { PayrollDeductionService } from './PayrollDeductionService';
import { PayslipPDFService } from './PayslipPDFService';
import PDFDocument from 'pdfkit';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import https from 'https';
import http from 'http';
import ColorThief from 'colorthief';

export class PayslipService {
  private payrollDeductionService: PayrollDeductionService;

  constructor() {
    this.payrollDeductionService = new PayrollDeductionService();
  }

  /**
   * Extract dominant color from a logo buffer
   */
  static async extractDominantColor(logoBuffer: Buffer): Promise<string> {
    try {
      // Convert buffer to base64 data URL for ColorThief
      const dataUrl = `data:image/png;base64,${logoBuffer.toString('base64')}`;
      
      // Create a simple image and extract color
      // Since ColorThief works with images, we'll use a simpler approach:
      // Extract the average color from the buffer directly
      const color = await ColorThief.getColor(dataUrl);
      
      if (Array.isArray(color) && color.length >= 3) {
        // Convert RGB to hex
        const [r, g, b] = color;
        return '#' + [r, g, b].map(x => {
          const hex = x.toString(16);
          return hex.length === 1 ? '0' + hex : hex;
        }).join('').toUpperCase();
      }
      
      return '#111827'; // Default color if extraction fails
    } catch (error) {
      console.warn('Could not extract dominant color from logo:', error);
      return '#111827'; // Default color if extraction fails
    }
  }

  /**
   * Process payroll for all employees in a company for a given pay period
   */
  async processPayrollForCompany(
    companyId: number,
    payPeriodStart: Date,
    payPeriodEnd: Date,
    processedById: number
  ): Promise<Payslip[]> {
    const userRepo = getRepository(User);
    const payslipRepo = getRepository(Payslip);

    // Get all active employees in the company
    const employees = await userRepo.find({
      where: { companyId, role: 'employee' },
    });

    const payslips: Payslip[] = [];

    for (const employee of employees) {
      if (!employee.grossSalary || employee.grossSalary <= 0) {
        console.warn(`Skipping employee ${employee.id} - no salary configured`);
        continue;
      }

      // Try to fetch saved salary structure first
      const salaryStructureRepo = getRepository(EmployeeSalaryStructure);
      const savedStructure = await salaryStructureRepo.findOne({
        where: { employeeId: employee.id, companyId, isActive: true },
        order: { createdAt: 'DESC' }
      });

      let basicSalary: number;
      let grossSalary: number;
      let netSalary: number;
      let totalDeductions: number;
      let totalAllowances: number;
      let allowances: any[];
      let deductions: any[];
      let employerContributions: number;

      if (savedStructure) {
        // Use saved salary structure
        basicSalary = Number(savedStructure.basicSalary);
        grossSalary = Number(savedStructure.grossSalary);
        netSalary = Number(savedStructure.netSalary);
        totalDeductions = Number(savedStructure.totalDeductions);
        totalAllowances = Number(savedStructure.totalAllowances);
        allowances = savedStructure.allowanceBreakdown || [];
        
        // Transform deduction breakdown to payslip format
        deductions = (savedStructure.deductionBreakdown || []).map((d: any) => ({
          name: d.name,
          type: d.deductionType || d.type || 'other',
          amount: d.employeeDeduction || d.employeeAmount || d.amount || 0,
          appliedTo: d.appliedTo || 'Gross Salary'
        }));
        
        // Calculate employer contributions
        employerContributions = (savedStructure.deductionBreakdown || []).reduce(
          (sum: number, d: any) => sum + (Number(d.employerDeduction || d.employerAmount) || 0), 0
        );
      } else {
        // Fallback: Calculate deductions on the fly
        const calculation = await PayrollDeductionService.calculateDeductions(
          employee.grossSalary,
          employee.companyId!
        );

        basicSalary = Number(employee.basicSalary || 0);
        grossSalary = Number(employee.grossSalary);
        netSalary = calculation.netSalary;
        totalDeductions = calculation.totalEmployeeDeductions;
        totalAllowances = 0;
        allowances = [];
        employerContributions = calculation.totalEmployerDeductions;

        // Deduplicate deductions by type (fail-safe to prevent duplicates)
        const deductionsByType = new Map<string, any>();
        for (const d of calculation.breakdown) {
          const key = d.deductionType;
          if (!deductionsByType.has(key)) {
            deductionsByType.set(key, {
              name: d.name,
              type: d.deductionType,
              amount: d.employeeDeduction,
              appliedTo: d.appliedTo,
            });
          }
        }
        deductions = Array.from(deductionsByType.values());
      }

      // Create payslip
      const payslip = payslipRepo.create({
        employeeId: employee.id,
        companyId,
        payPeriodStart,
        payPeriodEnd,
        basicSalary,
        grossSalary,
        allowances,
        totalAllowances,
        deductions,
        totalDeductions,
        netSalary,
        employerContributions,
        status: PayslipStatus.PROCESSED,
        processedById,
      });

      const savedPayslip = await payslipRepo.save(payslip);

      // Generate PDF
      try {
        const pdfPath = await this.generatePayslipPDF(savedPayslip, employee);
        savedPayslip.pdfPath = pdfPath;
        await payslipRepo.save(savedPayslip);
      } catch (error) {
        console.error(`Error generating PDF for employee ${employee.id}:`, error);
      }

      payslips.push(savedPayslip);
    }

    return payslips;
  }

  /**
   * Process payroll for a single employee
   */
  async processPayrollForEmployee(
    employeeId: number,
    payPeriodStart: Date,
    payPeriodEnd: Date,
    processedById: number,
    grossSalaryOverride?: number
  ): Promise<Payslip> {
    const userRepo = getRepository(User);
    const payslipRepo = getRepository(Payslip);

    const employee = await userRepo.findOne({ where: { id: employeeId } });
    if (!employee) {
      throw new Error('Employee not found');
    }

    const grossSalary = grossSalaryOverride || employee.grossSalary || 0;
    if (grossSalary <= 0) {
      throw new Error('Invalid gross salary');
    }

    // Try to fetch saved salary structure first
    const salaryStructureRepo = getRepository(EmployeeSalaryStructure);
    const savedStructure = await salaryStructureRepo.findOne({
      where: { employeeId, companyId: employee.companyId!, isActive: true },
      order: { createdAt: 'DESC' }
    });

    let basicSalary: number;
    let netSalary: number;
    let totalDeductions: number;
    let totalAllowances: number;
    let allowances: any[];
    let deductions: any[];
    let employerContributions: number;

    if (savedStructure && !grossSalaryOverride) {
      // Use saved salary structure (only if no override)
      console.log(`[Payslip] Using saved salary structure for employee ${employeeId}`);
      
      basicSalary = Number(savedStructure.basicSalary);
      netSalary = Number(savedStructure.netSalary);
      totalDeductions = Number(savedStructure.totalDeductions);
      totalAllowances = Number(savedStructure.totalAllowances);
      allowances = savedStructure.allowanceBreakdown || [];
      
      // Transform deduction breakdown to payslip format
      deductions = (savedStructure.deductionBreakdown || []).map((d: any) => ({
        name: d.name,
        type: d.deductionType || d.type || 'other',
        amount: d.employeeDeduction || d.employeeAmount || d.amount || 0,
        appliedTo: d.appliedTo || 'Gross Salary'
      }));
      
      // Calculate employer contributions
      employerContributions = (savedStructure.deductionBreakdown || []).reduce(
        (sum: number, d: any) => sum + (Number(d.employerDeduction || d.employerAmount) || 0), 0
      );
      
      console.log(`[Payslip] Loaded ${deductions.length} deductions from saved structure`);
    } else {
      // Fallback: Calculate deductions on the fly
      console.log(`[Payslip] Calculating deductions on the fly for employee ${employeeId}`);
      
      const calculation = await PayrollDeductionService.calculateDeductions(
        grossSalary,
        employee.companyId!
      );

      console.log(`[Payslip] Employee ${employeeId}: Received ${calculation.breakdown.length} deductions from calculation`);
      console.log(`[Payslip] Breakdown types:`, calculation.breakdown.map(d => d.deductionType));

      basicSalary = Number(employee.basicSalary || 0);
      netSalary = calculation.netSalary;
      totalDeductions = calculation.totalEmployeeDeductions;
      totalAllowances = 0;
      allowances = [];
      employerContributions = calculation.totalEmployerDeductions;

      // Deduplicate deductions by type (fail-safe to prevent duplicates)
      const deductionsByType = new Map<string, any>();
      for (const d of calculation.breakdown) {
        const key = d.deductionType;
        if (!deductionsByType.has(key)) {
          console.log(`[Payslip] Adding deduction: ${key} (${d.name})`);
          deductionsByType.set(key, {
            name: d.name,
            type: d.deductionType,
            amount: d.employeeDeduction,
            appliedTo: d.appliedTo,
          });
        } else {
          console.log(`[Payslip] SKIPPING duplicate deduction: ${key}`);
        }
      }
      deductions = Array.from(deductionsByType.values());
      console.log(`[Payslip] Final unique deductions: ${deductions.length}`);
    }

    // Create payslip
    const payslip = payslipRepo.create({
      employeeId: employee.id,
      companyId: employee.companyId!,
      payPeriodStart,
      payPeriodEnd,
      basicSalary,
      grossSalary,
      allowances,
      totalAllowances,
      deductions,
      totalDeductions,
      netSalary,
      employerContributions,
      status: PayslipStatus.PROCESSED,
      processedById,
    });

    const savedPayslip = await payslipRepo.save(payslip);

    // Generate PDF
    try {
      const pdfPath = await this.generatePayslipPDF(savedPayslip, employee);
      savedPayslip.pdfPath = pdfPath;
      await payslipRepo.save(savedPayslip);
    } catch (error) {
      console.error(`Error generating PDF for employee ${employee.id}:`, error);
      throw error;
    }

    return savedPayslip;
  }

  /**
   * Generate PDF payslip
   */
  private async generatePayslipPDF(payslip: Payslip, employee: User): Promise<string> {
    return new Promise(async (resolve, reject) => {
      const uploadsDir = path.join(process.cwd(), 'uploads', 'payslips');
      if (!fs.existsSync(uploadsDir)) {
        fs.mkdirSync(uploadsDir, { recursive: true });
      }

      const filename = `payslip_${employee.id}_${payslip.id}_${Date.now()}.pdf`;
      const filePath = path.join(uploadsDir, filename);

      let company: Company | null = null;
      try {
        company = await getRepository(Company).findOne({ where: { id: payslip.companyId } }) as Company | null;
      } catch (err) {
        console.warn('Could not load company:', err);
      }

      let logoBuffer: Buffer | null = null;
      if (company?.logo) {
        try {
          console.log('=== LOGO FETCHING DEBUG ===');
          console.log('Company:', company.name);
          console.log('Logo field value:', company.logo);
          console.log('Logo URL type:', company.logo.startsWith('http') ? 'URL' : 'PATH');
          
          // Check if logo is a URL (Cloudinary or external)
          if (company.logo.startsWith('http://') || company.logo.startsWith('https://')) {
            // Fetch logo from Cloudinary or external URL
            console.log('Fetching logo from URL with axios...');
            console.log('URL:', company.logo);
            
            const response = await axios.get(company.logo, { 
              responseType: 'arraybuffer',
              timeout: 10000,
              headers: {
                'User-Agent': 'Mozilla/5.0'
              }
            });
            
            logoBuffer = Buffer.from(response.data);
            console.log('✓ Logo successfully fetched from URL');
            console.log('Buffer size:', logoBuffer.length, 'bytes');
            console.log('Response status:', response.status);
            console.log('Content-Type:', response.headers['content-type']);
          } else {
            // Load logo from local file system
            console.log('Loading logo from local file system...');
            const logoPath = company.logo.startsWith('/') 
              ? path.join(process.cwd(), company.logo.slice(1))
              : path.join(process.cwd(), company.logo);
            console.log('Looking for logo at path:', logoPath);
            
            if (fs.existsSync(logoPath)) {
              logoBuffer = fs.readFileSync(logoPath);
              console.log('✓ Logo successfully loaded from file');
              console.log('Buffer size:', logoBuffer.length, 'bytes');
            } else {
              console.warn('✗ Logo file does not exist at:', logoPath);
            }
          }
          console.log('=== END LOGO FETCHING ===');
        } catch (err: any) {
          console.error('✗ Error loading logo:');
          if (err.response) {
            console.error('Response status:', err.response.status);
            console.error('Response statusText:', err.response.statusText);
            console.error('Response headers:', err.response.headers);
          } else if (err.code) {
            console.error('Error code:', err.code);
            console.error('Error message:', err.message);
          } else {
            console.error('Error:', err instanceof Error ? err.message : err);
          }
        }
      } else {
        console.log('No logo found for company:', company?.name);
      }

      // Extract dominant color from logo for branding
      let accentColor = '#111827'; // Default dark color
      if (logoBuffer) {
        try {
          accentColor = await PayslipService.extractDominantColor(logoBuffer);
          console.log('✓ Extracted dominant color:', accentColor);
        } catch (err) {
          console.warn('Could not extract color, using default:', err);
        }
      }

      const doc: InstanceType<typeof PDFDocument> = new PDFDocument({ margin: 0, size: 'A4' });
      const stream = fs.createWriteStream(filePath);
      doc.pipe(stream);

      PayslipPDFService.generatePayslip(doc, payslip, employee, company, logoBuffer, accentColor);

      doc.end();

      stream.on('finish', () => {
        resolve(`uploads/payslips/${filename}`);
      });

      stream.on('error', (error) => {
        reject(error);
      });
    });
  }


  private formatDate(date: Date): string {
    return new Date(date).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }

  private formatCurrency(amount: number): string {
    return Number(amount).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  private downloadFile(url: string, filePath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const protocol = url.startsWith('https') ? https : http;
      const file = fs.createWriteStream(filePath);

      protocol.get(url, (response) => {
        // Handle redirect
        if (response.statusCode === 301 || response.statusCode === 302) {
          const redirectUrl = response.headers.location;
          if (redirectUrl) {
            file.destroy();
            this.downloadFile(redirectUrl, filePath).then(resolve).catch(reject);
            return;
          }
        }

        if (response.statusCode !== 200) {
          file.destroy();
          fs.unlink(filePath, () => {});
          reject(new Error(`Failed to download file: ${response.statusCode}`));
          return;
        }

        response.pipe(file);

        file.on('finish', () => {
          file.close();
          resolve();
        });

        file.on('error', (err) => {
          file.close();
          fs.unlink(filePath, () => {});
          reject(err);
        });
      }).on('error', (err) => {
        file.destroy();
        fs.unlink(filePath, () => {});
        reject(err);
      });
    });
  }
}
