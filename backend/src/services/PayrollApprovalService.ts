import { getRepository, getConnection } from 'typeorm';
import { PayrollRun, PayrollRunStatus } from '../entity/PayrollRun';
import { PayrollApproval, PayrollApprovalLevel, PayrollApprovalAction } from '../entity/PayrollApproval';
import { PayrollItem, PayrollItemStatus } from '../entity/PayrollItem';
import { User } from '../entity/User';
import { Payslip } from '../entity/Payslip';
import { Notification } from '../entity/Notification';
import { PayrollRunService } from './PayrollRunService';
import { PayslipGenerationService } from './PayslipGenerationService';
import { CSVExportService } from './CSVExportService';
import { sendPayslipNotificationEmail } from './emailService';

export interface ApprovalContext {
  ipAddress?: string;
  userAgent?: string;
}

export class PayrollApprovalService {
  /**
   * Submit payroll run for CEO approval (from HR)
   */
  static async submitForCEOApproval(
    payrollRunId: number,
    submitterId: number,
    context?: ApprovalContext
  ): Promise<PayrollRun> {
    const payrollRunRepo = getRepository(PayrollRun);
    const payrollApprovalRepo = getRepository(PayrollApproval);
    const userRepo = getRepository(User);

    const payrollRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
    if (!payrollRun) {
      throw new Error(`Payroll run ${payrollRunId} not found`);
    }

    // Can only submit from DRAFT or PENDING_HR_REVIEW
    if (
      payrollRun.status !== PayrollRunStatus.DRAFT &&
      payrollRun.status !== PayrollRunStatus.PENDING_HR_REVIEW
    ) {
      throw new Error(`Can only submit DRAFT or PENDING_HR_REVIEW payrolls for CEO approval`);
    }

    // Verify submitter belongs to company
    const submitter = await userRepo.findOne({
      where: { id: submitterId, companyId: payrollRun.companyId },
    });

    if (!submitter) {
      throw new Error(`Submitter ${submitterId} not found in company`);
    }
    const allowedSubmitters = ['hr_manager', 'payroll_officer', 'ceo', 'managing_director'];
    if (!allowedSubmitters.includes(submitter.role)) {
      throw new Error(`Submitter role ${submitter.role} is not authorized to submit payroll`);
    }

    // Create approval record
    const approval = new PayrollApproval();
    approval.payrollRunId = payrollRunId;
    approval.approverId = submitterId;
    approval.approverName = submitter.name || 'Unknown';
    approval.approverRole = submitter.role;
    approval.approvalLevel = PayrollApprovalLevel.HR_REVIEW;
    approval.action = PayrollApprovalAction.SUBMITTED;
    approval.comments = 'Submitted for CEO approval';
    approval.ipAddress = context?.ipAddress;
    approval.userAgent = context?.userAgent;

    await payrollApprovalRepo.save(approval);

    // Update payroll run status
    payrollRun.status = PayrollRunStatus.PENDING_CEO_APPROVAL;
    return await payrollRunRepo.save(payrollRun);
  }

