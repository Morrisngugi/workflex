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
   * Generate PDF payslip for a single employee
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

      const doc = new PDFDocument({ margin: 50 });
      const stream = fs.createWriteStream(filePath);

      doc.pipe(stream);

      // Header
      doc.fontSize(20).text(company.name || 'Company Name', { align: 'center' });
      doc.fontSize(10).text(company.address || '', { align: 'center' });
      doc.moveDown();
      doc.fontSize(16).text('PAYSLIP', { align: 'center', underline: true });
      doc.moveDown();

      // Period
      const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 
                          'July', 'August', 'September', 'October', 'November', 'December'];
      const periodText = `${monthNames[payrollRun.payrollMonth - 1]} ${payrollRun.payrollYear}`;
      doc.fontSize(12).text(`Period: ${periodText}`, { align: 'center' });
      doc.moveDown(2);

      // Employee Details
      doc.fontSize(11).text('Employee Information', { underline: true });
      doc.moveDown(0.5);
      doc.fontSize(10);
      doc.text(`Name: ${item.employeeName}`);
      if (item.employeeNumber) doc.text(`Employee No: ${item.employeeNumber}`);
      if (item.position) doc.text(`Position: ${item.position}`);
      if (item.department) doc.text(`Department: ${item.department}`);
      doc.moveDown();

      // Attendance
      doc.fontSize(11).text('Attendance', { underline: true });
      doc.moveDown(0.5);
      doc.fontSize(10);
      doc.text(`Working Days: ${item.workingDaysInPeriod}`);
      doc.text(`Days Present: ${item.daysPresent}`);
      if (item.daysAbsent > 0) doc.text(`Days Absent: ${item.daysAbsent}`);
      if (item.unpaidLeaveDays > 0) {
        doc.fillColor('red').text(`Unpaid Leave Days: ${item.unpaidLeaveDays}`).fillColor('black');
      }
      doc.moveDown();

      // Salary Breakdown
      doc.fontSize(11).text('Salary Breakdown', { underline: true });
      doc.moveDown(0.5);

      // Earnings
      doc.fontSize(10).text('EARNINGS', { underline: true });
      doc.text(`Basic Salary: KES ${item.basicSalary.toLocaleString('en-KE', { minimumFractionDigits: 2 })}`);
      
      if (item.allowanceBreakdown && item.allowanceBreakdown.length > 0) {
        item.allowanceBreakdown.forEach((allowance: any) => {
          const name = allowance.customAllowanceName || allowance.allowanceType;
          doc.text(`${name}: KES ${allowance.amount.toLocaleString('en-KE', { minimumFractionDigits: 2 })}`);
        });
      }
      
      doc.moveDown(0.5);
      doc.font('Helvetica-Bold').fontSize(11).text(`Gross Salary: KES ${item.grossSalary.toLocaleString('en-KE', { minimumFractionDigits: 2 })}`);
      doc.font('Helvetica');
      doc.moveDown();

      // Deductions
      doc.fontSize(10).text('DEDUCTIONS', { underline: true });
      if (item.deductionBreakdown && item.deductionBreakdown.length > 0) {
        item.deductionBreakdown.forEach((deduction: any) => {
          doc.text(`${deduction.name}: KES ${deduction.employeeAmount.toLocaleString('en-KE', { minimumFractionDigits: 2 })}`);
        });
      }
      
      doc.moveDown(0.5);
      doc.font('Helvetica-Bold').fontSize(11).text(`Total Deductions: KES ${item.totalDeductions.toLocaleString('en-KE', { minimumFractionDigits: 2 })}`);
      doc.font('Helvetica');
      doc.moveDown();

      // Net Salary
      doc.font('Helvetica-Bold').fontSize(14).fillColor('green').text(
        `NET SALARY: KES ${item.netSalary.toLocaleString('en-KE', { minimumFractionDigits: 2 })}`,
        { underline: true }
      );
      doc.font('Helvetica').fillColor('black');
      doc.moveDown(2);

      // Bank Details
      if (item.bankName || item.bankAccountNumber) {
        doc.fontSize(11).text('Payment Details', { underline: true });
        doc.moveDown(0.5);
        doc.fontSize(10);
        if (item.bankName) doc.text(`Bank: ${item.bankName}`);
        if (item.bankAccountNumber) doc.text(`Account Number: ${item.bankAccountNumber}`);
        if (item.bankAccountName) doc.text(`Account Name: ${item.bankAccountName}`);
        doc.moveDown();
      }

      // Footer
      doc.moveDown(2);
      doc.fontSize(8).fillColor('gray');
      doc.text('This is a computer-generated payslip and does not require a signature.', { align: 'center' });
      doc.text(`Generated on: ${new Date().toLocaleString()}`, { align: 'center' });

      doc.end();

      stream.on('finish', () => resolve(relativePath));
      stream.on('error', reject);
    });
  }
}
