type PayslipEntityLike = {
  id?: number;
  employeeId?: number;
  companyId?: number;
  payrollRunId?: number;
  payPeriodStart?: Date | string;
  payPeriodEnd?: Date | string;
  basicSalary?: number;
  grossSalary?: number;
  allowances?: unknown;
  totalAllowances?: number;
  deductions?: unknown;
  totalDeductions?: number;
  netSalary?: number;
  employerContributions?: number;
  status?: string;
  notes?: string;
  processedById?: number;
  createdAt?: Date | string;
  employee?: {
    id?: number;
    name?: string;
    employeeNumber?: string;
  };
};

export function serializePayslip(payslip: PayslipEntityLike): Record<string, unknown> {
  const serialized: Record<string, unknown> = {
    id: payslip.id,
    employeeId: payslip.employeeId,
    companyId: payslip.companyId,
    payPeriodStart: payslip.payPeriodStart,
    payPeriodEnd: payslip.payPeriodEnd,
    basicSalary: payslip.basicSalary,
    grossSalary: payslip.grossSalary,
    allowances: payslip.allowances,
    totalAllowances: payslip.totalAllowances,
    deductions: payslip.deductions,
    totalDeductions: payslip.totalDeductions,
    netSalary: payslip.netSalary,
    employerContributions: payslip.employerContributions,
    status: payslip.status,
    notes: payslip.notes,
    processedById: payslip.processedById,
    createdAt: payslip.createdAt,
  };

  if (payslip.employee) {
    serialized.employee = {
      id: payslip.employee.id,
      name: payslip.employee.name,
      employeeNumber: payslip.employee.employeeNumber,
    };
  }

  return serialized;
}

export function serializePayslips(payslips: PayslipEntityLike[]): Record<string, unknown>[] {
  return payslips.map(serializePayslip);
}
