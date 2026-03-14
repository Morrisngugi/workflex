"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { User, LeaveRequest } from "@/lib/types";
import Link from "next/link";
import DashboardMetricCard from "./DashboardMetricCard";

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
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl md:text-3xl font-bold text-gray-900">
          HR Dashboard
        </h1>
        <p className="text-sm md:text-base text-gray-600 mt-1">
          {company?.name || "Human Resources"}
          {me && ` • Welcome, ${me.name?.split(" ")[0]}`}
        </p>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <DashboardMetricCard
          title="Total Employees"
          value={activeEmployees.length}
          icon="👥"
          accentColor="blue"
          subtitle={`${newHires.length} new this month`}
        />
        <DashboardMetricCard
          title="Pending Leaves"
          value={pendingLeaves.length}
          icon="⏳"
          accentColor="gold"
          subtitle="Awaiting approval"
          trend={
            pendingLeaves.length > 0
              ? { direction: "up", percentage: pendingLeaves.length }
              : undefined
          }
        />
        <DashboardMetricCard
          title="On Leave Today"
          value={
            leaveRequests.filter(
              (l) =>
                l.status?.toLowerCase() === "approved" &&
                new Date(l.startDate) <= new Date() &&
                new Date(l.endDate) >= new Date()
            ).length
          }
          icon="🏖️"
          accentColor="green"
          subtitle="Active approvals"
        />
        <DashboardMetricCard
          title="Departments"
          value={departments.length}
          icon="🏢"
          accentColor="purple"
          subtitle="Across organization"
        />
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <Link
          href="/dashboard/leave"
          className="group bg-white border border-amber-200 rounded-lg p-6 hover:shadow-md hover:border-amber-300 transition-all"
        >
          <div className="flex items-start justify-between mb-2">
            <div>
              <p className="text-xs font-medium text-gray-600 uppercase tracking-wide">
                Leave Requests
              </p>
              <p className="text-sm text-gray-700 mt-1 font-medium">Manage approvals</p>
            </div>
            <span className="text-2xl">🏖️</span>
          </div>
          <p className="text-amber-600 text-sm font-semibold">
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
                Employees
              </p>
              <p className="text-sm text-gray-700 mt-1 font-medium">Employee records</p>
            </div>
            <span className="text-2xl">👥</span>
          </div>
          <p className="text-blue-600 text-sm font-semibold">Manage →</p>
        </Link>

        <Link
          href="/dashboard/departments"
          className="group bg-white border border-purple-200 rounded-lg p-6 hover:shadow-md hover:border-purple-300 transition-all"
        >
          <div className="flex items-start justify-between mb-2">
            <div>
              <p className="text-xs font-medium text-gray-600 uppercase tracking-wide">
                Departments
              </p>
              <p className="text-sm text-gray-700 mt-1 font-medium">Organization</p>
            </div>
            <span className="text-2xl">🏢</span>
          </div>
          <p className="text-purple-600 text-sm font-semibold">View →</p>
        </Link>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {/* Pending Leaves - Wide */}
        <div className="lg:col-span-2 bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                Pending Leave Requests
              </h2>
              <p className="text-xs text-gray-600 mt-1">
                {pendingLeaves.length} awaiting approval
              </p>
            </div>
            {pendingLeaves.length > 0 && (
              <Link
                href="/dashboard/leave"
                className="text-amber-600 hover:text-amber-700 text-sm font-semibold"
              >
                View All →
              </Link>
            )}
          </div>

          {pendingLeaves.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-gray-600">No pending leave requests</p>
              <p className="text-xs text-gray-500 mt-1">All requests are approved</p>
            </div>
          ) : (
            <div className="space-y-2">
              {pendingLeaves.slice(0, 5).map((leave: any) => (
                <Link
                  key={leave.id}
                  href={`/dashboard/leave/${leave.id}`}
                  className="flex items-center justify-between p-4 bg-gradient-to-r from-amber-50 to-orange-50 rounded-lg border border-amber-200 hover:shadow-sm transition-all group"
                >
                  <div className="flex-1">
                    <p className="font-semibold text-gray-900">
                      {leave.employeeName || leave.user?.name}
                    </p>
                    <p className="text-xs text-gray-600 mt-1">
                      {leave.leaveType} •{" "}
                      {new Date(leave.startDate).toLocaleDateString()} to{" "}
                      {new Date(leave.endDate).toLocaleDateString()}
                    </p>
                  </div>
                  <span className="inline-block px-3 py-1 bg-amber-100 text-amber-700 text-xs font-medium rounded">
                    Review
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Leave Statistics */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-bold text-gray-900 mb-6">
            Leave Statistics
          </h2>
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 bg-amber-50 rounded border border-amber-200">
              <span className="text-sm font-medium text-gray-700">Pending</span>
              <span className="text-2xl font-bold text-amber-600">
                {pendingLeaves.length}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 bg-emerald-50 rounded border border-emerald-200">
              <span className="text-sm font-medium text-gray-700">Approved</span>
              <span className="text-2xl font-bold text-emerald-600">
                {approvedLeaves.length}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 bg-blue-50 rounded border border-blue-200">
              <span className="text-sm font-medium text-gray-700">Total</span>
              <span className="text-2xl font-bold text-blue-600">
                {leaveRequests.length}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Department Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        {/* By Department */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                Employees by Department
              </h2>
              <p className="text-xs text-gray-600 mt-1">Current headcount</p>
            </div>
            <Link
              href="/dashboard/departments"
              className="text-blue-600 hover:text-blue-700 text-sm font-semibold"
            >
              Manage →
            </Link>
          </div>

          {departments.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-gray-600">No departments configured</p>
            </div>
          ) : (
            <div className="space-y-2">
              {departments.slice(0, 6).map((dept: any) => {
                const deptEmployees = employees.filter(
                  (e) => e.department === dept.name
                );
                return (
                  <div
                    key={dept.id}
                    className="flex items-center justify-between p-3 bg-gradient-to-r from-gray-50 to-blue-50 rounded-lg border border-blue-100 hover:border-blue-300 transition-all"
                  >
                    <span className="text-sm font-medium text-gray-900">
                      {dept.name || "N/A"}
                    </span>
                    <span className="inline-block px-3 py-1 bg-blue-100 text-blue-700 text-sm font-semibold rounded-full">
                      {deptEmployees.length}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Hires */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Recent Hires</h2>
              <p className="text-xs text-gray-600 mt-1">Last 30 days</p>
            </div>
            {newHires.length > 0 && (
              <Link
                href="/dashboard/employees"
                className="text-green-600 hover:text-green-700 text-sm font-semibold"
              >
                View All →
              </Link>
            )}
          </div>

          {newHires.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-gray-600">No recent hires</p>
            </div>
          ) : (
            <div className="space-y-3">
              {newHires.slice(0, 5).map((hire: any) => (
                <div
                  key={hire.id}
                  className="p-4 bg-gradient-to-r from-green-50 to-emerald-50 rounded-lg border border-green-200 hover:border-green-400 hover:shadow-md transition-all"
                >
                  <Link
                    href={`/dashboard/employees/${hire.id}`}
                    className="block group flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <p className="text-sm font-semibold text-gray-900 group-hover:text-green-700 transition whitespace-nowrap">
                        {hire.name}
                      </p>
                      <span className="text-gray-400">•</span>
                      <p className="text-xs text-gray-600 truncate">
                        {hire.email}
                      </p>
                      <span className="text-gray-400">•</span>
                      <p className="text-xs text-gray-500 whitespace-nowrap">
                        Joined {new Date(hire.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded font-medium whitespace-nowrap">
                      New
                    </span>
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Company Overview */}
      {company && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-bold text-gray-900 mb-4">
            Organization Overview
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <InfoItem label="Company" value={company.name} />
            <InfoItem
              label="Departments"
              value={departments.length.toString()}
            />
            <InfoItem
              label="Total Employees"
              value={activeEmployees.length.toString()}
            />
            <InfoItem
              label="Location"
              value={
                company.city ||
                company.address?.split(",")[0] ||
                "N/A"
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}

interface InfoItemProps {
  label: string;
  value?: string;
}

function InfoItem({ label, value }: InfoItemProps) {
  return (
    <div>
      <p className="text-xs font-medium text-gray-600 uppercase tracking-wide mb-1">
        {label}
      </p>
      <p className="font-semibold text-gray-900 truncate">{value || "N/A"}</p>
    </div>
  );
}
