"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { User } from "@/lib/types";
import Link from "next/link";

interface PayslipSummary {
  id: number;
  month: string;
  year: string;
  basicSalary: number;
  grossSalary: number;
  netSalary: number;
  totalDeductions: number;
  totalAllowances: number;
  status: string;
}

interface LeaveBalance {
  annualLeaveBalance: number;
  sickLeaveBalance: number;
  annualLeaveTaken: number;
  sickLeaveTaken: number;
}

export default function EmployeeDashboard() {
  const [profile, setProfile] = useState<User | null>(null);
  const [recentPayslips, setRecentPayslips] = useState<PayslipSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [leaveBalance, setLeaveBalance] = useState<LeaveBalance | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const profileData = await apiClient.getProfile().catch(() => null);
      setProfile(profileData as User);

      // Get recent payslips if available
      try {
        const payslipsData = await (apiClient as any).getPayslips?.();
        const payslipsArray = Array.isArray(payslipsData) ? payslipsData : [];
        setRecentPayslips(payslipsArray.slice(0, 3));
      } catch (error) {
        // Payslips endpoint may not be available
        console.log("Payslips data not available");
      }

      // Set leave balance from profile
      if (profileData) {
        setLeaveBalance({
          annualLeaveBalance: (profileData as any).annualLeaveBalance || 0,
          sickLeaveBalance: (profileData as any).sickLeaveBalance || 0,
          annualLeaveTaken: (profileData as any).annualLeaveTaken || 0,
          sickLeaveTaken: (profileData as any).sickLeaveTaken || 0,
        });
      }
    } catch (error) {
      console.error("Error loading employee dashboard:", error);
    } finally {
      setLoading(false);
    }
  };;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-lg text-gray-600">Loading your dashboard...</div>
      </div>
    );
  }

  const annualLeaveTaken = leaveBalance?.annualLeaveTaken || 0;
  const annualLeaveBalance = leaveBalance?.annualLeaveBalance || 0;
  const sickLeaveTaken = leaveBalance?.sickLeaveTaken || 0;
  const sickLeaveBalance = leaveBalance?.sickLeaveBalance || 0;

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">My Dashboard</h1>
        <p className="text-gray-600 mt-2">Welcome, {profile?.name}</p>
      </div>

      {/* Employee Information Banner */}
      {profile && (
        <div className="mb-8 bg-gradient-to-r from-sky-50 to-sky-100 border border-sky-200 rounded-lg p-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <p className="text-sm text-gray-600 mb-1">Employee ID</p>
              <p className="text-lg font-bold text-gray-900">{profile.employeeNumber || "N/A"}</p>
            </div>
            <div>
              <p className="text-sm text-gray-600 mb-1">Department</p>
              <p className="text-lg font-bold text-gray-900">{profile.department || "N/A"}</p>
            </div>
            <div>
              <p className="text-sm text-gray-600 mb-1">Designation</p>
              <p className="text-lg font-bold text-gray-900">{profile.designation || profile.position || "N/A"}</p>
            </div>
            <div>
              <p className="text-sm text-gray-600 mb-1">Email</p>
              <p className="text-lg font-bold text-gray-900 truncate">{profile.email}</p>
            </div>
          </div>
        </div>
      )}

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <MetricCard
          title="Current Salary"
          value={`$${(profile?.netSalary || 0).toLocaleString()}`}
          icon="💰"
          color="bg-gradient-to-br from-green-500 to-green-600"
          subtitle="Net Monthly"
        />
        <MetricCard
          title="Annual Leave"
          value={`${annualLeaveBalance - annualLeaveTaken}/${annualLeaveBalance}`}
          icon="🏖️"
          color="bg-gradient-to-br from-blue-500 to-blue-600"
          subtitle="Days remaining"
        />
        <MetricCard
          title="Sick Leave"
          value={`${sickLeaveBalance - sickLeaveTaken}/${sickLeaveBalance}`}
          icon="🏥"
          color="bg-gradient-to-br from-red-500 to-red-600"
          subtitle="Days remaining"
        />
        <MetricCard
          title="Employee ID"
          value={profile?.employeeNumber || "N/A"}
          icon="📇"
          color="bg-gradient-to-br from-purple-500 to-purple-600"
          subtitle="Your ID"
        />
      </div>

      {/* Quick Actions Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        {/* Recent Payslips */}
        <div className="bg-white rounded-lg shadow-md border border-gray-200 p-6">
          <h2 className="text-xl font-bold mb-4 text-gray-900">Recent Payslips</h2>
          {recentPayslips.length > 0 ? (
            <div className="space-y-3">
              {recentPayslips.map((payslip) => (
                <div key={payslip.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition">
                  <div>
                    <p className="font-medium text-gray-900">
                      {payslip.month} {payslip.year}
                    </p>
                    <p className="text-sm text-gray-500">
                      Net: ${payslip.netSalary?.toLocaleString() || 0}
                    </p>
                  </div>
                  <Link
                    href={`/employee/payslips/${payslip.id}`}
                    className="px-3 py-1 bg-blue-100 text-blue-700 rounded text-sm hover:bg-blue-200 transition"
                  >
                    View
                  </Link>
                </div>
              ))}
              <Link
                href="/employee/payslips"
                className="block text-center mt-4 text-blue-600 hover:text-blue-700 font-medium transition"
              >
                View All Payslips →
              </Link>
            </div>
          ) : (
            <p className="text-gray-600">No payslips available yet</p>
          )}
        </div>

        {/* Quick Links */}
        <div className="bg-white rounded-lg shadow-md border border-gray-200 p-6">
          <h2 className="text-xl font-bold mb-4 text-gray-900">Quick Actions</h2>
          <div className="space-y-3">
            <Link
              href="/employee/leave"
              className="flex items-center justify-between p-3 bg-gradient-to-r from-blue-50 to-blue-100 rounded-lg hover:shadow-md transition group"
            >
              <div className="flex items-center gap-3">
                <span className="text-2xl">🏖️</span>
                <div>
                  <p className="font-medium text-gray-900 group-hover:text-blue-700">Request Leave</p>
                  <p className="text-xs text-gray-600">Submit leave request</p>
                </div>
              </div>
              <span className="text-gray-400 group-hover:text-blue-600">→</span>
            </Link>

            <Link
              href="/employee/attendance"
              className="flex items-center justify-between p-3 bg-gradient-to-r from-green-50 to-green-100 rounded-lg hover:shadow-md transition group"
            >
              <div className="flex items-center gap-3">
                <span className="text-2xl">📅</span>
                <div>
                  <p className="font-medium text-gray-900 group-hover:text-green-700">My Attendance</p>
                  <p className="text-xs text-gray-600">View attendance records</p>
                </div>
              </div>
              <span className="text-gray-400 group-hover:text-green-600">→</span>
            </Link>

            <Link
              href="/employee/profile"
              className="flex items-center justify-between p-3 bg-gradient-to-r from-purple-50 to-purple-100 rounded-lg hover:shadow-md transition group"
            >
              <div className="flex items-center gap-3">
                <span className="text-2xl">👤</span>
                <div>
                  <p className="font-medium text-gray-900 group-hover:text-purple-700">My Profile</p>
                  <p className="text-xs text-gray-600">Update personal info</p>
                </div>
              </div>
              <span className="text-gray-400 group-hover:text-purple-600">→</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Salary Information */}
      <div className="bg-white rounded-lg shadow-md border border-gray-200 p-6">
        <h2 className="text-xl font-bold mb-4 text-gray-900">Salary Information</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-4 bg-gradient-to-br from-green-50 to-green-100 rounded-lg">
            <p className="text-sm text-gray-600 mb-1">Gross Salary</p>
            <p className="text-2xl font-bold text-green-700">
              ${(profile?.grossSalary || 0).toLocaleString()}
            </p>
          </div>
          <div className="p-4 bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg">
            <p className="text-sm text-gray-600 mb-1">Total Deductions</p>
            <p className="text-2xl font-bold text-blue-700">
              ${((profile?.grossSalary || 0) - (profile?.netSalary || 0)).toLocaleString()}
            </p>
          </div>
          <div className="p-4 bg-gradient-to-br from-purple-50 to-purple-100 rounded-lg">
            <p className="text-sm text-gray-600 mb-1">Net Salary</p>
            <p className="text-2xl font-bold text-purple-700">
              ${(profile?.netSalary || 0).toLocaleString()}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  title,
  value,
  icon,
  color,
  subtitle,
}: {
  title: string;
  value: string | number;
  icon: string;
  color: string;
  subtitle?: string;
}) {
  return (
    <div className="bg-white rounded-lg shadow-md border border-gray-200 overflow-hidden">
      <div className={`${color} p-4 text-white`}>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm opacity-90">{title}</p>
            <p className="text-3xl font-bold mt-2">{value}</p>
            {subtitle && <p className="text-xs opacity-75 mt-1">{subtitle}</p>}
          </div>
          <span className="text-4xl opacity-20">{icon}</span>
        </div>
      </div>
    </div>
  );
}
