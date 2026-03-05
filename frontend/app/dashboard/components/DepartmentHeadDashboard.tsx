"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { User, LeaveRequest, AttendanceStats } from "@/lib/types";
import Link from "next/link";
import DashboardMetricCard from "./DashboardMetricCard";

export default function DepartmentHeadDashboard() {
  const [teamMembers, setTeamMembers] = useState<User[]>([]);
  const [pendingLeaves, setPendingLeaves] = useState<LeaveRequest[]>([]);
  const [attendanceStats, setAttendanceStats] = useState<AttendanceStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<User | null>(null);
  const [departmentInfo, setDepartmentInfo] = useState<any>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const profile = await apiClient.getProfile().catch(() => null);
      setMe(profile as any);

      // Get only team members in the same department
      if (profile?.department) {
        const allEmployees = await apiClient.getEmployees().catch(() => []);
        const departmentTeam = Array.isArray(allEmployees)
          ? allEmployees.filter((e: any) => 
              e.department?.toLowerCase() === profile.department?.toLowerCase() && 
              e.id !== profile.id
            )
          : [];
        setTeamMembers(departmentTeam);
      }

      // Get leave requests and filter to department members
      const leavesData = await apiClient.getLeaveRequests().catch(() => ({ leaveRequests: [] }));
      const leaves = (leavesData as any)?.leaveRequests || [];
      
      // Filter to only leaves from department members (including self)
      const departmentMemberIds = [profile?.id, ...teamMembers.map(m => m.id)];
      const departmentLeaves = Array.isArray(leaves)
        ? leaves.filter((l: any) => departmentMemberIds.includes(l.userId))
        : [];
      
      const pending = departmentLeaves.filter((l: any) => l.status?.toLowerCase() === "pending");
      setPendingLeaves(pending);

      // Get attendance stats
      const statsData = await apiClient.getTodayAttendanceStats().catch(() => null);
      setAttendanceStats(statsData);

      // Optionally fetch department details if API supports it
      if (profile?.department) {
        const departments = await apiClient.getDepartments().catch(() => []);
        const dept = Array.isArray(departments)
          ? departments.find(d => d.name?.toLowerCase() === profile.department?.toLowerCase())
          : null;
        setDepartmentInfo(dept);
      }
    } catch (error) {
      console.error("Error loading department head dashboard:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-lg text-gray-600">Loading team dashboard...</div>
      </div>
    );
  }

  const attendancePercentage = attendanceStats?.presentPercentage || 0;

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Team Dashboard</h1>
        <p className="text-gray-600 mt-2">Department Head - {me?.name}</p>
      </div>

      {/* Department Information Banner */}
      {me?.department && (
        <div className="mb-8 bg-gradient-to-r from-indigo-50 to-indigo-100 border border-indigo-200 rounded-lg p-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <p className="text-sm text-gray-600 mb-1">Department</p>
              <p className="text-lg font-bold text-gray-900">{me.department}</p>
            </div>
            <div>
              <p className="text-sm text-gray-600 mb-1">Team Size</p>
              <p className="text-lg font-bold text-gray-900">{teamMembers.length}</p>
            </div>
            <div>
              <p className="text-sm text-gray-600 mb-1">Budget</p>
              <p className="text-lg font-bold text-gray-900">
                {departmentInfo?.budget ? `KES ${departmentInfo.budget.toLocaleString()}` : "N/A"}
              </p>
            </div>
            <div>
              <p className="text-sm text-gray-600 mb-1">Manager</p>
              <p className="text-lg font-bold text-gray-900">{departmentInfo?.manager || me.name}</p>
            </div>
          </div>
          {departmentInfo?.description && (
            <p className="text-sm text-gray-700 mt-4">{departmentInfo.description}</p>
          )}
        </div>
      )}

      {/* Team Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <TeamMetricCard
          title="Team Members"
          value={teamMembers.length}
          icon="👥"
          color="bg-gradient-to-br from-blue-500 to-blue-600"
        />
        <TeamMetricCard
          title="Present Today"
          value={attendanceStats?.present || 0}
          icon="✅"
          color="bg-gradient-to-br from-green-500 to-green-600"
          subtitle={`${attendancePercentage}%`}
        />
        <TeamMetricCard
          title="Pending Leave Approvals"
          value={pendingLeaves.length}
          icon="⏳"
          color="bg-gradient-to-br from-yellow-500 to-yellow-600"
          highlight={pendingLeaves.length > 0}
        />
        <TeamMetricCard
          title="On Leave Today"
          value={attendanceStats?.onLeave || 0}
          icon="🏖️"
          color="bg-gradient-to-br from-purple-500 to-purple-600"
        />
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Pending Leave Approvals for Team */}
        <div className="lg:col-span-2 bg-white rounded-lg shadow p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-semibold text-gray-900">
              Team Leave Requests ({pendingLeaves.length})
            </h2>
            <Link href="/dashboard/leave" className="text-blue-600 hover:text-blue-800 text-sm font-medium">
              View All
            </Link>
          </div>

          {pendingLeaves.length === 0 ? (
            <p className="text-gray-600">No pending leave requests from your team</p>
          ) : (
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {pendingLeaves.slice(0, 6).map((leave: any) => (
                <div key={leave.id} className="flex justify-between items-center p-3 bg-yellow-50 rounded-lg border border-yellow-200">
                  <div className="flex-1">
                    <p className="font-medium text-gray-900">
                      {leave.employeeName || leave.user?.name}
                    </p>
                    <p className="text-sm text-gray-600">
                      {leave.leaveType} • {new Date(leave.startDate).toLocaleDateString()} to{" "}
                      {new Date(leave.endDate).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button className="px-3 py-1 bg-green-500 text-white text-xs font-medium rounded hover:bg-green-600 transition-colors">
                      Approve
                    </button>
                    <button className="px-3 py-1 bg-red-500 text-white text-xs font-medium rounded hover:bg-red-600 transition-colors">
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Actions */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Team Actions</h2>
          <div className="space-y-2">
            <Link
              href="/dashboard/leave"
              className="block w-full px-4 py-2 bg-gradient-to-r from-yellow-500 to-yellow-600 text-white rounded-lg hover:shadow-lg transition-shadow text-center font-medium"
            >
              Approve Leaves
            </Link>
            <Link
              href="/dashboard/employees"
              className="block w-full px-4 py-2 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-lg hover:shadow-lg transition-shadow text-center font-medium"
            >
              Team Members
            </Link>
            <Link
              href="/dashboard/attendance"
              className="block w-full px-4 py-2 bg-gradient-to-r from-green-500 to-green-600 text-white rounded-lg hover:shadow-lg transition-shadow text-center font-medium"
            >
              Attendance Records
            </Link>
          </div>
        </div>
      </div>

      {/* Team Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        {/* Team Member List */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Team Members</h2>
          {teamMembers.length === 0 ? (
            <p className="text-gray-600">No team members</p>
          ) : (
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {teamMembers.slice(0, 8).map((member: any) => (
                <div key={member.id} className="flex justify-between items-start p-3 bg-gray-50 rounded-lg">
                  <div className="flex-1">
                    <p className="font-medium text-gray-900">{member.name}</p>
                    <p className="text-sm text-gray-600">{member.email}</p>
                    <p className="text-xs text-gray-500 mt-1">
                      Salary: KES {(member.grossSalary || 0).toLocaleString()}
                    </p>
                  </div>
                  <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">
                    {member.role?.replace(/_/g, " ")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Attendance Overview */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Today's Team Status</h2>
          <div className="space-y-4">
            <div className="flex items-center justify-between p-4 bg-green-50 rounded-lg border border-green-200">
              <div>
                <p className="text-sm text-gray-600 font-medium">Present</p>
                <p className="text-2xl font-bold text-green-600">{attendanceStats?.present || 0}</p>
              </div>
              <span className="text-green-600 text-2xl">✓</span>
            </div>

            <div className="flex items-center justify-between p-4 bg-red-50 rounded-lg border border-red-200">
              <div>
                <p className="text-sm text-gray-600 font-medium">Absent</p>
                <p className="text-2xl font-bold text-red-600">{attendanceStats?.absent || 0}</p>
              </div>
              <span className="text-red-600 text-2xl">✕</span>
            </div>

            <div className="flex items-center justify-between p-4 bg-purple-50 rounded-lg border border-purple-200">
              <div>
                <p className="text-sm text-gray-600 font-medium">On Leave</p>
                <p className="text-2xl font-bold text-purple-600">{attendanceStats?.onLeave || 0}</p>
              </div>
              <span className="text-purple-600 text-2xl">🏖️</span>
            </div>

            <div className="pt-4 border-t border-gray-200">
              <div className="flex justify-between items-center">
                <span className="text-gray-700 font-medium">Attendance Rate</span>
                <span className="text-2xl font-bold text-blue-600">{attendancePercentage}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TeamMetricCard({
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
        {highlight && <span className="text-yellow-500 text-xs font-bold">ACTION</span>}
      </div>
      <h3 className="text-gray-600 text-sm font-medium mb-1">{title}</h3>
      <p className="text-3xl font-bold text-gray-900">{value}</p>
      {subtitle && <p className="text-xs text-gray-600 mt-1">{subtitle}</p>}
    </div>
  );
}
