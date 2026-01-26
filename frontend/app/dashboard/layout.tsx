"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { apiClient } from "@/lib/api";
import { User } from "@/lib/types";

interface MenuItem {
  name: string;
  href: string;
  icon: string;
}

const hrMenuItems: MenuItem[] = [
  { name: "Dashboard", href: "/dashboard", icon: "📊" },
  { name: "Employees", href: "/dashboard/employees", icon: "👥" },
  { name: "Attendance", href: "/dashboard/attendance", icon: "📅" },
  { name: "Leave Requests", href: "/dashboard/leave", icon: "🏖️" },
  { name: "Payroll", href: "/dashboard/payroll", icon: "💰" },
  { name: "Holidays", href: "/dashboard/holidays", icon: "🎉" },
  { name: "Settings", href: "/dashboard/settings", icon: "⚙️" },
];

const systemAdminMenuItems: MenuItem[] = [
  { name: "Companies", href: "/dashboard/companies", icon: "🏢" },
  { name: "Settings", href: "/dashboard/settings", icon: "⚙️" },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const menuItems = user?.role === "system_admin" ? systemAdminMenuItems : hrMenuItems;

  useEffect(() => {
    // Check authentication
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
    const userStr = typeof window !== "undefined" ? localStorage.getItem("user") : null;

    if (!token || !userStr) {
      router.push("/login");
      return;
    }

    try {
      const userData = JSON.parse(userStr);
      if (userData.role !== "admin" && userData.role !== "system_admin" && userData.role !== "hr_manager") {
        router.push("/login");
        return;
      }
      setUser(userData);
    } catch {
      router.push("/login");
      return;
    }

    setLoading(false);
  }, [router]);

  const handleLogout = () => {
    apiClient.clearToken();
    if (typeof window !== "undefined") {
      localStorage.removeItem("user");
    }
    router.push("/login");
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-lg text-gray-600">Loading...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Sidebar */}
      <aside className="fixed left-0 top-0 h-full w-64 bg-white border-r border-gray-200 flex flex-col">
        <div className="p-6 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 flex-shrink-0">
              <img
                src="/splashscreen.jpeg"
                alt="WorkPay Logo"
                className="w-full h-full object-cover rounded-lg"
              />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-900">
                {user?.role === "system_admin" ? "Admin Dashboard" : "HR Dashboard"}
              </p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {menuItems.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center px-4 py-3 rounded-lg transition ${
                  isActive
                    ? "bg-gradient-to-r from-[#ffe55c]/20 to-[#e6b42b]/20 text-[#9d6a0d] font-medium border-l-4 border-[#e6b42b]"
                    : "text-gray-700 hover:bg-gray-100"
                }`}
              >
                <span className="text-xl mr-3">{item.icon}</span>
                <span>{item.name}</span>
              </Link>
            );
          })}
        </nav>

        {/* <div className="p-4 border-t border-gray-200">
          <div className="flex items-center mb-3">
            <div className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center font-medium">
              {user?.firstName?.[0]}{user?.lastName?.[0]}
            </div>
            <div className="ml-3">
              <p className="text-sm font-medium text-gray-900">
                {user?.firstName} {user?.lastName}
              </p>
              <p className="text-xs text-gray-600 capitalize">
                {user?.role?.replace("_", " ")}
              </p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full px-4 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg transition"
          >
            Logout
          </button>
        </div> */}
      </aside>

      {/* Main content */}
      <main className="ml-64 min-h-screen">
        <div className="p-8">{children}</div>
      </main>
    </div>
  );
}
