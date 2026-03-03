"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { User, AttendanceStats, LeaveRequest } from "@/lib/types";
import Link from "next/link";

interface PayrollSummary {
  totalAmount: number;
  pendingApprovalCount: number;
  processedCount: number;
  activePayrollRunId?: number;
}

export default function CEODashboard() {
  const [employees, setEmployees] = useState<User[]>([]);
  const [attendanceStats, setAttendanceStats] = useState<AttendanceStats | null>(null);
  const [pendingPayrolls, setPendingPayrolls] = useState<any[]>([]);
  const [pendingLeaves, setPendingLeaves] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<User | null>(null);
  const [company, setCompany] = useState<any>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [employeesData, statsData, profile, payrollData, leavesData, companyData] = await Promise.all([
        apiClient.getEmployees().catch(() => []),
        apiClient.getTodayAttendanceStats().catch(() => null),
        apiClient.getProfile().catch(() => null),
        apiClient.getPayrollRuns().catch(() => []),
        apiClient.getLeaveRequests().catch(() => ({ leaveRequests: [] })),
        apiClient.getCompany().catch(() => null),
      ]);

      setMe(profile as any);
      setCompany(companyData);

      // Filter employees to company (though typically all employees in system belong to the logged-in company)
      const employeesArray = Array.isArray(employeesData) ? employeesData : [];
      const companyEmployees = employeesArray.filter(e => !e.role?.includes('system_admin'));
      setEmployees(companyEmployees);
      
      setAttendanceStats(statsData);

      // Filter pending payrolls
      const payrollArray = Array.isArray(payrollData) ? payrollData : [];
      const pending = payrollArray.filter((p: any) => p.status === "pending" || p.status === "pending_ceo_approval" || p.status === "pending_finance_approval");
      setPendingPayrolls(pending);

      // Filter pending leaves
      const leaves = (leavesData as any)?.leaveRequests || [];
      const pendingLeavesFiltered = Array.isArray(leaves)
        ? leaves.filter((l: any) => l.status?.toLowerCase() === "pending")
        : [];
      setPendingLeaves(pendingLeavesFiltered);
    } catch (error) {
      console.error("Error loading CEO dashboard data:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-lg text-gray-600">Loading executive dashboard...</div>
      </div>
    );
  }

  const attendancePercentage = attendanceStats?.presentPercentage || 0;
  const totalPayroll = pendingPayrolls.reduce((sum: number, p: any) => sum + (p.totalAmount || 0), 0);

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Executive Dashboard</h1>
        <p className="text-gray-600 mt-2">Welcome, {me?.name}</p>
      </div>

      {/* Company Information Banner */}
      {company && (
        <div className="mb-8 bg-gradient-to-r from-blue-50 to-blue-100 border border-blue-200 rounded-lg p-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <p className="text-sm text-gray-600 mb-1">Company</p>
              <p className="text-lg font-bold text-gray-900">{company?.name}</p>
            </div>
            <div>
              <p className="text-sm text-gray-600 mb-1">Registration Number</p>
              <p className="text-lg font-bold text-gray-900">{company?.registrationNumber || "N/A"}</p>
            </div>
            <div>
              <p className="text-sm text-gray-600 mb-1">Industry</p>
              <p className="text-lg font-bold text-gray-900">{company?.industry || "N/A"}</p>
            </div>
          </div>
        </div>
      )}

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <StatCard
          title="Total Employees"
          value={employees.length}
          icon="👥"
          color="bg-gradient-to-br from-blue-500 to-blue-600"
        />
        <StatCard
          title="Attendance Rate Today"
          value={attendanceStats?.present || 0}
          icon="✅"
          color="bg-gradient-to-br from-green-500 to-green-600"
          subtitle={`${attendancePercentage}%`}
        />
        <StatCard
          title="Pending Payroll Approvals"
          value={pendingPayrolls.length}
          icon="💰"
          color="bg-gradient-to-br from-yellow-500 to-yellow-600"
          highlight={pendingPayrolls.length > 0}
        />
        <StatCard
          title="Pending Leave Requests"
          value={pendingLeaves.length}
          icon="🏖️"
          color="bg-gradient-to-br from-purple-500 to-purple-600"
          highlight={pendingLeaves.length > 0}
        />
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Pending Payroll Approvals - Wide */}
        <div className="lg:col-span-2 bg-white rounded-lg shadow p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-semibold text-gray-900">
              Pending Payroll Approvals
            </h2>
            {pendingPayrolls.length > 0 && (
              <Link href="/dashboard/payroll" className="text-blue-600 hover:text-blue-800 text-sm font-medium">
                View All
              </Link>
            )}
          </div>
          {pendingPayrolls.length === 0 ? (
            <p className="text-gray-600">No pending payroll runs</p>
          ) : (
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {pendingPayrolls.slice(0, 5).map((payroll: any) => (
                <div
                  key={payroll.id}
                  className="flex justify-between items-center p-3 bg-gradient-to-r from-yellow-50 to-orange-50 rounded-lg border border-yellow-200"
                >
                  <div>
                    <p className="font-medium text-gray-900">
                      {payroll.payperiod || "Payroll Run"}
                    </p>
                    <p className="text-sm text-gray-600">
                      {payroll.employeeCount || 0} employees • {new Date(payroll.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-orange-600">
                      KES {(payroll.totalAmount || 0).toLocaleString()}
                    </p>
                    <span className="inline-block mt-1 px-2 py-1 bg-yellow-200 text-yellow-800 text-xs font-medium rounded">
                      Pending Approval
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Access */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Quick Actions</h2>
          <div className="space-y-2">
            <Link
              href="/dashboard/payroll"
              className="block w-full px-4 py-2 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-lg hover:shadow-lg transition-shadow text-center font-medium"
            >
              Approve Payroll
            </Link>
            <Link
              href="/dashboard/leave"
              className="block w-full px-4 py-2 bg-gradient-to-r from-purple-500 to-purple-600 text-white rounded-lg hover:shadow-lg transition-shadow text-center font-medium"
            >
              Review Leaves
            </Link>
            <Link
              href="/dashboard/employees"
              className="block w-full px-4 py-2 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-lg hover:shadow-lg transition-shadow text-center font-medium"
            >
              View All Staff
            </Link>
            <Link
              href="/dashboard/company-info"
              className="block w-full px-4 py-2 bg-gray-600 hover:bg-gray-700 text-white rounded-lg transition-colors text-center font-medium"
            >
              Company Settings
            </Link>
          </div>
        </div>
      </div>

      {/* Secondary Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        {/* Pending Leave Requests */}
        <div className="bg-white rounded-lg shadow p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-semibold text-gray-900">
              Pending Leave Requests
            </h2>
            {pendingLeaves.length > 0 && (
              <Link href="/dashboard/leave" className="text-blue-600 hover:text-blue-800 text-sm font-medium">
                View All
              </Link>
            )}
          </div>
          {pendingLeaves.length === 0 ? (
            <p className="text-gray-600">No pending leave requests</p>
          ) : (
            <div className="space-y-3 max-h-64 overflow-y-auto">
              {pendingLeaves.slice(0, 5).map((leave: any) => (
                <div key={leave.id} className="p-3 bg-purple-50 rounded-lg border border-purple-200">
                  <p className="font-medium text-gray-900">
                    {leave.employeeName || leave.user?.name}
                  </p>
                  <p className="text-sm text-gray-600 mt-1">
                    {leave.leaveType} • {new Date(leave.startDate).toLocaleDateString()} to{" "}
                    {new Date(leave.endDate).toLocaleDateString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Attendance Overview */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Today's Attendance</h2>
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <span className="text-gray-600">Present:</span>
              <span className="text-2xl font-bold text-green-600">{attendanceStats?.present || 0}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-600">Absent:</span>
              <span className="text-2xl font-bold text-red-600">{attendanceStats?.absent || 0}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-600">On Leave:</span>
              <span className="text-2xl font-bold text-yellow-600">{attendanceStats?.onLeave || 0}</span>
            </div>
            <div className="pt-4 border-t border-gray-200">
              <div className="flex justify-between items-center">
                <span className="text-gray-700 font-medium">Attendance Rate:</span>
                <span className="text-2xl font-bold text-blue-600">{attendancePercentage}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  title,
  value,
  icon,
  color,
  subtitle,
  highlight,
}: {
  title: string;
  value: number;
  icon: string;
  color: string;
  subtitle?: string;
  highlight?: boolean;
}) {
  return (
    <div className={`bg-white rounded-lg shadow p-6 ${highlight ? "ring-2 ring-red-500" : ""}`}>
      <div className="flex items-center justify-between mb-2">
        <div className={`w-12 h-12 ${color} rounded-lg flex items-center justify-center text-2xl`}>
          {icon}
        </div>
        {highlight && <span className="text-red-500 text-sm font-bold">ACTION</span>}
      </div>
      <h3 className="text-gray-600 text-sm font-medium mb-1">{title}</h3>
      <div className="flex items-baseline">
        <p className="text-3xl font-bold text-gray-900">{value}</p>
        {subtitle && <p className="ml-2 text-sm text-gray-600">{subtitle}</p>}
      </div>
    </div>
  );
}
