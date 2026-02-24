import { getRepository } from 'typeorm';
import { User } from '../entity/User';
import { Payslip, PayslipStatus } from '../entity/Payslip';
import { Company } from '../entity/Company';
import { PayrollDeductionConfig } from '../entity/PayrollDeductionConfig';
import { EmployeeSalaryStructure } from '../entity/EmployeeSalaryStructure';
import { PayrollDeductionService } from './PayrollDeductionService';
import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import https from 'https';
import http from 'http';

export class PayslipService {
  private payrollDeductionService: PayrollDeductionService;

  constructor() {
    this.payrollDeductionService = new PayrollDeductionService();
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
      // Create uploads/payslips directory if it doesn't exist
      const uploadsDir = path.join(process.cwd(), 'uploads', 'payslips');
      if (!fs.existsSync(uploadsDir)) {
        fs.mkdirSync(uploadsDir, { recursive: true });
      }

      const filename = `payslip_${employee.id}_${payslip.id}_${Date.now()}.pdf`;
      const filePath = path.join(uploadsDir, filename);

      // Create PDF document with minimal margins for compact single-page layout
      const doc = new PDFDocument({ margin: 20, size: 'A4' });
      const stream = fs.createWriteStream(filePath);

      doc.pipe(stream);

      // Load company details
      let company: Company | null = null;
      try {
        company = await getRepository(Company).findOne({ where: { id: payslip.companyId } }) as Company | null;
      } catch {}

      // ===== HEADER SECTION - 3 COLUMN LAYOUT =====
      const headerY = 20;
      const headerHeight = 100;
      const pageWidth = doc.page.width - 40; // accounting for margins (20 on each side)
      const colWidth = pageWidth / 3;

      // LEFT COLUMN: Company name and address
      doc.fontSize(12).font('Helvetica-Bold').fillColor('#111827').text(company?.name || 'Company', 20, headerY, { width: colWidth });
      const addressLine = [company?.address, company?.city, company?.postalCode].filter(Boolean).join(', ');
      doc.fontSize(7).font('Helvetica').fillColor('#6b7280').text(addressLine || (company?.email || ''), 20, headerY + 14, { width: colWidth - 5 });

      // CENTER COLUMN: Logo
      let logoEmbedded = false;
      const centerX = 20 + colWidth;
      if (company?.logo) {
        try {
          let logoPath = company.logo;
          let logoFileToUse: string | null = null;

          // Check if it's a URL (http/https)
          if (logoPath.startsWith('http://') || logoPath.startsWith('https://')) {
            const tempLogoPath = path.join(process.cwd(), 'uploads', 'temp', `logo_${Date.now()}.png`);
            const tempDir = path.dirname(tempLogoPath);
            
            if (!fs.existsSync(tempDir)) {
              fs.mkdirSync(tempDir, { recursive: true });
            }

            try {
              await this.downloadFile(logoPath, tempLogoPath);
              if (fs.existsSync(tempLogoPath) && fs.statSync(tempLogoPath).size > 0) {
                logoFileToUse = tempLogoPath;
              }
            } catch (downloadError) {
              console.warn(`Failed to download logo from URL: ${downloadError}`);
            }
          } else {
            // Handle local file path
            let resolvedPath = logoPath;
            
            if (!path.isAbsolute(logoPath)) {
              let candidatePath = path.join(process.cwd(), logoPath);
              if (!fs.existsSync(candidatePath)) {
                const cleanPath = logoPath.startsWith('/') ? logoPath.slice(1) : logoPath;
                candidatePath = path.join(process.cwd(), cleanPath);
              }
              resolvedPath = candidatePath;
            }

            if (fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).size > 0) {
              logoFileToUse = resolvedPath;
            }
          }

          // Embed logo in center column, vertically centered
          if (logoFileToUse && fs.existsSync(logoFileToUse)) {
            try {
              const logoWidth = 100;
              const logoHeight = 100;
              const logoX = centerX + (colWidth - logoWidth) / 2;
              const logoY = headerY + (headerHeight - logoHeight) / 2;
              doc.image(logoFileToUse, logoX, logoY, { width: logoWidth, height: logoHeight, fit: [logoWidth, logoHeight] });
              logoEmbedded = true;
            } catch (imageError) {
              console.warn(`Error embedding logo image: ${imageError}`);
            }
          }
        } catch (error) {
          console.warn(`Error loading company logo: ${error}`);
        }
      }

