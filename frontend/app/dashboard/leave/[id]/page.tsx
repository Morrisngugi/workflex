"use client";

import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import { apiClient } from "@/lib/api";
import Link from "next/link";

interface LeaveRequestDetail {
  id: number;
  employeeId: number;
  employeeName: string;
  employeeEmail?: string;
  employeeDepartment?: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: string;
  createdAt: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
}

export default function LeaveDetailPage() {
  const router = useRouter();
  const params = useParams();
  const leaveId = params.id as string;

  const [leave, setLeave] = useState<LeaveRequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    loadLeaveDetails();
  }, [leaveId]);

  const loadLeaveDetails = async () => {
    try {
      setLoading(true);
      setError("");
      const response: any = await apiClient.getLeaveRequests();
      const allLeaves = response.leaveRequests || [];
      const foundLeave = allLeaves.find((l: any) => l.id === parseInt(leaveId));
      
      if (foundLeave) {
        setLeave(foundLeave);
      } else {
        setError("Leave request not found");
      }
    } catch (err: any) {
      setError(err.message || "Failed to load leave details");
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async () => {
    if (!confirm("Are you sure you want to approve this leave request?")) return;

    setProcessing(true);
    try {
      await apiClient.reviewLeaveRequest(parseInt(leaveId), "approved");
      router.push("/dashboard/leave");
    } catch (err: any) {
      alert(err.message || "Failed to approve leave request");
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = () => {
    setShowRejectDialog(true);
  };

  const handleConfirmRejection = async () => {
    if (!rejectionReason.trim()) {
      alert("Please provide a rejection reason");
      return;
    }

    setProcessing(true);
    try {
      await apiClient.reviewLeaveRequest(parseInt(leaveId), "rejected", rejectionReason);
      router.push("/dashboard/leave");
    } catch (err: any) {
      alert(err.message || "Failed to reject leave request");
      setProcessing(false);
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
        return "bg-red-100 text-red-800";
      case "personal":
        return "bg-purple-100 text-purple-800";
      case "emergency":
        return "bg-orange-100 text-orange-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-gray-600">Loading leave details...</div>
      </div>
    );
  }

  if (error || !leave) {
    return (
      <div className="p-6">
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4">
          <p className="text-red-700">{error || "Leave request not found"}</p>
        </div>
        <Link href="/dashboard/leave" className="text-blue-600 hover:underline">
          ← Back to Leave Requests
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto p-6">
      {/* Header */}
      <div className="mb-6">
        <Link href="/dashboard/leave" className="text-blue-600 hover:underline mb-4 inline-block">
          ← Back to Leave Requests
        </Link>
        <h1 className="text-3xl font-bold text-gray-900">Leave Request Details</h1>
      </div>

      {/* Main Card */}
      <div className="bg-white rounded-lg shadow-lg overflow-hidden">
        {/* Header Section */}
        <div className="bg-gradient-to-r from-blue-500 to-blue-600 px-6 py-4 text-white">
          <div className="flex justify-between items-start">
            <div>
              <h2 className="text-2xl font-bold">{leave.employeeName}</h2>
              {leave.employeeEmail && (
                <p className="text-blue-100 mt-1">{leave.employeeEmail}</p>
              )}
              {leave.employeeDepartment && (
                <p className="text-blue-100 text-sm">{leave.employeeDepartment}</p>
              )}
            </div>
            <div className="text-right">
              <span className={`px-3 py-1 rounded-full text-sm font-semibold ${getStatusColor(leave.status)}`}>
                {leave.status}
              </span>
            </div>
          </div>
        </div>

        {/* Details Section */}
        <div className="p-6 space-y-6">
          {/* Leave Information */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="text-sm font-medium text-gray-500">Leave Type</label>
              <div className="mt-1">
                <span className={`inline-block px-3 py-1 rounded-full text-sm font-semibold ${getLeaveTypeColor(leave.leaveType)}`}>
                  {leave.leaveType}
                </span>
              </div>
            </div>

            <div>
              <label className="text-sm font-medium text-gray-500">Duration</label>
              <p className="mt-1 text-lg font-semibold text-gray-900">
                {leave.days} {leave.days === 1 ? "day" : "days"}
              </p>
            </div>

            <div>
              <label className="text-sm font-medium text-gray-500">Start Date</label>
              <p className="mt-1 text-lg font-semibold text-gray-900">
                {new Date(leave.startDate).toLocaleDateString("en-US", {
                  weekday: "short",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </p>
            </div>

            <div>
              <label className="text-sm font-medium text-gray-500">End Date</label>
              <p className="mt-1 text-lg font-semibold text-gray-900">
                {new Date(leave.endDate).toLocaleDateString("en-US", {
                  weekday: "short",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </p>
            </div>

            <div>
              <label className="text-sm font-medium text-gray-500">Submitted On</label>
              <p className="mt-1 text-lg font-semibold text-gray-900">
                {new Date(leave.createdAt).toLocaleDateString("en-US", {
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </p>
            </div>

            <div>
              <label className="text-sm font-medium text-gray-500">Request ID</label>
              <p className="mt-1 text-lg font-semibold text-gray-900">#{leave.id}</p>
            </div>
          </div>

          {/* Reason Section */}
          <div className="border-t pt-6">
            <label className="text-sm font-medium text-gray-500">Reason for Leave</label>
            <div className="mt-2 bg-gray-50 rounded-lg p-4 border border-gray-200">
              <p className="text-gray-900 whitespace-pre-wrap">{leave.reason}</p>
            </div>
          </div>

          {/* Approval/Rejection Info */}
          {leave.status.toLowerCase() !== "pending" && (
            <div className="border-t pt-6">
              <label className="text-sm font-medium text-gray-500">
                {leave.status === "Approved" ? "Approval" : "Rejection"} Details
              </label>
              <div className="mt-2 space-y-2">
                {leave.approvedBy && (
                  <p className="text-gray-900">
                    <span className="font-medium">Processed by:</span> {leave.approvedBy}
                  </p>
                )}
                {leave.approvedAt && (
                  <p className="text-gray-900">
                    <span className="font-medium">Date:</span>{" "}
                    {new Date(leave.approvedAt).toLocaleString()}
                  </p>
                )}
                {leave.rejectionReason && (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-3 mt-2">
                    <p className="text-sm font-medium text-red-800">Rejection Reason:</p>
                    <p className="text-red-700 mt-1">{leave.rejectionReason}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Action Buttons - Only for Pending Requests */}
          {leave.status.toLowerCase() === "pending" && (
            <div className="border-t pt-6 flex gap-4">
              <button
                onClick={handleApprove}
                disabled={processing}
                className="flex-1 px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {processing ? "Processing..." : "✓ Approve Leave"}
              </button>
              <button
                onClick={handleReject}
                disabled={processing}
                className="flex-1 px-6 py-3 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
              >
                ✗ Reject Leave
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Rejection Dialog */}
      {showRejectDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg max-w-md w-full p-6">
            <h3 className="text-xl font-bold text-gray-900 mb-4">Reject Leave Request</h3>
            <p className="text-gray-600 mb-4">
              Please provide a reason for rejecting {leave.employeeName}'s leave request:
            </p>
            <textarea
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              className="w-full border border-gray-300 rounded-lg p-3 min-h-[120px] focus:ring-2 focus:ring-red-500 focus:border-transparent"
              placeholder="Enter rejection reason..."
              disabled={processing}
            />
            <div className="flex gap-3 mt-4">
              <button
                onClick={() => {
                  setShowRejectDialog(false);
                  setRejectionReason("");
                }}
                disabled={processing}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors font-medium disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmRejection}
                disabled={processing || !rejectionReason.trim()}
                className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {processing ? "Processing..." : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
