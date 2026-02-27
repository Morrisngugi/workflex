import { Company } from '../entity/Company';
import { User } from '../entity/User';
import PDFDocument from 'pdfkit';

/**
 * Professional Kenyan Payslip Format:
 * - Company Logo
 * - Pay slip header with period
 * - Employee details
 * - Earnings breakdown
 * - Statutory deductions & taxable pay
 * - PAYE calculation with tax bands
 * - Deductions summary
 * - Net pay
 */
export class PayslipPDFService {
  /**
   * Lighten a hex color by a percentage (0-100)
   */
  private static lightenColor(hex: string, percent: number): string {
    const num = parseInt(hex.replace('#', ''), 16);
    const amt = Math.round(2.55 * percent);
    const R = Math.min(255, (num >> 16) + amt);
    const G = Math.min(255, (num >> 8 & 0x00FF) + amt);
    const B = Math.min(255, (num & 0x0000FF) + amt);
    return '#' + (0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1);
  }

  static generatePayslip(
    doc: InstanceType<typeof PDFDocument>,
    payslip: any,
    employee: User,
    company: Company | null,
    logoBuffer: Buffer | null,
    accentColor: string = '#111827'
  ): void {
    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;
    const leftMargin = 20;
    const rightMargin = 20;
    const contentWidth = pageWidth - (leftMargin + rightMargin);

    let currentY = 20;

    // ========== COMPANY NAME ROW (Top, Centered) ==========
    const lightAccentColor = this.lightenColor(accentColor, 30);
    
    if (company?.name) {
      doc.fontSize(14).font('Helvetica-Bold').fillColor(accentColor)
        .text(company.name, leftMargin, currentY, {
          width: contentWidth,
          align: 'center'
        });
    }
    currentY += 22; // Space after company name row

    // ========== HEADER ROW (Payslip title, Logo, Employee Pay Summary) ==========
    const logoSize = 70;
    const headingSpacing = 50; // Spacing from left edge for heading
    const logoX = pageWidth / 2; // Position logo almost at center
    const headerRowY = currentY;
    
    // Extract month and year from payPeriodStart date
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
                       'July', 'August', 'September', 'October', 'November', 'December'];
    
    let payslipMonth = 'Month';
    let payslipYear = new Date().getFullYear();
    
    if (payslip.payPeriodStart) {
      const periodDate = new Date(payslip.payPeriodStart);
      payslipMonth = monthNames[periodDate.getMonth()];
      payslipYear = periodDate.getFullYear();
    } else if (payslip.salaryMonth && payslip.salaryYear) {
      payslipMonth = payslip.salaryMonth;
      payslipYear = payslip.salaryYear;
    }
    
    // Payslip title on the left
    doc.fontSize(16).font('Helvetica-Bold').fillColor(accentColor)
      .text(`Pay slip for ${payslipMonth} ${payslipYear}`, leftMargin + headingSpacing, headerRowY);
    
    doc.fontSize(11).font('Helvetica-Bold').fillColor(accentColor)
      .text('Employee Pay Summary', leftMargin + headingSpacing, headerRowY + 17);
    
    // Embed logo in the center (slightly higher and to the right)
    let logoEmbedded = false;
    const logoAdjustY = headerRowY - 10; // Move logo slightly higher
    const logoAdjustX = logoX + 20; // Move logo slightly to the right
    
    if (logoBuffer) {
      try {
        console.log('Attempting to embed logo in PDF...');
        console.log('Logo buffer size:', logoBuffer.length, 'bytes');
        doc.image(logoBuffer, logoAdjustX, logoAdjustY, { width: logoSize, height: logoSize, fit: [logoSize, logoSize] });
        console.log('✓ Logo successfully embedded in PDF');
        logoEmbedded = true;
      } catch (err) {
        console.error('✗ Could not embed logo in PDF:', err);
        console.error('Error details:', err instanceof Error ? err.message : String(err));
      }
    } else {
      console.log('⚠ No logo buffer provided to PDF generator');
    }

