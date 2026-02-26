import { Company } from '../entity/Company';
import { User } from '../entity/User';
import PDFDocument from 'pdfkit';

/**
 * Reusable service for generating professional payslips with new layout:
 * - Header Zone (~4cm) with logo, company info, payslip title
 * - 3-Column employee info grid
 * - 2-Column earnings/deductions (side-by-side)
 * - Summary: Taxable pay & Net payable
 * - Footer with authorization stamp & company contact
 */
export class PayslipPDFService {
  static generatePayslip(
    doc: InstanceType<typeof PDFDocument>,
    payslip: any,
    employee: User,  
    company: Company | null,
    logoBuffer: Buffer | null
  ): void {
    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;
    const leftMargin = 20;
    const rightMargin = 20;
    const contentWidth = pageWidth - (leftMargin + rightMargin);

    // ========== HEADER ZONE (~4cm) ==========
    const headerY = 20;
    const headerHeight = 110;
    const colWidth = contentWidth / 3;

    // LEFT: Company Logo & Details - align with left margin
    if (logoBuffer) {
      try {
        doc.image(logoBuffer, leftMargin, headerY, { width: 60, height: 60, fit: [60, 60] });
      } catch (err) {
        console.warn('Could not embed logo:', err);
      }
    }

    doc.fontSize(13).font('Helvetica-Bold').fillColor('#111827')
      .text(company?.name || 'Company Name', leftMargin + 70, headerY, {width: colWidth - 70 });
    
    const companyDetails = [
      company?.address,
      company?.city,
      company?.postalCode,
      company?.phone,
      company?.email
    ].filter(Boolean).join(' • ');

    doc.fontSize(7).font('Helvetica').fillColor('#6b7280')
      .text(companyDetails || '', leftMargin + 70, headerY + 18, { width: colWidth - 70 });

    // CENTER: Payslip Title
    const centerX = leftMargin + colWidth;
    doc.fontSize(16).font('Helvetica-Bold').fillColor('#FFC20E')
      .text('PAYSLIP', centerX, headerY + 20, { width: colWidth, align: 'center' });

    // RIGHT: Pay Period & Date
    const payPeriodStart = new Date(payslip.payPeriodStart);
    const payPeriodEnd = new Date(payslip.payPeriodEnd);
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
                       'July', 'August', 'September', 'October', 'November', 'December'];
    const monthYear = `${monthNames[payPeriodStart.getMonth()]} ${payPeriodStart.getFullYear()}`;

    const rightX = leftMargin + colWidth * 2;
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#111827')
      .text(monthYear, rightX, headerY + 25, { width: colWidth, align: 'right' });
    
    doc.fontSize(7).font('Helvetica').fillColor('#6b7280')
      .text(`${payPeriodStart.toLocaleDateString('en-KE')} to ${payPeriodEnd.toLocaleDateString('en-KE')}`, 
            rightX, headerY + 40, { width: colWidth, align: 'right' });

    doc.moveDown(5);

    // ========== EMPLOYEE INFORMATION (3-Column Compact Grid) ==========
    const infoY = headerY + headerHeight + 10;
    const infoColWidth = contentWidth / 3;

    // COL 1: Employee Details
    doc.fontSize(7).font('Helvetica-Bold').fillColor('#374151').text('EMPLOYEE DETAILS', leftMargin, infoY);
    doc.fontSize(6).font('Helvetica').fillColor('#6b7280');
    doc.text('Name:', leftMargin, infoY + 10);
    doc.text('Staff No:', leftMargin, infoY + 18);
    doc.text('Email:', leftMargin, infoY + 26);
    
    doc.font('Helvetica-Bold').fillColor('#111827');
    doc.text(employee.name || 'N/A', leftMargin + 30, infoY + 10);
    doc.text(employee.employeeNumber || 'N/A', leftMargin + 30, infoY + 18);
    doc.text(employee.email || 'N/A', leftMargin + 30, infoY + 26);

    // COL 2: Tax & Bank Info
    const col2X = leftMargin + infoColWidth;
    doc.fontSize(7).font('Helvetica-Bold').fillColor('#374151').text('TAX & BANK INFO', col2X, infoY);
    doc.fontSize(6).font('Helvetica').fillColor('#6b7280');
    doc.text('KRA PIN:', col2X, infoY + 10);
    doc.text('Bank:', col2X, infoY + 18);
    doc.text('Account:', col2X, infoY + 26);
    
    doc.font('Helvetica-Bold').fillColor('#111827');
    doc.text(employee.kraPin || 'N/A', col2X + 30, infoY + 10);
    doc.text(employee.bankName || 'N/A', col2X + 30, infoY + 18);
    doc.text(employee.bankAccountNumber || 'N/A', col2X + 30, infoY + 26);

