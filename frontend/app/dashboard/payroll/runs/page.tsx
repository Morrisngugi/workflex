"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import Link from "next/link";
import { formatCurrency } from "@/lib/currencyUtils";

interface PayrollRun {
  id: number;
  companyId: number;
  company?: { name: string };
  payrollMonth: number;
  payrollYear: number;
  status: string;
  generationStatus?: string;
  expectedEmployeeCount?: number;
  completedEmployeeCount?: number;
  failedEmployeeCount?: number;
  employeeCount: number;
  totalNet: number;
  totalGross: number;
  totalDeductions: number;
  generatedBy?: { name: string };
  approvedByCEO?: { name: string };
  approvedByFinance?: { name: string };
  createdAt: string;
}

const STATUS_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  DRAFT: { bg: "bg-gray-100", text: "text-gray-800", label: "Draft" },
  PENDING_HR_REVIEW: { bg: "bg-yellow-100", text: "text-yellow-800", label: "Pending HR Review" },
  PENDING_CEO_APPROVAL: { bg: "bg-blue-100", text: "text-blue-800", label: "Pending CEO" },
  PENDING_FINANCE_APPROVAL: { bg: "bg-purple-100", text: "text-purple-800", label: "Pending Finance" },
  APPROVED: { bg: "bg-green-100", text: "text-green-800", label: "Approved" },
  PROCESSING_PAYMENT: { bg: "bg-indigo-100", text: "text-indigo-800", label: "Processing Payment" },
  PAID: { bg: "bg-emerald-100", text: "text-emerald-800", label: "Paid" },
  REJECTED: { bg: "bg-red-100", text: "text-red-800", label: "Rejected" },
  CANCELLED: { bg: "bg-gray-100", text: "text-gray-600", label: "Cancelled" },
};