    // Draw placeholder if logo not embedded
    if (!logoEmbedded) {
      // Draw bordered box as placeholder at center
      doc.save();
      doc.strokeColor('#D1D5DB')
        .lineWidth(1.5)
        .roundedRect(logoAdjustX, logoAdjustY, logoSize, logoSize, 3)
        .stroke();
      
      // Add placeholder text
      doc.fillColor('#9CA3AF')
        .fontSize(7)
        .font('Helvetica-Bold')
        .text('LOGO', logoAdjustX + 14, logoAdjustY + 20, {
          width: 22,
          align: 'center'
        });
      doc.restore();
    }

    currentY = logoAdjustY + logoSize + 12; // Move past the logo and add spacing

    // ========== EMPLOYEE DETAILS (3 ROWS × 2 COLUMNS) ==========
    const col1X = leftMargin;
    const col2X = leftMargin + contentWidth / 2;
    const detailRowHeight = 11;
    
    doc.fontSize(9).font('Helvetica').fillColor('#111827');

    // Row 1: Employee Name | Staff Number
    doc.font('Helvetica-Bold').text('Employee Name:', col1X, currentY);
    doc.font('Helvetica').text(employee.name || 'N/A', col1X + 95, currentY);
    doc.font('Helvetica-Bold').text('Staff Number:', col2X, currentY);
    doc.font('Helvetica').text(employee.employeeNumber || 'N/A', col2X + 95, currentY);
    
    currentY += detailRowHeight;

    // Row 2: Designation | KRA PIN
    doc.font('Helvetica-Bold').text('Designation:', col1X, currentY);
    doc.font('Helvetica').text(employee.designation || 'Employee', col1X + 95, currentY);
    doc.font('Helvetica-Bold').text('KRA PIN:', col2X, currentY);
    doc.font('Helvetica').text(employee.kraPin || 'N/A', col2X + 95, currentY);
    
    currentY += detailRowHeight;

    // Row 3: Date of Joining | Email
    doc.font('Helvetica-Bold').text('Date of Joining:', col1X, currentY);
    const joinDate = (employee as any).dateOfJoining ? new Date((employee as any).dateOfJoining).toLocaleDateString('en-KE') : 'Not specified';
    doc.font('Helvetica').text(joinDate, col1X + 95, currentY);
    doc.font('Helvetica-Bold').text('Email:', col2X, currentY);
    doc.font('Helvetica').text(employee.email || 'N/A', col2X + 95, currentY);
    
    currentY += 20;

    // ========== DIVIDER ==========
    doc.moveTo(leftMargin, currentY).lineTo(pageWidth - rightMargin, currentY).stroke(lightAccentColor);
    currentY += 12;

    // ========== EARNINGS SECTION ==========
    doc.fontSize(11).font('Helvetica-Bold').fillColor(accentColor).text('EARNINGS', leftMargin, currentY);
    currentY += 12;

    const tableColWidth1 = contentWidth * 0.65;
    const tableColWidth2 = contentWidth * 0.35;