    // COL 3: Employment Info
    const col3X = leftMargin + infoColWidth * 2;
    doc.fontSize(7).font('Helvetica-Bold').fillColor('#374151').text('EMPLOYMENT INFO', col3X, infoY);
    doc.fontSize(6).font('Helvetica').fillColor('#6b7280');
    doc.text('Period:', col3X, infoY + 10);
    doc.text('Status:', col3X, infoY + 18);
    doc.text('Generated:', col3X, infoY + 26);
    
    doc.font('Helvetica-Bold').fillColor('#111827');
    doc.text(monthYear, col3X + 30, infoY + 10);
    doc.text(payslip.status || 'PROCESSED', col3X + 30, infoY + 18);
    doc.text(new Date().toLocaleDateString('en-KE'), col3X + 30, infoY + 26);

    // Divider
    doc.moveTo(leftMargin, infoY + 38).lineTo(pageWidth - rightMargin, infoY + 38).stroke('#e5e7eb');

    // ========== EARNINGS & DEDUCTIONS (Side-by-Side) ==========
    const financeY = infoY + 50;
    const tableColWidth = (contentWidth - 5) / 2;
    const cellHeight = 12;

    // LEFT: EARNINGS
    doc.fontSize(8).font('Helvetica-Bold').fillColor('#FFC20E').text('EARNINGS', leftMargin, financeY);
    doc.rect(leftMargin, financeY + 8, tableColWidth, 12).fill('#f9fafb');
    doc.fontSize(6).font('Helvetica-Bold').fillColor('#6b7280')
      .text('Description', leftMargin + 3, financeY + 10, { width: tableColWidth * 0.65 })
      .text('Amount (KES)', leftMargin + tableColWidth * 0.65 + 2, financeY + 10, { align: 'right', width: tableColWidth * 0.35 - 5 });

    let earningsItems = [
      { desc: 'Basic Salary', amount: payslip.basicSalary || 0 }
    ];

    if (payslip.allowances && payslip.allowances.length > 0) {
      for (const allowance of payslip.allowances) {
        earningsItems.push({
          desc: (allowance as any).customAllowanceName || (allowance as any).allowanceType || 'Allowance',
          amount: (allowance as any).amount || 0
        });
      }
    }

    let earningsRowY = financeY + 22;
    let totalEarnings = 0;

    doc.fontSize(6).font('Helvetica').fillColor('#111827');
    for (const item of earningsItems) {
      totalEarnings += item.amount;
      doc.text(item.desc, leftMargin + 3, earningsRowY, { width: tableColWidth * 0.65 });
      doc.text(item.amount.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
              leftMargin + tableColWidth * 0.65 + 2, earningsRowY, { align: 'right', width: tableColWidth * 0.35 - 5 });
      earningsRowY += cellHeight;
    }

    // Gross Salary total
    doc.moveTo(leftMargin, earningsRowY).lineTo(leftMargin + tableColWidth, earningsRowY).stroke('#d1d5db');
    earningsRowY += 4;
    doc.fontSize(7).font('Helvetica-Bold').fillColor('#FFC20E');
    doc.text('GROSS SALARY', leftMargin + 3, earningsRowY);
    doc.text(totalEarnings.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
            leftMargin + tableColWidth * 0.65 + 2, earningsRowY, { align: 'right', width: tableColWidth * 0.35 - 5 });

    const grossSalary = payslip.grossSalary || totalEarnings;

    // RIGHT: STATUTORY DEDUCTIONS
    const deductionX = leftMargin + tableColWidth + 5;
    doc.fontSize(8).font('Helvetica-Bold').fillColor('#FFC20E').text('STATUTORY DEDUCTIONS', deductionX, financeY);
    doc.rect(deductionX, financeY + 8, tableColWidth, 12).fill('#f9fafb');
    doc.fontSize(6).font('Helvetica-Bold').fillColor('#6b7280')
      .text('Description', deductionX + 3, financeY + 10, { width: tableColWidth * 0.65 })
      .text('Amount (KES)', deductionX + tableColWidth * 0.65 + 2, financeY + 10, { align: 'right', width: tableColWidth * 0.35 - 5 });

    let deductionsRowY = financeY + 22;
    let totalNonPayeDeductions = 0;
    let payeAmount = 0;

    const payeDeduction = payslip.deductions?.find((d: any) => d.type?.toUpperCase() === 'PAYE');
    const otherDeductions = payslip.deductions?.filter((d: any) => d.type?.toUpperCase() !== 'PAYE') || [];

