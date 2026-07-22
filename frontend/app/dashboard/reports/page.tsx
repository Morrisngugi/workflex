"use client";

import { useState, useEffect } from "react";

const NAIROBI_TIMEZONE = "Africa/Nairobi";
import { apiClient } from "@/lib/api";
import { formatCurrency } from "@/lib/currencyUtils";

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
      const [employeesRes, leavesRes, attendanceRes, payrollRes] = await Promise.all([
        apiClient.getEmployees().catch(() => ({ employees: [] })),
        apiClient.getLeaveRequests().catch(() => ({ leaveRequests: [] })),
        apiClient.getAttendanceRecords().catch(() => ({ attendance: [] })),
        apiClient.getPayrollRuns().catch(() => []),
      ]);

      // Extract data from API responses
      const employees = Array.isArray(employeesRes) ? employeesRes : (Array.isArray(employeesRes?.employees) ? employeesRes.employees : []);
      const leaves = Array.isArray(leavesRes?.leaveRequests) ? leavesRes.leaveRequests : [];
      const attendance = Array.isArray(attendanceRes?.attendance) ? attendanceRes.attendance : [];
      const payrolls = Array.isArray(payrollRes) ? payrollRes : [];

      const today = new Date().toLocaleDateString("en-CA", { timeZone: NAIROBI_TIMEZONE });
      
      // Filter attendance for today using Nairobi time
      const todayAttendance = attendance.filter((a: any) => {
        if (!a.firstCheckIn) return false;
        const firstCheckInDate = new Date(a.firstCheckIn);
        return firstCheckInDate.toLocaleDateString("en-CA", { timeZone: NAIROBI_TIMEZONE }) === today;
      });

      // Calculate total payroll for current month
      const currentMonth = new Date().getMonth() + 1;
      const currentYear = new Date().getFullYear();
      const thisMonthPayrolls = payrolls.filter((p: any) => 
        p.month === currentMonth && p.year === currentYear
      );
      const totalPayroll = thisMonthPayrolls.reduce((sum: number, p: any) => 
        sum + (p.totalAmount || 0), 0
      );

      // Filter for active employees only (not deactivated)
      const activeEmployees = employees.filter((e: any) => e.isActive !== false);
      
      // Calculate average salary from active employees with salary data
      // Check both top-level and nested salaryStructure (same as payroll page)
      let totalSalary = 0;
      let employeesWithSalary = 0;
      
      activeEmployees.forEach((e: any) => {
        // Try multiple possible salary field names, including nested salaryStructure
        const salary = e.netSalary 
          || e.grossSalary 
          || e.salary 
          || e.net_salary 
          || e.gross_salary
          || e.baseSalary
          || e.salaryStructure?.grossSalary
          || e.salaryStructure?.netSalary
          || e.salaryStructure?.salary
          || 0;
        
        if (salary > 0) {
          totalSalary += Number(salary) || 0;
          employeesWithSalary += 1;
        }
      });
      
      const avgSalary = employeesWithSalary > 0 
        ? Math.round(totalSalary / employeesWithSalary)
        : 0;

      const reportStats: ReportStats = {
        totalEmployees: employees.length,
        activeEmployees: activeEmployees.length,
        onLeaveToday: leaves.filter((l: any) => 
          l.status?.toLowerCase() === "approved" && 
          today >= l.startDate && 
          today <= l.endDate
        ).length,
        pendingLeaveRequests: leaves.filter((l: any) => l.status?.toLowerCase() === "pending").length,
        presentToday: todayAttendance.length,
        absentToday: Math.max(0, activeEmployees.length - todayAttendance.length),
        lateToday: todayAttendance.filter((a: any) => a.isLate === true).length,
        avgAttendanceRate: activeEmployees.length > 0 
          ? Math.round((todayAttendance.length / activeEmployees.length) * 100)
          : 0,
        totalPayrollThisMonth: totalPayroll,
        avgSalary: avgSalary,
      };

      setStats(reportStats);
    } catch (err: any) {
      console.error("Error loading reports:", err);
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
              {formatCurrency(stats?.avgSalary || 0)}
            </div>
            <div className="text-xs text-gray-500 mt-1">
              Based on {stats?.activeEmployees || 0} active employees
            </div>
          </div>
          <div className="bg-white rounded-lg shadow p-6 border-l-4 border-indigo-500">
            <div className="text-sm text-gray-600 mb-1">Total Monthly Payroll</div>
            <div className="text-3xl font-bold text-gray-900">
              {formatCurrency((stats?.totalPayrollThisMonth ?? 0) > 0 
                ? (stats?.totalPayrollThisMonth ?? 0)
                : (stats?.activeEmployees || 0) * (stats?.avgSalary || 0))}
            </div>
            <div className="text-xs text-gray-500 mt-1">
              {(stats?.totalPayrollThisMonth ?? 0) > 0 
                ? `Actual payroll for ${new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`
                : "Estimated based on active employees & avg salary"}
            </div>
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