    // Header row
    doc.rect(leftMargin, currentY, contentWidth, 12).fill('#f0f0f0');
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#374151')
      .text('Description', leftMargin + 3, currentY + 2)
      .text('Amount (Ksh)', leftMargin + tableColWidth1 + 3, currentY + 2, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 12;

    // Earnings items
    doc.fontSize(9).font('Helvetica').fillColor('#111827');
    const earnings = [
      { desc: 'Basic Pay', amount: payslip.basicSalary || 0 },
    ];

    if (payslip.allowances && payslip.allowances.length > 0) {
      for (const allowance of payslip.allowances) {
        earnings.push({
          desc: (allowance as any).customAllowanceName || (allowance as any).allowanceType || 'Allowance',
          amount: (allowance as any).amount || 0
        });
      }
    }

    let totalEarnings = 0;
    for (const item of earnings) {
      totalEarnings += item.amount;
      doc.text(item.desc, leftMargin + 3, currentY);
      doc.text(item.amount.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
               leftMargin + tableColWidth1 + 3, currentY, { align: 'right', width: tableColWidth2 - 6 });
      currentY += 10;
    }

    // Gross Earnings total
    doc.moveTo(leftMargin, currentY).lineTo(pageWidth - rightMargin, currentY).stroke('#666666');
    currentY += 3;
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#111827');
    doc.text('Gross Earnings', leftMargin + 3, currentY);
    // Use the saved gross salary from database
    const grossEarnings = payslip.grossSalary || totalEarnings;
    doc.text(grossEarnings.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
             leftMargin + tableColWidth1 + 3, currentY, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 15;

    // ========== DIVIDER ==========
    doc.moveTo(leftMargin, currentY).lineTo(pageWidth - rightMargin, currentY).stroke('#666666');
    currentY += 12;

    // ========== STATUTORY DEDUCTIONS & TAXABLE PAY ==========
    doc.fontSize(11).font('Helvetica-Bold').fillColor('#111827').text('STATUTORY DEDUCTIONS & TAXABLE PAY', leftMargin, currentY);
    currentY += 12;

    // Header row
    doc.rect(leftMargin, currentY, contentWidth, 12).fill('#f0f0f0');
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#374151')
      .text('Description', leftMargin + 3, currentY + 2)
      .text('Amount (Ksh)', leftMargin + tableColWidth1 + 3, currentY + 2, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 12;

    // Deductions
    doc.fontSize(9).font('Helvetica').fillColor('#111827');
    let nssf = 0, shif = 0, housingLevy = 0;

    const nssDeduction = payslip.deductions?.find((d: any) => d.type?.toUpperCase() === 'NSSF');
    const shifDeduction = payslip.deductions?.find((d: any) => d.type?.toUpperCase() === 'SHIF' || d.type?.toUpperCase() === 'SHA');
    const housingDeduction = payslip.deductions?.find((d: any) => d.type?.toUpperCase()?.includes('HOUSING') || d.type?.toUpperCase()?.includes('LEVY'));

    if (nssDeduction) nssf = typeof nssDeduction.amount === 'number' ? nssDeduction.amount : (nssDeduction as any).employeeAmount || 0;
    if (shifDeduction) shif = typeof shifDeduction.amount === 'number' ? shifDeduction.amount : (shifDeduction as any).employeeAmount || 0;
    if (housingDeduction) housingLevy = typeof housingDeduction.amount === 'number' ? housingDeduction.amount : (housingDeduction as any).employeeAmount || 0;

    doc.text('NSSF/Pension', leftMargin + 3, currentY);
    doc.text(nssf.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + tableColWidth1 + 3, currentY, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 10;

    doc.text('SHIF (SHA)', leftMargin + 3, currentY);
    doc.text(shif.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + tableColWidth1 + 3, currentY, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 10;

    doc.text('Housing Levy', leftMargin + 3, currentY);
    doc.text(housingLevy.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + tableColWidth1 + 3, currentY, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 10;

    // Taxable Pay
    const taxableIncome = grossEarnings - nssf - shif - housingLevy;
    doc.moveTo(leftMargin, currentY).lineTo(pageWidth - rightMargin, currentY).stroke('#666666');
    currentY += 3;
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#111827');
    doc.text('Taxable Pay', leftMargin + 3, currentY);
    doc.text(taxableIncome.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + tableColWidth1 + 3, currentY, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 10;

    doc.fontSize(8).font('Helvetica').fillColor('#666666');
    doc.text('(Note: Taxable Pay = Gross Earnings - NSSF - SHIF - Housing Levy)', leftMargin + 3, currentY);
    currentY += 15;

    // ========== PAYE CALCULATION ==========
    doc.moveTo(leftMargin, currentY).lineTo(pageWidth - rightMargin, currentY).stroke('#666666');
    currentY += 12;

    doc.fontSize(11).font('Helvetica-Bold').fillColor('#111827').text('PAYE CALCULATION', leftMargin, currentY);
    currentY += 12;

    // Tax bands table
    const bandColWidth = contentWidth * 0.25;
    doc.rect(leftMargin, currentY, contentWidth, 12).fill('#f0f0f0');
    doc.fontSize(8).font('Helvetica-Bold').fillColor('#374151');
    doc.text('Tax Band', leftMargin + 3, currentY + 2);
    doc.text('Amount in Band', leftMargin + bandColWidth + 3, currentY + 2);
    doc.text('Tax Rate', leftMargin + bandColWidth * 2 + 3, currentY + 2);
    doc.text('Tax (Ksh)', leftMargin + bandColWidth * 3 + 3, currentY + 2, { align: 'right', width: bandColWidth - 6 });
    currentY += 12;

    // Calculate PAYE tax based on bands
    const taxBands = [
      { upper: 24000, rate: 0.10 },
      { upper: 32333, rate: 0.25 },
      { upper: 500000, rate: 0.30 },
      { upper: 800000, rate: 0.325 },
      { upper: Infinity, rate: 0.35 }
    ];

    let remainingIncome = taxableIncome;
    let totalPAYE = 0;
    let previousUpper = 0;
    doc.fontSize(8).font('Helvetica').fillColor('#111827');

    for (const band of taxBands) {
      const bandSize = band.upper - previousUpper;
      const amountInBand = Math.min(remainingIncome, bandSize);
      const taxAmount = amountInBand * band.rate;
      totalPAYE += taxAmount;

      const bandText = previousUpper === 0 
        ? `1 - ${band.upper.toLocaleString('en-KE')}`
        : band.upper === Infinity
          ? `Over ${previousUpper.toLocaleString('en-KE')}`
          : `${(previousUpper + 1).toLocaleString('en-KE')} - ${band.upper.toLocaleString('en-KE')}`;

      doc.text(bandText, leftMargin + 3, currentY);
      doc.text(amountInBand.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + bandColWidth + 3, currentY);
      doc.text((band.rate * 100) + '%', leftMargin + bandColWidth * 2 + 3, currentY);
      doc.text(taxAmount.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + bandColWidth * 3 + 3, currentY, { align: 'right', width: bandColWidth - 6 });
      currentY += 10;

      remainingIncome -= amountInBand;
      previousUpper = band.upper;
    }

    // Total row
    doc.moveTo(leftMargin, currentY).lineTo(pageWidth - rightMargin, currentY).stroke('#d1d5db');
    currentY += 3;
    doc.font('Helvetica-Bold');
    doc.text('Total', leftMargin + 3, currentY);
    doc.text(taxableIncome.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + bandColWidth + 3, currentY);
    doc.text('', leftMargin + bandColWidth * 2 + 3, currentY);
    doc.text(totalPAYE.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + bandColWidth * 3 + 3, currentY, { align: 'right', width: bandColWidth - 6 });
    currentY += 15;

    // Personal Relief
    const personalRelief = 2400; // Standard Kenyan personal relief
    const payeAfterRelief = Math.max(0, totalPAYE - personalRelief);

    doc.fontSize(9).font('Helvetica').fillColor('#111827');
    doc.text('PAYE Before Relief', leftMargin + 3, currentY);
    doc.text(totalPAYE.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + tableColWidth1 + 3, currentY, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 10;

    doc.text('Personal Relief', leftMargin + 3, currentY);
    doc.text(personalRelief.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + tableColWidth1 + 3, currentY, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 10;

    doc.font('Helvetica-Bold');
    doc.text('PAYE Due', leftMargin + 3, currentY);
    doc.text(payeAfterRelief.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + tableColWidth1 + 3, currentY, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 15;

    // ========== DIVIDER ==========
    doc.moveTo(leftMargin, currentY).lineTo(pageWidth - rightMargin, currentY).stroke(lightAccentColor);
    currentY += 12;

    // ========== DEDUCTIONS SECTION ==========
    doc.fontSize(11).font('Helvetica-Bold').fillColor(accentColor).text('DEDUCTIONS & TAXABLE PAY', leftMargin, currentY);
    currentY += 12;

    doc.rect(leftMargin, currentY, contentWidth, 12).fill('#f0f0f0');
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#374151')
      .text('Description', leftMargin + 3, currentY + 2)
      .text('Amount (Ksh)', leftMargin + tableColWidth1 + 3, currentY + 2, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 12;

    doc.fontSize(9).font('Helvetica').fillColor('#111827');
    const allDeductions = [
      { desc: 'PAYE Due', amount: payeAfterRelief },
      { desc: 'NSSF/Pension', amount: nssf },
      { desc: 'SHIF (SHA)', amount: shif },
      { desc: 'Housing Levy', amount: housingLevy }
    ];

    let totalDeductions = payeAfterRelief + nssf + shif + housingLevy;

    for (const deduction of allDeductions) {
      doc.text(deduction.desc, leftMargin + 3, currentY);
      doc.text(deduction.amount.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + tableColWidth1 + 3, currentY, { align: 'right', width: tableColWidth2 - 6 });
      currentY += 10;
    }

    // Total Deductions
    doc.moveTo(leftMargin, currentY).lineTo(pageWidth - rightMargin, currentY).stroke('#666666');
    currentY += 3;
    doc.font('Helvetica-Bold');
    doc.text('Total Deductions', leftMargin + 3, currentY);
    doc.text(totalDeductions.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + tableColWidth1 + 3, currentY, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 15;

    // ========== DIVIDER ==========
    doc.moveTo(leftMargin, currentY).lineTo(pageWidth - rightMargin, currentY).stroke(lightAccentColor);
    currentY += 12;

    // ========== NET PAY ==========
    doc.fontSize(11).font('Helvetica-Bold').fillColor(accentColor).text('NET PAY', leftMargin, currentY);
    currentY += 12;

    doc.rect(leftMargin, currentY, contentWidth, 12).fill('#f0f0f0');
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#374151')
      .text('Description', leftMargin + 3, currentY + 2)
      .text('Amount (Ksh)', leftMargin + tableColWidth1 + 3, currentY + 2, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 12;

    const netPay = grossEarnings - totalDeductions;
    doc.fontSize(11).font('Helvetica-Bold').fillColor('#111827');
    doc.text('NET PAY', leftMargin + 3, currentY);
    doc.text(netPay.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + tableColWidth1 + 3, currentY, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 12;

    doc.fontSize(9).font('Helvetica').fillColor('#111827');
    doc.text('Total Net Payable "Ksh"', leftMargin + 3, currentY);
    doc.text(netPay.toLocaleString('en-KE', { minimumFractionDigits: 2 }), leftMargin + tableColWidth1 + 3, currentY, { align: 'right', width: tableColWidth2 - 6 });
    currentY += 12;

    doc.fontSize(8).font('Helvetica').fillColor('#666666');
    doc.text('Total Net Payable = Gross Earnings Less Total Deductions + Total Reimbursements', leftMargin + 3, currentY);
    currentY += 20;

    // ========== DIVIDER ==========
    doc.moveTo(leftMargin, currentY).lineTo(pageWidth - rightMargin, currentY).stroke(lightAccentColor);
    currentY += 12;

    // ========== FOOTER ==========
    doc.fontSize(10).font('Helvetica-Bold').fillColor(accentColor)
      .text(company?.name || 'Company Name', leftMargin, currentY);
    doc.fontSize(9).font('Helvetica').fillColor('#374151')
      .text(company?.address || 'Address not specified', leftMargin, currentY + 14);
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#111827')
      .text('Stamped: ' + new Date().toLocaleDateString('en-KE').toUpperCase(), leftMargin, currentY + 28);
  }
}