    doc.fontSize(6).font('Helvetica').fillColor('#111827');
    for (const deduction of otherDeductions) {
      const amount = typeof deduction.amount === 'number' ? deduction.amount : 
                    (typeof (deduction as any).employeeAmount === 'number' ? (deduction as any).employeeAmount : 0);
      totalNonPayeDeductions += amount;
      doc.text(deduction.name || deduction.type, deductionX + 3, deductionsRowY, { width: tableColWidth * 0.65 });
      doc.text(amount.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
              deductionX + tableColWidth * 0.65 + 2, deductionsRowY, { align: 'right', width: tableColWidth * 0.35 - 5 });
      deductionsRowY += cellHeight;
    }

    if (payeDeduction) {
      payeAmount = typeof payeDeduction.amount === 'number' ? payeDeduction.amount : 0;
      doc.text('PAYE Tax', deductionX + 3, deductionsRowY, { width: tableColWidth * 0.65 });
      doc.text(payeAmount.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
              deductionX + tableColWidth * 0.65 + 2, deductionsRowY, { align: 'right', width: tableColWidth * 0.35 - 5 });
      deductionsRowY += cellHeight;
    }

    // Total Deductions
    doc.moveTo(deductionX, deductionsRowY).lineTo(deductionX + tableColWidth, deductionsRowY).stroke('#d1d5db');
    deductionsRowY += 4;
    const totalDeductions = totalNonPayeDeductions + payeAmount;
    doc.fontSize(7).font('Helvetica-Bold').fillColor('#FFC20E');
    doc.text('TOTAL DEDUCTIONS', deductionX + 3, deductionsRowY);
    doc.text(totalDeductions.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
            deductionX + tableColWidth * 0.65 + 2, deductionsRowY, { align: 'right', width: tableColWidth * 0.35 - 5 });

    // ========== SUMMARY & NET PAY ==========
    const summaryY = Math.max(earningsRowY, deductionsRowY) + 20;
    
    // Taxable Pay
    const taxableIncome = grossSalary - totalNonPayeDeductions;
    doc.fontSize(8).font('Helvetica').fillColor('#111827');
    doc.text('TAXABLE PAY:', leftMargin, summaryY);
    doc.fontSize(8).font('Courier-Bold').text(`KES ${taxableIncome.toLocaleString('en-KE', { minimumFractionDigits: 2 })}`, 
                                              pageWidth - rightMargin - 100, summaryY, { width: 100, align: 'right' });

    // Net Payable - EMPHASIZED BOX
    doc.rect(leftMargin, summaryY + 15, contentWidth, 30).fill('#FFFAE6').stroke('#FFC20E');
    doc.fontSize(10).font('Helvetica-Bold').fillColor('#111827')
      .text('NET PAYABLE:', leftMargin + 5, summaryY + 18);
    doc.fontSize(14).font('Courier-Bold').fillColor('#FFC20E');
    const netPayAmount = payslip.netSalary || (grossSalary - totalDeductions);
    doc.text(`KES ${netPayAmount.toLocaleString('en-KE', { minimumFractionDigits: 2 })}`, pageWidth - rightMargin - 100, summaryY + 18, { width: 100, align: 'right' });

    // ========== AUTHORIZATION & FOOTER ==========
    const footerY = pageHeight - 60;

    // Stamp Area (Left)
    doc.rect(leftMargin, footerY, 80, 35).stroke('#d1d5db');
    doc.fontSize(6).font('Helvetica').fillColor('#9ca3af')
      .text('AUTHORIZED\nSTAMP', leftMargin + 2, footerY + 10, { width: 76, align: 'center' });

    // Signature Line (Right)
    doc.fontSize(7).font('Helvetica-Bold').fillColor('#111827')
      .text('Authorized By:', leftMargin + 100, footerY);
    doc.moveTo(leftMargin + 100, footerY + 25).lineTo(pageWidth - rightMargin, footerY + 25).stroke('#111827');
    doc.fontSize(6).font('Helvetica').fillColor('#6b7280')
      .text('HR Manager Signature', leftMargin + 100, footerY + 27);

    // Company Footer Info
    const companyFooterLine1 = `${company?.name || 'Company'} | Phone: ${company?.phone || 'N/A'} | Email: ${company?.email || 'N/A'}`;
    const companyFooterLine2 = `${company?.address || 'N/A'} | Website: ${company?.website || 'www.workflex.co.ke'}`;
    
    doc.fontSize(6).font('Helvetica').fillColor('#6b7280')
      .text(companyFooterLine1, leftMargin, pageHeight - 20, { width: contentWidth, align: 'center' })
      .text(companyFooterLine2, leftMargin, pageHeight - 14, { width: contentWidth, align: 'center' });

    // Legal disclaimer
    doc.fontSize(5).font('Helvetica').fillColor('#9ca3af')
      .text(`Document Reference: PAY-${payslip.id} | Generated: ${new Date().toLocaleString('en-KE')}`, 
            leftMargin, pageHeight - 8, { width: contentWidth, align: 'center' });
  }
}
