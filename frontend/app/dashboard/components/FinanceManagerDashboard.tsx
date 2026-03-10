"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { User } from "@/lib/types";
import Link from "next/link";
import DashboardMetricCard from "./DashboardMetricCard";

interface FinancialSummary {
  totalPayroll: number;
  totalDeductions: number;
  totalAllowances: number;
  monthlyBudget: number;
  payeTotal: number;
  nssfEmployeeTotal: number;
  nhifTotal: number;
  otherDeductionsTotal: number;
}

export default function FinanceManagerDashboard() {
  const [payrollRuns, setPayrollRuns] = useState<any[]>([]);
  const [employees, setEmployees] = useState<User[]>([]);
  const [payslips, setPayslips] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<User | null>(null);
  const [companyId, setCompanyId] = useState<number | null>(null);
  const [summary, setSummary] = useState<FinancialSummary>({
    totalPayroll: 0,
    totalDeductions: 0,
    totalAllowances: 0,
    monthlyBudget: 0,
    payeTotal: 0,
    nssfEmployeeTotal: 0,
    nhifTotal: 0,
    otherDeductionsTotal: 0,
  });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [payrollData, employeesData, profile] = await Promise.all([
        apiClient.getPayrollRuns().catch(() => []),
        apiClient.getEmployees().catch(() => []),
        apiClient.getProfile().catch(() => null),
      ]);

      const payrollArray = Array.isArray(payrollData) ? payrollData : [];
      const employeesArray = Array.isArray(employeesData) ? employeesData : [];

      setPayrollRuns(payrollArray);
      setEmployees(employeesArray);
      setMe(profile as any);

      // Get company ID for fetching payslips
      try {
        const company = await apiClient.getCompany();
        setCompanyId(company.id);

        // Fetch payslips for current month
        const now = new Date();
        const startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        const endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        
        const payslipsData = await apiClient.getPayslips(company.id, {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        }).catch(() => ({ payslips: [], count: 0 }));

        const payslipsArray = Array.isArray(payslipsData?.payslips) ? payslipsData.payslips : [];
        setPayslips(payslipsArray);

        // Calculate deductions from payslips
        let totalDeductions = 0;
        let payeTotal = 0;
        let nssfEmployeeTotal = 0;
        let nhifTotal = 0;
        let otherDeductionsTotal = 0;

        for (const payslip of payslipsArray) {
          const deductions = (payslip as any).deductionBreakdown || (payslip as any).deductions || [];
          if (Array.isArray(deductions)) {
            for (const deduction of deductions) {
              const amount = Number(deduction.employeeDeduction) || 0;
              totalDeductions += amount;

              if (deduction.deductionType === "PAYE" || deduction.name?.toUpperCase().includes("PAYE")) {
                payeTotal += amount;
              } else if (deduction.deductionType === "NSSF" || deduction.name?.toUpperCase().includes("NSSF")) {
                nssfEmployeeTotal += amount;
              } else if (deduction.deductionType === "NHIF" || deduction.name?.toUpperCase().includes("NHIF")) {
                nhifTotal += amount;
              } else {
                otherDeductionsTotal += amount;
              }
            }
          }
        }

        // Calculate financial summary
        let totalPayroll = 0;
        let monthlyBudget = 0;

        // Sum payroll amounts
        for (const p of payrollArray) {
          const amount = Number(p.totalAmount) || 0;
          if (!isNaN(amount)) {
            totalPayroll += amount;
          }
        }

        // Sum employee gross salaries
        for (const e of employeesArray) {
          const salary = Number(e.grossSalary) || 0;
          if (!isNaN(salary)) {
            monthlyBudget += salary;
          }
        }

        setSummary({
          totalPayroll: totalPayroll,
          totalDeductions: totalDeductions,
          totalAllowances: 0,
          monthlyBudget: monthlyBudget,
          payeTotal,
          nssfEmployeeTotal,
          nhifTotal,
          otherDeductionsTotal,
        });
      } catch (error) {
        console.error("Error fetching company or payslips:", error);
        
        // Fallback calculation without payslips
        let totalPayroll = 0;
        let monthlyBudget = 0;

        for (const p of payrollArray) {
          const amount = Number(p.totalAmount) || 0;
          if (!isNaN(amount)) {
            totalPayroll += amount;
          }
        }

        for (const e of employeesArray) {
          const salary = Number(e.grossSalary) || 0;
          if (!isNaN(salary)) {
            monthlyBudget += salary;
          }
        }

        setSummary({
          totalPayroll: totalPayroll,
          totalDeductions: 0,
          totalAllowances: 0,
          monthlyBudget: monthlyBudget,
          payeTotal: 0,
          nssfEmployeeTotal: 0,
          nhifTotal: 0,
          otherDeductionsTotal: 0,
        });
      }
    } catch (error) {
      console.error("Error loading finance dashboard:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-lg text-gray-600">Loading financial dashboard...</div>
      </div>
    );
  }

  const pendingPayrolls = payrollRuns.filter(
    (p) => p.status === "DRAFT" || p.status === "PENDING_HR_REVIEW"
  );
  const processedPayrolls = payrollRuns.filter(
    (p) => p.status === "APPROVED" || p.status === "PROCESSING_PAYMENT" || p.status === "PAID"
  );
  const pendingApprovalPayrolls = payrollRuns.filter(
    (p) => p.status === "PENDING_CEO_APPROVAL" || p.status === "PENDING_FINANCE_APPROVAL"
  );

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Financial Dashboard</h1>
        <p className="text-gray-600 mt-2">Finance Manager - {me?.name}</p>
      </div>

      {/* Financial Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <MetricCard
          title="Pending Payroll"
          value={pendingPayrolls.length}
          icon="⏳"
          color="bg-gradient-to-br from-yellow-500 to-yellow-600"
          subtitle="Awaiting processing"
          highlight={pendingPayrolls.length > 0}
        />
        <MetricCard
          title="Awaiting Approval"
          value={pendingApprovalPayrolls.length}
          icon="⚠️"
          color="bg-gradient-to-br from-orange-500 to-orange-600"
          subtitle="Executive sign-off"
          highlight={pendingApprovalPayrolls.length > 0}
        />
        <MetricCard
          title="Processed This Month"
          value={processedPayrolls.length}
          icon="✅"
          color="bg-gradient-to-br from-green-500 to-green-600"
          subtitle="Completed payrolls"
        />
        <MetricCard
          title="Monthly Payroll Budget"
          value={summary.monthlyBudget}
          icon="💰"
          color="bg-gradient-to-br from-blue-500 to-blue-600"
          isCurrency
          subtitle={`${employees.length} employees`}
        />
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Payroll Processing Pipeline */}
        <div className="lg:col-span-2 bg-white rounded-lg shadow p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-semibold text-gray-900">Payroll Processing Pipeline</h2>
            <Link href="/dashboard/payroll" className="text-blue-600 hover:text-blue-800 text-sm font-medium">
              View All
            </Link>
          </div>

          {/* Pipeline Stages */}
          <div className="space-y-4">
            {/* Pending Processing */}
            <div className="border-l-4 border-yellow-500 pl-4">
              <h3 className="font-semibold text-gray-900 mb-2">
                To Process ({pendingPayrolls.length})
              </h3>
              {pendingPayrolls.length === 0 ? (
                <p className="text-sm text-gray-600">No pending payrolls</p>
              ) : (
                <div className="space-y-2">
                  {pendingPayrolls.slice(0, 3).map((payroll: any) => (
                    <div key={payroll.id} className="flex justify-between items-center p-2 bg-yellow-50 rounded">
                      <div className="flex-1">
                        <span className="text-sm text-gray-900 font-medium block">
                          {payroll.payperiod || `${payroll.month}/${payroll.year}`}
                        </span>
                        <span className="text-xs text-gray-600">
                          {payroll.employeeCount || 0} employees
                        </span>
                      </div>
                      <span className="text-sm text-yellow-700 font-semibold">
                        KES {(Number(payroll.totalAmount) || 0).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Awaiting Approval */}
            <div className="border-l-4 border-orange-500 pl-4">
              <h3 className="font-semibold text-gray-900 mb-2">
                Awaiting Approval ({pendingApprovalPayrolls.length})
              </h3>
              {pendingApprovalPayrolls.length === 0 ? (
                <p className="text-sm text-gray-600">No payrolls awaiting approval</p>
              ) : (
                <div className="space-y-2">
                  {pendingApprovalPayrolls.slice(0, 3).map((payroll: any) => (
                    <div key={payroll.id} className="flex justify-between items-center p-2 bg-orange-50 rounded">
                      <div className="flex-1">
                        <span className="text-sm text-gray-900 font-medium block">
                          {payroll.payperiod || `${payroll.month}/${payroll.year}`}
                        </span>
                        <span className="text-xs text-gray-600">
                          {payroll.status?.replace(/_/g, " ")}
                        </span>
                      </div>
                      <span className="text-sm text-orange-700 font-semibold">
                        KES {(Number(payroll.totalAmount) || 0).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Processed */}
            <div className="border-l-4 border-green-500 pl-4">
              <h3 className="font-semibold text-gray-900 mb-2">
                Processed ({processedPayrolls.length})
              </h3>
              {processedPayrolls.length === 0 ? (
                <p className="text-sm text-gray-600">No processed payrolls yet</p>
              ) : (
                <div className="space-y-2">
                  {processedPayrolls.slice(0, 3).map((payroll: any) => (
                    <div key={payroll.id} className="flex justify-between items-center p-2 bg-green-50 rounded">
                      <div className="flex-1">
                        <span className="text-sm text-gray-900 font-medium block">
                          {payroll.payperiod || `${payroll.month}/${payroll.year}`}
                        </span>
                        <span className="text-xs text-gray-600">
                          {payroll.status?.replace(/_/g, " ")}
                        </span>
                      </div>
                      <span className="text-sm text-green-700 font-semibold">
                        KES {(Number(payroll.totalAmount) || 0).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Quick Actions & Reports */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Financial Actions</h2>
          <div className="space-y-2 mb-6">
            <Link
              href="/dashboard/payroll"
              className="block w-full px-4 py-2 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-lg hover:shadow-lg transition-shadow text-center font-medium"
            >
              Process Payroll
            </Link>
            <Link
              href="/dashboard/payroll"
              className="block w-full px-4 py-2 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-lg hover:shadow-lg transition-shadow text-center font-medium"
            >
              View Reports
            </Link>
            <Link
              href="/dashboard/employees"
              className="block w-full px-4 py-2 bg-gray-600 hover:bg-gray-700 text-white rounded-lg transition-colors text-center font-medium"
            >
              Salary Structures
            </Link>
          </div>

          <div className="border-t pt-4">
            <h3 className="font-semibold text-gray-900 mb-3">Compliance Checklist</h3>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <input type="checkbox" className="rounded" defaultChecked disabled />
                <span className="text-sm text-gray-600">PAYE calculated</span>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" className="rounded" defaultChecked disabled />
                <span className="text-sm text-gray-600">NSSF contributions</span>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" className="rounded" defaultChecked disabled />
                <span className="text-sm text-gray-600">NHIF contributions</span>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" className="rounded" />
                <span className="text-sm text-gray-600">Bank approval</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Deduction Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Monthly Deductions Summary</h2>
          <div className="space-y-3">
            <DeductionRow label="PAYE Tax" amount={summary.payeTotal} />
            <DeductionRow label="NSSF Employee" amount={summary.nssfEmployeeTotal} />
            <DeductionRow label="NHIF" amount={summary.nhifTotal} />
            <DeductionRow label="Other Deductions" amount={summary.otherDeductionsTotal} />
            <div className="border-t pt-3 flex justify-between">
              <span className="font-bold text-gray-900">Total Deductions</span>
              <span className="font-bold text-gray-900">KES {(summary.totalDeductions).toLocaleString()}</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Employees by Salary Range</h2>
          <div className="space-y-3">
            <SalaryRangeRow label="0 - 50,000" count={employees.filter((e) => (e.grossSalary || 0) <= 50000).length} />
            <SalaryRangeRow label="50,001 - 100,000" count={employees.filter((e) => (e.grossSalary || 0) > 50000 && (e.grossSalary || 0) <= 100000).length} />
            <SalaryRangeRow label="100,001 - 250,000" count={employees.filter((e) => (e.grossSalary || 0) > 100000 && (e.grossSalary || 0) <= 250000).length} />
            <SalaryRangeRow label="250,000+" count={employees.filter((e) => (e.grossSalary || 0) > 250000).length} />
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  title,
  value,
  icon,
  color,
  subtitle,
  isCurrency,
  highlight,
}: {
  title: string;
  value: number;
  icon: string;
  color: string;
  subtitle?: string;
  isCurrency?: boolean;
  highlight?: boolean;
}) {
  return (
    <div className={`bg-white rounded-lg shadow p-6 ${highlight ? "ring-2 ring-red-500" : ""}`}>
      <div className="flex items-center justify-between mb-2">
        <div className={`w-12 h-12 ${color} rounded-lg flex items-center justify-center text-2xl`}>
          {icon}
        </div>
        {highlight && <span className="text-red-500 text-xs font-bold">ATTENTION</span>}
      </div>
      <h3 className="text-gray-600 text-sm font-medium mb-1">{title}</h3>
      <p className="text-2xl font-bold text-gray-900">
        {isCurrency ? `KES ${value.toLocaleString()}` : value}
      </p>
      {subtitle && <p className="text-xs text-gray-600 mt-1">{subtitle}</p>}
    </div>
  );
}

function DeductionRow({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="flex justify-between items-center py-2 border-b border-gray-200">
      <span className="text-gray-700">{label}</span>
      <span className="font-semibold text-gray-900">KES {amount.toLocaleString()}</span>
    </div>
  );
}

function SalaryRangeRow({ label, count }: { label: string; count: number }) {
  return (
    <div className="flex justify-between items-center py-2">
      <span className="text-gray-700">{label}</span>
      <span className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-sm font-medium">{count}</span>
    </div>
  );
}
