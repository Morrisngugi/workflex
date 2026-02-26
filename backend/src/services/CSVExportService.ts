import fs from 'fs';
import path from 'path';
import { getRepository } from 'typeorm';
import { PayrollRun } from '../entity/PayrollRun';
import { PayrollItem } from '../entity/PayrollItem';

export class CSVExportService {
  /**
   * Generate CSV file for bank payment processing
   * Called after Finance approval
   */
  static async generateBankPaymentCSV(payrollRunId: number): Promise<string> {
    const payrollRunRepo = getRepository(PayrollRun);
    const payrollItemRepo = getRepository(PayrollItem);

    // Get payroll run
    const payrollRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
    if (!payrollRun) {
      throw new Error(`Payroll run ${payrollRunId} not found`);
    }

    // Get all payroll items with bank details
    const payrollItems = await payrollItemRepo.find({
      where: { payrollRunId },
      order: { employeeName: 'ASC' },
    });

    // Filter out employees without bank details
    const itemsWithBankDetails = payrollItems.filter(
      item => item.bankName && item.bankAccountNumber && item.netSalary > 0
    );

    if (itemsWithBankDetails.length === 0) {
      throw new Error('No employees with valid bank details found');
    }

    // Create exports directory if it doesn't exist
    const exportsDir = path.join(__dirname, '../../uploads/exports');
    if (!fs.existsSync(exportsDir)) {
      fs.mkdirSync(exportsDir, { recursive: true });
    }

    // Generate filename
    const fileName = `bank-payment-${payrollRun.payrollMonth}-${payrollRun.payrollYear}-${Date.now()}.csv`;
    const filePath = path.join(exportsDir, fileName);
    const relativePath = `/uploads/exports/${fileName}`;

    // Generate CSV content
    const csvLines: string[] = [];
    
    // Header row
    csvLines.push('Employee Name,Employee Number,Bank Name,Account Number,Account Name,Net Salary,Currency');

    // Data rows
    for (const item of itemsWithBankDetails) {
      const row = [
        this.escapeCSV(item.employeeName),
        this.escapeCSV(item.employeeNumber || ''),
        this.escapeCSV(item.bankName || ''),
        this.escapeCSV(item.bankAccountNumber || ''),
        this.escapeCSV(item.bankAccountName || item.employeeName),
        item.netSalary.toFixed(2),
        'KES'
      ];
      csvLines.push(row.join(','));
    }

    // Add summary row
    const totalNet = itemsWithBankDetails.reduce((sum, item) => sum + item.netSalary, 0);
    csvLines.push('');
    csvLines.push(`TOTAL,,,,,${totalNet.toFixed(2)},KES`);
    csvLines.push(`Total Employees: ${itemsWithBankDetails.length}`);
    csvLines.push(`Generated: ${new Date().toISOString()}`);

    // Write to file
    const csvContent = csvLines.join('\n');
    fs.writeFileSync(filePath, csvContent, 'utf-8');

    // Update payroll run with CSV path
    payrollRun.csvFilePath = relativePath;
    await payrollRunRepo.save(payrollRun);

    return relativePath;
  }

  /**
   * Escape CSV field value (handle commas, quotes, newlines)
   */
  private static escapeCSV(value: string): string {
    if (!value) return '';
    
    // If value contains comma, quote, or newline, wrap in quotes and escape internal quotes
    if (value.includes(',') || value.includes('"') || value.includes('\n')) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    
    return value;
  }

  /**
   * Generate CSV download for frontend
   */
  static async downloadCSV(payrollRunId: number): Promise<{ filePath: string; fileName: string }> {
    const payrollRunRepo = getRepository(PayrollRun);
    
    const payrollRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
    if (!payrollRun) {
      throw new Error(`Payroll run ${payrollRunId} not found`);
    }

    if (!payrollRun.csvFilePath) {
      throw new Error('CSV file has not been generated yet');
    }

    const fullPath = path.join(__dirname, '../..', payrollRun.csvFilePath);
    const fileName = path.basename(payrollRun.csvFilePath);

    if (!fs.existsSync(fullPath)) {
      throw new Error('CSV file not found on disk');
    }

    return { filePath: fullPath, fileName };
  }
}