      // RIGHT COLUMN: PAYSLIP title and date range - aligned with left column
      const rightX = 20 + colWidth * 2;
      doc.fontSize(16).font('Helvetica-Bold').fillColor('#111827').text('PAYSLIP', rightX, headerY, { width: colWidth, align: 'center' });
      doc.fontSize(7).font('Helvetica').fillColor('#6b7280').text(
        `${this.formatDate(payslip.payPeriodStart)} —\n${this.formatDate(payslip.payPeriodEnd)}`,
        rightX,
        headerY + 18,
        { width: colWidth, align: 'center' }
      );

      let contentStartY = headerY + headerHeight + 6;

      // ===== INFORMATION GRID (Compact) =====
      const gridCols = 3;
      const gridColWidth = (doc.page.width - 40) / gridCols;
      let y = contentStartY;

      // Grid data - compact with smaller fonts
      const gridData = [
        [
          { label: 'Employee', value: employee.name || 'N/A' },
          { label: 'Employee Number', value: employee.employeeNumber || String(employee.id) },
          { label: 'Email', value: employee.email || 'N/A' },
        ],
        [
          { label: 'National ID', value: employee.nationalId || 'N/A' },
          { label: 'KRA PIN', value: employee.kraPin || 'N/A' },
          { label: 'Payment Date', value: this.formatDate(payslip.createdAt) },
        ],
        [
          { label: 'Bank Name', value: employee.bankName || 'N/A' },
          { label: 'Account Name', value: employee.bankAccountName || 'N/A' },
          { label: 'Account Number', value: employee.bankAccountNumber || 'N/A' },
        ],
      ];

      gridData.forEach((row) => {
        row.forEach((cell, idx) => {
          const x = 20 + idx * gridColWidth;
          doc.fontSize(6).font('Helvetica').fillColor('#6b7280').text(cell.label, x, y);
          doc.fontSize(8).font('Helvetica-Bold').fillColor('#111827').text(cell.value, x, y + 8, { width: gridColWidth - 10 });
        });
        y += 24;
      });



      // ===== DEDUCTIONS TABLE =====
      y += 1;
      const tableStartY = y;
      const headerRowHeight = 16;
      const dataRowHeight = 14;

      // Table header background - gradient effect with rounded corners
      doc.save();
      doc.fillColor('#f0f9ff').fillOpacity(0.7);
      doc.rect(20, tableStartY, doc.page.width - 40, headerRowHeight).fill();
      doc.restore();

      // Table headers with elegant styling
      const col1 = 20;    // Deduction Name
      const col2 = 185;   // Type
      const col3 = 280;   // Amount
      const colGap = 4;

      doc.fontSize(8).font('Helvetica').fillColor('#1f2937');
      doc.text('Deduction', col1 + colGap, tableStartY + 4, { width: 160 });
      doc.text('Type', col2 + colGap, tableStartY + 4, { width: 90 });
      doc.text('Amount (KES)', col3 + colGap, tableStartY + 4, { width: 70, align: 'right' });

      // Table rows with light striped styling
      let currentY = tableStartY + headerRowHeight;
      doc.fontSize(7).fillColor('#111827');
      
