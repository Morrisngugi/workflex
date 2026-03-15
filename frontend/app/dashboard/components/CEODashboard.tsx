"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { User, AttendanceStats, LeaveRequest } from "@/lib/types";
import Link from "next/link";
import DashboardMetricCard from "./DashboardMetricCard";
import dynamic from "next/dynamic";

// Dynamically import CEOReportsPage to avoid SSR issues
const CEOReportsPage = dynamic(() => import("../reports/ceo/page"), { ssr: false });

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
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl md:text-3xl font-bold text-gray-900">
          Executive Dashboard
        </h1>
        <p className="text-sm md:text-base text-gray-600 mt-1">
          {company?.name || "Your Company"}
          {me && ` • Welcome, ${me.name?.split(" ")[0]}`}
        </p>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <DashboardMetricCard
          title="Total Employees"
          value={employees.length}
          icon="👥"
          accentColor="blue"
          subtitle="Active staff"
        />
        <DashboardMetricCard
          title="Present Today"
          value={attendanceStats?.present || 0}
          icon="✅"
          accentColor="green"
          subtitle={`${attendancePercentage}% rate`}
        />
        <DashboardMetricCard
          title="Pending Payroll"
          value={pendingPayrolls.length}
          icon="💰"
          accentColor="gold"
          subtitle={`KES ${(totalPayroll / 1000000).toFixed(1)}M`}
          trend={
            pendingPayrolls.length > 0
              ? { direction: "up", percentage: pendingPayrolls.length }
              : undefined
          }
        />
        <DashboardMetricCard
          title="Pending Leaves"
          value={pendingLeaves.length}
          icon="🏖️"
          accentColor="purple"
          subtitle="Awaiting approval"
          trend={
            pendingLeaves.length > 0
              ? { direction: "up", percentage: pendingLeaves.length }
              : undefined
          }
        />
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <Link
          href="/dashboard/payroll"
          className="group bg-white border border-amber-200 rounded-lg p-6 hover:shadow-md hover:border-amber-300 transition-all"
        >
          <div className="flex items-start justify-between mb-2">
            <div>
              <p className="text-xs font-medium text-gray-600 uppercase tracking-wide">
                Payroll
              </p>
              <p className="text-sm text-gray-700 mt-1 font-medium">Approve runs</p>
            </div>
            <span className="text-2xl">💰</span>
          </div>
          <p className="text-amber-600 text-sm font-semibold">
            {pendingPayrolls.length > 0 ? `${pendingPayrolls.length} pending →` : "View all →"}
          </p>
        </Link>

        <Link
          href="/dashboard/leave"
          className="group bg-white border border-purple-200 rounded-lg p-6 hover:shadow-md hover:border-purple-300 transition-all"
        >
          <div className="flex items-start justify-between mb-2">
            <div>
              <p className="text-xs font-medium text-gray-600 uppercase tracking-wide">
                Leave
              </p>
              <p className="text-sm text-gray-700 mt-1 font-medium">Review requests</p>
            </div>
            <span className="text-2xl">🏖️</span>
          </div>
          <p className="text-purple-600 text-sm font-semibold">
            {pendingLeaves.length > 0 ? `${pendingLeaves.length} pending →` : "View all →"}
          </p>
        </Link>

        <Link
          href="/dashboard/employees"
          className="group bg-white border border-blue-200 rounded-lg p-6 hover:shadow-md hover:border-blue-300 transition-all"
        >
          <div className="flex items-start justify-between mb-2">
            <div>
              <p className="text-xs font-medium text-gray-600 uppercase tracking-wide">
                Staff
              </p>
              <p className="text-sm text-gray-700 mt-1 font-medium">Manage team</p>
            </div>
            <span className="text-2xl">👥</span>
          </div>
          <p className="text-blue-600 text-sm font-semibold">View all →</p>
        </Link>

        <Link
          href="/dashboard/attendance"
          className="group bg-white border border-green-200 rounded-lg p-6 hover:shadow-md hover:border-green-300 transition-all"
        >
          <div className="flex items-start justify-between mb-2">
            <div>
              <p className="text-xs font-medium text-gray-600 uppercase tracking-wide">
                Attendance
              </p>
              <p className="text-sm text-gray-700 mt-1 font-medium">Daily records</p>
            </div>
            <span className="text-2xl">📊</span>
          </div>
          <p className="text-green-600 text-sm font-semibold">View →</p>
        </Link>

        {/* CEO Reports Quick Action */}
        <Link
          href="/dashboard/reports/ceo"
          className="group bg-white border border-indigo-200 rounded-lg p-6 hover:shadow-md hover:border-indigo-300 transition-all"
        >
          <div className="flex items-start justify-between mb-2">
            <div>
              <p className="text-xs font-medium text-gray-600 uppercase tracking-wide">
                Reports
              </p>
              <p className="text-sm text-gray-700 mt-1 font-medium">View analytics</p>
            </div>
            <span className="text-2xl">📈</span>
          </div>
          <p className="text-indigo-600 text-sm font-semibold">Go to Reports →</p>
        </Link>
      </div>


      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {/* Pending Payrolls - Wide */}
        <div className="lg:col-span-2 bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                Pending Payroll Approvals
              </h2>
              <p className="text-xs text-gray-600 mt-1">
                Requires your approval
              </p>
            </div>
            {pendingPayrolls.length > 0 && (
              <Link
                href="/dashboard/payroll"
                className="text-amber-600 hover:text-amber-700 text-sm font-semibold"
              >
                View All →
              </Link>
            )}
          </div>

          {pendingPayrolls.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-gray-600">No pending payroll runs</p>
              <p className="text-xs text-gray-500 mt-1">All payrolls are up to date</p>
            </div>
          ) : (
            <div className="space-y-2">
              {pendingPayrolls.slice(0, 5).map((payroll: any) => (
                <div
                  key={payroll.id}
                  className="flex items-center justify-between p-4 bg-gradient-to-r from-amber-50 to-orange-50 rounded-lg border border-amber-200 hover:shadow-sm transition-all group"
                >
                  <div className="flex-1">
                    <p className="font-semibold text-gray-900">
                      {payroll.payperiod || payroll.name || "Payroll Run"}
                    </p>
                    <p className="text-xs text-gray-600 mt-1">
                      {payroll.employeeCount || 0} employees •{" "}
                      {new Date(payroll.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-amber-600">
                      KES {(payroll.totalAmount || 0).toLocaleString()}
                    </p>
                    <span className="inline-block mt-1 px-2 py-1 bg-amber-100 text-amber-700 text-xs font-medium rounded">
                      Pending
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Attendance Overview */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-bold text-gray-900 mb-6">
            Today's Attendance
          </h2>
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 bg-emerald-50 rounded border border-emerald-200">
              <span className="text-sm font-medium text-gray-700">Present</span>
              <span className="text-2xl font-bold text-emerald-600">
                {attendanceStats?.present || 0}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 bg-red-50 rounded border border-red-200">
              <span className="text-sm font-medium text-gray-700">Absent</span>
              <span className="text-2xl font-bold text-red-600">
                {attendanceStats?.absent || 0}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 bg-amber-50 rounded border border-amber-200">
              <span className="text-sm font-medium text-gray-700">On Leave</span>
              <span className="text-2xl font-bold text-amber-600">
                {attendanceStats?.onLeave || 0}
              </span>
            </div>
            <div className="pt-4 border-t border-gray-200">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-700">
                  Attendance Rate
                </span>
                <span className="text-2xl font-bold text-blue-600">
                  {attendancePercentage}%
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CEO Analytics/Reports Section */}
      <div className="mt-8">
        <CEOReportsPage />
      </div>

      {/* Pending Leaves */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-lg font-bold text-gray-900">
              Pending Leave Requests
            </h2>
            <p className="text-xs text-gray-600 mt-1">
              {pendingLeaves.length > 0 ? `${pendingLeaves.length} awaiting approval` : "No pending requests"}
            </p>
          </div>
          {pendingLeaves.length > 0 && (
            <Link
              href="/dashboard/leave"
              className="text-purple-600 hover:text-purple-700 text-sm font-semibold"
            >
              Approve All →
            </Link>
          )}
        </div>

        {pendingLeaves.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-gray-600">No pending leave requests</p>
            <p className="text-xs text-gray-500 mt-1">All leave requests are approved</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {pendingLeaves.slice(0, 6).map((leave: any) => (
              <Link
                key={leave.id}
                href={`/dashboard/leave/${leave.id}`}
                className="p-4 bg-gradient-to-br from-purple-50 to-violet-50 rounded-lg border border-purple-200 hover:shadow-md hover:border-purple-300 transition-all group"
              >
                <p className="font-semibold text-gray-900 truncate">
                  {leave.employeeName || leave.user?.name}
                </p>
                <p className="text-xs text-gray-600 mt-1">
                  {leave.leaveType}
                </p>
                <p className="text-xs text-gray-600 mt-2">
                  {new Date(leave.startDate).toLocaleDateString()} to{" "}
                  {new Date(leave.endDate).toLocaleDateString()}
                </p>
              </Link>
            ))}
          </div>
        )}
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
