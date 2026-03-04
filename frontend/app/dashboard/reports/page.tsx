"use client";

import { useState, useEffect } from "react";
import { apiClient } from "@/lib/api";

interface ReportStats {
  totalEmployees: number;
  activeEmployees: number;
  onLeaveToday: number;
  pendingLeaveRequests: number;
  presentToday: number;
  absentToday: number;
  lateToday: number;
  avgAttendanceRate: number;
  totalPayrollThisMonth: number;
  avgSalary: number;
}

export default function ReportsPage() {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<ReportStats | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    loadReports();
  }, []);

  const loadReports = async () => {
    try {
      setLoading(true);
      setError("");

      // Fetch various statistics
      const [employeesRes, leavesRes, attendanceRes] = await Promise.all([
        apiClient.getEmployees().catch(() => ({ data: [] })),
        apiClient.getLeaveRequests().catch(() => ({ data: [] })),
        apiClient.getAttendanceRecords().catch(() => ({ data: [] })),
      ]);

      const employees = Array.isArray(employeesRes) ? employeesRes : [];
      const leaves = Array.isArray(leavesRes) ? leavesRes : [];
      const attendance = Array.isArray(attendanceRes) ? attendanceRes : [];

      const today = new Date().toISOString().split("T")[0];
      const todayAttendance = attendance.filter((a: any) => 
        a.checkInTime?.startsWith(today)
      );

      const reportStats: ReportStats = {
        totalEmployees: employees.length,
        activeEmployees: employees.filter((e: any) => e.status === "active").length,
        onLeaveToday: leaves.filter((l: any) => 
          l.status === "approved" && 
          today >= l.startDate && 
          today <= l.endDate
        ).length,
        pendingLeaveRequests: leaves.filter((l: any) => l.status === "pending").length,
        presentToday: todayAttendance.filter((a: any) => a.status === "present").length,
        absentToday: todayAttendance.filter((a: any) => a.status === "absent").length,
        lateToday: todayAttendance.filter((a: any) => a.status === "late").length,
        avgAttendanceRate: todayAttendance.length > 0 
          ? Math.round((todayAttendance.filter((a: any) => a.status === "present").length / todayAttendance.length) * 100)
          : 0,
        totalPayrollThisMonth: 0, // Would need payroll data
        avgSalary: employees.length > 0 
          ? Math.round(employees.reduce((sum: number, e: any) => sum + (e.salary || 0), 0) / employees.length)
          : 0,
      };

      setStats(reportStats);
    } catch (err: any) {
      setError(err.message || "Failed to load reports");
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-gray-600">Loading reports...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700">
          {error}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">HR Reports & Analytics</h1>
        <p className="text-gray-600 mt-1">Comprehensive overview of workforce metrics</p>
      </div>

      {/* Employee Statistics */}
      <div className="mb-8">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Employee Overview</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-white rounded-lg shadow p-6 border-l-4 border-blue-500">
            <div className="text-sm text-gray-600 mb-1">Total Employees</div>
            <div className="text-3xl font-bold text-gray-900">{stats?.totalEmployees || 0}</div>
          </div>
          <div className="bg-white rounded-lg shadow p-6 border-l-4 border-green-500">
            <div className="text-sm text-gray-600 mb-1">Active Employees</div>
            <div className="text-3xl font-bold text-gray-900">{stats?.activeEmployees || 0}</div>
          </div>
          <div className="bg-white rounded-lg shadow p-6 border-l-4 border-yellow-500">
            <div className="text-sm text-gray-600 mb-1">On Leave Today</div>
            <div className="text-3xl font-bold text-gray-900">{stats?.onLeaveToday || 0}</div>
          </div>
          <div className="bg-white rounded-lg shadow p-6 border-l-4 border-orange-500">
            <div className="text-sm text-gray-600 mb-1">Pending Leave Requests</div>
            <div className="text-3xl font-bold text-gray-900">{stats?.pendingLeaveRequests || 0}</div>
          </div>
        </div>
      </div>

      {/* Attendance Statistics */}
      <div className="mb-8">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Today's Attendance</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-white rounded-lg shadow p-6">
            <div className="text-sm text-gray-600 mb-1">Present</div>
            <div className="text-3xl font-bold text-green-600">{stats?.presentToday || 0}</div>
          </div>
          <div className="bg-white rounded-lg shadow p-6">
            <div className="text-sm text-gray-600 mb-1">Absent</div>
            <div className="text-3xl font-bold text-red-600">{stats?.absentToday || 0}</div>
          </div>
          <div className="bg-white rounded-lg shadow p-6">
            <div className="text-sm text-gray-600 mb-1">Late</div>
            <div className="text-3xl font-bold text-orange-600">{stats?.lateToday || 0}</div>
          </div>
          <div className="bg-white rounded-lg shadow p-6">
            <div className="text-sm text-gray-600 mb-1">Attendance Rate</div>
            <div className="text-3xl font-bold text-blue-600">{stats?.avgAttendanceRate || 0}%</div>
          </div>
        </div>
      </div>

      {/* Financial Overview */}
      <div className="mb-8">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Financial Overview</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white rounded-lg shadow p-6 border-l-4 border-purple-500">
            <div className="text-sm text-gray-600 mb-1">Average Salary</div>
            <div className="text-3xl font-bold text-gray-900">
              KSh {(stats?.avgSalary || 0).toLocaleString()}
            </div>
          </div>
          <div className="bg-white rounded-lg shadow p-6 border-l-4 border-indigo-500">
            <div className="text-sm text-gray-600 mb-1">Total Monthly Payroll</div>
            <div className="text-3xl font-bold text-gray-900">
              KSh {((stats?.activeEmployees || 0) * (stats?.avgSalary || 0)).toLocaleString()}
            </div>
            <div className="text-xs text-gray-500 mt-1">Estimated based on active employees</div>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Report Actions</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            className="px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition font-medium"
            onClick={() => window.print()}
          >
            📄 Print Report
          </button>
          <button
            className="px-4 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition font-medium"
            onClick={loadReports}
          >
            🔄 Refresh Data
          </button>
          <button
            className="px-4 py-3 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition font-medium"
            onClick={() => alert("Export feature coming soon")}
          >
            📊 Export to Excel
          </button>
        </div>
      </div>
    </div>
  );
}
