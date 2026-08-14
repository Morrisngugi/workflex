"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";

export default function EmployeeLeavePage() {
  const [balance, setBalance] = useState<any>(null);
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [type, setType] = useState<string>("Annual");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [reason, setReason] = useState<string>("");

  const refresh = async () => {
    const [b, r] = await Promise.all([
      apiClient.getEmployeeLeaveBalance(),
      apiClient.getMyLeaveRequests(),
    ]);
    setBalance(b);
    setRequests(r.leaveRequests || []);
  };

  useEffect(() => {
    (async () => {
      try {
        await refresh();
      } catch (e: any) {
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleSubmit = async () => {
    if (!type || !startDate || !endDate || !reason) {
      alert("Please fill all fields");
      return;
    }
    try {
      setSubmitting(true);
      await apiClient.createMyLeaveRequest({ type, startDate, endDate, reason });
      await refresh();
      setType("Annual");
      setStartDate("");
      setEndDate("");
      setReason("");
      alert("Leave request submitted");
    } catch (e: any) {
      alert(e?.message || "Failed to submit leave request");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#e6b42b]"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
        <h2 className="text-2xl font-bold text-gray-900 mb-4">Leave Balance</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
          <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
            <p className="text-sm text-blue-700">Annual Available</p>
            <p className="text-2xl font-bold text-blue-900">{balance?.annualLeavesAvailable ?? 0}</p>
          </div>
          <div className="bg-purple-50 p-4 rounded-lg border border-purple-200">
            <p className="text-sm text-purple-700">Sick Available</p>
            <p className="text-2xl font-bold text-purple-900">{balance?.sickLeavesAvailable ?? 0}</p>
          </div>
          <div className="bg-yellow-50 p-4 rounded-lg border border-yellow-200">
            <p className="text-sm text-yellow-700">Pending</p>
            <p className="text-2xl font-bold text-yellow-900">{(balance?.annualLeavesPending ?? 0) + (balance?.sickLeavesPending ?? 0)}</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
        <h3 className="text-xl font-semibold text-gray-900 mb-4">Submit Leave Request</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-sm text-gray-600 mb-1">Type</label>
            <select value={type} onChange={(e) => setType(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2">
              <option>Annual</option>
              <option>Sick</option>
            </select>
          </div>
          <div>
            <label className="block text-sm text-gray-600 mb-1">Start Date</label>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block text-sm text-gray-600 mb-1">End Date</label>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block text-sm text-gray-600 mb-1">Reason</label>
            <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Brief reason" className="w-full border border-gray-300 rounded-lg px-3 py-2" />
          </div>
        </div>
        <div className="mt-4">
          <button onClick={handleSubmit} disabled={submitting} className="px-4 py-2 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white rounded-lg">
            {submitting ? "Submitting…" : "Submit Request"}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
        <h3 className="text-xl font-semibold text-gray-900 mb-4">My Requests</h3>
        {requests.length === 0 ? (
          <p className="text-gray-600">No leave requests yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full bg-white border rounded-lg">
              <thead>
                <tr className="bg-gray-50 text-left text-sm text-gray-600">
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">Days</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r: any) => {
                  const effectiveApprovedDays = r.approvedDays ?? r.days;
                  return (
                    <tr key={r.id} className="border-t">
                      <td className="px-4 py-3 text-sm text-gray-700">{r.leaveType}</td>
                      <td className="px-4 py-3 text-sm text-gray-700">{r.startDate} — {r.endDate}</td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <div className="flex items-center gap-2">
                          <span>
                            {effectiveApprovedDays}
                          </span>
                          {(r.approvedDays != null || r.status.toLowerCase() === 'approved') && (
                            <div className="group relative">
                              <span className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-xs cursor-help ${
                                effectiveApprovedDays < r.days 
                                  ? 'bg-yellow-100 text-yellow-700' 
                                  : 'bg-green-100 text-green-700'
                              }`}>
                                ✓
                              </span>
                              <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 hidden group-hover:block bg-gray-900 text-white text-xs rounded py-2 px-3 whitespace-nowrap z-10">
                                Requested: {r.days} days
                                <br />
                                Approved: {effectiveApprovedDays} days
                                {r.approvalReason && (
                                  <>
                                    <br />
                                    Reason: {r.approvalReason}
                                  </>
                                )}
                                <div className="absolute top-full left-1/2 transform -translate-x-1/2 w-2 h-2 bg-gray-900"></div>
                              </div>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                          r.status.toLowerCase() === 'approved' ? 'bg-green-100 text-green-800' :
                          r.status.toLowerCase() === 'pending' ? 'bg-blue-100 text-blue-800' :
                          'bg-red-100 text-red-800'
                        }`}>{r.status}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
