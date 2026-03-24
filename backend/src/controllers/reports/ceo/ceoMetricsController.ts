import { Request, Response } from 'express';
import { getRepository, In, MoreThanOrEqual, Between, LessThan } from 'typeorm';
import { User } from '../../../entity/User';
import { PayrollRun } from '../../../entity/PayrollRun';
import { LeaveRequest } from '../../../entity/LeaveRequest';
import { Company } from '../../../entity/Company';

interface AuthRequest extends Request {
  user?: { companyId: number; id: number };
}

// 1. WORKFORCE ANALYTICS
export async function getWorkforceAnalytics(req: AuthRequest, res: Response) {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ error: 'Company ID required' });
    }

    const userRepo = getRepository(User);
    
    // Total headcount
    const totalHeadcount = await userRepo.count({
      where: { companyId, isActive: true }
    });

    // Breakdown by contract type
    const employees = await userRepo.find({
      where: { companyId, isActive: true },
      select: ['id', 'department']
    });

    // Headcount by department
    const departmentBreakdown: Record<string, number> = {};
    employees.forEach(emp => {
      const dept = emp.department?.name || 'Unassigned';
      departmentBreakdown[dept] = (departmentBreakdown[dept] || 0) + 1;
    });

    // Turnover rate (last 3 months)
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
    
    const deactivatedCount = await userRepo.count({
      where: {
        companyId,
        isActive: false,
        updatedAt: MoreThanOrEqual(threeMonthsAgo)
      }
    });

    const turnoverRate = totalHeadcount > 0 ? (deactivatedCount / totalHeadcount * 100) : 0;

    res.json({
      totalHeadcount,
      departmentBreakdown,
      turnoverRate: parseFloat(turnoverRate.toFixed(2)),
      activeEmployees: totalHeadcount,
      inactiveEmployees: await userRepo.count({
        where: { companyId, isActive: false }
      })
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
}

// 2. PAYROLL & FINANCIAL OVERVIEW
export async function getPayrollOverview(req: AuthRequest, res: Response) {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ error: 'Company ID required' });
    }

    const payrollRepo = getRepository(PayrollRun);
    const companyRepo = getRepository(Company);
    const now = new Date();
    
    // Get company budget
    const company = await companyRepo.findOne({ where: { id: companyId } });
    const budgetedAmount = parseFloat(company?.monthlyPayrollBudget?.toString() || '500000');
    
    // Current month's payroll
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();
    
    const currentPayroll = await payrollRepo.findOne({
      where: {
        companyId,
        payrollMonth: currentMonth,
        payrollYear: currentYear
      }
    });

    const currentTotalCost = currentPayroll ? parseFloat(currentPayroll.totalGross.toString()) : 0;

    // Last month's payroll for variance
    const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1;
    const lastYear = currentMonth === 1 ? currentYear - 1 : currentYear;
    
    const lastPayroll = await payrollRepo.findOne({
      where: {
        companyId,
        payrollMonth: lastMonth,
        payrollYear: lastYear
      }
    });

    const lastTotalCost = lastPayroll ? parseFloat(lastPayroll.totalGross.toString()) : 0;
    const variance = lastTotalCost > 0 ? ((currentTotalCost - lastTotalCost) / lastTotalCost * 100) : 0;

    // Budget comparison (using company's configured budget)
    const budgetVariance = ((currentTotalCost - budgetedAmount) / budgetedAmount * 100);

    res.json({
      currentMonthCost: currentTotalCost,
      lastMonthCost: lastTotalCost,
      monthOverMonthVariance: parseFloat(variance.toFixed(2)),
      budgetedAmount,
      budgetVariance: parseFloat(budgetVariance.toFixed(2)),
      statutory: {
        kraCompliant: true, // TODO: Fetch from actual tracking
        shifrCompliant: true,
        nssfCompliant: true,
        lastReminedDate: new Date().toISOString()
      }
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
}

// 3. EXECUTIVE APPROVAL QUEUE
export async function getApprovalQueue(req: AuthRequest, res: Response) {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ error: 'Company ID required' });
    }

    const payrollRepo = getRepository(PayrollRun);
    const leaveRepo = getRepository(LeaveRequest);

    // Pending payroll approvals
    const pendingPayrolls = await payrollRepo.find({
      where: {
        companyId,
        status: In(['PENDING_CEO_APPROVAL', 'PENDING_FINANCE_APPROVAL'])
      },
      relations: ['generatedBy'],
      take: 10
    });

    // Pending senior management leaves (filter through employee's company)
    const pendingLeaves = await leaveRepo
      .createQueryBuilder('leave')
      .innerJoinAndSelect('leave.employee', 'employee')
      .where('employee.companyId = :companyId', { companyId })
      .andWhere('leave.status = :status', { status: 'Pending' })
      .take(10)
      .getMany();

    const queue = {
      payrollApprovals: pendingPayrolls.map(p => ({
        id: p.id,
        type: 'PAYROLL',
        period: `${p.payrollMonth}/${p.payrollYear}`,
        amount: p.totalGross,
        submittedBy: p.generatedBy?.name,
        status: p.status,
        createdAt: p.createdAt
      })),
      leaveApprovals: pendingLeaves.map(l => ({
        id: l.id,
        type: 'LEAVE',
        employee: l.employee?.name,
        fromDate: l.start_date,
        toDate: l.end_date,
        reason: l.reason,
        status: l.status,
        createdAt: l.createdAt
      })),
      pendingCount: pendingPayrolls.length + pendingLeaves.length
    };

    res.json(queue);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
}

// 4. EMPLOYEE NET PROMOTER SCORE (eNPS)
export async function getEmployeeEngagement(req: AuthRequest, res: Response) {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ error: 'Company ID required' });
    }

    // TODO: Integrate with actual survey/feedback system
    // For now, return placeholder
    res.json({
      enps: 45, // Ranges from -100 to 100
      promoters: 65, // % likely to recommend
      passives: 25,
      detractors: 10,
      lastSurveyDate: new Date().toISOString(),
      respondents: 120,
      trend: 'up' // up, down, stable
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
}

// 5. CRITICAL ALERTS
export async function getCriticalAlerts(req: AuthRequest, res: Response) {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ error: 'Company ID required' });
    }

    const alerts = {
      security: [] as any[],
      legal: [] as any[],
      compliance: [] as any[]
    };

    // TODO: Implement actual security/legal/compliance tracking
    // Example alert structure:
    // {
    //   id: string,
    //   severity: 'critical' | 'warning' | 'info',
    //   title: string,
    //   description: string,
    //   action: string,
    //   createdAt: Date
    // }

    res.json({
      alerts,
      totalAlerts: 0,
      unreadAlerts: 0
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
}
