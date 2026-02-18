import { getRepository } from 'typeorm';
import { User } from '../entity/User';
import { Payslip, PayslipStatus } from '../entity/Payslip';
import { Company } from '../entity/Company';
import { PayrollDeductionConfig } from '../entity/PayrollDeductionConfig';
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

      // Calculate deductions
      const calculation = await PayrollDeductionService.calculateDeductions(
        employee.grossSalary,
        employee.companyId!
      );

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
      const uniqueDeductions = Array.from(deductionsByType.values());

      // Create payslip
      const payslip = payslipRepo.create({
        employeeId: employee.id,
        companyId,
        payPeriodStart,
        payPeriodEnd,
        grossSalary: employee.grossSalary,
        deductions: uniqueDeductions,
        totalDeductions: calculation.totalEmployeeDeductions,
        netSalary: calculation.netSalary,
        employerContributions: calculation.totalEmployerDeductions,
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

    // Calculate deductions
    const calculation = await PayrollDeductionService.calculateDeductions(
      grossSalary,
      employee.companyId!
    );

    console.log(`[Payslip] Employee ${employeeId}: Received ${calculation.breakdown.length} deductions from calculation`);
    console.log(`[Payslip] Breakdown types:`, calculation.breakdown.map(d => d.deductionType));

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
    const uniqueDeductions = Array.from(deductionsByType.values());
    console.log(`[Payslip] Final unique deductions: ${uniqueDeductions.length}`);

    // Create payslip
    const payslip = payslipRepo.create({
      employeeId: employee.id,
      companyId: employee.companyId!,
      payPeriodStart,
      payPeriodEnd,
      grossSalary,
      deductions: uniqueDeductions,
      totalDeductions: calculation.totalEmployeeDeductions,
      netSalary: calculation.netSalary,
      employerContributions: calculation.totalEmployerDeductions,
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

      // Create PDF document with smaller margins for compact layout
      const doc = new PDFDocument({ margin: 30, size: 'A4' });
      const stream = fs.createWriteStream(filePath);

      doc.pipe(stream);

      // Load company details
      let company: Company | null = null;
      try {
        company = await getRepository(Company).findOne({ where: { id: payslip.companyId } }) as Company | null;
      } catch {}

      // ===== HEADER SECTION - 3 COLUMN LAYOUT =====
      const headerY = 30;
      const headerHeight = 60;
      const pageWidth = doc.page.width - 60; // accounting for margins (30 on each side)
      const colWidth = pageWidth / 3;

      // LEFT COLUMN: Company name and address
      doc.fontSize(14).font('Helvetica-Bold').fillColor('#111827').text(company?.name || 'Company', 30, headerY, { width: colWidth });
      const addressLine = [company?.address, company?.city, company?.postalCode].filter(Boolean).join(', ');
      doc.fontSize(8).font('Helvetica').fillColor('#6b7280').text(addressLine || (company?.email || ''), 30, headerY + 18, { width: colWidth - 5 });

      // CENTER COLUMN: Logo
      let logoEmbedded = false;
      const centerX = 30 + colWidth;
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

          // Embed logo in center column, positioned higher
          if (logoFileToUse && fs.existsSync(logoFileToUse)) {
            try {
              const logoWidth = 50;
              const logoHeight = 50;
              const logoX = centerX + (colWidth - logoWidth) / 2;
              const logoY = headerY + (headerHeight - logoHeight) / 2 - 28;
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
      const rightX = 30 + colWidth * 2;
      doc.fontSize(18).font('Helvetica-Bold').fillColor('#111827').text('PAYSLIP', rightX, headerY, { width: colWidth, align: 'center' });
      doc.fontSize(8).font('Helvetica').fillColor('#6b7280').text(
        `${this.formatDate(payslip.payPeriodStart)} —\n${this.formatDate(payslip.payPeriodEnd)}`,
        rightX,
        headerY + 22,
        { width: colWidth, align: 'center' }
      );

      let contentStartY = headerY + headerHeight + 10;

      // ===== INFORMATION GRID (Compact) =====
      const gridCols = 3;
      const gridColWidth = (doc.page.width - 60) / gridCols;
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
          const x = 30 + idx * gridColWidth;
          doc.fontSize(7).font('Helvetica').fillColor('#6b7280').text(cell.label, x, y);
          doc.fontSize(9).font('Helvetica-Bold').fillColor('#111827').text(cell.value, x, y + 10, { width: gridColWidth - 10 });
        });
        y += 30;
      });



      // ===== DEDUCTIONS TABLE =====
      y += 2;
      const tableStartY = y;
      const headerRowHeight = 20;
      const dataRowHeight = 16;

      // Table header background - print-friendly colors
      doc.save();
      doc.fillColor('#e5e7eb');
      doc.rect(30, tableStartY, doc.page.width - 60, headerRowHeight).fill();
      doc.restore();

      // Table headers with dark text (print-friendly)
      const col1 = 30;    // Deduction Name
      const col2 = 210;   // Type
      const col3 = 320;   // Amount
      const colGap = 6;

      doc.fontSize(9).font('Helvetica-Bold').fillColor('#1f2937');
      doc.text('Deduction', col1 + colGap, tableStartY + 6, { width: 170 });
      doc.text('Type', col2 + colGap, tableStartY + 6, { width: 100 });
      doc.text('Amount (KES)', col3 + colGap, tableStartY + 6, { width: 80, align: 'right' });

      // Table rows with striped styling
      let currentY = tableStartY + headerRowHeight;
      doc.fontSize(8).fillColor('#111827');
      
      let rowCount = 0;
      payslip.deductions.forEach((d) => {
        // Alternate row backgrounds - striped effect (light gray on white)
        if (rowCount % 2 === 1) {
          doc.save();
          doc.fillColor('#f3f4f6').fillOpacity(1).rect(30, currentY, doc.page.width - 60, dataRowHeight).fill();
          doc.restore();
        }

        // Row borders
        doc.save();
        doc.strokeColor('#d1d5db').lineWidth(0.5);
        doc.rect(30, currentY, doc.page.width - 60, dataRowHeight).stroke();
        doc.restore();

        // Row text with better styling (all dark colors for print)
        doc.font('Helvetica').fillColor('#1f2937').text(d.name, col1 + colGap, currentY + 3, { width: 170, height: dataRowHeight });
        doc.font('Helvetica').fillColor('#6b7280').text(d.type, col2 + colGap, currentY + 3, { width: 100, height: dataRowHeight });
        doc.font('Helvetica-Bold').fillColor('#000000').text(this.formatCurrency(Number(d.amount)), col3 + colGap, currentY + 3, { width: 80 - colGap, align: 'right', height: dataRowHeight });

        currentY += dataRowHeight;
        rowCount++;
      });

      // Table border - enhanced
      doc.save();
      doc.strokeColor('#9ca3af').lineWidth(1.5);
      doc.rect(30, tableStartY, doc.page.width - 60, currentY - tableStartY).stroke();
      doc.restore();

      // ===== SUMMARY SECTION (Below table) =====
      y = currentY + 15;
      const summaryBoxWidth = (doc.page.width - 60) / 3 - 5;
      const summaryBoxH = 42;

      // Gross Salary box
      doc.save();
      doc.fillColor('#f3f4f6').rect(30, y, summaryBoxWidth, summaryBoxH).fill();
      doc.strokeColor('#9ca3af').lineWidth(1.5).rect(30, y, summaryBoxWidth, summaryBoxH).stroke();
      doc.fontSize(7).font('Helvetica').fillColor('#4b5563').text('Gross Salary', 35, y + 6);
      doc.fontSize(11).font('Helvetica-Bold').fillColor('#000000').text(`KES ${this.formatCurrency(payslip.grossSalary)}`, 35, y + 18);
      doc.restore();

      // Total Deductions box
      doc.save();
      doc.fillColor('#fef3c7').rect(30 + summaryBoxWidth + 5, y, summaryBoxWidth, summaryBoxH).fill();
      doc.strokeColor('#f59e0b').lineWidth(1.5).rect(30 + summaryBoxWidth + 5, y, summaryBoxWidth, summaryBoxH).stroke();
      doc.fontSize(7).font('Helvetica').fillColor('#78350f').text('Total Deductions', 35 + summaryBoxWidth + 5, y + 6);
      doc.fontSize(11).font('Helvetica-Bold').fillColor('#000000').text(`KES ${this.formatCurrency(payslip.totalDeductions)}`, 35 + summaryBoxWidth + 5, y + 18);
      doc.restore();

      // Net Salary box (highlighted in light green)
      doc.save();
      doc.fillColor('#dcfce7').rect(30 + 2*summaryBoxWidth + 10, y, summaryBoxWidth, summaryBoxH).fill();
      doc.strokeColor('#65a30d').lineWidth(2).rect(30 + 2*summaryBoxWidth + 10, y, summaryBoxWidth, summaryBoxH).stroke();
      doc.fontSize(7).font('Helvetica').fillColor('#365314').text('Net Salary', 35 + 2*summaryBoxWidth + 10, y + 6);
      doc.fontSize(12).font('Helvetica-Bold').fillColor('#000000').text(`KES ${this.formatCurrency(payslip.netSalary)}`, 35 + 2*summaryBoxWidth + 10, y + 18);
      doc.restore();

      // ===== FOOTER =====
      doc.fontSize(7).font('Helvetica').fillColor('#9ca3af').text(
        'This is a computer-generated document. No signature required.',
        30,
        doc.page.height - 30,
        { align: 'center', width: doc.page.width - 60 }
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