export default function PayrollRunsPage() {
  const [payrollRuns, setPayrollRuns] = useState<PayrollRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [companyId, setCompanyId] = useState<number | null>(null);
  const [userRole, setUserRole] = useState<string>("");
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState("");
  const [selectedYear, setSelectedYear] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [useAttendance, setUseAttendance] = useState(false);

  useEffect(() => {
    loadUserAndCompany();
  }, []);

  useEffect(() => {
    if (companyId) {
      loadPayrollRuns();
    }
  }, [companyId, filterStatus]);

  const loadUserAndCompany = async () => {
    try {
      const profile = await apiClient.getProfile();
      setCompanyId(profile.companyId || null);
      setUserRole(profile.role);
      
      // Set default month/year
      const now = new Date();
      setSelectedMonth((now.getMonth() + 1).toString());
      setSelectedYear(now.getFullYear().toString());
    } catch (err) {
    }
  };

  const loadPayrollRuns = async () => {
    try {
      setLoading(true);
      const params: any = {};
      if (companyId) params.companyId = companyId;
      if (filterStatus) params.status = filterStatus;
      
      const response = await apiClient.getPayrollRuns(params);
      setPayrollRuns(response.data || []);
    } catch (err: any) {
      alert(err.message || "Failed to load payroll runs");
    } finally {
      setLoading(false);
    }
  };

  const handleGeneratePayroll = async () => {
    if (!selectedMonth || !selectedYear) {
      alert("Please select month and year");
      return;
    }

    if (!companyId) {
      alert("Company ID not found");
      return;
    }

    setGenerating(true);
    try {
      const response = await apiClient.generatePayrollRun({
        companyId,
        month: parseInt(selectedMonth),
        year: parseInt(selectedYear),
        useAttendance,
      });
      const run = response.data?.payrollRun;
      alert(run?.generationStatus === "COMPLETE"
        ? "Payroll run generated successfully!"
        : `Payroll run is incomplete: ${run?.completedEmployeeCount || 0} of ${run?.expectedEmployeeCount || 0} employees completed; ${run?.failedEmployeeCount || 0} failed.`);
      setShowGenerateModal(false);
      loadPayrollRuns();
    } catch (err: any) {
      alert(err.message || "Failed to generate payroll run");
    } finally {
      setGenerating(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const config = STATUS_COLORS[status] || STATUS_COLORS.DRAFT;
    return (
      <span className={`px-3 py-1 rounded-full text-sm font-medium ${config.bg} ${config.text}`}>
        {config.label}
      </span>
    );
  };

  const formatMonthYear = (month: number, year: number) => {
    const date = new Date(year, month - 1);
    return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  };

  const canGeneratePayroll = userRole === "hr_manager" || userRole === "payroll_officer";

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Payroll Runs</h1>
          <p className="text-gray-600 mt-1">Manage monthly payroll with multi-level approval workflow</p>
        </div>
        {canGeneratePayroll && (
          <button
            onClick={() => setShowGenerateModal(true)}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium"
          >
            + Generate New Payroll
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-lg shadow p-4 mb-6">
        <div className="flex gap-4 items-center">
          <div>
            <label className="block text-sm text-gray-600 mb-1">Filter by Status</label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="border border-gray-300 rounded-lg px-3 py-2"
            >
              <option value="">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="PENDING_CEO_APPROVAL">Pending CEO</option>
              <option value="PENDING_FINANCE_APPROVAL">Pending Finance</option>
              <option value="APPROVED">Approved</option>
              <option value="PROCESSING_PAYMENT">Processing Payment</option>
              <option value="PAID">Paid</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
          <button
            onClick={() => setFilterStatus("")}
            className="mt-6 px-3 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200"
          >
            Clear Filter
          </button>
        </div>
      </div>

      {/* Payroll Runs List */}
      {loading ? (
        <div className="text-center py-12">
          <p className="text-gray-600">Loading payroll runs...</p>
        </div>
      ) : payrollRuns.length === 0 ? (
        <div className="bg-white rounded-lg shadow p-12 text-center">
          <p className="text-gray-600 mb-4">No payroll runs found</p>
          {canGeneratePayroll && (
            <button
              onClick={() => setShowGenerateModal(true)}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              Generate Your First Payroll
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-lg shadow overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Period</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Employees</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Total Gross</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Total Net</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Generated By</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {payrollRuns.map((run) => (
                <tr key={run.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm font-medium text-gray-900">
                      {formatMonthYear(run.payrollMonth, run.payrollYear)}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {getStatusBadge(run.status)}
                    {run.generationStatus && (
                      <div className="mt-1 text-xs text-gray-600">
                        Generation: {run.generationStatus.toLowerCase()}
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {run.expectedEmployeeCount
                      ? `${run.completedEmployeeCount || 0}/${run.expectedEmployeeCount}`
                      : run.employeeCount}
                    {(run.failedEmployeeCount || 0) > 0 && (
                      <div className="text-xs text-red-600">
                        {run.failedEmployeeCount} failed
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {formatCurrency(run.totalGross || 0)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                    {formatCurrency(run.totalNet || 0)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                    {run.generatedBy?.name || "—"}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                    {new Date(run.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm">
                    <Link
                      href={`/dashboard/payroll/runs/${run.id}`}
                      className="text-blue-600 hover:text-blue-800 font-medium"
                    >
                      View Details →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Generate Payroll Modal */}
      {showGenerateModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
            <h2 className="text-2xl font-bold text-gray-900 mb-4">Generate New Payroll Run</h2>
            <p className="text-gray-600 mb-6">
              This will generate payroll for all active employees with configured salaries.
            </p>
            
            <div className="space-y-4 mb-6">
              {/* Attendance Toggle */}
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <label className="flex items-start cursor-pointer">
                  <div className="flex items-center h-5">
                    <input
                      type="checkbox"
                      checked={useAttendance}
                      onChange={(e) => setUseAttendance(e.target.checked)}
                      className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                    />
                  </div>
                  <div className="ml-3">
                    <span className="text-sm font-medium text-gray-900">
                      Use Attendance Tracking
                    </span>
                    <p className="text-xs text-gray-600 mt-1">
                      {useAttendance
                        ? "Salaries will be prorated based on days present and approved leaves. Unpaid leaves will reduce salary."
                        : "All employees will be paid full salary regardless of attendance (recommended for most cases)."}
                    </p>
                  </div>
                </label>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Month</label>
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2"
                >
                  <option value="">Select Month</option>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((month) => (
                    <option key={month} value={month}>
                      {new Date(2000, month - 1).toLocaleDateString("en-US", { month: "long" })}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Year</label>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2"
                >
                  <option value="">Select Year</option>
                  {Array.from({ length: 3 }, (_, i) => new Date().getFullYear() - 1 + i).map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowGenerateModal(false)}
                disabled={generating}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleGeneratePayroll}
                disabled={generating || !selectedMonth || !selectedYear}
                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
              >
                {generating ? "Generating..." : "Generate Payroll"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