  /**
   * CEO approves payroll run
   */
  static async approveByCEO(
    payrollRunId: number,
    ceoId: number,
    comments?: string,
    context?: ApprovalContext
  ): Promise<PayrollRun> {
    try {
      const payrollRunRepo = getRepository(PayrollRun);
      const payrollApprovalRepo = getRepository(PayrollApproval);
      const userRepo = getRepository(User);

      console.log(`🔍 Fetching payroll run ${payrollRunId}...`);
      const payrollRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
      if (!payrollRun) {
        throw new Error(`Payroll run ${payrollRunId} not found`);
      }

      console.log(`📋 Current payroll run status: ${payrollRun.status}`);
      if (payrollRun.status !== PayrollRunStatus.PENDING_CEO_APPROVAL) {
        throw new Error(`Payroll run must be in PENDING_CEO_APPROVAL status, current status: ${payrollRun.status}`);
      }

      // Verify CEO belongs to company and has appropriate role
      console.log(`🔍 Verifying CEO ${ceoId} in company ${payrollRun.companyId}...`);
      const ceo = await userRepo.findOne({
        where: { id: ceoId, companyId: payrollRun.companyId },
      });

      if (!ceo) {
        throw new Error(`CEO ${ceoId} not found in company`);
      }

      // Check if user has CEO or Managing Director role
      const allowedRoles = ['ceo', 'managing_director'];
      if (!allowedRoles.includes(ceo.role)) {
        throw new Error(`User must be CEO or Managing Director to approve at this level. User role: ${ceo.role}`);
      }

      // Create approval record
      const approval = new PayrollApproval();
      approval.payrollRunId = payrollRunId;
      approval.approverId = ceoId;
      approval.approverName = ceo.name || 'Unknown';
      approval.approverRole = ceo.role;
      approval.approvalLevel =
        ceo.role === 'managing_director'
          ? PayrollApprovalLevel.MANAGING_DIRECTOR
          : PayrollApprovalLevel.CEO;
      approval.action = PayrollApprovalAction.APPROVED;
      approval.comments = comments;
      approval.ipAddress = context?.ipAddress;
      approval.userAgent = context?.userAgent;

      console.log(`📝 Creating approval record...`);
      await payrollApprovalRepo.save(approval);

      // Update payroll run
      payrollRun.status = PayrollRunStatus.PENDING_FINANCE_APPROVAL;
      payrollRun.approvedByCEOId = ceoId;
      payrollRun.approvedByCEOAt = new Date();

      console.log(`💾 Saving payroll run status as PENDING_FINANCE_APPROVAL...`);
      const savedRun = await payrollRunRepo.save(payrollRun);

      // Generate PDF payslips for all employees after CEO approval

      try {
        console.log(`📄 Generating payslips for run ${payrollRunId}...`);
        await PayslipGenerationService.generatePayslipsForRun(payrollRunId);

        // After successful payslip generation, send email and in-app notifications to all employees
        console.log(`✅ Payslips generated successfully for run ${payrollRunId}, sending notifications...`);
        
        const payslipRepo = getRepository(Payslip);
        const notificationRepo = getRepository(Notification);
        
        // Get all payslips for this run with employee details
        const payslips = await payslipRepo.find({
          where: { payrollRunId },
          relations: ['employee']
        });
        
        console.log(`📧 Sending ${payslips.length} payslip notifications...`);
        
        const payPeriod = `${new Date(payrollRun.payPeriodStart).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })} - ${new Date(payrollRun.payPeriodEnd).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`;
        
        // Determine correct frontend URL based on environment
        const frontendUrl = process.env.NODE_ENV === 'production' 
          ? 'https://workflexfrontend-production.up.railway.app'
          : 'https://workflexfrontend-development.up.railway.app';
        
        // Send email and create notification for each employee
        for (const payslip of payslips) {
          try {
            // Send email notification with PDF password
            const netSalary = new Intl.NumberFormat('en-KE', { 
              style: 'currency', 
              currency: 'KES' 
            }).format(Number(payslip.netSalary));
            
            await sendPayslipNotificationEmail(
              payslip.employee.name,
              payslip.employee.email,
              payPeriod,
              netSalary,
              payslip.pdfPassword || 'N/A', // Include the PDF password
              frontendUrl
            );
            
            console.log(`  Payslip email sent to ${payslip.employee.email}`);
          } catch (emailError) {
            console.error(`  ❌ Failed to send email to ${payslip.employee.email}:`, emailError);
            // Continue with other notifications even if one fails
          }
          
          try {
            // Create in-app notification with deep link for Android app
            const notification = notificationRepo.create({
              userId: payslip.employee.id,
              title: 'Payslip Available',
              message: `Your payslip for ${payPeriod} is now available. Net Pay: ${new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES' }).format(Number(payslip.netSalary))}. Tap to view.`,
              type: 'success',
              isRead: false,
              relatedId: payslip.id,
              relatedType: 'payslip'
            });
            
            await notificationRepo.save(notification);
            console.log(`  ✅ In-app notification created for ${payslip.employee.name}`);
          } catch (notifError) {
            console.error(`  ❌ Failed to create notification for ${payslip.employee.name}:`, notifError);
            // Continue with other notifications even if one fails
          }
        }
        
        console.log(`✅ All payslip notifications sent successfully!`);

      } catch (error) {
        console.error(`❌ Failed to generate payslips for run ${payrollRunId}:`, error);
        if (error instanceof Error) {
          console.error(`  Error message: ${error.message}`);
          console.error(`  Stack trace: ${error.stack}`);
        }
        // Throw the error so CEO knows payslip generation failed
        throw new Error(`CEO approval completed but payslip generation failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }

      console.log(`✅ CEO approval completed successfully for run ${payrollRunId}`);
      return savedRun;
    } catch (error) {
      console.error(`❌ Error in approveByCEO:`, {
        payrollRunId,
        ceoId,
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined
      });
      throw error;
    }
  }

  /**
   * Submit payroll for finance approval (after CEO approval)
   */
  static async submitForFinanceApproval(
    payrollRunId: number,
    ceoId: number,
    context?: ApprovalContext
  ): Promise<PayrollRun> {
    const payrollRunRepo = getRepository(PayrollRun);
    const userRepo = getRepository(User);

    const payrollRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
    if (!payrollRun) {
      throw new Error(`Payroll run ${payrollRunId} not found`);
    }

    // Check if CEO has approved
    if (payrollRun.status !== PayrollRunStatus.PENDING_FINANCE_APPROVAL) {
      throw new Error(`Payroll run must be in PENDING_FINANCE_APPROVAL status`);
    }

    // This is essentially a no-op as the status is already set by CEO approval
    // But we keep this method for workflow clarity
    return payrollRun;
  }

  /**
   * Finance Manager/CFO approves payroll run
   */
  static async approveByFinance(
    payrollRunId: number,
    financeManagerId: number,
    comments?: string,
    context?: ApprovalContext
  ): Promise<PayrollRun> {
    const payrollRunRepo = getRepository(PayrollRun);
    const payrollApprovalRepo = getRepository(PayrollApproval);
    const userRepo = getRepository(User);

    try {
      const payrollRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
      if (!payrollRun) {
        throw new Error(`Payroll run ${payrollRunId} not found`);
      }

      if (payrollRun.status !== PayrollRunStatus.PENDING_FINANCE_APPROVAL) {
        throw new Error(`Payroll run must be in PENDING_FINANCE_APPROVAL status, current status: ${payrollRun.status}`);
      }

      // Verify Finance Manager belongs to company and has appropriate role
      const financeManager = await userRepo.findOne({
        where: { id: financeManagerId, companyId: payrollRun.companyId },
      });

      if (!financeManager) {
        throw new Error(`Finance Manager ${financeManagerId} not found in company`);
      }

      // Check if user has Finance Manager or CFO role
      const allowedRoles = ['finance_manager', 'cfo'];
      if (!allowedRoles.includes(financeManager.role)) {
        throw new Error(`User must be Finance Manager, CFO, Accountant, or Payroll Officer to approve at this level. User role: ${financeManager.role}`);
      }

      // Create approval record
      const approval = new PayrollApproval();
      approval.payrollRunId = payrollRunId;
      approval.approverId = financeManagerId;
      approval.approverName = financeManager.name || 'Unknown';
      approval.approverRole = financeManager.role;
      approval.approvalLevel =
        financeManager.role === 'cfo'
          ? PayrollApprovalLevel.CFO
          : PayrollApprovalLevel.FINANCE_MANAGER;
      approval.action = PayrollApprovalAction.APPROVED;
      approval.comments = comments;
      approval.ipAddress = context?.ipAddress;
      approval.userAgent = context?.userAgent;

      console.log(`📝 Creating approval record for payroll run ${payrollRunId}...`);
      await payrollApprovalRepo.save(approval);

      // Update payroll run
      payrollRun.status = PayrollRunStatus.APPROVED;
      payrollRun.approvedByFinanceId = financeManagerId;
      payrollRun.approvedByFinanceAt = new Date();

      // Save the payroll run FIRST to ensure status is updated in DB
      console.log(`💾 Saving payroll run status as APPROVED...`);
      await payrollRunRepo.save(payrollRun);

      // Then lock the payroll run (which checks if status is APPROVED in DB)
      try {
        console.log(`🔒 Locking payroll run...`);
        await PayrollRunService.lockPayrollRun(payrollRunId);
      } catch (lockError) {
        console.error(`⚠️ Warning: Failed to lock payroll run ${payrollRunId}:`, lockError);
        // Don't throw - locking failure shouldn't block approval
      }

      // Generate CSV file for bank payment processing after Finance approval
      try {
        console.log(`📊 Generating CSV for bank payment processing...`);
        await CSVExportService.generateBankPaymentProcessingCSV(payrollRunId);
        console.log(`✅ CSV generated successfully`);
      } catch (csvError) {
        console.error(`⚠️ Warning: Failed to generate CSV for run ${payrollRunId}:`, csvError);
        // Don't throw - CSV failure shouldn't block approval
      }

      // Reload payroll run to get the updated csvFilePath
      console.log(`🔄 Reloading payroll run...`);
      const updatedRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
      if (!updatedRun) {
        throw new Error(`Failed to reload payroll run ${payrollRunId}`);
      }

      console.log(`✅ Finance approval completed successfully for run ${payrollRunId}`);
      return updatedRun;
    } catch (error) {
      console.error(`❌ Error in approveByFinance:`, {
        payrollRunId,
        financeManagerId,
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined
      });
      throw error;
    }
  }

  /**
   * Reject payroll run (can be done at any approval level)
   */
  static async rejectPayroll(
    payrollRunId: number,
    approverId: number,
    reason: string,
    context?: ApprovalContext
  ): Promise<PayrollRun> {
    const payrollRunRepo = getRepository(PayrollRun);
    const payrollApprovalRepo = getRepository(PayrollApproval);
    const userRepo = getRepository(User);

    const payrollRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
    if (!payrollRun) {
      throw new Error(`Payroll run ${payrollRunId} not found`);
    }

    // Can only reject if in a pending state
    const rejectableStates = [
      PayrollRunStatus.PENDING_HR_REVIEW,
      PayrollRunStatus.PENDING_CEO_APPROVAL,
      PayrollRunStatus.PENDING_FINANCE_APPROVAL,
    ];

    if (!rejectableStates.includes(payrollRun.status)) {
      throw new Error(`Cannot reject payroll run in ${payrollRun.status} status`);
    }

    // Verify approver belongs to company
    const approver = await userRepo.findOne({
      where: { id: approverId, companyId: payrollRun.companyId },
    });

    if (!approver) {
      throw new Error(`Approver ${approverId} not found in company`);
    }
    if (payrollRun.status === PayrollRunStatus.PENDING_CEO_APPROVAL &&
        !['ceo', 'managing_director'].includes(approver.role)) {
      throw new Error(`Only CEO or Managing Director may reject at the executive approval level`);
    }
    if (payrollRun.status === PayrollRunStatus.PENDING_FINANCE_APPROVAL &&
        !['finance_manager', 'cfo'].includes(approver.role)) {
      throw new Error(`Only CFO or Finance Manager may reject at the finance approval level`);
    }

    // Determine approval level based on current status and user role
    let approvalLevel: PayrollApprovalLevel;
    if (payrollRun.status === PayrollRunStatus.PENDING_CEO_APPROVAL) {
      approvalLevel =
        approver.role === 'managing_director'
          ? PayrollApprovalLevel.MANAGING_DIRECTOR
          : PayrollApprovalLevel.CEO;
    } else if (payrollRun.status === PayrollRunStatus.PENDING_FINANCE_APPROVAL) {
      approvalLevel =
        approver.role === 'cfo'
          ? PayrollApprovalLevel.CFO
          : PayrollApprovalLevel.FINANCE_MANAGER;
    } else {
      approvalLevel = PayrollApprovalLevel.HR_REVIEW;
    }

    // Create approval record
    const approval = new PayrollApproval();
    approval.payrollRunId = payrollRunId;
    approval.approverId = approverId;
    approval.approverName = approver.name || 'Unknown';
    approval.approverRole = approver.role;
    approval.approvalLevel = approvalLevel;
    approval.action = PayrollApprovalAction.REJECTED;
    approval.comments = `Rejected by ${approver.name || 'Unknown'}`;
    approval.rejectionReason = reason;
    approval.ipAddress = context?.ipAddress;
    approval.userAgent = context?.userAgent;

    await payrollApprovalRepo.save(approval);

    // Update payroll run - send back to DRAFT
    payrollRun.status = PayrollRunStatus.REJECTED;
    payrollRun.rejectionReason = reason;

    return await payrollRunRepo.save(payrollRun);
  }

  /**
   * Send payroll back to previous step for corrections
   */
  static async sendBackForCorrection(
    payrollRunId: number,
    approverId: number,
    reason: string,
    context?: ApprovalContext
  ): Promise<PayrollRun> {
    const payrollRunRepo = getRepository(PayrollRun);
    const payrollApprovalRepo = getRepository(PayrollApproval);
    const userRepo = getRepository(User);

    const payrollRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
    if (!payrollRun) {
      throw new Error(`Payroll run ${payrollRunId} not found`);
    }

    // Verify approver belongs to company
    const approver = await userRepo.findOne({
      where: { id: approverId, companyId: payrollRun.companyId },
    });

    if (!approver) {
      throw new Error(`Approver ${approverId} not found in company`);
    }
    if (payrollRun.status === PayrollRunStatus.PENDING_CEO_APPROVAL &&
        !['ceo', 'managing_director'].includes(approver.role)) {
      throw new Error(`Only CEO or Managing Director may send back at the executive approval level`);
    }
    if (payrollRun.status === PayrollRunStatus.PENDING_FINANCE_APPROVAL &&
        !['finance_manager', 'cfo'].includes(approver.role)) {
      throw new Error(`Only CFO or Finance Manager may send back at the finance approval level`);
    }

    // Determine approval level
    let approvalLevel: PayrollApprovalLevel;
    if (payrollRun.status === PayrollRunStatus.PENDING_CEO_APPROVAL) {
      approvalLevel =
        approver.role === 'managing_director'
          ? PayrollApprovalLevel.MANAGING_DIRECTOR
          : PayrollApprovalLevel.CEO;
    } else if (payrollRun.status === PayrollRunStatus.PENDING_FINANCE_APPROVAL) {
      approvalLevel =
        approver.role === 'cfo'
          ? PayrollApprovalLevel.CFO
          : PayrollApprovalLevel.FINANCE_MANAGER;
    } else {
      throw new Error(`Cannot send back from ${payrollRun.status} status`);
    }

    // Create approval record
    const approval = new PayrollApproval();
    approval.payrollRunId = payrollRunId;
    approval.approverId = approverId;
    approval.approverName = approver.name || 'Unknown';
    approval.approverRole = approver.role;
    approval.approvalLevel = approvalLevel;
    approval.action = PayrollApprovalAction.SENT_BACK;
    approval.comments = `Sent back for corrections: ${reason}`;
    approval.rejectionReason = reason;
    approval.ipAddress = context?.ipAddress;
    approval.userAgent = context?.userAgent;

    await payrollApprovalRepo.save(approval);

    // Send back to DRAFT for corrections
    payrollRun.status = PayrollRunStatus.DRAFT;
    payrollRun.notes = `Sent back for corrections: ${reason}`;

    return await payrollRunRepo.save(payrollRun);
  }

  /**
   * Get approval history for a payroll run
   */
  static async getApprovalHistory(payrollRunId: number): Promise<PayrollApproval[]> {
    const payrollApprovalRepo = getRepository(PayrollApproval);

    return await payrollApprovalRepo.find({
      where: { payrollRunId },
      order: { createdAt: 'ASC' },
    });
  }

  /**
   * Mark payroll as processing payment
   */
  static async markAsProcessingPayment(
    payrollRunId: number,
    userId: number,
    csvFilePath?: string
  ): Promise<PayrollRun> {
    return getConnection().transaction(async manager => {
      const payrollRunRepo = manager.getRepository(PayrollRun);
      const userRepo = manager.getRepository(User);
      const payrollRun = await payrollRunRepo.findOne({
        where: { id: payrollRunId },
        lock: { mode: 'pessimistic_write' }
      });
      if (!payrollRun) throw new Error(`Payroll run ${payrollRunId} not found`);
      if (payrollRun.status !== PayrollRunStatus.APPROVED) {
        throw new Error(`Can only process payment for APPROVED payroll runs`);
      }
      const processor = await userRepo.findOne({ where: { id: userId, companyId: payrollRun.companyId } });
      if (!processor || processor.role !== 'finance_manager') {
        throw new Error(`User is not authorized to process payroll payment`);
      }
      payrollRun.status = PayrollRunStatus.PROCESSING_PAYMENT;
      if (csvFilePath) payrollRun.csvFilePath = csvFilePath;
      return await payrollRunRepo.save(payrollRun);
    });
  }

  /**
   * Mark payroll as paid
   */
  static async markAsPaid(
    payrollRunId: number,
    userId: number,
    bankPaymentReference: string,
    context?: ApprovalContext
  ): Promise<PayrollRun> {
    return getConnection().transaction(async manager => {
      const payrollRunRepo = manager.getRepository(PayrollRun);
      const payrollItemRepo = manager.getRepository(PayrollItem);
      const userRepo = manager.getRepository(User);
      const payrollRun = await payrollRunRepo.findOne({
        where: { id: payrollRunId },
        lock: { mode: 'pessimistic_write' }
      });
      if (!payrollRun) throw new Error(`Payroll run ${payrollRunId} not found`);
      const processor = await userRepo.findOne({ where: { id: userId, companyId: payrollRun.companyId } });
      if (!processor || processor.role !== 'finance_manager') {
        throw new Error(`User is not authorized to mark payroll as paid`);
      }
      const validStates = [PayrollRunStatus.APPROVED, PayrollRunStatus.PROCESSING_PAYMENT];
      if (!validStates.includes(payrollRun.status)) {
        throw new Error(`Can only mark APPROVED or PROCESSING_PAYMENT payroll runs as paid`);
      }
      payrollRun.status = PayrollRunStatus.PAID;
      payrollRun.bankPaymentReference = bankPaymentReference;
      payrollRun.paidAt = new Date();
      await payrollItemRepo.update({ payrollRunId }, { status: PayrollItemStatus.PAID });
      return await payrollRunRepo.save(payrollRun);
    });
  }
}
