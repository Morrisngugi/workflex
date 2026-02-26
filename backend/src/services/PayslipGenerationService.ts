import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { getRepository } from 'typeorm';
import { PayrollRun } from '../entity/PayrollRun';
import { PayrollItem } from '../entity/PayrollItem';
import { Payslip } from '../entity/Payslip';
import { Company } from '../entity/Company';

export class PayslipGenerationService {
  /**
   * Generate PDF payslips for all employees in a payroll run
   * Called after CEO approval
   */
  static async generatePayslipsForRun(payrollRunId: number): Promise<string[]> {
    const payrollRunRepo = getRepository(PayrollRun);
    const payrollItemRepo = getRepository(PayrollItem);
    const payslipRepo = getRepository(Payslip);
    const companyRepo = getRepository(Company);

    // Get payroll run
    const payrollRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
    if (!payrollRun) {
      throw new Error(`Payroll run ${payrollRunId} not found`);
    }

    // Get company
    const company = await companyRepo.findOne({ where: { id: payrollRun.companyId } });
    if (!company) {
      throw new Error(`Company ${payrollRun.companyId} not found`);
    }

    // Get all payroll items
    console.log(`Querying PayrollItems for payrollRunId ${payrollRunId}...`);
    const payrollItems = await payrollItemRepo.find({
      where: { payrollRunId },
      order: { employeeName: 'ASC' },
    });

    console.log(`✓ Found ${payrollItems.length} PayrollItems for payroll run ${payrollRunId}`);
    
    if (payrollItems.length === 0) {
      throw new Error(`No PayrollItems found for payroll run ${payrollRunId}. Payroll run must be generated first before CEO approval.`);
    }

    const generatedPaths: string[] = [];
    const failedPayslips: { employeeId: number; employeeName: string; error: string }[] = [];

    // Create payslips directory if it doesn't exist
    const payslipsDir = path.join(__dirname, '../../uploads/payslips');
    if (!fs.existsSync(payslipsDir)) {
      console.log(`Creating payslips directory: ${payslipsDir}`);
      try {
        fs.mkdirSync(payslipsDir, { recursive: true, mode: 0o777 });
        console.log(`✓ Directory created successfully`);
      } catch (error) {
        console.error(`✗ Failed to create directory:`, error);
        throw new Error(`Cannot create payslips directory: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }
    
    // Test write permissions
    const testFile = path.join(payslipsDir, '.write-test');
    try {
      fs.writeFileSync(testFile, 'test');
      fs.unlinkSync(testFile);
      console.log(`✓ Directory is writable: ${payslipsDir}`);
    } catch (error) {
      console.error(`✗ Directory is not writable:`, error);
      throw new Error(`Payslips directory is not writable. Please check file permissions: ${payslipsDir}`);
    }

    // Generate PDF for each employee
    for (const item of payrollItems) {
      try {
        console.log(`Generating payslip for employee ${item.employeeId} (${item.employeeName})...`);
        const pdfPath = await this.generatePayslipPDF(payrollRun, item, company, payslipsDir);
        generatedPaths.push(pdfPath);
        console.log(`PDF generated at: ${pdfPath}`);

        // Create or update Payslip record
        // Calculate pay period dates
        const payPeriodStart = new Date(payrollRun.payrollYear, payrollRun.payrollMonth - 1, 1);
        const payPeriodEnd = new Date(payrollRun.payrollYear, payrollRun.payrollMonth, 0, 23, 59, 59);
        
        let payslip = await payslipRepo.findOne({
          where: {
            employeeId: item.employeeId,
            payrollRunId: payrollRunId,
          },
        });

        if (!payslip) {
          payslip = new Payslip();
          payslip.employeeId = item.employeeId;
          payslip.companyId = payrollRun.companyId;
          payslip.payPeriodStart = payPeriodStart;
          payslip.payPeriodEnd = payPeriodEnd;
          payslip.processedById = payrollRun.generatedById;
          console.log(`Creating new payslip record for employee ${item.employeeId}`);
        } else {
          console.log(`Updating existing payslip record for employee ${item.employeeId}`);
        }

        payslip.payrollRunId = payrollRunId;
        payslip.basicSalary = item.basicSalary;
        payslip.grossSalary = item.grossSalary;
        payslip.totalAllowances = item.totalAllowances;
        payslip.totalDeductions = item.totalDeductions;
        payslip.netSalary = item.netSalary;
        payslip.pdfPath = pdfPath;
        payslip.allowances = item.allowanceBreakdown;
        
        // Map deduction breakdown to the format expected by Payslip entity
        if (item.deductionBreakdown) {
          payslip.deductions = item.deductionBreakdown.map(d => ({
            name: d.name,
            type: d.type || 'STATUTORY',
            amount: (d.employeeAmount || 0) + (d.employerAmount || 0),
            appliedTo: 'EMPLOYEE'
          }));
        } else {
          payslip.deductions = [];
        }

        await payslipRepo.save(payslip);
        console.log(`✓ Payslip saved successfully for employee ${item.employeeId}`);
      } catch (error) {
        console.error(`✗ Failed to generate payslip for employee ${item.employeeId} (${item.employeeName}):`, error);
        if (error instanceof Error) {
          console.error(`  Error message: ${error.message}`);
          console.error(`  Stack trace: ${error.stack}`);
        }
        failedPayslips.push({
          employeeId: item.employeeId,
          employeeName: item.employeeName,
          error: error instanceof Error ? error.message : 'Unknown error'
        });
        // Continue with other employees to collect all errors
      }
    }

    // Report results
    const successCount = generatedPaths.length;
    const failureCount = failedPayslips.length;
    
    console.log(`Payslip generation complete: ${successCount} succeeded, ${failureCount} failed`);
    
    if (failureCount > 0) {
      const errorDetails = failedPayslips.map(f => `${f.employeeName} (ID ${f.employeeId}): ${f.error}`).join('; ');
      throw new Error(`Failed to generate ${failureCount} of ${payrollItems.length} payslips. Errors: ${errorDetails}`);
    }

    return generatedPaths;
  }

  /**
   * Generate PDF payslip for a single employee using "Faras" professional pattern
   */
  private static async generatePayslipPDF(
    payrollRun: PayrollRun,
    item: PayrollItem,
    company: Company,
    outputDir: string
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const fileName = `payslip-${item.employeeId}-${payrollRun.payrollMonth}-${payrollRun.payrollYear}.pdf`;
      const filePath = path.join(outputDir, fileName);
      const relativePath = `/uploads/payslips/${fileName}`;

      const doc = new PDFDocument({ 
        margin: 40,
        size: 'A4'
      });
      const stream = fs.createWriteStream(filePath);

      doc.pipe(stream);

      // ========== GREEN TOP BORDER (Faras Pattern) ==========
      doc.rect(0, 0, doc.page.width, 15).fill('#16a34a');

      // ========== HEADER SECTION ==========
      doc.moveDown(0.5);
      
      // Company name and logo
      doc.fontSize(18).font('Helvetica-Bold').fillColor('black')
         .text(company.name || 'Company Name', 40, 30, { align: 'left' });
      
      // Payslip title (centered)
      const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 
                          'July', 'August', 'September', 'October', 'November', 'December'];
      const periodText = `${monthNames[payrollRun.payrollMonth - 1]} ${payrollRun.payrollYear}`;
      doc.fontSize(14).font('Helvetica-Bold')
         .text(`PAYSLIP FOR ${periodText.toUpperCase()}`, 40, 35, { align: 'center' });

      doc.moveDown(2);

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
      doc.text('Designation:', leftCol, detailsY + 24);
      doc.text('Department:', leftCol, detailsY + 36);
      
      // Right column values
      doc.font('Helvetica-Bold').fillColor('black');
      doc.text(item.employeeName || 'N/A', leftCol + 100, detailsY);
      doc.text(item.employeeNumber || 'N/A', leftCol + 100, detailsY + 12);
      doc.text(item.position || 'N/A', leftCol + 100, detailsY + 24);
      doc.text(item.department || 'N/A', leftCol + 100, detailsY + 36);

      // Right side details
      doc.font('Helvetica').fillColor('#6b7280');
      doc.text('KRA PIN:', rightCol, detailsY);
      doc.text('Bank:', rightCol, detailsY + 12);
      doc.text('Account No:', rightCol, detailsY + 24);
      doc.text('Pay Period:', rightCol, detailsY + 36);
      
      doc.font('Helvetica-Bold').fillColor('black');
      doc.text('N/A', rightCol + 70, detailsY);
      doc.text(item.bankName || 'N/A', rightCol + 70, detailsY + 12);
      doc.text(item.bankAccountNumber || 'N/A', rightCol + 70, detailsY + 24);
      doc.text(periodText, rightCol + 70, detailsY + 36);

      doc.y = detailsY + 55;
      doc.moveTo(leftCol, doc.y).lineTo(doc.page.width - 40, doc.y).stroke('#e5e7eb');
      doc.moveDown(1);

      // ========== FINANCIAL CORE: 2-COLUMN SPLIT ==========
      const financeStartY = doc.y;
      const colWidth = 250;
      
      // LEFT COLUMN: EARNINGS
      doc.fontSize(9).font('Helvetica-Bold').fillColor('#374151')
         .text('EARNINGS', leftCol, financeStartY);
      
      doc.moveDown(0.5);
      let earningsY = doc.y;
      
      // Table header background
      doc.rect(leftCol, earningsY, colWidth, 15).fill('#f9fafb');
      doc.fontSize(7).font('Helvetica-Bold').fillColor('#6b7280')
         .text('Description', leftCol + 5, earningsY + 4)
         .text('Amount (KES)', leftCol + 170, earningsY + 4, { align: 'right', width: 70 });
      
      earningsY += 18;
      
      // Basic Salary
      doc.fontSize(8).font('Helvetica').fillColor('black')
         .text('Basic Salary', leftCol + 5, earningsY)
         .font('Courier').text(item.basicSalary.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                               leftCol + 170, earningsY, { align: 'right', width: 70 });
      earningsY += 12;
      
      // Allowances
      if (item.allowanceBreakdown && item.allowanceBreakdown.length > 0) {
        item.allowanceBreakdown.forEach((allowance: any) => {
          const name = allowance.customAllowanceName || this.formatAllowanceType(allowance.allowanceType);
          doc.font('Helvetica').text(name, leftCol + 5, earningsY);
          doc.font('Courier').text(allowance.amount.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                   leftCol + 170, earningsY, { align: 'right', width: 70 });
          earningsY += 12;
        });
      }
      
      // Gross line
      doc.moveTo(leftCol, earningsY).lineTo(leftCol + colWidth, earningsY).stroke('#d1d5db');
      earningsY += 5;
      doc.fontSize(9).font('Helvetica-Bold').fillColor('#16a34a')
         .text('GROSS SALARY', leftCol + 5, earningsY)
         .font('Courier-Bold').text(item.grossSalary.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                    leftCol + 170, earningsY, { align: 'right', width: 70 });
      
      // RIGHT COLUMN: STATUTORY DEDUCTIONS
      doc.fontSize(9).font('Helvetica-Bold').fillColor('#374151')
         .text('STATUTORY DEDUCTIONS', rightCol, financeStartY);
      
      let deductionsY = financeStartY + 18;
      
      // Table header background
      doc.rect(rightCol, deductionsY, colWidth, 15).fill('#f9fafb');
      doc.fontSize(7).font('Helvetica-Bold').fillColor('#6b7280')
         .text('Description', rightCol + 5, deductionsY + 4)
         .text('Amount (KES)', rightCol + 170, deductionsY + 4, { align: 'right', width: 70 });
      
      deductionsY += 18;
      
      // Deductions (excluding PAYE for now - it goes in tax block)
      const payeDeduction = item.deductionBreakdown?.find((d: any) => d.type === 'PAYE');
      const otherDeductions = item.deductionBreakdown?.filter((d: any) => d.type !== 'PAYE') || [];
      
      otherDeductions.forEach((deduction: any) => {
        doc.fontSize(8).font('Helvetica').fillColor('black')
           .text(deduction.name, rightCol + 5, deductionsY);
        doc.font('Courier').text(deduction.employeeAmount.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                 rightCol + 170, deductionsY, { align: 'right', width: 70 });
        deductionsY += 12;
      });

      // Taxable income line
      const taxableIncome = item.grossSalary - otherDeductions.reduce((sum: number, d: any) => sum + d.employeeAmount, 0);
      doc.moveTo(rightCol, deductionsY).lineTo(rightCol + colWidth, deductionsY).stroke('#d1d5db');
      deductionsY += 5;
      doc.fontSize(8).font('Helvetica-Bold').fillColor('#374151')
         .text('TAXABLE INCOME', rightCol + 5, deductionsY)
         .font('Courier-Bold').text(taxableIncome.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                    rightCol + 170, deductionsY, { align: 'right', width: 70 });
      
      // Position for PAYE block
      const maxColumnY = Math.max(earningsY + 25, deductionsY + 20);
      doc.y = maxColumnY;
      doc.moveDown(1);

      // ========== PAYE TAX CALCULATION BLOCK (Crucial for Transparency) ==========
      if (payeDeduction) {
        const taxBlockY = doc.y;
        doc.rect(leftCol, taxBlockY, doc.page.width - 80, 80).fillAndStroke('#fef3c7', '#f59e0b');
        
        doc.fontSize(9).font('Helvetica-Bold').fillColor('#92400e')
           .text('PAYE TAX CALCULATION', leftCol + 10, taxBlockY + 8);
        
        doc.fontSize(7).font('Helvetica').fillColor('#78350f')
           .text('Tax Bands (2025 Kenya Finance Act):', leftCol + 10, taxBlockY + 22);
        
        // Simplified tax bands display
        const taxBands = [
          { range: '0 - 24,000', rate: '10%' },
          { range: '24,001 - 32,333', rate: '25%' },
          { range: '32,334 - 500,000', rate: '30%' },
          { range: '500,001 - 800,000', rate: '32.5%' },
          { range: 'Above 800,000', rate: '35%' }
        ];
        
        let bandY = taxBlockY + 35;
        doc.fontSize(7).font('Courier');
        taxBands.forEach(band => {
          doc.text(`${band.range}`, leftCol + 15, bandY, { width: 120 });
          doc.text(`@ ${band.rate}`, leftCol + 140, bandY);
          bandY += 9;
        });
        
        // Personal Relief
        doc.fontSize(8).font('Helvetica').fillColor('#78350f')
           .text('Less: Personal Relief', leftCol + 200, taxBlockY + 35)
           .font('Courier').text('2,400.00', leftCol + 340, taxBlockY + 35);
        
        // PAYE Due
        const payeAmount = payeDeduction.employeeAmount || 0;
        doc.fontSize(9).font('Helvetica-Bold').fillColor('#92400e')
           .text('PAYE TAX DUE', leftCol + 200, taxBlockY + 50)
           .font('Courier-Bold').text(payeAmount.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                      leftCol + 340, taxBlockY + 50);
        
        doc.y = taxBlockY + 85;
      }

      doc.moveDown(1);

      // ========== TOTAL DEDUCTIONS & NET PAY ==========
      doc.moveTo(leftCol, doc.y).lineTo(doc.page.width - 40, doc.y).stroke('#9ca3af');
      doc.moveDown(0.5);
      
      doc.fontSize(10).font('Helvetica-Bold').fillColor('#dc2626')
         .text('TOTAL DEDUCTIONS', leftCol, doc.y)
         .font('Courier-Bold').text(item.totalDeductions.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                    doc.page.width - 200, doc.y, { align: 'right', width: 150 });
      
      doc.moveDown(0.8);
      
      // Net Pay - Large and Bold
      doc.rect(leftCol, doc.y - 5, doc.page.width - 80, 30).fill('#dcfce7');
      doc.fontSize(14).font('Helvetica-Bold').fillColor('#16a34a')
         .text('NET PAY', leftCol + 10, doc.y)
         .fontSize(16).font('Courier-Bold').text(`KES ${item.netSalary.toLocaleString('en-KE', { minimumFractionDigits: 2 })}`, 
                                                  doc.page.width - 250, doc.y, { align: 'right', width: 200 });
      
      doc.moveDown(2);

      // ========== FOOTER: DISCLAIMER & DIGITAL STAMP ==========
      const footerY = doc.page.height - 80;
      doc.y = footerY;
      
      doc.fontSize(7).font('Helvetica').fillColor('#6b7280')
         .text('This is a computer-generated payslip and does not require a physical signature.', 
               leftCol, footerY, { align: 'left', width: 300 });
      doc.text(`Generated on: ${new Date().toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })}`, 
               leftCol, footerY + 10, { align: 'left', width: 300 });
      doc.text(`Document Reference: PAY-${payrollRun.id}-${item.employeeId}-${payrollRun.payrollMonth}${payrollRun.payrollYear}`, 
               leftCol, footerY + 20, { align: 'left', width: 300 });
      
      // Digital Stamp Placeholder (bottom right)
      doc.fontSize(6).fillColor('#9ca3af')
         .text('[DIGITAL STAMP]', doc.page.width - 150, footerY + 20, { align: 'center', width: 100 });
      doc.text('Authorized Payroll System', doc.page.width - 150, footerY + 30, { align: 'center', width: 100 });

      doc.end();

      stream.on('finish', () => resolve(relativePath));
      stream.on('error', reject);
    });
  }

  /**
   * Helper: Format allowance type for display
   */
  private static formatAllowanceType(type: string): string {
    const types: Record<string, string> = {
      'HOUSE': 'House Allowance',
      'TRANSPORT': 'Transport Allowance',
      'MEDICAL': 'Medical Allowance',
      'AIRTIME': 'Airtime Allowance',
      'OVERTIME': 'Overtime Pay',
      'COMMUTER': 'Commuter Allowance'
    };
    return types[type] || type;
  }
}