      let rowCount = 0;
      payslip.deductions.forEach((d) => {
        // Alternate row backgrounds - subtle striped effect
        if (rowCount % 2 === 1) {
          doc.save();
          doc.fillColor('#fafbfc').fillOpacity(1).rect(20, currentY, doc.page.width - 40, dataRowHeight).fill();
          doc.restore();
        }

        // Subtle row dividers
        doc.save();
        doc.strokeColor('#e0e7ff').lineWidth(0.3);
        doc.moveTo(20, currentY + dataRowHeight).lineTo(doc.page.width - 20, currentY + dataRowHeight).stroke();
        doc.restore();

        // Row text with elegant styling
        doc.font('Helvetica').fillColor('#1f2937').text(d.name, col1 + colGap, currentY + 2, { width: 160, height: dataRowHeight });
        doc.font('Helvetica').fillColor('#6b7280').text(d.type, col2 + colGap, currentY + 2, { width: 90, height: dataRowHeight });
        doc.font('Helvetica-Bold').fillColor('#000000').text(this.formatCurrency(Number(d.amount)), col3 + colGap, currentY + 2, { width: 70 - colGap, align: 'right', height: dataRowHeight });

        currentY += dataRowHeight;
        rowCount++;
      });

      // Table border - elegant thin border
      doc.save();
      doc.strokeColor('#cbd5e1').lineWidth(0.8);
      doc.rect(20, tableStartY, doc.page.width - 40, currentY - tableStartY).stroke();
      doc.restore();

      // ===== SUMMARY SECTION (Below table) =====
      y = currentY + 8;
      const summaryBoxWidth = (doc.page.width - 40) / 3 - 4;
      const summaryBoxH = 38;

      // Gross Salary box - light blue with gradient effect
      doc.save();
      doc.fillColor('#eff6ff').rect(20, y, summaryBoxWidth, summaryBoxH).fill();
      doc.strokeColor('#93c5fd').lineWidth(1.2).rect(20, y, summaryBoxWidth, summaryBoxH).stroke();
      doc.fontSize(6).font('Helvetica').fillColor('#1e40af').text('Gross Salary', 24, y + 5);
      doc.fontSize(10).font('Helvetica-Bold').fillColor('#000000').text(`KES ${this.formatCurrency(payslip.grossSalary)}`, 24, y + 16);
      doc.restore();

      // Total Deductions box - light orange with gradient effect
      doc.save();
      doc.fillColor('#fffbeb').rect(20 + summaryBoxWidth + 4, y, summaryBoxWidth, summaryBoxH).fill();
      doc.strokeColor('#fed7aa').lineWidth(1.2).rect(20 + summaryBoxWidth + 4, y, summaryBoxWidth, summaryBoxH).stroke();
      doc.fontSize(6).font('Helvetica').fillColor('#b45309').text('Total Deductions', 24 + summaryBoxWidth + 4, y + 5);
      doc.fontSize(10).font('Helvetica-Bold').fillColor('#000000').text(`KES ${this.formatCurrency(payslip.totalDeductions)}`, 24 + summaryBoxWidth + 4, y + 16);
      doc.restore();

      // Net Salary box - light green with stronger border and gradient effect
      doc.save();
      doc.fillColor('#ecfdf5').rect(20 + 2*summaryBoxWidth + 8, y, summaryBoxWidth, summaryBoxH).fill();
      doc.strokeColor('#6ee7b7').lineWidth(1.8).rect(20 + 2*summaryBoxWidth + 8, y, summaryBoxWidth, summaryBoxH).stroke();
      doc.fontSize(6).font('Helvetica').fillColor('#065f46').text('Net Salary', 24 + 2*summaryBoxWidth + 8, y + 5);
      doc.fontSize(11).font('Helvetica-Bold').fillColor('#000000').text(`KES ${this.formatCurrency(payslip.netSalary)}`, 24 + 2*summaryBoxWidth + 8, y + 16);
      doc.restore();

      // ===== FOOTER =====
      doc.fontSize(6).font('Helvetica').fillColor('#9ca3af').text(
        'This is a computer-generated document. No signature required.',
        20,
        doc.page.height - 20,
        { align: 'center', width: doc.page.width - 40 }
      );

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
