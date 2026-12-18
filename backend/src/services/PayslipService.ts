import { getRepository, getConnection } from 'typeorm';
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
import { PayrollCalculationService } from './PayrollCalculationService';
import { Permission } from '../middleware/permissions';
import { resolvePayrollActor } from './payrollActor';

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
    await getConnection().transaction(async manager => {
      await resolvePayrollActor(
        manager,
        processedById,
        companyId,
        Permission.GENERATE_PAYSLIPS
      );
    });
    const userRepo = getRepository(User);
    const payslipRepo = getRepository(Payslip);

    const employees = await userRepo.find({
      where: { companyId, isActive: true },
    });

    const payslips: Payslip[] = [];

    for (const employee of employees) {
      const calculation = await PayrollCalculationService.calculateEmployeePayroll(
        employee.id,
        companyId,
        payPeriodStart,
        payPeriodEnd,
        false
      );

      // Deduplicate deductions by type (fail-safe to prevent duplicates)
      const deductionsByType = new Map<string, any>();
      for (const d of calculation.deductionBreakdown) {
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
        grossSalary: calculation.grossSalary,
        deductions: uniqueDeductions,
        totalDeductions: calculation.totalDeductions,
        netSalary: calculation.netSalary,
        employerContributions: calculation.employerContributions,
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
    processedById: number
  ): Promise<Payslip> {
    const userRepo = getRepository(User);
    const payslipRepo = getRepository(Payslip);

    const employee = await userRepo.findOne({ where: { id: employeeId } });
    if (!employee) {
      throw new Error('Employee not found');
    }
    await getConnection().transaction(async manager => {
      await resolvePayrollActor(
        manager,
        processedById,
        employee.companyId!,
        Permission.GENERATE_PAYSLIPS
      );
    });

    const calculation = await PayrollCalculationService.calculateEmployeePayroll(
      employeeId,
      employee.companyId!,
      payPeriodStart,
      payPeriodEnd,
      false
    );
    const grossSalary = calculation.grossSalary;

    console.log(`[Payslip] Employee ${employeeId}: Received ${calculation.deductionBreakdown.length} deductions from calculation`);
    console.log(`[Payslip] Breakdown types:`, calculation.deductionBreakdown.map(d => d.deductionType));

    // Deduplicate deductions by type (fail-safe to prevent duplicates)
    const deductionsByType = new Map<string, any>();
    for (const d of calculation.deductionBreakdown) {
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
      totalDeductions: calculation.totalDeductions,
      netSalary: calculation.netSalary,
      employerContributions: calculation.employerContributions,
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

  /**
   * Extract dominant color from logo buffer for payslip branding
   * Samples RGB values, filters light/dark colors, enhances saturation
   * @param logoBuffer - Image buffer to extract color from
   * @returns Hex color string (e.g., '#E94B3C') or default '#111827'
   */
  static extractDominantColor(logoBuffer: Buffer): string {
    try {
      const sampleSize = 1000;
      const colors: { r: number; g: number; b: number }[] = [];

      // Sample RGB values from buffer
      for (let i = 0; i < Math.min(logoBuffer.length - 2, sampleSize * 3); i += 3) {
        const r = logoBuffer[i];
        const g = logoBuffer[i + 1];
        const b = logoBuffer[i + 2];

        // Filter out very light and very dark colors
        if (r > 240 && g > 240 && b > 240) continue; // Skip whites
        if (r < 15 && g < 15 && b < 15) continue; // Skip blacks

        colors.push({ r, g, b });
      }

      if (colors.length === 0) {
        return '#111827'; // Default dark gray
      }

      // Calculate average RGB
      const avgR = colors.reduce((sum, c) => sum + c.r, 0) / colors.length;
      const avgG = colors.reduce((sum, c) => sum + c.g, 0) / colors.length;
      const avgB = colors.reduce((sum, c) => sum + c.b, 0) / colors.length;

      // Enhance saturation by 1.2x
      const enhanceFactor = 1.2;
      const enhancedR = Math.min(255, Math.round(avgR * enhanceFactor));
      const enhancedG = Math.min(255, Math.round(avgG * enhanceFactor));
      const enhancedB = Math.min(255, Math.round(avgB * enhanceFactor));

      // Convert to hex
      const toHex = (n: number) => {
        const hex = n.toString(16);
        return hex.length === 1 ? '0' + hex : hex;
      };

      return `#${toHex(enhancedR)}${toHex(enhancedG)}${toHex(enhancedB)}`;
    } catch (error) {
      console.error('Error extracting dominant color:', error);
      return '#111827'; // Default dark gray on error
    }
  }
}
