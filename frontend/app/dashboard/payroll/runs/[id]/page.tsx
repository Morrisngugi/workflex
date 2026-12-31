"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { formatCurrency } from "@/lib/currencyUtils";
import {
  PayrollWorkflowAssigneeOption,
  PayrollRunWorkflowSnapshot,
  PayrollWorkflowExecutionView,
  PayrollWorkflowExecutionStageView,
} from "@/lib/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

interface PayrollItem {
  id: number;
  employeeId: number;
  employeeName: string;
  employeeNumber?: string;
  position?: string;
  department?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
  dateOfJoining?: string;
  basicSalary: number;
  grossSalary: number;
  netSalary: number;
  totalAllowances: number;
  totalDeductions: number;
  allowanceBreakdown?: Array<{
    allowanceType: string;
    amount: number;
    customAllowanceName?: string;
    description?: string;
  }>;
  deductionBreakdown?: Array<{
    name: string;
    type: string;
    amount: number;
    employeeAmount: number;
    employerAmount: number;
  }>;
  employerContributions?: number;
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
    generationStatus: string;
    expectedEmployeeCount: number;
    completedEmployeeCount: number;
    failedEmployeeCount: number;
    totalBasicSalary: number;
    totalGross: number;
    totalNet: number;
    totalAllowances: number;
    totalDeductions: number;
    totalEmployerContributions: number;
    csvFilePath?: string;
    generatedBy?: { name: string };
    generatedById?: number;
    approvedByCEO?: { name: string };
    approvedByCEOAt?: string;
    approvedByFinance?: { name: string };
    approvedByFinanceAt?: string;
    rejectionReason?: string;
    createdAt: string;
    workflowSnapshot?: PayrollRunWorkflowSnapshot | null;
  };
  items: PayrollItem[];
  outcomes: Array<{
    id: number;
    employeeId: number;
    employee: { id: number; name?: string; employeeNumber?: string };
    status: string;
    failureCategory?: string;
    diagnosticCode?: string;
    diagnosticMessage?: string;
    retryCount: number;
    retryAllowed: boolean;
  }>;
  population?: Array<{
    employeeId: number;
    employee: { id: number; name?: string; employeeNumber?: string };
    eligibilityVersion: number;
    frozenAt: string;
    reconciliationRequired: boolean;
    reconciliationVersion: number;
  }>;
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
  const [workflowExecution, setWorkflowExecution] = useState<PayrollWorkflowExecutionView | null>(null);
  const [approvalHistory, setApprovalHistory] = useState<ApprovalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [userRole, setUserRole] = useState("");
  const [userId, setUserId] = useState<number | null>(null);
  const [companyId, setCompanyId] = useState<number | null>(null);
  const [showActionModal, setShowActionModal] = useState(false);
  const [actionType, setActionType] = useState<"submit" | "approve-ceo" | "approve-finance" | "reject" | "send-back" | null>(null);
  const [actionComments, setActionComments] = useState("");
  const [processing, setProcessing] = useState(false);
  const [showReassignmentModal, setShowReassignmentModal] = useState(false);
  const [reassignmentStage, setReassignmentStage] = useState<PayrollWorkflowExecutionStageView | null>(null);
  const [reassignmentOldAssignee, setReassignmentOldAssignee] = useState<number | null>(null);
  const [reassignmentNewAssignee, setReassignmentNewAssignee] = useState<number | null>(null);
  const [reassignmentReason, setReassignmentReason] = useState("");
  const [reassignmentReview, setReassignmentReview] = useState(false);
  const [reassignmentOptions, setReassignmentOptions] = useState<PayrollWorkflowAssigneeOption[]>([]);
  const [reassignmentLoading, setReassignmentLoading] = useState(false);
  const [reassignmentError, setReassignmentError] = useState("");
  const [reassignmentIdempotencyKey, setReassignmentIdempotencyKey] = useState("");
  const [reassignmentAuthorized, setReassignmentAuthorized] = useState(false);
  const [retryingOutcomeId, setRetryingOutcomeId] = useState<number | null>(null);
  
  // Employee detail modal state
  const [selectedEmployee, setSelectedEmployee] = useState<PayrollItem | null>(null);
  const [showEmployeeModal, setShowEmployeeModal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editedEmployee, setEditedEmployee] = useState<PayrollItem | null>(null);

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
      setUserId(profile.id ?? null);
      setCompanyId(profile.companyId ?? null);
    } catch (err) {
    }
  };

  const loadPayrollRun = async () => {
    if (!payrollRunId) return;
    
    try {
      setLoading(true);
      const data = await apiClient.getPayrollRun(payrollRunId);
      setPayrollRun(data);
      try {
        const executionResponse = await apiClient.getPayrollWorkflowExecution(payrollRunId);
        setWorkflowExecution(executionResponse.execution);
        try {
          await apiClient.getPayrollWorkflowAssignees(data.payrollRun.companyId);
          setReassignmentAuthorized(true);
        } catch {
          setReassignmentAuthorized(false);
        }
      } catch {
        setWorkflowExecution(null);
      }
    } catch (err: any) {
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
          await apiClient.startPayrollWorkflowExecution(payrollRunId, crypto.randomUUID());
          alert("Payroll workflow execution started");
          break;
        case "approve-ceo":
          if (!workflowExecution) throw new Error("Workflow execution is not available");
          await apiClient.submitPayrollWorkflowDecision(
            payrollRunId,
            "APPROVE",
            workflowExecution.stageVersion,
            crypto.randomUUID(),
            undefined,
            actionComments || undefined
          );
          alert("Approval recorded");
          break;
        case "approve-finance":
          if (!workflowExecution) throw new Error("Workflow execution is not available");
          await apiClient.submitPayrollWorkflowDecision(
            payrollRunId,
            "APPROVE",
            workflowExecution.stageVersion,
            crypto.randomUUID(),
            undefined,
            actionComments || undefined
          );
          alert("Approval recorded");
          break;
        case "reject":
          if (!workflowExecution) throw new Error("Workflow execution is not available");
          await apiClient.submitPayrollWorkflowDecision(
            payrollRunId,
            "REJECT",
            workflowExecution.stageVersion,
            crypto.randomUUID(),
            actionComments
          );
          alert("Payroll rejected");
          break;
        case "send-back":
          if (!workflowExecution) throw new Error("Workflow execution is not available");
          await apiClient.submitPayrollWorkflowDecision(
            payrollRunId,
            "RETURN_FOR_CORRECTION",
            workflowExecution.stageVersion,
            crypto.randomUUID(),
            actionComments
          );
          alert("Payroll sent back for correction");
          break;
      }

      setShowActionModal(false);
      setActionComments("");
      loadPayrollRun();
      loadApprovalHistory();
    } catch (err: any) {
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

  const openReassignmentModal = async (stage: PayrollWorkflowExecutionStageView) => {
    if (!companyId || !payrollRun) return;
    setReassignmentStage(stage);
    setReassignmentOldAssignee(stage.effectiveAssignees[0] ?? null);
    setReassignmentNewAssignee(null);
    setReassignmentReason("");
    setReassignmentReview(false);
    setReassignmentError("");
    setReassignmentOptions([]);
    setReassignmentIdempotencyKey(crypto.randomUUID());
    setShowReassignmentModal(true);
    setReassignmentLoading(true);
    try {
      const response = await apiClient.getPayrollWorkflowAssignees(companyId);
      setReassignmentOptions(
        response.assignees.filter((option) =>
          option.permissions.includes(stage.requiredPermission) &&
          option.userId !== payrollRun.payrollRun.generatedById
        )
      );
      setReassignmentAuthorized(true);
    } catch (err: any) {
      setReassignmentAuthorized(false);
      setReassignmentError(
        err.message?.includes("permission")
          ? "You do not have current workflow-management authority."
          : err.message || "Unable to load eligible replacement approvers."
      );
    } finally {
      setReassignmentLoading(false);
    }
  };

  const closeReassignmentModal = () => {
    if (processing) return;
    setShowReassignmentModal(false);
    setReassignmentStage(null);
    setReassignmentReview(false);
    setReassignmentError("");
  };

  const submitReassignment = async () => {
    if (!payrollRunId || !reassignmentStage || !reassignmentOldAssignee ||
        !reassignmentNewAssignee || !reassignmentReason.trim()) {
      setReassignmentError("Select an old assignee, replacement approver, and meaningful reason.");
      return;
    }
    setProcessing(true);
    setReassignmentError("");
    try {
      await apiClient.reassignPayrollWorkflowStage(
        payrollRunId,
        reassignmentStage.stageOrder,
        reassignmentOldAssignee,
        reassignmentNewAssignee,
        reassignmentReason.trim(),
        reassignmentStage.stageVersion,
        reassignmentIdempotencyKey
      );
      setShowReassignmentModal(false);
      setReassignmentReview(false);
      setReassignmentStage(null);
      await loadPayrollRun();
      alert("Approver reassignment recorded.");
    } catch (err: any) {
      const message = err.message || "Unable to submit reassignment.";
      if (message.toLowerCase().includes("stale")) {
        setReassignmentError("This stage changed or was advanced. Reload the run and review the reassignment again.");
      } else if (message.toLowerCase().includes("permission") ||
                 message.toLowerLowerCase().includes("membership") ||
                 message.toLowerLowerCase().includes("unauthorized")) {
        setReassignmentError("Authorization is no longer valid. Reload your session and verify the workflow grant.");
      } else if (message.toLowerCase().includes("idempotency")) {
        setReassignmentError("This submission conflicts with a previous reassignment using the same request.");
      } else if (message.toLowerLower.includes("already") || message.toLower.includes("decision")) {
        setReassignmentError("Concurrent workflow activity changed this stage. Reload before retrying.");
      } else {
        setReassignmentError(message);
      }
    } finally {
      setProcessing(false);
    }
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

  const generationComplete = payrollRun?.payrollRun.generationStatus === "COMPLETE";
  const canSubmit = (userRole === "hr_manager" || userRole === "payroll_officer") &&
    payrollRun?.payrollRun.status === "DRAFT" && generationComplete &&
    !workflowExecution;
  const currentExecutionStage = workflowExecution?.stages.find(
    (stage) => stage.stageOrder === workflowExecution.currentStageOrder
  );
  const canUseExecutionAction =
    workflowExecution?.state === "IN_PROGRESS" &&
    !!currentExecutionStage &&
    !!userId &&
    userId !== payrollRun?.payrollRun.generatedById &&
    currentExecutionStage.effectiveAssignees.includes(userId);
  const canApproveCEO = canUseExecutionAction;
  const canApproveFinance = canUseExecutionAction;
  const canDownloadCSV = (userRole === "finance_manager" || userRole === "cfo") && 
                         (payrollRun?.payrollRun.status === "APPROVED" || 
                          payrollRun?.payrollRun.status === "PROCESSING_PAYMENT" || 
                          payrollRun?.payrollRun.status === "PAID");
  const canReject = canUseExecutionAction;
  const canEditEmployee = (userRole === "hr_manager" || userRole === "payroll_officer") && payrollRun?.payrollRun.status === "DRAFT";
  const canRetryOutcome = (userRole === "hr_manager" || userRole === "payroll_officer") &&
    payrollRun?.payrollRun.status === "DRAFT";
  const canResumeGeneration = canRetryOutcome && (
    payrollRun?.payrollRun.generationStatus === "FAILED" ||
    payrollRun?.outcomes.some((outcome) =>
      outcome.status === "PENDING" ||
      outcome.status === "PROCESSING" ||
      (outcome.status === "FAILED" &&
        ["DATABASE_FAILURE", "PROCESSING_INTERRUPTED"].includes(outcome.failureCategory || ""))
    )
  );

  const handleRetryOutcome = async (outcomeId: number) => {
    if (!payrollRunId) return;
    setRetryingOutcomeId(outcomeId);
    try {
      const response = await apiClient.retryPayrollEmployee(payrollRunId, outcomeId);
      alert(response.data?.diagnosticMessage || response.message || "Employee payroll retry finished");
      await loadPayrollRun();
    } catch (err: any) {
      alert(err.message || "Failed to retry employee payroll");
      await loadPayrollRun();
    } finally {
      setRetryingOutcomeId(null);
    }
  };

  const handleResumeGeneration = async () => {
    if (!payrollRunId) return;
    setProcessing(true);
    try {
      const response = await apiClient.resumePayrollRun(payrollRunId);
      const run = response.data?.payrollRun;
      alert(run
        ? `Generation ${run.generationStatus.toLowerCase()}: ${run.completedEmployeeCount} of ${run.expectedEmployeeCount} employees completed; ${run.failedEmployeeCount} failed.`
        : response.message || "Payroll generation resumed");
      await loadPayrollRun();
    } catch (err: any) {
      alert(err.message || "Failed to resume payroll generation");
      await loadPayrollRun();
    } finally {
      setProcessing(false);
    }
  };

  const handleReconcileFrozenEmployee = async (member: NonNullable<PayrollRunDetail["population"]>[number]) => {
    if (!payrollRunId) return;
    const reason = window.prompt(
      `Confirm that ${member.employee.name || `employee ${member.employeeId}`} remains included in this frozen payroll run. Enter a reason:`
    );
    if (!reason?.trim()) return;

    setProcessing(true);
    try {
      await apiClient.reconcilePayrollPopulation(
        payrollRunId,
        member.employeeId,
        { expectedVersion: member.reconciliationVersion, reason: reason.trim() },
        crypto.randomUUID()
      );
      alert("Frozen inclusion confirmed and recorded.");
      await loadPayrollRun();
    } catch (err: any) {
      alert(err.message || "Unable to reconcile the frozen employee population");
      await loadPayrollRun();
    } finally {
      setProcessing(false);
    }
  };

  const openEmployeeModal = (employee: PayrollItem) => {
    setSelectedEmployee(employee);
    setEditedEmployee({...employee});
    setIsEditing(false);
    setShowEmployeeModal(true);
  };

  const closeEmployeeModal = () => {
    setSelectedEmployee(null);
    setEditedEmployee(null);
    setIsEditing(false);
    setShowEmployeeModal(false);
  };

  const handleEditEmployee = () => {
    setIsEditing(true);
  };

  const handleSaveEmployee = async () => {
    if (!editedEmployee || !payrollRunId) return;

    try {
      setProcessing(true);
      await apiClient.updatePayrollItem(payrollRunId, editedEmployee.id, {
        basicSalary: editedEmployee.basicSalary,
        grossSalary: editedEmployee.grossSalary,
        totalAllowances: editedEmployee.totalAllowances,
        totalDeductions: editedEmployee.totalDeductions,
        netSalary: editedEmployee.netSalary,
        dateOfJoining: editedEmployee.dateOfJoining,
      });
      
      alert("Employee payroll updated successfully");
      closeEmployeeModal();
      loadPayrollRun();
    } catch (err: any) {
      alert(err.message || "Failed to update employee");
    } finally {
      setProcessing(false);
    }
  };

  const handleCancelEdit = () => {
    setEditedEmployee(selectedEmployee ? {...selectedEmployee} : null);
    setIsEditing(false);
  };

  const handleDownloadCSV = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/payroll/runs/${payrollRunId}/download-csv`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to download CSV');
      }

      // Get filename from Content-Disposition header
      const contentDisposition = response.headers.get('Content-Disposition');
      let filename = 'bank-payment.csv';
      if (contentDisposition) {
        const matches = /filename="?([^"]+)"?/.exec(contentDisposition);
        if (matches) filename = matches[1];
      }

      // Download the file
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error: any) {
      alert(error.message || 'Failed to download CSV');
    }
  };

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
  const expectedEmployeeCount = run.expectedEmployeeCount || run.employeeCount;
  const completedEmployeeCount = run.expectedEmployeeCount
    ? run.completedEmployeeCount
    : run.employeeCount;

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
            {canResumeGeneration && (
              <button
                onClick={handleResumeGeneration}
                disabled={processing}
                className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:bg-gray-400"
              >
                {processing ? "Resuming..." : "Resume Generation"}
              </button>
            )}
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
                  Process Payroll
                </button>
                <button
                  onClick={() => openActionModal("send-back")}
                  className="px-4 py-2 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700"
                >
                  Send Back
                </button>
              </>
            )}
            {canDownloadCSV && (
              <button
                onClick={handleDownloadCSV}
                className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center gap-2"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Download Bank Payment CSV
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      {run.generationStatus !== "COMPLETE" && (
        <div className={`rounded-lg p-4 mb-6 border ${
          run.generationStatus === "FAILED" ? "bg-red-50 border-red-200" : "bg-amber-50 border-amber-200"
        }`}>
          <p className="font-semibold text-gray-900">Generation: {run.generationStatus}</p>
          <p className="text-sm text-gray-700 mt-1">
            {completedEmployeeCount} of {expectedEmployeeCount} employees completed; {run.failedEmployeeCount} failed.
            Incomplete payroll runs cannot be submitted or approved.
          </p>
        </div>
      )}

      {workflowExecution && (
        <section className="mb-6 rounded-lg border border-indigo-200 bg-white p-5 shadow">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">
                Approval execution · {workflowExecution.state.replaceAll("_", " ").toLowerCase()}
              </h2>
              <p className="mt-1 text-sm text-gray-600">
                Cycle {workflowExecution.cycleVersion} · stage version {workflowExecution.stageVersion}
              </p>
            </div>
            {workflowExecution.state === "RETURNED" &&
              (userId === payrollRun.payrollRun.generatedById ||
                userRole === "hr_manager" ||
                userRole === "payroll_officer") && (
              <button
                type="button"
                onClick={async () => {
                  const reason = window.prompt("Describe the correction submitted:");
                  if (!reason?.trim()) return;
                  setProcessing(true);
                  try {
                    await apiClient.submitPayrollWorkflowCorrection(
                      payrollRun.payrollRun.id,
                      reason.trim(),
                      crypto.randomUUID()
                    );
                    await loadPayrollRun();
                  } catch (err: any) {
                    alert(err.message || "Unable to submit correction");
                  } finally {
                    setProcessing(false);
                  }
                }}
                disabled={processing}
                className="rounded bg-amber-600 px-3 py-2 text-sm text-white disabled:bg-gray-400"
              >
                Submit corrected payroll
              </button>
            )}
            {canUseExecutionAction && workflowExecution.state === "IN_PROGRESS" && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openActionModal("approve-ceo")}
                  disabled={processing}
                  className="rounded bg-green-700 px-3 py-2 text-sm text-white disabled:bg-gray-400"
                >
                  Approve stage
                </button>
                <button
                  type="button"
                  onClick={() => openActionModal("send-back")}
                  disabled={processing}
                  className="rounded bg-amber-600 px-3 py-2 text-sm text-white disabled:bg-gray-400"
                >
                  Return for correction
                </button>
                <button
                  type="button"
                  onClick={() => openActionModal("reject")}
                  disabled={processing}
                  className="rounded bg-red-700 px-3 py-2 text-sm text-white disabled:bg-gray-400"
                >
                  Reject payroll
                </button>
              </div>
            )}
          </div>
          <ol className="mt-4 space-y-3">
            {workflowExecution.stages.map((stage) => (
              <li
                key={stage.stageOrder}
                className={`rounded border p-3 ${
                  stage.stageOrder === workflowExecution.currentStageOrder
                    ? "border-indigo-400 bg-indigo-50"
                    : "border-gray-200"
                }`}
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <p className="font-medium text-gray-900">
                    {stage.stageOrder}. {stage.name}
                  </p>
                  <span className="text-sm text-gray-600">
                    {stage.decisionRule}
                    {stage.decisionRule === "QUORUM" ? ` (${stage.quorumThreshold})` : ""} · {stage.state}
                  </span>
                </div>
                <p className="mt-1 text-sm text-gray-600">
                  Required authority: {stage.requiredPermission.replaceAll("_", " ").toLowerCase()}
                </p>
                <p className="text-sm text-gray-600">
                  Effective assignees: {stage.effectiveAssignees.join(", ") || "None"}
                </p>
                {reassignmentAuthorized &&
                  (workflowExecution.state === "IN_PROGRESS" ||
                    workflowExecution.state === "RETURNED") &&
                  stage.state !== "APPROVED" &&
                  stage.state !== "REJECTED" &&
                  stage.effectiveAssignees.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void openReassignmentModal(stage)}
                    disabled={processing}
                    className="mt-3 rounded border border-indigo-300 px-3 py-1.5 text-sm text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                  >
                    Reassign stage approver
                  </button>
                )}
              </li>
            ))}
          </ol>
          {workflowExecution.decisions.length > 0 && (
            <div className="mt-4">
              <h3 className="font-medium text-gray-900">Recorded decisions</h3>
              <ul className="mt-2 space-y-2 text-sm text-gray-700">
                {workflowExecution.decisions.map((decision) => (
                  <li key={decision.id} className="rounded border border-gray-100 p-2">
                    Stage {decision.snapshotStageOrder} · {decision.decision}
                    {decision.reason ? ` · ${decision.reason}` : ""}
                    {decision.comment ? ` · ${decision.comment}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {workflowExecution.corrections.length > 0 && (
            <div className="mt-4">
              <h3 className="font-medium text-gray-900">Correction history</h3>
              <ul className="mt-2 space-y-2 text-sm text-gray-700">
                {workflowExecution.corrections.map((correction) => (
                  <li key={correction.id} className="rounded border border-gray-100 p-2">
                    Cycle {correction.fromCycleVersion} to {correction.toCycleVersion} · {correction.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {workflowExecution.reassignments.length > 0 && (
            <div className="mt-4">
              <h3 className="font-medium text-gray-900">Reassignment history</h3>
              <ul className="mt-2 space-y-2 text-sm text-gray-700">
                {workflowExecution.reassignments.map((reassignment) => (
                  <li key={reassignment.id} className="rounded border border-gray-100 p-2">
                    Stage {reassignment.snapshotStageOrder}: User {reassignment.oldAssigneeUserId} replaced by User {reassignment.newAssigneeUserId} · {reassignment.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {run.workflowSnapshot && (
        <section className="mb-6 rounded-lg border border-indigo-200 bg-white p-5 shadow">
          <h2 className="text-lg font-semibold text-gray-900">
            Workflow snapshot · {run.workflowSnapshot.workflowName} v{run.workflowSnapshot.workflowVersion}
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            Immutable workflow configuration captured {new Date(run.workflowSnapshot.capturedAt).toLocaleString()}.
          </p>
          <ol className="mt-3 list-decimal space-y-3 pl-5">
            {run.workflowSnapshot.stages.map((stage) => (
              <li key={`${stage.stageOrder}-${stage.name}`}>
                <p className="font-medium text-gray-900">
                  {stage.stageOrder}. {stage.name} · {stage.decisionRule}
                  {stage.decisionRule === "QUORUM" ? ` (${stage.quorumThreshold} required)` : ""}
                </p>
                <p className="text-sm text-gray-600">
                  Required authority: {stage.requiredPermission.replaceAll("_", " ").toLowerCase()}
                </p>
                <p className="text-sm text-gray-600">
                  Assigned approvers: {stage.assignees.map((assignee) =>
                    assignee.displayName || `User ${assignee.userId}`
                  ).join(", ")}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {payrollRun.population && payrollRun.population.length > 0 && (
        <section className="mb-6 rounded-lg border border-slate-200 bg-white p-5 shadow">
          <h2 className="text-lg font-semibold text-gray-900">
            Frozen employee population ({payrollRun.population.length})
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            This run retains the exact eligible employee set captured at initialization. Later eligibility changes do not alter it.
          </p>
          <ul className="mt-3 divide-y divide-gray-100">
            {payrollRun.population.map((member) => (
              <li key={member.employeeId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-gray-900">
                    {member.employee.name || `Employee ${member.employeeId}`}
                    {member.employee.employeeNumber ? ` (${member.employee.employeeNumber})` : ""}
                  </p>
                  <p className="text-xs text-gray-500">
                    Eligibility version {member.eligibilityVersion} · frozen {new Date(member.frozenAt).toLocaleString()}
                  </p>
                  {member.reconciliationRequired && (
                    <p className="mt-1 text-sm font-medium text-amber-700">
                      Inactive after initialization — explicit reconciliation required.
                    </p>
                  )}
                </div>
                {member.reconciliationRequired && !["PAID", "REJECTED", "CANCELLED"].includes(run.status) && (
                  <button
                    onClick={() => handleReconcileFrozenEmployee(member)}
                    disabled={processing}
                    className="rounded bg-amber-600 px-3 py-2 text-sm text-white hover:bg-amber-700 disabled:bg-gray-400"
                  >
                    Confirm frozen inclusion
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-600">Employees completed / expected</p>
          <p className="text-2xl font-bold text-gray-900">
            {completedEmployeeCount}/{expectedEmployeeCount}
          </p>
          <p className="text-xs text-red-600">{run.failedEmployeeCount} failed</p>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-600">Total Gross</p>
          <p className="text-2xl font-bold text-gray-900">{formatCurrency(run.totalGross)}</p>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-600">Total Deductions</p>
          <p className="text-2xl font-bold text-red-600">{formatCurrency(run.totalDeductions)}</p>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-600">Total Net</p>
          <p className="text-2xl font-bold text-green-600">{formatCurrency(run.totalNet)}</p>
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
                ✓ CEO Approved on {new Date(run.approvedByCEOAt).toLocaleDateString()} by {run.approvedByCEO?.name}
              </p>
            )}
            {run.approvedByFinanceAt && (
              <p className="text-sm text-green-700">
                ✓ Finance Approved on {new Date(run.approvedByFinanceAt).toLocaleDateString()} by {run.approvedByFinance?.name}
              </p>
            )}
          </div>
        </div>
      )}

      {payrollRun.outcomes.some((outcome) => outcome.status === "FAILED") && (
        <section className="bg-red-50 border border-red-200 rounded-lg mb-6">
          <div className="px-6 py-4 border-b border-red-200">
            <h2 className="text-lg font-semibold text-red-900">Employees requiring payroll attention</h2>
          </div>
          <ul className="divide-y divide-red-100">
            {payrollRun.outcomes.filter((outcome) => outcome.status === "FAILED").map((outcome) => (
              <li key={outcome.id} className="px-6 py-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-gray-900">
                    {outcome.employee.name || `Employee ${outcome.employeeId}`}
                    {outcome.employee.employeeNumber ? ` (${outcome.employee.employeeNumber})` : ""}
                  </p>
                  <p className="text-sm text-red-800">{outcome.diagnosticMessage || "Payroll calculation failed."}</p>
                  <p className="text-xs text-gray-600">
                    {outcome.failureCategory || outcome.diagnosticCode} · retries: {outcome.retryCount}
                  </p>
                </div>
                {canRetryOutcome && outcome.retryAllowed && (
                  <button
                    onClick={() => handleRetryOutcome(outcome.id)}
                    disabled={retryingOutcomeId !== null}
                    className="px-3 py-2 bg-red-700 text-white rounded hover:bg-red-800 disabled:bg-gray-400"
                  >
                    {retryingOutcomeId === outcome.id ? "Retrying..." : "Retry employee"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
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
                <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase">Actions</th>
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
                  <td className="px-6 py-4 text-center">
                    <button
                     onClick={() => openEmployeeModal(item)}
                      className="text-blue-600 hover:text-blue-800 text-sm font-medium"
                    >
                      View Details →
                    </button>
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
                  {formatCurrency(run.totalGross)}
                </td>
                <td className="px-6 py-4 text-right text-sm font-bold text-red-600">
                  {formatCurrency(run.totalDeductions)}
                </td>
                <td className="px-6 py-4 text-right text-sm font-bold text-green-600">
                  {formatCurrency(run.totalNet)}
                </td>
                <td></td>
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
                        {new Date(record.createdAt).toLocaleDateString()}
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

      {/* Workflow reassignment modal */}
      {showReassignmentModal && reassignmentStage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="w-full max-w-lg rounded-lg bg-white p-6">
            <h2 className="mb-1 text-xl font-bold text-gray-900">Reassign stage approver</h2>
            <p className="mb-4 text-sm text-gray-600">
              Stage {reassignmentStage.stageOrder}: {reassignmentStage.name}
            </p>

            {reassignmentLoading ? (
              <p className="text-sm text-gray-600">Loading eligible replacement approvers…</p>
            ) : reassignmentReview ? (
              <div className="space-y-4">
                <div className="rounded border border-amber-200 bg-amber-50 p-4 text-sm text-gray-800">
                  <p className="font-semibold text-gray-900">Review reassignment</p>
                  <p className="mt-2">
                    Replace{" "}
                    <strong>
                      {reassignmentOptions.find((option) => option.userId === reassignmentOldAssignee)?.displayName ||
                        `User ${reassignmentOldAssignee}`}
                    </strong>{" "}
                    with{" "}
                    <strong>
                      {reassignmentOptions.find((option) => option.userId === reassignmentNewAssignee)?.displayName ||
                        `User ${reassignmentNewAssignee}`}
                    </strong>
                    {" "}for stage {reassignmentStage.stageOrder}.
                  </p>
                  <p className="mt-2">
                    <span className="font-medium">Reason:</span> {reassignmentReason.trim()}
                  </p>
                </div>
                {reassignmentError && (
                  <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                    {reassignmentError}
                    {reassignmentError.toLowerCase().includes("reload") && (
                      <button
                        type="button"
                        onClick={async () => {
                          await loadPayrollRun();
                          closeReassignmentModal();
                        }}
                        className="ml-2 font-semibold underline"
                      >
                        Reload run
                      </button>
                    )}
                  </div>
                )}
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setReassignmentReview(false)}
                    disabled={processing}
                    className="flex-1 rounded border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void submitReassignment()}
                    disabled={processing}
                    className="flex-1 rounded bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700 disabled:bg-gray-400"
                  >
                    {processing ? "Submitting..." : "Confirm reassignment"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {reassignmentError && (
                  <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                    {reassignmentError}
                  </div>
                )}
                <label className="block text-sm font-medium text-gray-700">
                  Current effective assignee
                  <select
                    value={reassignmentOldAssignee ?? ""}
                    onChange={(event) => setReassignmentOldAssignee(event.target.value ? Number(event.target.value) : null)}
                    className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
                  >
                    <option value="">Select an effective assignee</option>
                    {reassignmentStage.effectiveAssignees.map((assigneeId) => {
                      const option = reassignmentOptions.find((item) => item.userId === assigneeId);
                      return (
                        <option key={assigneeId} value={assigneeId}>
                          {option?.displayName || `User ${assigneeId}`}
                          {option?.employeeNumber ? ` (${option.employeeNumber})` : ""}
                        </option>
                      );
                    })}
                  </select>
                </label>
                <label className="block text-sm font-medium text-gray-700">
                  Replacement approver
                  <select
                    value={reassignmentNewAssignee ?? ""}
                    onChange={(event) => setReassignmentNewAssignee(event.target.value ? Number(event.target.value) : null)}
                    className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
                  >
                    <option value="">Select an eligible replacement</option>
                    {reassignmentOptions
                      .filter((option) => option.userId !== reassignmentOldAssignee)
                      .map((option) => (
                        <option key={option.userId} value={option.userId}>
                          {option.displayName || `User ${option.userId}`}
                          {option.employeeNumber ? ` (${option.employeeNumber})` : ""}
                        </option>
                      ))}
                  </select>
                  {reassignmentOptions.filter((option) =>
                    option.userId !== reassignmentOldAssignee &&
                    option.userId !== payrollRun.payrollRun.generatedById
                  ).length === 0 && (
                    <span className="mt-1 block text-sm text-amber-700">
                      No eligible replacement is available for this stage.
                    </span>
                  )}
                </label>
                <label className="block text-sm font-medium text-gray-700">
                  Reassignment reason (required)
                  <textarea
                    value={reassignmentReason}
                    onChange={(event) => setReassignmentReason(event.target.value)}
                    rows={4}
                    maxLength={2000}
                    className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
                    placeholder="Explain why the current approver must be replaced."
                  />
                </label>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={closeReassignmentModal}
                    disabled={processing}
                    className="flex-1 rounded border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!reassignmentOldAssignee || !reassignmentNewAssignee ||
                          !reassignmentReason.trim()) {
                        setReassignmentError("Select an old assignee, replacement approver, and meaningful reason.");
                        return;
                      }
                      setReassignmentError("");
                      setReassignmentReview(true);
                    }}
                    disabled={processing}
                    className="flex-1 rounded bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700 disabled:bg-gray-400"
                  >
                    Review change
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Employee Detail Modal */}
      {showEmployeeModal && selectedEmployee && editedEmployee && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex justify-between items-center">
              <div>
                <h2 className="text-2xl font-bold text-gray-900">{selectedEmployee.employeeName}</h2>
                <p className="text-sm text-gray-600">{selectedEmployee.employeeNumber} • {selectedEmployee.position}</p>
              </div>
              <button
                onClick={closeEmployeeModal}
                className="text-gray-400 hover:text-gray-600 text-2xl"
              >
                ×
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Summary Cards */}
              {isEditing ? (
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="bg-blue-50 rounded-lg p-4">
                    <label className="block text-xs text-blue-600 font-medium mb-2">Basic Salary</label>
                    <input
                      type="number"
                      value={editedEmployee.basicSalary}
                      onChange={(e) => setEditedEmployee({...editedEmployee, basicSalary: parseFloat(e.target.value) || 0})}
                      className="w-full px-2 py-1 border border-blue-300 rounded text-blue-900 font-bold"
                    />
                  </div>
                  <div className="bg-green-50 rounded-lg p-4">
                    <label className="block text-xs text-green-600 font-medium mb-2">Gross Salary</label>
                    <input
                      type="number"
                      value={editedEmployee.grossSalary}
                      onChange={(e) => setEditedEmployee({...editedEmployee, grossSalary: parseFloat(e.target.value) || 0})}
                      className="w-full px-2 py-1 border border-green-300 rounded text-green-900 font-bold"
                    />
                  </div>
                  <div className="bg-red-50 rounded-lg p-4">
                    <label className="block text-xs text-red-600 font-medium mb-2">Total Deductions</label>
                    <input
                      type="number"
                      value={editedEmployee.totalDeductions}
                      onChange={(e) => setEditedEmployee({...editedEmployee, totalDeductions: parseFloat(e.target.value) || 0})}
                      className="w-full px-2 py-1 border border-red-300 rounded text-red-900 font-bold"
                    />
                  </div>
                  <div className="bg-purple-50 rounded-lg p-4">
                    <label className="block text-xs text-purple-600 font-medium mb-2">Net Salary</label>
                    <input
                      type="number"
                      value={editedEmployee.netSalary}
                      onChange={(e) => setEditedEmployee({...editedEmployee, netSalary: parseFloat(e.target.value) || 0})}
                      className="w-full px-2 py-1 border border-purple-300 rounded text-purple-900 font-bold"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="bg-blue-50 rounded-lg p-4">
                    <p className="text-xs text-blue-600 font-medium">Basic Salary</p>
                    <p className="text-lg font-bold text-blue-900">{formatCurrency(editedEmployee.basicSalary)}</p>
                  </div>
                  <div className="bg-green-50 rounded-lg p-4">
                    <p className="text-xs text-green-600 font-medium">Gross Salary</p>
                    <p className="text-lg font-bold text-green-900">{formatCurrency(editedEmployee.grossSalary)}</p>
                  </div>
                  <div className="bg-red-50 rounded-lg p-4">
                    <p className="text-xs text-red-600 font-medium">Total Deductions</p>
                    <p className="text-lg font-bold text-red-900">{formatCurrency(editedEmployee.totalDeductions)}</p>
                  </div>
                  <div className="bg-purple-50 rounded-lg p-4">
                    <p className="text-xs text-purple-600 font-medium">Net Salary</p>
                    <p className="text-lg font-bold text-purple-900">{formatCurrency(editedEmployee.netSalary)}</p>
                  </div>
                </div>
              )}

              {/* Bank Details */}
              <div className="bg-gray-50 rounded-lg p-4">
                <h3 className="text-sm font-semibold text-gray-900 mb-3">Bank Details</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                  <div>
                    <p className="text-gray-600">Bank Name</p>
                    <p className="font-medium text-gray-900">{editedEmployee.bankName || "—"}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Account Number</p>
                    <p className="font-medium text-gray-900">{editedEmployee.bankAccountNumber || "—"}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Account Name</p>
                    <p className="font-medium text-gray-900">{editedEmployee.bankAccountName || "—"}</p>
                  </div>
                </div>
              </div>

              {/* Total Allowances - Editable */}
              <div className="bg-yellow-50 rounded-lg p-4">
                <h3 className="text-sm font-semibold text-gray-900 mb-3">Total Allowances</h3>
                {isEditing ? (
                  <input
                    type="number"
                    value={editedEmployee.totalAllowances}
                    onChange={(e) => setEditedEmployee({...editedEmployee, totalAllowances: parseFloat(e.target.value) || 0})}
                    className="w-full px-3 py-2 border border-yellow-300 rounded text-gray-900 font-bold"
                  />
                ) : (
                  <p className="font-medium text-gray-900">{formatCurrency(editedEmployee.totalAllowances)}</p>
                )}
              </div>

              {/* Attendance Summary */}
              <div className="bg-gray-50 rounded-lg p-4">
                <h3 className="text-sm font-semibold text-gray-900 mb-3">Attendance Summary</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <p className="text-gray-600">Working Days</p>
                    <p className="font-medium text-gray-900">{editedEmployee.workingDaysInPeriod}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Days Present</p>
                    <p className="font-medium text-green-600">{editedEmployee.daysPresent}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Days Absent</p>
                    <p className="font-medium text-yellow-600">{editedEmployee.daysAbsent}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Unpaid Leave</p>
                    <p className="font-medium text-red-600">{editedEmployee.unpaidLeaveDays}</p>
                  </div>
                </div>
              </div>

              {/* Date Joined */}
              <div className="bg-blue-50 rounded-lg p-4">
                <h3 className="text-sm font-semibold text-gray-900 mb-3">Date Joined</h3>
                {isEditing ? (
                  <input
                    type="date"
                    value={editedEmployee.dateOfJoining ? editedEmployee.dateOfJoining.split('T')[0] : ''}
                    onChange={(e) => setEditedEmployee({...editedEmployee, dateOfJoining: e.target.value})}
                    className="w-full px-3 py-2 border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                ) : (
                  <p className="font-medium text-gray-900">
                    {editedEmployee.dateOfJoining ? new Date(editedEmployee.dateOfJoining).toLocaleDateString() : "—"}
                  </p>
                )}
              </div>

              {/* Allowances Breakdown */}
              {editedEmployee.allowanceBreakdown && editedEmployee.allowanceBreakdown.length > 0 && (
                <div className="bg-white rounded-lg border border-gray-200">
                  <div className="px-4 py-3 bg-gray-50 border-b border-gray-200">
                    <h3 className="text-sm font-semibold text-gray-900">Allowances Breakdown</h3>
                  </div>
                  <div className="p-4">
                    <table className="w-full text-sm">
                      <thead className="border-b border-gray-200">
                        <tr>
                          <th className="text-left py-2 text-gray-600 font-medium">Allowance Type</th>
                          <th className="text-right py-2 text-gray-600 font-medium">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {editedEmployee.allowanceBreakdown.map((allowance, index) => (
                          <tr key={index}>
                            <td className="py-2 text-gray-900">
                              {allowance.customAllowanceName || allowance.allowanceType}
                              {allowance.description && (
                                <span className="text-xs text-gray-500 block">{allowance.description}</span>
                              )}
                            </td>
                            <td className="py-2 text-right font-medium text-gray-900">
                              {formatCurrency(allowance.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="border-t-2 border-gray-300">
                        <tr>
                          <td className="py-2 font-semibold text-gray-900">Total Allowances</td>
                          <td className="py-2 text-right font-bold text-gray-900">
                            {formatCurrency(editedEmployee.totalAllowances)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}

              {/* Deductions Breakdown */}
              {editedEmployee.deductionBreakdown && editedEmployee.deductionBreakdown.length > 0 && (
                <div className="bg-white rounded-lg border border-gray-200">
                  <div className="px-4 py-3 bg-gray-50 border-b border-gray-200">
                    <h3 className="text-sm font-semibold text-gray-900">Deductions Breakdown</h3>
                  </div>
                  <div className="p-4">
                    <table className="w-full text-sm">
                      <thead className="border-b border-gray-200">
                        <tr>
                          <th className="text-left py-2 text-gray-600 font-medium">Deduction</th>
                          <th className="text-right py-2 text-gray-600 font-medium">Employee</th>
                          <th className="text-right py-2 text-gray-600 font-medium">Employer</th>
                          <th className="text-right py-2 text-gray-600 font-medium">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {editedEmployee.deductionBreakdown.map((deduction, index) => (
                          <tr key={index}>
                            <td className="py-2 text-gray-900">{deduction.name}</td>
                            <td className="py-2 text-right text-red-600">{formatCurrency(deduction.employeeAmount)}</td>
                            <td className="py-2 text-right text-blue-600">{formatCurrency(deduction.employerAmount)}</td>
                            <td className="py-2 text-right font-medium text-gray-900">{formatCurrency(deduction.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="border-t-2 border-gray-300">
                        <tr>
                          <td className="py-2 font-semibold text-gray-900">Total Deductions</td>
                          <td className="py-2 text-right font-bold text-red-600">
                            {formatCurrency(editedEmployee.totalDeductions)}
                          </td>
                          <td className="py-2 text-right font-bold text-blue-600">
                            {formatCurrency(editedEmployee.employerContributions || 0)}
                          </td>
                          <td className="py-2 text-right font-bold text-gray-900">
                            {formatCurrency(editedEmployee.totalDeductions + (editedEmployee.employerContributions || 0))}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex gap-3 pt-4 border-t border-gray-200">
                <button
                  onClick={closeEmployeeModal}
                  className="flex-1 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  Close
                </button>
                {canEditEmployee && !isEditing && (
                  <button
                    onClick={handleEditEmployee}
                    className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                  >
                    Edit Employee
                  </button>
                )}
                {isEditing && (
                  <>
                    <button
                      onClick={handleCancelEdit}
                      className="flex-1 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSaveEmployee}
                      disabled={processing}
                      className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-gray-400"
                    >
                      {processing ? "Saving..." : "Save Changes"}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
