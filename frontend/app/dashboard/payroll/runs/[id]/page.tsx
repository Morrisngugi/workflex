"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";

interface PayrollItem {
  id: number;
  employeeId: number;
  employeeName: string;
  employeeNumber?: string;
  position?: string;
  department?: string;
  basicSalary: number;
  grossSalary: number;
  netSalary: number;
  totalAllowances: number;
  totalDeductions: number;
  workingDaysInPeriod: number;
  daysPresent: number;
  daysAbsent: number;
  unpaidLeaveDays: number;
  status: string;
}

interface PayrollRunDetail {
  payrollRun: {
    id: number;
    companyId: number;
    payrollMonth: number;
    payrollYear: number;
    status: string;
    employeeCount: number;
    totalBasicSalary: number;
    totalGrossSalary: number;
    totalNetSalary: number;
    totalAllowances: number;
    totalDeductions: number;
    totalEmployerContributions: number;
    generatedBy?: { name: string };
    approvedByCEO?: { name: string };
    approvedByCEOAt?: string;
    approvedByFinance?: { name: string };
    approvedByFinanceAt?: string;
    rejectionReason?: string;
    createdAt: string;
  };
  items: PayrollItem[];
}

interface ApprovalRecord {
  id: number;
  approverName: string;
  approverRole: string;
  approvalLevel: string;
  action: string;
  comments?: string;
  rejectionReason?: string;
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

export default function PayrollRunDetailPage() {
  const params = useParams();
  const router = useRouter();
  const payrollRunId = params?.id ? parseInt(params.id as string) : null;

  const [payrollRun, setPayrollRun] = useState<PayrollRunDetail | null>(null);
  const [approvalHistory, setApprovalHistory] = useState<ApprovalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [userRole, setUserRole] = useState("");
  const [showActionModal, setShowActionModal] = useState(false);
  const [actionType, setActionType] = useState<"submit" | "approve-ceo" | "approve-finance" | "reject" | "send-back" | null>(null);
  const [actionComments, setActionComments] = useState("");
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    loadUserProfile();
    if (payrollRunId) {
      loadPayrollRun();
      loadApprovalHistory();
    }
  }, [payrollRunId]);

  const loadUserProfile = async () => {
    try {
      const profile = await apiClient.getProfile();
      setUserRole(profile.role);
    } catch (err) {
      console.error("Failed to load user profile:", err);
    }
  };

  const loadPayrollRun = async () => {
    if (!payrollRunId) return;
    
    try {
      setLoading(true);
      const data = await apiClient.getPayrollRun(payrollRunId);
      setPayrollRun(data);
    } catch (err: any) {
      console.error("Failed to load payroll run:", err);
      alert(err.message || "Failed to load payroll run");
    } finally {
      setLoading(false);
    }
  };

  const loadApprovalHistory = async () => {
    if (!payrollRunId) return;
    
    try {
      const response = await apiClient.getApprovalHistory(payrollRunId);
      setApprovalHistory(response.data || []);
    } catch (err) {
      console.error("Failed to load approval history:", err);
    }
  };

  const handleAction = async () => {
    if (!payrollRunId || !actionType) return;

    if ((actionType === "reject" || actionType === "send-back") && !actionComments.trim()) {
      alert("Please provide a reason");
      return;
    }

    setProcessing(true);
    try {
      switch (actionType) {
        case "submit":
          await apiClient.submitForCEOApproval(payrollRunId, actionComments);
          alert("Payroll submitted for CEO approval");
          break;
        case "approve-ceo":
          await apiClient.approveByCEO(payrollRunId, actionComments);
          alert("Payroll approved by CEO");
          break;
        case "approve-finance":
          await apiClient.approveByFinance(payrollRunId, actionComments);
          alert("Payroll approved by Finance");
          break;
        case "reject":
          await apiClient.rejectPayrollRun(payrollRunId, actionComments);
          alert("Payroll rejected");
          break;
        case "send-back":
          await apiClient.sendBackForCorrection(payrollRunId, actionComments);
          alert("Payroll sent back for correction");
          break;
      }

      setShowActionModal(false);
      setActionComments("");
      loadPayrollRun();
      loadApprovalHistory();
    } catch (err: any) {
      console.error("Action failed:", err);
      alert(err.message || "Action failed");
    } finally {
      setProcessing(false);
    }
  };

  const openActionModal = (type: typeof actionType) => {
    setActionType(type);
    setActionComments("");
    setShowActionModal(true);
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-KE", {
      style: "currency",
      currency: "KES",
      minimumFractionDigits: 0,
    }).format(amount);
  };

  const formatMonthYear = (month: number, year: number) => {
    const date = new Date(year, month - 1);
    return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  };

  const getStatusBadge = (status: string) => {
    const config = STATUS_COLORS[status] || STATUS_COLORS.DRAFT;
    return (
      <span className={`px-4 py-2 rounded-full text-sm font-medium ${config.bg} ${config.text}`}>
        {config.label}
      </span>
    );
  };

  const canSubmit = (userRole === "hr_manager" || userRole === "payroll_officer") && payrollRun?.payrollRun.status === "DRAFT";
  const canApproveCEO = (userRole === "ceo" || userRole === "managing_director") && payrollRun?.payrollRun.status === "PENDING_CEO_APPROVAL";
  const canApproveFinance = (userRole === "finance_manager" || userRole === "cfo") && payrollRun?.payrollRun.status === "PENDING_FINANCE_APPROVAL";
  const canReject = (userRole === "ceo" || userRole === "managing_director" || userRole === "cfo" || userRole === "finance_manager") && 
                    payrollRun?.payrollRun.status?.includes("PENDING");

  if (loading) {
    return (
      <div className="p-6 max-w-7xl mx-auto">
        <p className="text-center text-gray-600">Loading payroll run details...</p>
      </div>
    );
  }

  if (!payrollRun) {
    return (
      <div className="p-6 max-w-7xl mx-auto">
        <p className="text-center text-red-600">Payroll run not found</p>
      </div>
    );
  }

  const run = payrollRun.payrollRun;

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <Link href="/dashboard/payroll/runs" className="text-blue-600 hover:text-blue-800 mb-2 inline-block">
          ← Back to Payroll Runs
        </Link>
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-3">
              Payroll Run: {formatMonthYear(run.payrollMonth, run.payrollYear)}
              {getStatusBadge(run.status)}
            </h1>
            <p className="text-gray-600 mt-1">
              Generated on {new Date(run.createdAt).toLocaleDateString()} by {run.generatedBy?.name || "Unknown"}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-2">
            {canSubmit && (
              <button
                onClick={() => openActionModal("submit")}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                Submit for CEO Approval
              </button>
            )}
            {canApproveCEO && (
              <>
                <button
                  onClick={() => openActionModal("approve-ceo")}
                  className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
                >
                  Approve
                </button>
                <button
                  onClick={() => openActionModal("send-back")}
                  className="px-4 py-2 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700"
                >
                  Send Back
                </button>
                <button
                  onClick={() => openActionModal("reject")}
                  className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700"
                >
                  Reject
                </button>
              </>
            )}
            {canApproveFinance && (
              <>
                <button
                  onClick={() => openActionModal("approve-finance")}
                  className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
                >
                  Approve
                </button>
                <button
                  onClick={() => openActionModal("send-back")}
                  className="px-4 py-2 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700"
                >
                  Send Back
                </button>
                <button
                  onClick={() => openActionModal("reject")}
                  className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700"
                >
                  Reject
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-600">Employees</p>
          <p className="text-2xl font-bold text-gray-900">{run.employeeCount}</p>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-600">Total Gross</p>
          <p className="text-2xl font-bold text-gray-900">{formatCurrency(run.totalGrossSalary)}</p>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-600">Total Deductions</p>
          <p className="text-2xl font-bold text-red-600">{formatCurrency(run.totalDeductions)}</p>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-600">Total Net</p>
          <p className="text-2xl font-bold text-green-600">{formatCurrency(run.totalNetSalary)}</p>
        </div>
      </div>

      {/* Rejection Reason */}
      {run.rejectionReason && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
          <p className="text-sm font-medium text-red-800">Rejection Reason:</p>
          <p className="text-red-700 mt-1">{run.rejectionReason}</p>
        </div>
      )}

      {/* Approval Status */}
      {(run.approvedByCEOAt || run.approvedByFinanceAt) && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-6">
          <p className="text-sm font-medium text-green-800 mb-2">Approval Progress:</p>
          <div className="space-y-1">
            {run.approvedByCEOAt && (
              <p className="text-sm text-green-700">
                ✓ CEO Approved on {new Date(run.approvedByCEOAt).toLocaleString()} by {run.approvedByCEO?.name}
              </p>
            )}
            {run.approvedByFinanceAt && (
              <p className="text-sm text-green-700">
                ✓ Finance Approved on {new Date(run.approvedByFinanceAt).toLocaleString()} by {run.approvedByFinance?.name}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Employee List */}
      <div className="bg-white rounded-lg shadow mb-6">
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-xl font-semibold text-gray-900">Employee Payroll Details</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Employee</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Position</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Basic</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Gross</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Deductions</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Net</th>
                <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase">Days</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {payrollRun.items.map((item) => (
                <tr key={item.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4">
                    <div className="text-sm font-medium text-gray-900">{item.employeeName}</div>
                    <div className="text-sm text-gray-500">{item.employeeNumber || `-`}</div>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-600">{item.position || "—"}</td>
                  <td className="px-6 py-4 text-right text-sm text-gray-900">
                    {formatCurrency(item.basicSalary)}
                  </td>
                  <td className="px-6 py-4 text-right text-sm font-medium text-gray-900">
                    {formatCurrency(item.grossSalary)}
                  </td>
                  <td className="px-6 py-4 text-right text-sm text-red-600">
                    {formatCurrency(item.totalDeductions)}
                  </td>
                  <td className="px-6 py-4 text-right text-sm font-bold text-green-600">
                    {formatCurrency(item.netSalary)}
                  </td>
                  <td className="px-6 py-4 text-center text-sm text-gray-600">
                    {item.daysPresent}/{item.workingDaysInPeriod}
                    {item.unpaidLeaveDays > 0 && (
                      <span className="text-red-600 ml-1">(-{item.unpaidLeaveDays})</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-gray-50">
              <tr>
                <td colSpan={2} className="px-6 py-4 text-sm font-bold text-gray-900">TOTAL</td>
                <td className="px-6 py-4 text-right text-sm font-bold text-gray-900">
                  {formatCurrency(run.totalBasicSalary)}
                </td>
                <td className="px-6 py-4 text-right text-sm font-bold text-gray-900">
                  {formatCurrency(run.totalGrossSalary)}
                </td>
                <td className="px-6 py-4 text-right text-sm font-bold text-red-600">
                  {formatCurrency(run.totalDeductions)}
                </td>
                <td className="px-6 py-4 text-right text-sm font-bold text-green-600">
                  {formatCurrency(run.totalNetSalary)}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Approval History */}
      {approvalHistory.length > 0 && (
        <div className="bg-white rounded-lg shadow">
          <div className="px-6 py-4 border-b border-gray-200">
            <h2 className="text-xl font-semibold text-gray-900">Approval History</h2>
          </div>
          <div className="p-6">
            <div className="space-y-4">
              {approvalHistory.map((record, index) => (
                <div key={record.id} className="flex gap-4">
                  <div className="flex-shrink-0">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                      record.action === "APPROVED" ? "bg-green-100 text-green-600" :
                      record.action === "REJECTED" ? "bg-red-100 text-red-600" :
                      record.action === "SENT_BACK" ? "bg-yellow-100 text-yellow-600" :
                      "bg-blue-100 text-blue-600"
                    }`}>
                      {index + 1}
                    </div>
                  </div>
                  <div className="flex-1">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="font-medium text-gray-900">{record.action}</p>
                        <p className="text-sm text-gray-600">
                          by {record.approverName} ({record.approverRole}) • {record.approvalLevel}
                        </p>
                      </div>
                      <p className="text-sm text-gray-500">
                        {new Date(record.createdAt).toLocaleString()}
                      </p>
                    </div>
                    {record.comments && (
                      <p className="text-sm text-gray-700 mt-1 italic">"{record.comments}"</p>
                    )}
                    {record.rejectionReason && (
                      <p className="text-sm text-red-600 mt-1">Reason: {record.rejectionReason}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Action Modal */}
      {showActionModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
            <h2 className="text-2xl font-bold text-gray-900 mb-4">
              {actionType === "submit" && "Submit for CEO Approval"}
              {actionType === "approve-ceo" && "Approve Payroll (CEO)"}
              {actionType === "approve-finance" && "Approve Payroll (Finance)"}
              {actionType === "reject" && "Reject Payroll"}
              {actionType === "send-back" && "Send Back for Correction"}
            </h2>

            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {(actionType === "reject" || actionType === "send-back") ? "Reason (Required)" : "Comments (Optional)"}
              </label>
              <textarea
                value={actionComments}
                onChange={(e) => setActionComments(e.target.value)}
                rows={4}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
                placeholder={
                  actionType === "reject" ? "Explain why you are rejecting..." :
                  actionType === "send-back" ? "Explain what needs to be corrected..." :
                  "Add any comments..."
                }
              />
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowActionModal(false)}
                disabled={processing}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleAction}
                disabled={processing}
                className={`flex-1 px-4 py-2 text-white rounded-lg ${
                  actionType === "reject" ? "bg-red-600 hover:bg-red-700" :
                  actionType === "send-back" ? "bg-yellow-600 hover:bg-yellow-700" :
                  "bg-green-600 hover:bg-green-700"
                } disabled:bg-gray-400`}
              >
                {processing ? "Processing..." : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
