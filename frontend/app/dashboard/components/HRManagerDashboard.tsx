"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { User, LeaveRequest } from "@/lib/types";
import Link from "next/link";

interface DepartmentStats {
  name: string;
  employeeCount: number;
  onLeave: number;
  absent: number;
}

export default function HRManagerDashboard() {
  const [employees, setEmployees] = useState<User[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<User | null>(null);
  const [company, setCompany] = useState<any>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [employeesData, profile, leavesData, departmentsData, companyData] = await Promise.all([
        apiClient.getEmployees().catch(() => []),
        apiClient.getProfile().catch(() => null),
        apiClient.getLeaveRequests().catch(() => ({ leaveRequests: [] })),
        apiClient.getDepartments?.().catch(() => []),
        apiClient.getCompany().catch(() => null),
      ]);

      const employeesArray = Array.isArray(employeesData) ? employeesData : [];
      setEmployees(employeesArray);
      setMe(profile as any);
      setCompany(companyData);

      const leaves = (leavesData as any)?.leaveRequests || [];
      setLeaveRequests(Array.isArray(leaves) ? leaves : []);

      const depts = Array.isArray(departmentsData) ? departmentsData : [];
      setDepartments(depts);
    } catch (error) {
      console.error("Error loading HR dashboard:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-lg text-gray-600">Loading HR dashboard...</div>
      </div>
    );
  }

  const pendingLeaves = leaveRequests.filter((l) => l.status?.toLowerCase() === "pending");
  const approvedLeaves = leaveRequests.filter((l) => l.status?.toLowerCase() === "approved");
  const activeEmployees = employees.filter((e) => e.role !== "system_admin");
  const newHires = activeEmployees.filter(
    (e) => new Date(e.createdAt).getTime() > Date.now() - 30 * 24 * 60 * 60 * 1000
  );

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">HR Dashboard</h1>
        <p className="text-gray-600 mt-2">Human Resources - {me?.name}</p>
      </div>

      {/* Company Information Banner */}
      {company && (
        <div className="mb-8 bg-gradient-to-r from-emerald-50 to-emerald-100 border border-emerald-200 rounded-lg p-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <p className="text-sm text-gray-600 mb-1">Company</p>
              <p className="text-lg font-bold text-gray-900">{company?.name}</p>
            </div>
            <div>
              <p className="text-sm text-gray-600 mb-1">Departments</p>
              <p className="text-lg font-bold text-gray-900">{departments.length}</p>
            </div>
            <div>
              <p className="text-sm text-gray-600 mb-1">Total Employees</p>
              <p className="text-lg font-bold text-gray-900">{employees.length}</p>
            </div>
            <div>
              <p className="text-sm text-gray-600 mb-1">Location</p>
              <p className="text-lg font-bold text-gray-900">{company?.city || company?.address?.split(',')[0] || "N/A"}</p>
            </div>
          </div>
        </div>
      )}

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <HRMetricCard
          title="Total Employees"
          value={activeEmployees.length}
          icon="👥"
          color="bg-gradient-to-br from-blue-500 to-blue-600"
          subtitle={`${newHires.length} new this month`}
        />
        <HRMetricCard
          title="Pending Leave Approvals"
          value={pendingLeaves.length}
          icon="⏳"
          color="bg-gradient-to-br from-yellow-500 to-yellow-600"
          highlight={pendingLeaves.length > 0}
          subtitle="Awaiting approval"
        />
        <HRMetricCard
          title="On Leave Today"
          value={leaveRequests.filter(
            (l) =>
              l.status?.toLowerCase() === "approved" &&
              new Date(l.startDate) <= new Date() &&
              new Date(l.endDate) >= new Date()
          ).length}
          icon="🏖️"
          color="bg-gradient-to-br from-green-500 to-green-600"
          subtitle="Active leave approvals"
        />
        <HRMetricCard
          title="Departments"
          value={departments.length}
          icon="🏢"
          color="bg-gradient-to-br from-purple-500 to-purple-600"
          subtitle="Across organization"
        />
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Pending Leave Requests */}
        <div className="lg:col-span-2 bg-white rounded-lg shadow p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-semibold text-gray-900">
              Pending Leave Requests ({pendingLeaves.length})
            </h2>
            <Link href="/dashboard/leave" className="text-blue-600 hover:text-blue-800 text-sm font-medium">
              View All
            </Link>
          </div>

          {pendingLeaves.length === 0 ? (
            <p className="text-gray-600">No pending leave requests</p>
          ) : (
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {pendingLeaves.slice(0, 8).map((leave: any) => (
                <div key={leave.id} className="flex justify-between items-center p-3 bg-yellow-50 rounded-lg border border-yellow-200">
                  <div>
                    <p className="font-medium text-gray-900">
                      {leave.employeeName || leave.user?.name}
                    </p>
                    <p className="text-sm text-gray-600">
                      {leave.leaveType} • {new Date(leave.startDate).toLocaleDateString()} to{" "}
                      {new Date(leave.endDate).toLocaleDateString()}
                    </p>
                  </div>
                  <Link 
                    href={`/dashboard/leave/${leave.id}`}
                    className="px-3 py-1 bg-blue-500 text-white text-xs font-medium rounded hover:bg-blue-600 transition-colors"
                  >
                    View
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Actions */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">HR Actions</h2>
          <div className="space-y-2">
            <Link
              href="/dashboard/leave"
              className="block w-full px-4 py-2 bg-gradient-to-r from-yellow-500 to-yellow-600 text-white rounded-lg hover:shadow-lg transition-shadow text-center font-medium"
            >
              Manage Leaves
            </Link>
            <Link
              href="/dashboard/employees"
              className="block w-full px-4 py-2 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-lg hover:shadow-lg transition-shadow text-center font-medium"
            >
              Employee Records
            </Link>
            <Link
              href="/dashboard/departments"
              className="block w-full px-4 py-2 bg-gradient-to-r from-purple-500 to-purple-600 text-white rounded-lg hover:shadow-lg transition-shadow text-center font-medium"
            >
              Departments
            </Link>
            <Link
              href="/dashboard/attendance"
              className="block w-full px-4 py-2 bg-gray-600 hover:bg-gray-700 text-white rounded-lg transition-colors text-center font-medium"
            >
              Attendance Reports
            </Link>
          </div>
        </div>
      </div>

      {/* Department Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Employees by Department</h2>
          <div className="space-y-3">
            {departments.length === 0 ? (
              <p className="text-gray-600">No departments configured</p>
            ) : (
              departments.slice(0, 6).map((dept: any) => {
                const deptEmployees = employees.filter((e) => e.companyId === dept.id);
                return (
                  <div key={dept.id} className="flex justify-between items-center py-2 border-b border-gray-200">
                    <span className="text-gray-700 font-medium">{dept.name || "N/A"}</span>
                    <span className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-sm font-medium">
                      {deptEmployees.length}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Leave & Attendance Stats */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Leave Statistics</h2>
          <div className="space-y-4">
            <div className="flex justify-between items-center py-2 border-b border-gray-200">
              <span className="text-gray-700">Pending Approvals</span>
              <span className="text-xl font-bold text-yellow-600">{pendingLeaves.length}</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-gray-200">
              <span className="text-gray-700">Approved</span>
              <span className="text-xl font-bold text-green-600">{approvedLeaves.length}</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-gray-200">
              <span className="text-gray-700">Total Requests</span>
              <span className="text-xl font-bold text-blue-600">{leaveRequests.length}</span>
            </div>
            <button className="w-full mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-medium">
              Detailed Leave Report
            </button>
          </div>
        </div>
      </div>

      {/* Recent Hires */}
      <div className="bg-white rounded-lg shadow p-6 mt-6">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold text-gray-900">Recent Hires (Last 30 Days)</h2>
          <Link href="/dashboard/employees" className="text-blue-600 hover:text-blue-800 text-sm font-medium">
            View All
          </Link>
        </div>

        {newHires.length === 0 ? (
          <p className="text-gray-600">No recent hires</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {newHires.slice(0, 6).map((hire: any) => (
              <div key={hire.id} className="p-4 bg-gradient-to-br from-green-50 to-blue-50 rounded-lg border border-green-200">
                <p className="font-medium text-gray-900">{hire.name}</p>
                <p className="text-sm text-gray-600">{hire.email}</p>
                <p className="text-xs text-gray-500 mt-1">
                  Joined: {new Date(hire.createdAt).toLocaleDateString()}
                </p>
                <p className="text-xs text-gray-600 mt-2 capitalize">
                  <strong>Role:</strong> {hire.role?.replace(/_/g, " ")}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function HRMetricCard({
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
    <div className={`bg-white rounded-lg shadow p-6 ${highlight ? "ring-2 ring-yellow-500" : ""}`}>
      <div className="flex items-center justify-between mb-2">
        <div className={`w-12 h-12 ${color} rounded-lg flex items-center justify-center text-2xl`}>
          {icon}
        </div>
        {highlight && <span className="text-yellow-500 text-xs font-bold">REVIEW</span>}
      </div>
      <h3 className="text-gray-600 text-sm font-medium mb-1">{title}</h3>
      <p className="text-3xl font-bold text-gray-900">{value}</p>
      {subtitle && <p className="text-xs text-gray-600 mt-1">{subtitle}</p>}
    </div>
  );
}
