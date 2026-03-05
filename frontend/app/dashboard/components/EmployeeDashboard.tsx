"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { User } from "@/lib/types";
import Link from "next/link";
import DashboardMetricCard from "./DashboardMetricCard";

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
    <div className="min-h-screen bg-gray-50">
      {/* Header Section */}
      <div className="mb-8">
        <h1 className="text-2xl md:text-3xl font-bold text-gray-900">
          Welcome back, {profile?.name?.split(" ")[0]}
        </h1>
        <p className="text-sm md:text-base text-gray-600 mt-1">
          {new Date().toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </p>
      </div>

      {/* Key Metrics - Simplified */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <DashboardMetricCard
          title="Monthly Salary"
          value={`KES ${(profile?.netSalary || 0).toLocaleString()}`}
          icon="💰"
          accentColor="gold"
          subtitle="Net take-home"
          trend={{ direction: "neutral", percentage: 0 }}
        />
        <DashboardMetricCard
          title="Annual Leave"
          value={`${Math.max(0, (annualLeaveBalance || 0) - (annualLeaveTaken || 0))}`}
          icon="🏖️"
          accentColor="blue"
          subtitle={`of ${annualLeaveBalance || 0} days`}
          trend={
            annualLeaveTaken > 0
              ? { direction: "down", percentage: 0 }
              : undefined
          }
        />
        <DashboardMetricCard
          title="Sick Leave"
          value={`${Math.max(0, (sickLeaveBalance || 0) - (sickLeaveTaken || 0))}`}
          icon="🏥"
          accentColor="red"
          subtitle={`of ${sickLeaveBalance || 0} days`}
          trend={
            sickLeaveTaken > 0
              ? { direction: "down", percentage: 0 }
              : undefined
          }
        />
        <DashboardMetricCard
          title="Employee ID"
          value={profile?.employeeNumber || "N/A"}
          icon="📇"
          accentColor="purple"
          subtitle={profile?.department || "N/A"}
        />
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <Link
          href="/employee/leave"
          className="group bg-white border border-amber-200 rounded-lg p-6 hover:shadow-md hover:border-amber-300 transition-all duration-200"
        >
          <div className="flex items-start justify-between mb-3">
            <div>
              <p className="text-xs font-medium text-gray-600 uppercase tracking-wide">
                Request Leave
              </p>
              <p className="text-sm text-gray-700 mt-1 font-medium">
                Submit your leave request
              </p>
            </div>
            <span className="text-2xl">🏖️</span>
          </div>
          <p className="text-blue-600 text-sm font-semibold group-hover:translate-x-1 transition-transform">
            Go →
          </p>
        </Link>

        <Link
          href="/employee/attendance"
          className="group bg-white border border-blue-200 rounded-lg p-6 hover:shadow-md hover:border-blue-300 transition-all duration-200"
        >
          <div className="flex items-start justify-between mb-3">
            <div>
              <p className="text-xs font-medium text-gray-600 uppercase tracking-wide">
                Attendance
              </p>
              <p className="text-sm text-gray-700 mt-1 font-medium">
                View your records
              </p>
            </div>
            <span className="text-2xl">📅</span>
          </div>
          <p className="text-blue-600 text-sm font-semibold group-hover:translate-x-1 transition-transform">
            View →
          </p>
        </Link>

        <Link
          href="/employee/profile"
          className="group bg-white border border-purple-200 rounded-lg p-6 hover:shadow-md hover:border-purple-300 transition-all duration-200"
        >
          <div className="flex items-start justify-between mb-3">
            <div>
              <p className="text-xs font-medium text-gray-600 uppercase tracking-wide">
                Profile
              </p>
              <p className="text-sm text-gray-700 mt-1 font-medium">
                Update your info
              </p>
            </div>
            <span className="text-2xl">👤</span>
          </div>
          <p className="text-purple-600 text-sm font-semibold group-hover:translate-x-1 transition-transform">
            Edit →
          </p>
        </Link>
      </div>

      {/* Content Grid - Two Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {/* Recent Payslips - Wide */}
        <div className="lg:col-span-2 bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Recent Payslips</h2>
              <p className="text-xs text-gray-600 mt-1">Your latest earnings</p>
            </div>
            <Link
              href="/employee/payslips"
              className="text-amber-600 hover:text-amber-700 text-sm font-semibold"
            >
              View All →
            </Link>
          </div>

          {recentPayslips.length > 0 ? (
            <div className="space-y-2">
              {recentPayslips.slice(0, 4).map((payslip) => (
                <Link
                  key={payslip.id}
                  href={`/employee/payslips/${payslip.id}`}
                  className="flex items-center justify-between p-4 bg-gradient-to-r from-gray-50 to-gray-100 rounded-lg hover:bg-gray-200 transition-colors group"
                >
                  <div className="flex-1">
                    <p className="font-semibold text-gray-900">
                      {payslip.month} {payslip.year}
                    </p>
                    <p className="text-xs text-gray-600 mt-1">
                      Gross: KES{" "}
                      {(payslip.grossSalary || 0).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-amber-600">
                      KES {(payslip.netSalary || 0).toLocaleString()}
                    </p>
                    <p className="text-xs text-gray-600 mt-1">Net</p>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="text-center py-8">
              <p className="text-gray-600">No payslips available yet</p>
              <p className="text-xs text-gray-500 mt-1">
                Check back when your first payslip is processed
              </p>
            </div>
          )}
        </div>

        {/* Salary Breakdown */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-bold text-gray-900 mb-4">
            Current Salary
          </h2>
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 bg-emerald-50 rounded border border-emerald-200">
              <span className="text-sm font-medium text-gray-700">Gross</span>
              <span className="font-bold text-emerald-600">
                KES {(profile?.grossSalary || 0).toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 bg-red-50 rounded border border-red-200">
              <span className="text-sm font-medium text-gray-700">
                Deductions
              </span>
              <span className="font-bold text-red-600">
                KES{" "}
                {(
                  (profile?.grossSalary || 0) - (profile?.netSalary || 0)
                ).toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 bg-amber-50 rounded border border-amber-200">
              <span className="text-sm font-medium text-gray-700">Net</span>
              <span className="font-bold text-amber-600">
                KES {(profile?.netSalary || 0).toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Employee Info Section - Simplified */}
      {profile && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-bold text-gray-900 mb-4">
            Your Information
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <InfoItem label="Employee ID" value={profile.employeeNumber} />
            <InfoItem
              label="Department"
              value={profile.department}
            />
            <InfoItem
              label="Position"
              value={profile.designation || profile.position}
            />
            <InfoItem label="Email" value={profile.email} />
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
