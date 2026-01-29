"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { User, AttendanceStats, LeaveRequest } from "@/lib/types";
import Link from "next/link";

export default function DashboardPage() {
  const [employees, setEmployees] = useState<User[]>([]);
  const [attendanceStats, setAttendanceStats] = useState<AttendanceStats | null>(null);
  const [pendingLeaves, setPendingLeaves] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<User | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [employeesData, statsData, leavesData, profile] = await Promise.all([
        apiClient.getEmployees().catch(() => []),
        apiClient.getTodayAttendanceStats().catch(() => null),
        apiClient.getLeaveRequests().catch(() => ({ leaveRequests: [] })),
        apiClient.getProfile().catch(() => null),
      ]);

      setEmployees(Array.isArray(employeesData) ? employeesData : []);
      setAttendanceStats(statsData);
      
      const leaves = (leavesData as any)?.leaveRequests || [];
      const pending = Array.isArray(leaves) ? leaves.filter((l: any) => l.status?.toLowerCase() === "pending") : [];
      
      setPendingLeaves(pending);
      setMe(profile as any);
    } catch (error) {
      console.error("Failed to load dashboard data:", error);
      setEmployees([]);
      setPendingLeaves([]);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-lg text-gray-600">Loading dashboard...</div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-3xl font-bold text-gray-900 mb-8">Dashboard</h1>
      {me?.role === 'employee' && (
        <div className="mb-6">
          <Link href="/employee" className="inline-block px-4 py-2 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white rounded-lg">
            Go to My Employee Dashboard
          </Link>
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <StatCard
          title="Total Employees"
          value={employees.length}
          icon="👥"
          color="bg-gradient-to-br from-[#e6b42b] to-[#9d6a0d]"
        />
        <StatCard
          title="Present Today"
          value={attendanceStats?.present || 0}
          icon="✅"
          color="bg-green-500"
          subtitle={attendanceStats ? `${attendanceStats.presentPercentage}%` : undefined}
        />
        <StatCard
          title="Absent Today"
          value={attendanceStats?.absent || 0}
          icon="❌"
          color="bg-red-500"
        />
        <Link href="/dashboard/leave">
          <StatCard
            title="Pending Leaves"
            value={pendingLeaves.length}
            icon="🏖️"
            color="bg-yellow-500"
            clickable
          />
        </Link>
      </div>

      {/* Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pending Leave Requests */}
        <div className="bg-white rounded-lg shadow p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-semibold text-gray-900">
              Pending Leave Requests
            </h2>
            {pendingLeaves.length > 0 && (
              <Link href="/dashboard/leave" className="text-[#e6b42b] hover:text-[#9d6a0d] text-sm font-medium">
                View All
              </Link>
            )}
          </div>
          {pendingLeaves.length === 0 ? (
            <p className="text-gray-600">No pending leave requests</p>
          ) : (
            <div className="space-y-3">
              {pendingLeaves.slice(0, 5).map((leave: any) => (
                <Link key={leave.id} href="/dashboard/leave">
                  <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer">
                    <div>
                      <p className="font-medium text-gray-900">
                        {leave.employeeName || leave.user?.name}
                      </p>
                      <p className="text-sm text-gray-600">
                        {leave.leaveType} - {new Date(leave.startDate).toLocaleDateString()} to{" "}
                        {new Date(leave.endDate).toLocaleDateString()}
                      </p>
                    </div>
                    <span className="text-yellow-600 text-sm font-medium">
                      Pending
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Recent Employees */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">
            Recent Employees
          </h2>
          {employees.length === 0 ? (
            <p className="text-gray-600">No employees yet</p>
          ) : (
            <div className="space-y-3">
              {employees.slice(0, 5).map((employee) => (
                <div
                  key={employee.id}
                  className="flex justify-between items-center p-3 bg-gray-50 rounded-lg"
                >
                  <div>
                    <p className="font-medium text-gray-900">
                      {employee.name}
                    </p>
                    <p className="text-sm text-gray-600">{employee.email}</p>
                  </div>
                  <span className="text-[#e6b42b] text-sm font-medium capitalize">
                    {employee.role?.replace("_", " ")}
                  </span>
                </div>
              ))}
            </div>
          )}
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
  clickable,
}: {
  title: string;
  value: number;
  icon: string;
  color: string;
  subtitle?: string;
  clickable?: boolean;
}) {
  return (
    <div className={`bg-white rounded-lg shadow p-6 ${clickable ? 'cursor-pointer hover:shadow-lg transition-shadow' : ''}`}>
      <div className="flex items-center justify-between mb-2">
        <div className={`w-12 h-12 ${color} rounded-lg flex items-center justify-center text-2xl`}>
          {icon}
        </div>
      </div>
      <h3 className="text-gray-600 text-sm font-medium mb-1">{title}</h3>
      <div className="flex items-baseline">
        <p className="text-3xl font-bold text-gray-900">{value}</p>
        {subtitle && (
          <p className="ml-2 text-sm text-gray-600">{subtitle}</p>
        )}
      </div>
    </div>
  );
}
