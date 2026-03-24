import { Request, Response } from 'express';
import { getRepository, Between } from 'typeorm';
import { PayrollRun } from '../../../entity/PayrollRun';
import { PayrollDeductionConfig } from '../../../entity/PayrollDeductionConfig';
import { Payslip } from '../../../entity/Payslip';
import { PayrollSetting } from '../../../entity/PayrollSetting';
import { User } from '../../../entity/User';

// Extend Express Request type to include user
interface AuthRequest extends Request {
  user?: { companyId: number };
}

export async function getFinanceOverview(req: AuthRequest, res: Response) {
  let companyId: number | undefined;
  if (req.user?.companyId) {
    companyId = req.user.companyId;
  } else if (req.query.companyId) {
    companyId = parseInt(req.query.companyId as string, 10);
  }
  if (!companyId || isNaN(companyId)) {
    return res.status(400).json({ error: "No companyId found in user context or query" });
  }

  // Get current month range
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

  // Payroll cost breakdown (total payroll, by department, by month)
  const payrollRuns = await getRepository(PayrollRun).find({ where: { companyId } });
  const totalPayroll = payrollRuns.reduce((sum, run) => sum + (Number(run.totalNet) || 0), 0);

  // Statutory/tax compliance (PAYE, NSSF, NHIF, SHIF, housing levy)
  const payslips = await getRepository(Payslip).find({ where: { companyId, createdAt: Between(startOfMonth, endOfMonth) } });
  let payeTotal = 0, nssfTotal = 0, nhifTotal = 0, shifTotal = 0, housingLevyTotal = 0, otherDeductionsTotal = 0;
  payslips.forEach(p => {
    if (Array.isArray(p.deductions)) {
      for (const d of p.deductions) {
        switch (d.type) {
          case 'PAYE':
            payeTotal += Number(d.amount) || 0;
            break;
          case 'NSSF':
            nssfTotal += Number(d.amount) || 0;
            break;
          case 'NHIF':
            nhifTotal += Number(d.amount) || 0;
            break;
          case 'SHIF':
            shifTotal += Number(d.amount) || 0;
            break;
          case 'HOUSING_LEVY':
            housingLevyTotal += Number(d.amount) || 0;
            break;
          default:
            otherDeductionsTotal += Number(d.amount) || 0;
        }
      }
    }
  });


  // Budget vs. actual
  // Set monthlyBudget to a static value (e.g., 45000) until a field is added
  const monthlyBudget = 45000;

  // Employees by salary range
  // Fetch all users for this company
  const employees = await getRepository(User).find({ where: { companyId } });
  const salaryRanges = {
    '0-50000': 0,
    '50001-100000': 0,
    '100001-250000': 0,
    '250001+': 0,
  };
  employees.forEach(emp => {
    const salary = Number(emp.grossSalary) || 0;
    if (salary <= 50000) salaryRanges['0-50000']++;
    else if (salary <= 100000) salaryRanges['50001-100000']++;
    else if (salary <= 250000) salaryRanges['100001-250000']++;
    else salaryRanges['250001+']++;
  });

  // Deductions/benefits summary
  const deductionConfigs = await getRepository(PayrollDeductionConfig).find({ where: { companyId } });

  // Audit trail (payroll approvals, changes)
  // For now, just show available approval fields
  const auditTrail = payrollRuns.map(run => ({
    id: run.id,
    status: run.status,
    approvedByCEOId: run.approvedByCEOId,
    approvedByFinanceId: run.approvedByFinanceId,
    approvedByCEOAt: run.approvedByCEOAt,
    approvedByFinanceAt: run.approvedByFinanceAt,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
  }));

  res.json({
    totalPayroll,
    payrollRuns,
    payeTotal,
    nssfTotal,
    nhifTotal,
    shifTotal,
    housingLevyTotal,
    otherDeductionsTotal,
    monthlyBudget,
    deductionConfigs,
    auditTrail,
    employeesBySalaryRange: salaryRanges,
    employeeCount: employees.length,
  });
}
