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

      // Load company details
      let company: Company | null = null;
      try {
        company = await getRepository(Company).findOne({ where: { id: payslip.companyId } }) as Company | null;
      } catch {}

      // Create PDF document with WorkFlex branding
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const stream = fs.createWriteStream(filePath);

      doc.pipe(stream);

      // ========== GOLD TOP BORDER (WorkFlex Brand) ==========
      doc.rect(0, 0, doc.page.width, 15).fill('#FFC20E');
      
      // Dark stripe for header contrast
      doc.rect(0, 15, doc.page.width, 20).fill('#1a1a1a');

      // ========== HEADER SECTION ==========
      doc.moveDown(0.5);
      
      // Company name and logo (white text on dark stripe)
      doc.fontSize(18).font('Helvetica-Bold').fillColor('white')
         .text(company?.name || 'Company Name', 40, 22, { align: 'left' });
      
      // Payslip title (centered, on dark stripe)
      const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 
                          'July', 'August', 'September', 'October', 'November', 'December'];
      const payPeriodStart = new Date(payslip.payPeriodStart);
      const monthText = monthNames[payPeriodStart.getMonth()];
      const yearText = payPeriodStart.getFullYear();
      doc.fontSize(12).font('Helvetica-Bold').fillColor('#FFC20E')
         .text(`PAYSLIP FOR ${monthText.toUpperCase()} ${yearText}`, 40, 22, { align: 'center' });

      doc.moveDown(0.8);
      doc.y = 50;

      // ========== EMPLOYEE DETAILS GRID (2-Column) ==========
      const startY = doc.y;
      const leftCol = 40;
      const rightCol = 300;
      
      doc.fontSize(9).font('Helvetica-Bold').fillColor('#374151')
         .text('EMPLOYEE INFORMATION', leftCol, startY);
      
      doc.moveDown(0.5);
      const detailsY = doc.y;
      
      // Left column
      doc.fontSize(8).font('Helvetica').fillColor('#6b7280');
      doc.text('Employee Name:', leftCol, detailsY);
      doc.text('Employee Number:', leftCol, detailsY + 12);
      doc.text('Email:', leftCol, detailsY + 24);
      doc.text('National ID:', leftCol, detailsY + 36);
      
      // Right column values
      doc.font('Helvetica-Bold').fillColor('black');
      doc.text(employee.name || 'N/A', leftCol + 100, detailsY);
      doc.text(employee.employeeNumber || 'N/A', leftCol + 100, detailsY + 12);
      doc.text(employee.email || 'N/A', leftCol + 100, detailsY + 24);
      doc.text(employee.nationalId || 'N/A', leftCol + 100, detailsY + 36);

      // Right side details
      doc.font('Helvetica').fillColor('#6b7280');
      doc.text('KRA PIN:', rightCol, detailsY);
      doc.text('Bank:', rightCol, detailsY + 12);
      doc.text('Account No:', rightCol, detailsY + 24);
      doc.text('Pay Period:', rightCol, detailsY + 36);
      
      doc.font('Helvetica-Bold').fillColor('black');
      doc.text(employee.kraPin || 'N/A', rightCol + 70, detailsY);
      doc.text(employee.bankName || 'N/A', rightCol + 70, detailsY + 12);
      doc.text(employee.bankAccountNumber || 'N/A', rightCol + 70, detailsY + 24);
      const periodText = `${payPeriodStart.toLocaleDateString('en-KE')} - ${new Date(payslip.payPeriodEnd).toLocaleDateString('en-KE')}`;
      doc.text(periodText, rightCol + 70, detailsY + 36);

      doc.y = detailsY + 55;
      doc.moveTo(leftCol, doc.y).lineTo(doc.page.width - 40, doc.y).stroke('#FFC20E');
      doc.moveDown(1.2);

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

      // ========== FINANCIAL CORE: 2-COLUMN SPLIT ==========
      const financeStartY = doc.y;
      const earningsColWidth = 250;
      
      // LEFT COLUMN: EARNINGS (Basic Salary + Total)
      doc.fontSize(9).font('Helvetica-Bold').fillColor('#FFC20E')
         .text('EARNINGS', leftCol, financeStartY);
      
      doc.moveDown(0.5);
      let earningsY = doc.y;
      
      // Table header background
      doc.rect(leftCol, earningsY, earningsColWidth, 15).fill('#f9fafb');
      doc.fontSize(7).font('Helvetica-Bold').fillColor('#6b7280')
         .text('Description', leftCol + 5, earningsY + 4)
         .text('Amount (KES)', leftCol + 170, earningsY + 4, { align: 'right', width: 70 });
      
      earningsY += 18;
      
      // Basic Salary
      const basicSalary = payslip.basicSalary || 0;
      doc.fontSize(8).font('Helvetica').fillColor('black')
         .text('Basic Salary', leftCol + 5, earningsY)
         .font('Courier').text(basicSalary.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                               leftCol + 170, earningsY, { align: 'right', width: 70 });
      earningsY += 12;
      
      // Allowances
      if (payslip.allowances && payslip.allowances.length > 0) {
        for (const allowance of payslip.allowances) {
          const allowanceName = (allowance as any).customAllowanceName || (allowance as any).allowanceType || 'Allowance';
          const allowanceAmount = (allowance as any).amount || 0;
          doc.font('Helvetica').text(allowanceName, leftCol + 5, earningsY);
          doc.font('Courier').text(Number(allowanceAmount).toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                   leftCol + 170, earningsY, { align: 'right', width: 70 });
          earningsY += 12;
        }
      }
      
      // Gross Salary line
      doc.moveTo(leftCol, earningsY).lineTo(leftCol + earningsColWidth, earningsY).stroke('#d1d5db');
      earningsY += 5;
      doc.fontSize(9).font('Helvetica-Bold').fillColor('#FFC20E')
         .text('GROSS SALARY', leftCol + 5, earningsY)
         .font('Courier-Bold').text(payslip.grossSalary.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                    leftCol + 170, earningsY, { align: 'right', width: 70 });
      
      // RIGHT COLUMN: STATUTORY DEDUCTIONS
      doc.fontSize(9).font('Helvetica-Bold').fillColor('#FFC20E')
         .text('STATUTORY DEDUCTIONS', rightCol, financeStartY);
      
      let deductionsY = financeStartY + 18;
      
      // Table header background
      doc.rect(rightCol, deductionsY, earningsColWidth, 15).fill('#f9fafb');
      doc.fontSize(7).font('Helvetica-Bold').fillColor('#6b7280')
         .text('Description', rightCol + 5, deductionsY + 4)
         .text('Amount (KES)', rightCol + 170, deductionsY + 4, { align: 'right', width: 70 });
      
      deductionsY += 18;
      
      // Display deductions (excluding PAYE for now)
      const payeDeduction = payslip.deductions?.find((d: any) => d.type?.toUpperCase() === 'PAYE');
      const otherDeductions = payslip.deductions?.filter((d: any) => d.type?.toUpperCase() !== 'PAYE') || [];
      
      for (const deduction of otherDeductions) {
        doc.fontSize(8).font('Helvetica').fillColor('black')
           .text(deduction.name || deduction.type, rightCol + 5, deductionsY);
        const deductionAmount = typeof deduction.amount === 'number' ? deduction.amount : 
                                (typeof (deduction as any).employeeAmount === 'number' ? (deduction as any).employeeAmount : 0);
        doc.font('Courier').text(Number(deductionAmount).toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                 rightCol + 170, deductionsY, { align: 'right', width: 70 });
        deductionsY += 12;
      }

      // Taxable income line
      const totalOtherDeductions = otherDeductions.reduce((sum: number, d: any) => {
        const amt = typeof d.amount === 'number' ? d.amount : (typeof (d as any).employeeAmount === 'number' ? (d as any).employeeAmount : 0);
        return sum + amt;
      }, 0);
      const taxableIncome = payslip.grossSalary - totalOtherDeductions;
      
      doc.moveTo(rightCol, deductionsY).lineTo(rightCol + earningsColWidth, deductionsY).stroke('#d1d5db');
      deductionsY += 5;
      doc.fontSize(8).font('Helvetica-Bold').fillColor('#374151')
         .text('TAXABLE INCOME', rightCol + 5, deductionsY)
         .font('Courier-Bold').text(taxableIncome.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                    rightCol + 170, deductionsY, { align: 'right', width: 70 });
      
      // Position for PAYE block
      const maxColumnY = Math.max(earningsY + 25, deductionsY + 20);
      doc.y = maxColumnY;
      doc.moveDown(1);
      // ========== PAYE TAX CALCULATION BLOCK (Multi-Column with Tax Breakdown) ==========
      if (payeDeduction) {
        doc.moveDown(0.5);
        const taxBlockY = doc.y;
        
        // Header Box
        doc.rect(leftCol, taxBlockY, doc.page.width - 80, 18).fillAndStroke('#FFFAE6', '#FFC20E');
        doc.fontSize(9).font('Helvetica-Bold').fillColor('#FFC20E')
           .text('PAYE TAX CALCULATION (2025 Kenya Finance Act)', leftCol + 10, taxBlockY + 4);
        
        let taxTableY = taxBlockY + 22;
        
        // Tax Table Headers
        doc.rect(leftCol, taxTableY, doc.page.width - 80, 12).fill('#f3f4f6');
        doc.fontSize(7).font('Helvetica-Bold').fillColor('#6b7280')
           .text('Tax Band', leftCol + 5, taxTableY + 2, { width: 110 })
           .text('Amount (KES)', leftCol + 120, taxTableY + 2, { width: 60 })
           .text('Rate', leftCol + 185, taxTableY + 2, { width: 35 })
           .text('Tax (KES)', leftCol + 225, taxTableY + 2, { width: 70 });
        
        taxTableY += 14;
        
        // Tax Bands Data
        const taxBands = [
          { range: '0 - 24,000', rate: 10 },
          { range: '24,001 - 32,333', rate: 25 },
          { range: '32,334 - 500,000', rate: 30 },
          { range: '500,001 - 800,000', rate: 32.5 },
          { range: 'Above 800,000', rate: 35 }
        ];
        
        // Display tax bands
        doc.fontSize(7).font('Helvetica').fillColor('#1a1a1a');
        taxBands.forEach((band, idx) => {
          if (idx < 3) {
            doc.text(band.range, leftCol + 5, taxTableY, { width: 110 });
            doc.text('—', leftCol + 120, taxTableY, { width: 60 });
            doc.text(`${band.rate}%`, leftCol + 185, taxTableY, { width: 35 });
            doc.text('—', leftCol + 225, taxTableY, { width: 70 });
            taxTableY += 10;
          }
        });
        
        // Sub-total line
        doc.moveTo(leftCol, taxTableY).lineTo(doc.page.width - 40, taxTableY).stroke('#e5e7eb');
        taxTableY += 3;
        
        // PAYE Before Relief
        doc.fontSize(8).font('Helvetica').fillColor('#1a1a1a')
           .text('  PAYE Before Relief', leftCol + 5, taxTableY);
        const payeAmount = typeof payeDeduction.amount === 'number' ? payeDeduction.amount : 0;
        const payeBeforeRelief = payeAmount + 2400;
        doc.font('Courier').text(payeBeforeRelief.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                 leftCol + 225, taxTableY, { align: 'right', width: 70 });
        taxTableY += 10;
        
        // Personal Relief
        doc.fontSize(8).font('Helvetica').fillColor('#1a1a1a')
           .text('  Less: Personal Relief', leftCol + 5, taxTableY);
        doc.font('Courier').text('2,400.00', leftCol + 225, taxTableY, { align: 'right', width: 70 });
        taxTableY += 12;
        
        // PAYE Due
        doc.moveTo(leftCol, taxTableY - 2).lineTo(doc.page.width - 40, taxTableY - 2).stroke('#1a1a1a');
        doc.fontSize(9).font('Helvetica-Bold').fillColor('#FFC20E')
           .text('PAYE TAX DUE', leftCol + 5, taxTableY);
        doc.font('Courier-Bold').text(payeAmount.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                      leftCol + 225, taxTableY, { align: 'right', width: 70 });
        
        doc.y = taxTableY + 15;
      }

      doc.moveDown(1);

      // ========== TOTAL DEDUCTIONS & NET PAY ==========
      doc.moveTo(leftCol, doc.y).lineTo(doc.page.width - 40, doc.y).stroke('#FFC20E');
      doc.moveDown(0.8);
      
      doc.fontSize(10).font('Helvetica-Bold').fillColor('#dc2626')
         .text('TOTAL DEDUCTIONS', leftCol, doc.y)
         .font('Courier-Bold').text(payslip.totalDeductions.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                    doc.page.width - 200, doc.y, { align: 'right', width: 150 });
      
      doc.moveDown(1.2);
      
      // Net Pay - Large and Bold (WorkFlex gold theme) with double line emphasis
      doc.moveTo(leftCol, doc.y - 12).lineTo(doc.page.width - 40, doc.y - 12).stroke('#FFC20E');
      doc.moveTo(leftCol, doc.y - 9).lineTo(doc.page.width - 40, doc.y - 9).stroke('#FFC20E');
      doc.rect(leftCol, doc.y - 5, doc.page.width - 80, 35).fill('#FFFAE6');
      doc.fontSize(14).font('Helvetica-Bold').fillColor('#1a1a1a')
         .text('NET PAY', leftCol + 10, doc.y)
         .fontSize(18).font('Courier-Bold').fillColor('#FFC20E').text(`KES ${payslip.netSalary.toLocaleString('en-KE', { minimumFractionDigits: 2 })}`, 
                                                  doc.page.width - 250, doc.y, { align: 'right', width: 200 });
      
      doc.moveDown(2.5);

      // ========== FOOTER: STAMP AREA & COMPANY CONTACT INFO ==========
      // Horizontal divider line
      doc.moveTo(leftCol, doc.y).lineTo(doc.page.width - 40, doc.y).stroke('#FFC20E');
      doc.moveDown(0.8);
      
      const stampAreaY = doc.y;
      
      // Left: Stamp Area (Dedicated space)
      doc.rect(leftCol, stampAreaY, 140, 40).stroke('#d1d5db');
      doc.fontSize(7).font('Helvetica').fillColor('#9ca3af')
         .text('AUTHORIZED STAMP', leftCol + 5, stampAreaY + 15, { align: 'center', width: 130 });
      
      // Right: Authorization & Digital Signature
      doc.fontSize(8).font('Helvetica-Bold').fillColor('#FFC20E')
         .text('✓ AUTHORIZED', doc.page.width - 200, stampAreaY + 5);
      doc.fontSize(6).font('Helvetica').fillColor('#9ca3af')
         .text('WorkFlex Payroll System', doc.page.width - 200, stampAreaY + 18)
         .text(`Generated: ${new Date().toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })}`, 
               doc.page.width - 200, stampAreaY + 28);
      
      // Move to company footer section
      const footerStartY = doc.page.height - 40;
      doc.y = footerStartY;
      
      // Horizontal divider before footer
      doc.moveTo(leftCol, doc.y).lineTo(doc.page.width - 40, doc.y).stroke('#FFC20E');
      doc.moveDown(0.4);
      
      // Company Footer: Address, Phone, Website
      doc.fontSize(7).font('Helvetica').fillColor('#6b7280')
         .text(`${company?.name || 'Company'} | Phone: ${company?.phone || 'N/A'} | Email: ${company?.email || 'N/A'}`, 
               leftCol, doc.y, { align: 'center', width: doc.page.width - 80 });
      doc.text(`${company?.address || 'N/A'} | Website: ${company?.website || 'www.workflex.co.ke'}`, 
               leftCol, doc.y, { align: 'center', width: doc.page.width - 80 });
      
      // Legal disclaimer
      doc.fontSize(6).font('Helvetica').fillColor('#9ca3af')
         .text('This is a computer-generated payslip. Document Reference: PAY-' + 
               `${payslip.id}`, 
               leftCol, doc.y, { align: 'center', width: doc.page.width - 80 });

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
