"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { LeaveRequest } from "@/lib/types";

interface LeaveRequestData {
  id: number;
  employeeId: number;
  employeeName: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  approvedDays?: number;
  approvalReason?: string;
  reason: string;
  status: string;
  createdAt: string;
}

export default function LeaveRequestsPage() {
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestData[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("all");
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [showApprovalDialog, setShowApprovalDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [selectedLeaveId, setSelectedLeaveId] = useState<number | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [selectedLeaveName, setSelectedLeaveName] = useState("");
  const [approvedDays, setApprovedDays] = useState<number | null>(null);
  const [approvalReason, setApprovalReason] = useState("");
  const [originalDays, setOriginalDays] = useState<number>(0);
  const [editAction, setEditAction] = useState<"edit" | "recall">("edit");
  const [editReason, setEditReason] = useState("");
  const [newApprovedDays, setNewApprovedDays] = useState<number | null>(null);

  useEffect(() => {
    loadLeaveRequests();
  }, []);

  const loadLeaveRequests = async () => {
    try {
      setLoading(true);
      const response: any = await apiClient.getLeaveRequests();
      setLeaveRequests(response.leaveRequests || []);
    } catch (error) {
    } finally {
      setLoading(false);
    }
  };

  const handleReview = async (id: number, status: "approved" | "rejected") => {
    if (status === "rejected") {
      // Show rejection dialog
      const request = leaveRequests.find(r => r.id === id);
      setSelectedLeaveId(id);
      setSelectedLeaveName(request?.employeeName || "Employee");
      setShowRejectDialog(true);
      return;
    }

    // For approval, show approval dialog to allow reducing days
    if (status === "approved") {
      const request = leaveRequests.find(r => r.id === id);
      setSelectedLeaveId(id);
      setSelectedLeaveName(request?.employeeName || "Employee");
      setOriginalDays(request?.days || 0);
      // Use existing approved days if available, otherwise use requested days
      setApprovedDays(request?.approvedDays ?? request?.days ?? 0);
      setApprovalReason(request?.approvalReason || "");
      setShowApprovalDialog(true);
      return;
    }
  };

  const handleConfirmApproval = async () => {
    if (!selectedLeaveId || approvedDays === null || approvedDays <= 0) {
      alert("Please provide valid approved days");
      return;
    }

    if (approvedDays > originalDays) {
      alert("Approved days cannot exceed requested days");
      return;
    }

    try {
      await apiClient.reviewLeaveRequest(selectedLeaveId, "approved", undefined, approvedDays, approvalReason);
      setShowApprovalDialog(false);
      setSelectedLeaveId(null);
      setApprovedDays(null);
      setApprovalReason("");
      setSelectedLeaveName("");
      await loadLeaveRequests();
    } catch (error: any) {
      alert(error.message || "Failed to approve leave request");
    }
  };

  const handleConfirmRejection = async () => {
    if (!selectedLeaveId || !rejectionReason.trim()) {
      alert("Please provide a rejection reason");
      return;
    }

    try {
      await apiClient.reviewLeaveRequest(selectedLeaveId, "rejected", rejectionReason);
      setShowRejectDialog(false);
      setSelectedLeaveId(null);
      setRejectionReason("");
      setSelectedLeaveName("");
      await loadLeaveRequests();
    } catch (error: any) {
      alert(error.message || "Failed to reject leave request");
    }
  };

  const handleEditLeave = (id: number, action: "edit" | "recall") => {
    const request = leaveRequests.find(r => r.id === id);
    if (!request) return;

    setSelectedLeaveId(id);
    setSelectedLeaveName(request.employeeName);
    setOriginalDays(request.approvedDays ?? request.days);
    setNewApprovedDays(request.approvedDays ?? request.days);
    setEditAction(action);
    setEditReason("");
    setShowEditDialog(true);
  };

  const handleConfirmEdit = async () => {
    if (!selectedLeaveId) return;

    if (editAction === "edit" && (newApprovedDays === null || newApprovedDays <= 0 || newApprovedDays > originalDays)) {
      alert("Please provide valid approved days");
      return;
    }

    if (editAction === "recall" && !editReason.trim()) {
      alert("Please provide a reason for recalling the leave");
      return;
    }

    try {
      await apiClient.editLeaveApproval(selectedLeaveId, editAction, newApprovedDays || 0, editReason);
      setShowEditDialog(false);
      setSelectedLeaveId(null);
      setEditReason("");
      setNewApprovedDays(null);
      await loadLeaveRequests();
    } catch (error: any) {
      alert(error.message || "Failed to update leave request");
    }
  };

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case "approved":
        return "bg-green-100 text-green-800";
      case "rejected":
        return "bg-red-100 text-red-800";
      case "pending":
        return "bg-yellow-100 text-yellow-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const getLeaveTypeColor = (type: string) => {
    switch (type.toLowerCase()) {
      case "annual":
        return "bg-blue-100 text-blue-800";
      case "sick":
        return "bg-purple-100 text-purple-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  const filteredRequests = leaveRequests.filter((request) => {
    if (filter === "all") return true;
    return request.status.toLowerCase() === filter;
  });

  const pendingCount = leaveRequests.filter(
    (r) => r.status.toLowerCase() === "pending"
  ).length;
  const approvedCount = leaveRequests.filter(
    (r) => r.status.toLowerCase() === "approved"
  ).length;
  const rejectedCount = leaveRequests.filter(
    (r) => r.status.toLowerCase() === "rejected"
  ).length;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-lg text-gray-600">Loading leave requests...</div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-8 mt-8 flex flex-col gap-4 text-center md:grid md:grid-cols-3 md:items-center">
        <div></div>
        <div className="text-center">
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold bg-gradient-to-r from-gray-900 via-[#9d6a0d] to-gray-900 bg-clip-text text-transparent">
            Leave Requests
          </h1>
          <p className="text-gray-600 mt-2 text-sm sm:text-base">Review and manage leave applications</p>
        </div>
        <div className="flex justify-center md:justify-end"></div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6 mb-8">
        <div
          className={`bg-white rounded-lg shadow p-6 cursor-pointer transition-all ${
            filter === "all" ? "ring-2 ring-[#e6b42b]" : "hover:shadow-lg"
          }`}
          onClick={() => setFilter("all")}
        >
          <div className="text-sm text-gray-600 mb-1">All Requests</div>
          <div className="text-3xl font-bold text-gray-900">
            {leaveRequests.length}
          </div>
        </div>
        <div
          className={`bg-white rounded-lg shadow p-6 cursor-pointer transition-all ${
            filter === "pending" ? "ring-2 ring-[#e6b42b]" : "hover:shadow-lg"
          }`}
          onClick={() => setFilter("pending")}
        >
          <div className="text-sm text-gray-600 mb-1">Pending</div>
          <div className="text-3xl font-bold text-yellow-600">
            {pendingCount}
          </div>
        </div>
        <div
          className={`bg-white rounded-lg shadow p-6 cursor-pointer transition-all ${
            filter === "approved" ? "ring-2 ring-[#e6b42b]" : "hover:shadow-lg"
          }`}
          onClick={() => setFilter("approved")}
        >
          <div className="text-sm text-gray-600 mb-1">Approved</div>
          <div className="text-3xl font-bold text-green-600">
            {approvedCount}
          </div>
        </div>
        <div
          className={`bg-white rounded-lg shadow p-6 cursor-pointer transition-all ${
            filter === "rejected" ? "ring-2 ring-[#e6b42b]" : "hover:shadow-lg"
          }`}
          onClick={() => setFilter("rejected")}
        >
          <div className="text-sm text-gray-600 mb-1">Rejected</div>
          <div className="text-3xl font-bold text-red-600">{rejectedCount}</div>
        </div>
      </div>

      {/* Leave Requests Table */}
      <div className="bg-white rounded-lg shadow overflow-hidden border border-gray-200">
        <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gradient-to-r from-gray-900 to-gray-800">
            <tr>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Employee
              </th>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Leave Type
              </th>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Start Date
              </th>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                End Date
              </th>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Days
              </th>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Reason
              </th>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Status
              </th>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {filteredRequests.map((request, index) => {
              const effectiveApprovedDays = request.approvedDays ?? request.days;
              return (
                <tr key={request.id} className={`${index % 2 === 0 ? 'bg-white' : 'bg-gray-50'} hover:bg-purple-50/50 transition duration-200`}>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm font-medium text-gray-900">
                      {request.employeeName}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${getLeaveTypeColor(
                        request.leaveType
                      )}`}
                    >
                      {request.leaveType}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {formatDate(request.startDate)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {formatDate(request.endDate)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    <div className="flex items-center gap-2">
                      <span>
                        {effectiveApprovedDays}
                        {effectiveApprovedDays === 1 ? " day" : " days"}
                      </span>
                      {(request.approvedDays != null || request.status.toLowerCase() === 'approved') && (
                        <div className="group relative">
                          <span className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-xs font-semibold cursor-help ${
                            effectiveApprovedDays < request.days 
                              ? 'bg-yellow-100 text-yellow-700' 
                              : 'bg-green-100 text-green-700'
                          }`}>
                            ✓
                          </span>
                          <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 hidden group-hover:block bg-gray-900 text-white text-xs rounded py-2 px-3 whitespace-nowrap z-10">
                            Requested: {request.days} days
                            <br />
                            Approved: {effectiveApprovedDays} days
                            {request.approvalReason && (
                              <>
                                <br />
                                Reason: {request.approvalReason}
                              </>
                            )}
                            <div className="absolute top-full left-1/2 transform -translate-x-1/2 w-2 h-2 bg-gray-900"></div>
                          </div>
                        </div>
                      )}
                    </div>
                  </td>
                <td className="px-6 py-4 text-sm text-gray-900 max-w-xs">
                  <div className="truncate" title={request.reason}>
                    {request.reason}
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span
                    className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${getStatusColor(
                      request.status
                    )}`}
                  >
                    {request.status}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                  {request.status.toLowerCase() === "pending" && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleReview(request.id, "approved")}
                        className="text-green-600 hover:text-green-900"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => handleReview(request.id, "rejected")}
                        className="text-red-600 hover:text-red-900"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                  {request.status.toLowerCase() === "approved" && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleEditLeave(request.id, "edit")}
                        className="text-blue-600 hover:text-blue-900"
                        title="Edit approved days"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleEditLeave(request.id, "recall")}
                        className="text-orange-600 hover:text-orange-900"
                        title="Recall leave"
                      >
                        Recall
                      </button>
                    </div>
                  )}
                  {request.status.toLowerCase() !== "pending" && request.status.toLowerCase() !== "approved" && (
                    <span className="text-gray-400">-</span>
                  )}
                </td>
              </tr>
            );
          })}
          </tbody>
        </table>
      </div>

      {filteredRequests.length === 0 && (
        <div className="text-center py-12 text-gray-500">
          No {filter !== "all" ? filter : ""} leave requests found.
        </div>
      )}
    </div>

      {/* Rejection Dialog */}
      {showRejectDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
            <h3 className="text-xl font-semibold text-gray-900 mb-4">
              Reject Leave Request
            </h3>
            <p className="text-gray-600 mb-4">
              Provide a reason for rejecting {selectedLeaveName}'s leave request:
            </p>
            <textarea
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Enter reason..."
              className="w-full border border-gray-300 rounded-lg px-3 py-2 min-h-[100px] focus:outline-none focus:ring-2 focus:ring-red-500"
            />
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => {
                  setShowRejectDialog(false);
                  setSelectedLeaveId(null);
                  setRejectionReason("");
                  setSelectedLeaveName("");
                }}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmRejection}
                disabled={!rejectionReason.trim()}
                className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Approval Dialog - Allow reducing leave days */}
      {showApprovalDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
            <h3 className="text-xl font-semibold text-gray-900 mb-4">
              Approve Leave Request
            </h3>
            <p className="text-gray-600 mb-4">
              Review and approve {selectedLeaveName}'s leave request:
            </p>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Requested Days: <span className="font-bold text-lg">{originalDays}</span>
                </label>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Approved Days
                </label>
                <input
                  type="number"
                  min="1"
                  max={originalDays}
                  value={approvedDays || ""}
                  onChange={(e) => setApprovedDays(e.target.value ? parseInt(e.target.value) : null)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-green-500"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Leave blank or enter same as requested to approve all days
                </p>
              </div>

              {approvedDays !== null && approvedDays < originalDays && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Reason for Reducing Days
                  </label>
                  <textarea
                    value={approvalReason}
                    onChange={(e) => setApprovalReason(e.target.value)}
                    placeholder="E.g., Employee requested partial approval, etc."
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 min-h-[80px] focus:outline-none focus:ring-2 focus:ring-green-500"
                  />
                </div>
              )}
            </div>

            <div className="flex gap-3 mt-6">
              <button
                onClick={() => {
                  setShowApprovalDialog(false);
                  setSelectedLeaveId(null);
                  setApprovedDays(null);
                  setApprovalReason("");
                  setSelectedLeaveName("");
                }}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmApproval}
                disabled={approvedDays === null || approvedDays <= 0}
                className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
              >
                Approve
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit/Recall Dialog */}
      {showEditDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
            <h3 className="text-xl font-semibold text-gray-900 mb-4">
              {editAction === "recall" ? "Recall Leave Request" : "Edit Leave Approval"}
            </h3>
            
            <div className="space-y-4">
              {editAction === "edit" ? (
                <>
                  <p className="text-gray-600">
                    Modify {selectedLeaveName}'s approved leave days:
                  </p>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Current Approved Days: <span className="font-bold text-lg">{originalDays}</span>
                    </label>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      New Approved Days
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={originalDays}
                      value={newApprovedDays || ""}
                      onChange={(e) => setNewApprovedDays(e.target.value ? parseInt(e.target.value) : null)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Reason for Change (Optional)
                    </label>
                    <textarea
                      value={editReason}
                      onChange={(e) => setEditReason(e.target.value)}
                      placeholder="E.g., Employee request, operational needs, etc."
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 min-h-[80px] focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </>
              ) : (
                <>
                  <p className="text-gray-600 mb-4">
                    This will recall the approved leave, refund all {originalDays} day(s) to {selectedLeaveName}'s balance, and send a notification.
                  </p>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Reason for Recall
                    </label>
                    <textarea
                      value={editReason}
                      onChange={(e) => setEditReason(e.target.value)}
                      placeholder="E.g., Business requirement, resource needs, etc."
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 min-h-[80px] focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="flex gap-3 mt-6">
              <button
                onClick={() => {
                  setShowEditDialog(false);
                  setSelectedLeaveId(null);
                  setEditReason("");
                  setNewApprovedDays(null);
                  setSelectedLeaveName("");
                }}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmEdit}
                disabled={editAction === "edit" && (newApprovedDays === null || newApprovedDays <= 0)}
                className={`flex-1 px-4 py-2 text-white rounded-lg ${
                  editAction === "recall"
                    ? "bg-orange-600 hover:bg-orange-700"
                    : "bg-blue-600 hover:bg-blue-700"
                } disabled:bg-gray-300 disabled:cursor-not-allowed`}
              >
                {editAction === "recall" ? "Recall Leave" : "Update Approval"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
