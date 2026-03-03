import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { promisify } from 'util';
import { execFile } from 'child_process';
import { getRepository } from 'typeorm';

const execFileAsync = promisify(execFile);
import { PayrollRun } from '../entity/PayrollRun';
import { PayrollItem } from '../entity/PayrollItem';
import { Payslip } from '../entity/Payslip';
import { Company } from '../entity/Company';

export class PayslipGenerationService {
  /**
   * Generate a secure password for payslip PDF
   * Uses last 5 digits of employee's bank account number
   */
  private static generatePayslipPassword(bankAccountNumber: string | null | undefined, employeeId: number): string {
    if (!bankAccountNumber || bankAccountNumber.length < 5) {
      // Fallback if no bank account: use employee ID padded to 5 digits
      return employeeId.toString().padStart(5, '0');
    }
    // Extract last 5 digits of bank account number
    return bankAccountNumber.slice(-5);
  }

  /**
   * Encrypt a PDF file with a password using QPDF CLI (modern syntax)
   */
  private static async encryptPDF(filePath: string, password: string): Promise<void> {
    try {
      console.log(`\n🔐 [ENCRYPT] Starting PDF encryption for: ${filePath}`);
      console.log(`🔐 [ENCRYPT] Password length: ${password.length} characters`);
      
      // Verify input file exists
      if (!fs.existsSync(filePath)) {
        throw new Error(`Input PDF file does not exist: ${filePath}`);
      }
      console.log(`🔐 [ENCRYPT] Input file exists, size: ${fs.statSync(filePath).size} bytes`);
      
      const tempPath = filePath + '.temp';
      // Use a completely different owner password to avoid any password conflicts
      const ownerPassword = 'WORKFLEX-ADMIN-' + Date.now() + '-' + Math.random().toString(36);
      
      // Modern QPDF syntax: qpdf --encrypt user-pass owner-pass key-length [options] -- input output
      // Call qpdf binary directly (distroless has no shell, so use execFile instead of exec)
      // NOTE: User password is required to OPEN the PDF, owner password for modifications
      // IMPORTANT: Use 256-bit AES explicitly (QPDF 11 refuses RC4 as weak crypto)
      // Set all permissions restrictive to force password prompt
      const args = [
        '--encrypt', password, ownerPassword, '256',
        '--use-aes=y',        // FORCE AES encryption (not RC4)
        '--accessibility=n',  // No accessibility without password
        '--extract=n',        // No content extraction  
        '--print=none',       // No printing without password
        '--modify=none',      // No modifications
        '--',
        filePath,
        tempPath
      ];
      
      console.log(`🔧 [ENCRYPT] User password: ${password} (${password.length} chars)`);
      console.log(`🔧 [ENCRYPT] Running QPDF: /usr/bin/qpdf ${args.map(a => a.includes('WORKFLEX-ADMIN') ? '<owner-pass>' : a === password ? '<user-pass>' : a).join(' ')}`);
      const result = await execFileAsync('/usr/bin/qpdf', args);
      
      if (result.stdout) console.log(`🔧 [ENCRYPT] QPDF stdout: ${result.stdout}`);
      if (result.stderr) console.log(`🔧 [ENCRYPT] QPDF stderr: ${result.stderr}`);
      
      // Verify temp file was created
      if (!fs.existsSync(tempPath)) {
        throw new Error(`QPDF did not create output file: ${tempPath}`);
      }
      console.log(`🔐 [ENCRYPT] Encrypted file created, size: ${fs.statSync(tempPath).size} bytes`);
      
      // Verify the encrypted PDF actually requires a password
      console.log(`🔍 [ENCRYPT] Verifying encryption by checking PDF info...`);
      try {
        // Try to get PDF info without password - this should fail if encrypted
        const verifyResult = await execFileAsync('/usr/bin/qpdf', [
          '--check',
          tempPath
        ]);
        
        // If we get here without error, check what it says
        if (verifyResult.stdout) console.log(`🔍 [ENCRYPT] PDF check output: ${verifyResult.stdout}`);
        if (verifyResult.stderr) console.log(`🔍 [ENCRYPT] PDF check stderr: ${verifyResult.stderr}`);
      } catch (verifyError: any) {
        // If qpdf --check fails, it might be because it's encrypted (good!)
        console.log(`🔍 [ENCRYPT] PDF check failed (might indicate encryption): ${verifyError.message}`);
        if (verifyError.stderr) console.log(`🔍 [ENCRYPT] Error details: ${verifyError.stderr}`);
      }
      
      // Replace original with encrypted version
      fs.unlinkSync(filePath);
      fs.renameSync(tempPath, filePath);
      
      // Double-check the final file
      console.log(`🔍 [ENCRYPT] Final file size: ${fs.statSync(filePath).size} bytes`);
      console.log(`✅ [ENCRYPT] PDF encrypted successfully: ${filePath}\n`);
    } catch (error: any) {
      console.error(`❌ [ENCRYPT] Error encrypting PDF ${filePath}:`, error.message);
      if (error.stdout) console.error(`❌ [ENCRYPT] Error stdout: ${error.stdout}`);
      if (error.stderr) console.error(`❌ [ENCRYPT] Error stderr: ${error.stderr}`);
      // Clean up temp file if it exists
      const tempPath = filePath + '.temp';
      if (fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath);
      }
      throw new Error(error.stderr || error.message);
    }
  }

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

    // Get company WITH EXPLICIT COLUMN SELECTION

    
    // Try method 1: Direct findOne with all columns
    const company = await companyRepo.createQueryBuilder('company')
      .select([
        'company.id',
        'company.name',
        'company.logo',
        'company.address',
        'company.email',
        'company.phone'
      ])
      .where('company.id = :id', { id: payrollRun.companyId })
      .getOne();
    
    if (!company) {
      throw new Error(`Company ${payrollRun.companyId} not found`);
    }
    
    // DEBUG: Log company object to verify logo field is loaded












    
    // DEBUG: Show all company fields


    Object.keys(company).forEach(key => {
      const value = (company as any)[key];

    });
    
    // DIAGNOSTIC: If no logo, check raw database query
    if (!company.logo) {


      
      // Query raw to check if column exists
      try {
        const rawResult = await companyRepo.query(
          'SELECT id, name, logo FROM company WHERE id = $1',
          [payrollRun.companyId]
        );

      } catch (err) {

      }
    }


    // Get all payroll items

    const payrollItems = await payrollItemRepo.find({
      where: { payrollRunId },
      order: { employeeName: 'ASC' },
    });


    
    if (payrollItems.length === 0) {
      throw new Error(`No PayrollItems found for payroll run ${payrollRunId}. Payroll run must be generated first before CEO approval.`);
    }

    const generatedPaths: string[] = [];
    const failedPayslips: { employeeId: number; employeeName: string; error: string }[] = [];

    // Create payslips directory if it doesn't exist
    const payslipsDir = path.join(__dirname, '../../uploads/payslips');
    if (!fs.existsSync(payslipsDir)) {

      try {
        fs.mkdirSync(payslipsDir, { recursive: true, mode: 0o777 });

      } catch (error) {
        console.error(`âœ— Failed to create directory:`, error);
        throw new Error(`Cannot create payslips directory: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }
    
    // Test write permissions
    const testFile = path.join(payslipsDir, '.write-test');
    try {
      fs.writeFileSync(testFile, 'test');
      fs.unlinkSync(testFile);

    } catch (error) {
      console.error(`âœ— Directory is not writable:`, error);
      throw new Error(`Payslips directory is not writable. Please check file permissions: ${payslipsDir}`);
    }

    // Generate PDF for each employee
    for (const item of payrollItems) {
      try {

        const pdfPath = await this.generatePayslipPDF(payrollRun, item, company, payslipsDir);
        generatedPaths.push(pdfPath);

        // Generate password for the PDF (last 5 digits of bank account)
        const pdfPassword = this.generatePayslipPassword(
          item.bankAccountNumber,
          item.employeeId
        );
        console.log(`🔐 Password for employee ${item.employeeId} (last 5 of bank account): ${pdfPassword}`);

        // Encrypt the PDF with the password
        const fullPdfPath = path.join(__dirname, '../../', pdfPath);
        await this.encryptPDF(fullPdfPath, pdfPassword);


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

        } else {

        }

        payslip.payrollRunId = payrollRunId;
        payslip.basicSalary = item.basicSalary;
        payslip.grossSalary = item.grossSalary;
        payslip.totalAllowances = item.totalAllowances;
        payslip.totalDeductions = item.totalDeductions;
        payslip.netSalary = item.netSalary;
        payslip.pdfPath = pdfPath;
        payslip.pdfPassword = pdfPassword; // Store the password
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

      } catch (error) {
        console.error(`âœ— Failed to generate payslip for employee ${item.employeeId} (${item.employeeName}):`, error);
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
    const fileName = `payslip-${item.employeeId}-${payrollRun.payrollMonth}-${payrollRun.payrollYear}.pdf`;
    const filePath = path.join(outputDir, fileName);
    const relativePath = `/uploads/payslips/${fileName}`;

    // Load company logo BEFORE creating PDF
    let logoBuffer: Buffer | null = null;
    if (company?.logo && company.logo.trim() !== '') {
      try {






        
        if (company.logo.startsWith('http://') || company.logo.startsWith('https://')) {


          
          try {

            const response = await axios.get(company.logo, { 
              responseType: 'arraybuffer',
              timeout: 10000,
              headers: {
                'User-Agent': 'Mozilla/5.0'
              }
            });
            


            
            logoBuffer = Buffer.from(response.data, 'binary');



            
            if (logoBuffer.length === 0) {
              console.warn('âš ï¸  WARNING: Logo buffer is empty (0 bytes)');
            }
          } catch (axiosErr: any) {
            console.error('âœ— Axios request FAILED');
            if (axiosErr.response) {
              console.error('  Response status:', axiosErr.response.status);
              console.error('  Response statusText:', axiosErr.response.statusText);
              console.error('  Response data (first 200 chars):', String(axiosErr.response.data).substring(0, 200));
            } else if (axiosErr.code) {
              console.error('  Error code:', axiosErr.code);
              console.error('  Error message:', axiosErr.message);
            } else {
              console.error('  Error:', axiosErr instanceof Error ? axiosErr.message : axiosErr);
            }
            throw axiosErr;
          }
        } else {

          // Try multiple path resolution strategies
          const possiblePaths = [
            company.logo,  // As-is
            path.join(__dirname, '..', '..', company.logo),  // Relative to src/
            path.join(process.cwd(), company.logo),  // Relative to cwd
            company.logo.startsWith('/') ? path.join(process.cwd(), company.logo.slice(1)) : null,  // Remove leading slash
          ].filter(p => p !== null) as string[];
          

          
          let logoFound = false;
          for (const logoPath of possiblePaths) {

            if (fs.existsSync(logoPath)) {
              logoBuffer = fs.readFileSync(logoPath);


              logoFound = true;
              break;
            }
          }
          
          if (!logoFound) {
            console.warn('âš ï¸  Logo file not found in any of the possible paths');
          }
        }

      } catch (err: any) {
        console.error('âœ— Error in logo loading catch block:');
        console.error('Error type:', err?.constructor?.name);
        if (err.response) {
          console.error('Response status:', err.response.status);
          console.error('Response statusText:', err.response.statusText);
          console.error('Response headers:', err.response.headers);
        } else if (err.code) {
          console.error('Error code:', err.code);
          console.error('Error message:', err.message);
        } else {
          console.error('Error:', err instanceof Error ? err.message : err);
          console.error('Error stack:', err instanceof Error ? err.stack : 'No stack');
        }

      }
    } else {



    }

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ 
        margin: 40,
        size: 'A4'
      });
      const stream = fs.createWriteStream(filePath);

      doc.pipe(stream);

      // ========== GOLD TOP BORDER (WorkFlex Brand) ==========
      doc.rect(0, 0, doc.page.width, 15).fill('#FFC20E');
      
      // Dark stripe for header contrast
      doc.rect(0, 15, doc.page.width, 20).fill('#1a1a1a');

      // ========== TWO-COLUMN HEADER LAYOUT ==========
      // Define header area with fixed positions
      const headerStartY = 50;
      const leftColX = 40;
      const rightColX = doc.page.width - 120;  // Right column for logo
      const leftColWidth = rightColX - leftColX - 20;  // Space between left and right columns
      const logoSize = 80;
      




      
      // Extract month and year for payslip header
      const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 
                          'July', 'August', 'September', 'October', 'November', 'December'];
      const monthYear = `${monthNames[payrollRun.payrollMonth - 1]} ${payrollRun.payrollYear}`;
      
      // LEFT COLUMN: PAYSLIP HEADER TEXT (Two rows)
      // Row 1: "Pay slip for [Month] [Year]"
      doc.fontSize(11).font('Helvetica-Bold').fillColor('black')
         .text(`Pay slip for ${monthYear}`, leftColX, headerStartY, { width: leftColWidth });
      
      // Row 2: "Employee Pay Summary"
      doc.fontSize(13).font('Helvetica-Bold').fillColor('black')
         .text('Employee Pay Summary', leftColX, headerStartY + 22, { width: leftColWidth });
      

      
      // RIGHT COLUMN: LOGO (Rendered on same row as header)
      if (logoBuffer) {
        try {



          
          // Render logo on right side, at the same vertical level as header
          doc.image(logoBuffer, rightColX, headerStartY, { width: logoSize, height: logoSize });

        } catch (logoErr: any) {
          console.error('âŒ CRITICAL: Failed to render logo with doc.image()');
          console.error('Error:', logoErr instanceof Error ? logoErr.message : logoErr);
          console.error('Stack:', logoErr instanceof Error ? logoErr.stack : '');
        }
      } else {
        // Show placeholder if no logo
        doc.fontSize(10).font('Helvetica-Bold').fillColor('#666666')
           .text('Company Logo', rightColX, headerStartY + 25, { width: logoSize, align: 'center' });
        doc.fontSize(8).font('Helvetica').fillColor('#999999')
           .text('[Not Uploaded]', rightColX, headerStartY + 40, { width: logoSize, align: 'center' });

      }
      

      
      // Move to next section (below the header area)
      doc.y = headerStartY + logoSize + 15;

      // ========== EMPLOYEE DETAILS GRID (2-Column) ==========
      const detailsStartY = doc.y;
      const startY = doc.y;
      const leftCol = 40;
      const rightCol = 300;
      
      // ========== EMPLOYEE DETAILS (3Ã—2 Grid Format) ==========
      const detailsY = detailsStartY;
      const detailsRowHeight = 14;
      const col1X = leftCol;
      const col2X = rightCol;
      
      // Row 1: Employee Name | Staff Number
      doc.fontSize(9).font('Helvetica-Bold').fillColor('black')
         .text('Employee Name:', col1X, detailsY)
         .text('Staff Number:', col2X, detailsY);
      
      doc.fontSize(9).font('Helvetica').fillColor('#1f2937')
         .text(item.employeeName || 'N/A', col1X + 95, detailsY)
         .text(item.employeeNumber || 'N/A', col2X + 90, detailsY);
      
      // Row 2: Designation | KRA PIN
      const row2Y = detailsY + detailsRowHeight;
      doc.fontSize(9).font('Helvetica-Bold').fillColor('black')
         .text('Designation:', col1X, row2Y)
         .text('Kra Pin:', col2X, row2Y);
      
      doc.fontSize(9).font('Helvetica').fillColor('#1f2937')
         .text(item.position || 'N/A', col1X + 95, row2Y)
         .text('N/A', col2X + 90, row2Y);
      
      // Row 3: Department | Pay Period
      const row3Y = row2Y + detailsRowHeight;
      const payPeriodStart = new Date(payrollRun.payrollYear, payrollRun.payrollMonth - 1, 1);
      const payPeriodEnd = new Date(payrollRun.payrollYear, payrollRun.payrollMonth, 0);
      const periodText = `${payPeriodStart.toLocaleDateString('en-KE')} - ${payPeriodEnd.toLocaleDateString('en-KE')}`;
      
      doc.fontSize(9).font('Helvetica-Bold').fillColor('black')
         .text('Department:', col1X, row3Y)
         .text('Pay Period:', col2X, row3Y);
      
      doc.fontSize(9).font('Helvetica').fillColor('#1f2937')
         .text(item.department || 'N/A', col1X + 95, row3Y)
         .text(periodText, col2X + 90, row3Y);

      doc.y = row3Y + detailsRowHeight + 8;
      doc.moveTo(leftCol, doc.y).lineTo(doc.page.width - 40, doc.y).stroke('#FFC20E');
      doc.moveDown(1.2);

      // ========== FINANCIAL CORE: 2-COLUMN SPLIT ==========
      const financeStartY = doc.y;
      const colWidth = 250;
      
      // LEFT COLUMN: EARNINGS
      doc.fontSize(9).font('Helvetica-Bold').fillColor('#FFC20E')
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
      doc.fontSize(9).font('Helvetica-Bold').fillColor('#FFC20E')
         .text('GROSS SALARY', leftCol + 5, earningsY)
         .font('Courier-Bold').text(item.grossSalary.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                    leftCol + 170, earningsY, { align: 'right', width: 70 });
      
      // RIGHT COLUMN: STATUTORY DEDUCTIONS
      doc.fontSize(9).font('Helvetica-Bold').fillColor('#FFC20E')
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
        
        // Example calculation (simplified for display)
        doc.fontSize(7).font('Helvetica').fillColor('#1a1a1a');
        taxBands.forEach((band, idx) => {
          if (idx < 3) { // Show first 3 bands as example
            doc.text(band.range, leftCol + 5, taxTableY, { width: 110 });
            doc.text('â€”', leftCol + 120, taxTableY, { width: 60 });
            doc.text(`${band.rate}%`, leftCol + 185, taxTableY, { width: 35 });
            doc.text('â€”', leftCol + 225, taxTableY, { width: 70 });
            taxTableY += 10;
          }
        });
        
        // Sub-total line
        doc.moveTo(leftCol, taxTableY).lineTo(doc.page.width - 40, taxTableY).stroke('#e5e7eb');
        taxTableY += 3;
        
        // PAYE Before Relief line
        doc.fontSize(8).font('Helvetica').fillColor('#1a1a1a')
           .text('  PAYE Before Relief', leftCol + 5, taxTableY);
        const payeBeforeRelief = (payeDeduction.employeeAmount ?? 0) + 2400;
        doc.font('Courier').text(payeBeforeRelief.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                 leftCol + 225, taxTableY, { align: 'right', width: 70 });
        taxTableY += 10;
        
        // Personal Relief line (indented)
        doc.fontSize(8).font('Helvetica').fillColor('#1a1a1a')
           .text('  Less: Personal Relief', leftCol + 5, taxTableY);
        doc.font('Courier').text('2,400.00', leftCol + 225, taxTableY, { align: 'right', width: 70 });
        taxTableY += 12;
        
        // PAYE Due (final, bolded)
        doc.moveTo(leftCol, taxTableY - 2).lineTo(doc.page.width - 40, taxTableY - 2).stroke('#1a1a1a');
        const payeAmount = payeDeduction.employeeAmount || 0;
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
         .font('Courier-Bold').text(item.totalDeductions.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                    doc.page.width - 200, doc.y, { align: 'right', width: 150 });
      
      doc.moveDown(1.2);
      
      // Net Pay - Large and Bold (WorkFlex gold theme) with double line emphasis
      doc.moveTo(leftCol, doc.y - 12).lineTo(doc.page.width - 40, doc.y - 12).stroke('#FFC20E');
      doc.moveTo(leftCol, doc.y - 9).lineTo(doc.page.width - 40, doc.y - 9).stroke('#FFC20E');
      doc.rect(leftCol, doc.y - 5, doc.page.width - 80, 35).fill('#FFFAE6');
      doc.fontSize(14).font('Helvetica-Bold').fillColor('#1a1a1a')
         .text('NET PAY', leftCol + 10, doc.y)
         .fontSize(18).font('Courier-Bold').fillColor('#FFC20E').text(`KES ${item.netSalary.toLocaleString('en-KE', { minimumFractionDigits: 2 })}`, 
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
         .text('âœ“ AUTHORIZED', doc.page.width - 200, stampAreaY + 5);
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
         .text(`${company.name} | Phone: ${company.phone || 'N/A'} | Email: ${company.email || 'N/A'}`, 
               leftCol, doc.y, { align: 'center', width: doc.page.width - 80 });
      doc.text(`${company.address || 'N/A'} | Website: ${company.website || 'www.workflex.co.ke'}`, 
               leftCol, doc.y, { align: 'center', width: doc.page.width - 80 });
      
      // Legal disclaimer
      doc.fontSize(6).font('Helvetica').fillColor('#9ca3af')
         .text('This is a computer-generated payslip. Document Reference: PAY-' + 
               `${payrollRun.id}-${item.employeeId}-${payrollRun.payrollMonth}${payrollRun.payrollYear}`, 
               leftCol, doc.y, { align: 'center', width: doc.page.width - 80 });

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
