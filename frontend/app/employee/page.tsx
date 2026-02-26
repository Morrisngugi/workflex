"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";

export default function EmployeeOverviewPage() {
  const [profile, setProfile] = useState<any>(null);
  const [weekly, setWeekly] = useState<any>(null);
  const [leaveBalance, setLeaveBalance] = useState<any>(null);
  const [latestPayslip, setLatestPayslip] = useState<any>(null);
  const [notifications, setNotifications] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [p, w, lb, myPs, notif] = await Promise.all([
          apiClient.getProfile(),
          apiClient.getEmployeeWeeklyAttendance(),
          apiClient.getEmployeeLeaveBalance(),
          apiClient.getMyPayslips(),
          apiClient.getEmployeeNotifications(),
        ]);
        setProfile(p);
        setWeekly(w);
        setLeaveBalance(lb);
        setNotifications(notif);
        setLatestPayslip(myPs.payslips[0] || null);
      } catch (e: any) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#e6b42b]"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-xl p-6 border border-blue-200">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium text-blue-900">Welcome</h3>
            <span className="text-2xl">👋</span>
          </div>
          <p className="text-lg font-semibold text-blue-800">{profile?.name}</p>
          <p className="text-xs text-blue-700 mt-1">{profile?.email}</p>
        </div>

        <div className="bg-gradient-to-br from-green-50 to-green-100 rounded-xl p-6 border border-green-200">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium text-green-900">Weekly Attendance</h3>
            <span className="text-2xl">📅</span>
          </div>
          <p className="text-3xl font-bold text-green-700">{weekly?.presentDays ?? 0}/{weekly?.totalWorkingDays ?? 0}</p>
          <p className="text-xs text-green-700 mt-1">Present / Working days</p>
        </div>

        <div className="bg-gradient-to-br from-purple-50 to-purple-100 rounded-xl p-6 border border-purple-200">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium text-purple-900">Leave Balance</h3>
            <span className="text-2xl">🏖️</span>
          </div>
          <p className="text-lg font-bold text-purple-900">Annual: {leaveBalance?.annualLeavesAvailable ?? 0} days</p>
          <p className="text-sm text-purple-800">Sick: {leaveBalance?.sickLeavesAvailable ?? 0} days</p>
        </div>

        <div className="bg-gradient-to-br from-yellow-50 to-yellow-100 rounded-xl p-6 border border-yellow-200">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium text-yellow-900">Notifications</h3>
            <span className="text-2xl">🔔</span>
          </div>
          <p className="text-3xl font-bold text-yellow-700">{notifications?.unreadCount ?? 0}</p>
          <p className="text-xs text-yellow-700 mt-1">Unread alerts</p>
        </div>
      </div>

      {/* Latest payslip */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
        <h2 className="text-2xl font-bold text-gray-900 mb-4">Latest Payslip</h2>
        {!latestPayslip ? (
          <p className="text-gray-600">No payslips yet.</p>
        ) : (
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold text-gray-900">Period</p>
              <p className="text-sm text-gray-700">
                {new Date(latestPayslip.payPeriodStart).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })} — {new Date(latestPayslip.payPeriodEnd).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}
              </p>
              <p className="text-sm text-gray-700 mt-1">Net: {(latestPayslip.netSalary || 0).toLocaleString()}</p>
            </div>
            <div>
              <a
                href={`/employee/payslips`}
                className="px-4 py-2 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white rounded-lg"
              >
                View All Payslips
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <a href="/employee/attendance" className="p-4 bg-gradient-to-br from-blue-50 to-blue-100 border border-blue-200 rounded-lg hover:shadow-md transition text-left">
          <div className="text-2xl mb-2">⏱️</div>
          <div className="font-semibold text-gray-900">Attendance</div>
          <div className="text-sm text-gray-600 mt-1">Check in/out and view history</div>
        </a>
        <a href="/employee/leave" className="p-4 bg-gradient-to-br from-green-50 to-green-100 border border-green-200 rounded-lg hover:shadow-md transition text-left">
          <div className="text-2xl mb-2">📝</div>
          <div className="font-semibold text-gray-900">Leave Requests</div>
          <div className="text-sm text-gray-600 mt-1">Submit and track leave</div>
        </a>
        <a href="/employee/holidays" className="p-4 bg-gradient-to-br from-yellow-50 to-yellow-100 border border-yellow-200 rounded-lg hover:shadow-md transition text-left">
          <div className="text-2xl mb-2">🎉</div>
          <div className="font-semibold text-gray-900">Holidays</div>
          <div className="text-sm text-gray-600 mt-1">View upcoming holidays</div>
        </a>
      </div>
    </div>
  );
}
