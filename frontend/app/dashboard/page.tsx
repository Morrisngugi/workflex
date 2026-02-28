"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { User } from "@/lib/types";
import CEODashboard from "./components/CEODashboard";
import FinanceManagerDashboard from "./components/FinanceManagerDashboard";
import HRManagerDashboard from "./components/HRManagerDashboard";
import DepartmentHeadDashboard from "./components/DepartmentHeadDashboard";
import Link from "next/link";

export default function DashboardPage() {
  const [me, setMe] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadProfile();
  }, []);

  const loadProfile = async () => {
    try {
      const profile = await apiClient.getProfile().catch(() => null);
      setMe(profile as any);
    } catch (error) {
      console.error("Error loading profile:", error);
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

  // Route to appropriate dashboard based on role
  if (me?.role === "employee") {
    return (
      <div className="text-center py-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-4">Employee Dashboard</h1>
        <p className="text-gray-600 mb-6">Please use the Employee section to view your personal dashboard.</p>
        <Link
          href="/employee"
          className="inline-block px-6 py-3 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-lg hover:shadow-lg transition-shadow font-medium"
        >
          Go to Employee Dashboard
        </Link>
      </div>
    );
  }

  if (me?.role === "ceo" || me?.role === "managing_director") {
    return <CEODashboard />;
  }

  if (me?.role === "cfo" || me?.role === "finance_manager" || me?.role === "accountant" || me?.role === "payroll_officer") {
    return <FinanceManagerDashboard />;
  }

  if (me?.role === "hr_manager" || me?.role === "hr_officer") {
    return <HRManagerDashboard />;
  }

  if (me?.role === "department_head") {
    return <DepartmentHeadDashboard />;
  }

  if (me?.role === "system_admin") {
    return (
      <div className="text-center py-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-4">System Administrator</h1>
        <p className="text-gray-600 mb-6">Access admin features from the navigation menu.</p>
        <Link
          href="/dashboard/employees"
          className="inline-block px-6 py-3 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-lg hover:shadow-lg transition-shadow font-medium"
        >
          Manage System
        </Link>
      </div>
    );
  }

  // Fallback for unknown roles
  return (
    <div className="text-center py-12">
      <h1 className="text-3xl font-bold text-gray-900 mb-4">Dashboard</h1>
      <p className="text-gray-600">Welcome, {me?.name}</p>
      <p className="text-gray-500 text-sm mt-2">Role: {me?.role ? String(me.role).replace(/_/g, " ") : "Unknown"}</p>
    </div>
  );
}
