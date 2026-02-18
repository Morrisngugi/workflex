import { getRepository } from 'typeorm';
import { User } from '../entity/User';
import { Payslip, PayslipStatus } from '../entity/Payslip';
import { Company } from '../entity/Company';
import { PayrollDeductionConfig } from '../entity/PayrollDeductionConfig';
import { PayrollDeductionService } from './PayrollDeductionService';
import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';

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

      // Create payslip
      const payslip = payslipRepo.create({
        employeeId: employee.id,
        companyId,
        payPeriodStart,
        payPeriodEnd,
        grossSalary: employee.grossSalary,
        deductions: calculation.breakdown.map((d: any) => ({
          name: d.name,
          type: d.deductionType,
          amount: d.employeeDeduction,
          appliedTo: d.appliedTo, // Use the actual appliedTo from deduction config
        })),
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

    // Create payslip
    const payslip = payslipRepo.create({
      employeeId: employee.id,
      companyId: employee.companyId!,
      payPeriodStart,
      payPeriodEnd,
      grossSalary,
      deductions: calculation.breakdown.map((d: any) => ({
        name: d.name,
        type: d.deductionType,
        amount: d.employeeDeduction,
        appliedTo: d.appliedTo, // Use the actual appliedTo from deduction config
      })),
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

      // Create PDF document
      const doc = new PDFDocument({ margin: 50 });
      const stream = fs.createWriteStream(filePath);

      doc.pipe(stream);

      // Load company details
      let company: Company | null = null;
      try {
        company = await getRepository(Company).findOne({ where: { id: payslip.companyId } }) as Company | null;
      } catch {}

      // Header with optional logo and company details
      const headerY = 50;
      const headerHeight = 60;
      doc.save();
      doc.rect(50, headerY, doc.page.width - 100, headerHeight).fill('#f8fafc');
      doc.restore();

      // Logo (if exists)
      let logoX = 60;
      const logoY = headerY + 10;
      const logoSize = 40;
      if (company?.logo) {
        try {
          let logoPath = company.logo;
          
          // If it's a relative path, resolve it properly
          if (!path.isAbsolute(logoPath)) {
            // Try from process.cwd() first (Docker container)
            let resolvedPath = path.join(process.cwd(), logoPath);
            if (!fs.existsSync(resolvedPath)) {
              // Fallback: try without leading slash
              const cleanPath = logoPath.startsWith('/') ? logoPath.slice(1) : logoPath;
              resolvedPath = path.join(process.cwd(), cleanPath);
            }
            logoPath = resolvedPath;
          }
          
          // Check if file exists before trying to add it
          if (fs.existsSync(logoPath)) {
            doc.image(logoPath, logoX, logoY, { width: logoSize, height: logoSize, fit: [logoSize, logoSize] });
            logoX += logoSize + 10;
          } else {
            console.warn(`Logo file not found at path: ${logoPath}`);
          }
        } catch (error) {
          console.warn(`Error loading company logo: ${error}`);
        }
      }

      // Company name and address
      doc.fontSize(16).fillColor('#111827').text(company?.name || 'Company', logoX, headerY + 12);
      const addressLine = [company?.address, company?.city, company?.postalCode].filter(Boolean).join(', ');
      doc.fontSize(10).fillColor('#6b7280').text(addressLine || (company?.email || ''), logoX, headerY + 32);

      // Payslip title on the right
      doc.fontSize(18).fillColor('#111827').text('Payslip', doc.page.width - 200, headerY + 16, { width: 140, align: 'right' });
      const periodText = `${this.formatDate(payslip.payPeriodStart)} — ${this.formatDate(payslip.payPeriodEnd)}`;
      doc.fontSize(10).fillColor('#6b7280').text(periodText, doc.page.width - 200, headerY + 36, { width: 140, align: 'right' });

      // Top Info Grid (2 columns per row)
      // Top Info Grid (3 columns per row)
      const gridCols = 3;
      const gridColWidth = (doc.page.width - 100) / gridCols;
      let y = headerY + headerHeight + 20;
      const gridRows: Array<Array<{ label: string; value: string }>> = [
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
          { label: 'Pay Period', value: `${this.formatDate(payslip.payPeriodStart)} — ${this.formatDate(payslip.payPeriodEnd)}` },
          { label: 'Gross Salary', value: `KES ${this.formatCurrency(payslip.grossSalary)}` },
          { label: 'Currency', value: 'KES' },
        ],
        [
          { label: 'Bank', value: employee.bankName || 'N/A' },
          { label: 'Account Name', value: employee.bankAccountName || 'N/A' },
          { label: 'Account Number', value: employee.bankAccountNumber || 'N/A' },
        ],
      ];

      doc.fontSize(10).fillColor('#6b7280');
      gridRows.forEach((row) => {
        row.forEach((cell, idx) => {
          const x = 50 + idx * gridColWidth;
          doc.text(cell.label, x, y);
          doc.fontSize(12).fillColor('#111827').text(cell.value, x, y + 12, { width: gridColWidth - 16 });
          doc.fontSize(10).fillColor('#6b7280');
        });
        y += 32 + 10;
      });

      // Deductions Table Header
      const tableStartY = y + 10;
      const col1X = 50;   // Name
      const col2X = 300;  // Type
      const col3X = 420;  // Applied To
      const col4X = 520;  // Amount
      const rowHeight = 24;

      doc.save();
      doc.rect(50, tableStartY, doc.page.width - 100, rowHeight).fill('#f3f4f6');
      doc.fill('#374151').fontSize(11);
      doc.text('Deduction', col1X + 8, tableStartY + 6);
      doc.text('Type', col2X + 8, tableStartY + 6);
      doc.text('Applied To', col3X + 8, tableStartY + 6);
      doc.text('Amount (KES)', col4X + 8, tableStartY + 6);
      doc.restore();

      // Deductions Table Rows
      let currentY = tableStartY + rowHeight;
      doc.fontSize(11).fillColor('#111827');
      payslip.deductions.forEach((d) => {
        // row background
        doc.save();
        doc.rect(50, currentY, doc.page.width - 100, rowHeight).fillOpacity(0.03).fill('#000000');
        doc.restore();
        // row text
        doc.text(d.name, col1X + 8, currentY + 6, { width: col2X - col1X - 16 });
        doc.text(d.type, col2X + 8, currentY + 6, { width: col3X - col2X - 16 });
        doc.text(d.appliedTo, col3X + 8, currentY + 6, { width: col4X - col3X - 16 });
        doc.text(this.formatCurrency(Number(d.amount)), col4X + 8, currentY + 6, { width: 80, align: 'right' });
        currentY += rowHeight;
      });

      // Summary Boxes
      const summaryY = currentY + 20;
      const boxW = (doc.page.width - 100) / 3;
      const boxH = 50;
      const boxes: Array<{ label: string; value: string; color?: string }> = [
        { label: 'Total Deductions', value: `KES ${this.formatCurrency(payslip.totalDeductions)}` },
        { label: 'Employer Contributions', value: `KES ${this.formatCurrency(payslip.employerContributions || 0)}` },
        { label: 'Net Salary', value: `KES ${this.formatCurrency(payslip.netSalary)}`, color: '#065f46' },
      ];

      boxes.forEach((b, i) => {
        const x = 50 + i * boxW;
        doc.save();
        doc.roundedRect(x, summaryY, boxW - 10, boxH, 8).stroke('#e5e7eb');
        doc.fontSize(10).fillColor('#6b7280').text(b.label, x + 12, summaryY + 10);
        doc.fontSize(14).fillColor(b.color || '#111827').text(b.value, x + 12, summaryY + 26);
        doc.restore();
      });

      // Footer
      doc.moveDown(2);
      doc.fontSize(10)
        .fillColor('gray')
        .text('This is a computer-generated document. No signature required.', { align: 'center' });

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
}
