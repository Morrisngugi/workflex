"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { apiClient, getLogoUrl, getImageBaseUrl, getCompanyLogoFromUser } from "@/lib/api";

interface MenuItem {
  name: string;
  href: string;
  icon: string;
}

const employeeMenu: MenuItem[] = [
  { name: "Overview", href: "/employee", icon: "📊" },
  { name: "Payslips", href: "/employee/payslips", icon: "💰" },
  { name: "Attendance", href: "/employee/attendance", icon: "⏱️" },
  { name: "Leave", href: "/employee/leave", icon: "🏖️" },
  { name: "Holidays", href: "/employee/holidays", icon: "🎉" },
  { name: "Profile", href: "/employee/profile", icon: "👤" },
];

export default function EmployeeLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<any>(null);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    (async () => {
      try {
        const profile = await apiClient.getProfile();
        if (profile.role !== "employee") {
          router.replace("/dashboard");
          return;
        }
        setUser(profile);
        setLoading(false);
      } catch {
        router.replace("/login");
      }
    })();
  }, [router]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        const dropdownMenu = document.getElementById('employee-user-dropdown');
        if (dropdownMenu && !dropdownMenu.contains(event.target as Node)) {
          setShowUserMenu(false);
        }
      }
    };
    if (showUserMenu) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showUserMenu]);

  useEffect(() => {
    document.body.style.overflow = showUserMenu ? 'hidden' : 'unset';
    return () => { document.body.style.overflow = 'unset'; };
  }, [showUserMenu]);

  const handleLogout = () => {
    setShowUserMenu(false);
    apiClient.clearToken();
    if (typeof window !== "undefined") {
      localStorage.removeItem("user");
      localStorage.removeItem("token");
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
        <div className="p-6 border-b border-gray-200 h-[88px] flex items-center">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 flex-shrink-0">
              <img
                src={getLogoUrl(getCompanyLogoFromUser(user))}
                alt="Company Logo"
                className="w-full h-full object-cover rounded-lg"
                onError={(e) => { (e.target as HTMLImageElement).src = "/splashscreen.jpeg"; }}
              />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-900">Employee Dashboard</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {employeeMenu.map((item) => {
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
      </aside>

      {/* Main content */}
      <main className="ml-64 min-h-screen">
        {/* Top Navigation Bar */}
        <div className="fixed top-0 right-0 left-64 z-[90] h-[88px]">
          <div className="absolute inset-0 bg-gradient-to-r from-white via-[#ffe55c]/5 to-white"></div>
          <div className="absolute inset-0 backdrop-blur-md bg-white/70"></div>
          <div className="relative h-full px-8 border-b border-gray-200/50 shadow-md flex items-center">
            <div className="flex justify-end items-center w-full max-w-7xl mx-auto">
              <div className="relative" ref={menuRef}>
                <button
                  onClick={() => setShowUserMenu(!showUserMenu)}
                  className="flex items-center gap-2.5 hover:bg-white/80 rounded-lg px-3 py-2 transition-all duration-200 border border-transparent hover:border-gray-200 hover:shadow-md relative z-[91]"
                >
                  {user?.profileImageUrl ? (
                    <img
                      src={user.profileImageUrl.startsWith('http') ? user.profileImageUrl : `${getImageBaseUrl()}${user.profileImageUrl}`}
                      alt="Profile"
                      className="w-9 h-9 rounded-full object-cover shadow-md ring-2 ring-white"
                      onError={(e) => { (e.target as HTMLImageElement).src = ""; }}
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#e6b42b] via-[#9d6a0d] to-[#e6b42b] text-white flex items-center justify-center font-bold shadow-md ring-2 ring-white text-sm">
                      {user?.name?.[0]?.toUpperCase() || 'U'}
                    </div>
                  )}
                  <div className="text-left">
                    <div className="text-sm font-semibold text-gray-900">{user?.email}</div>
                    <div className="text-xs text-gray-500 font-medium">Employee</div>
                  </div>
                  <svg className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${showUserMenu ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        {showUserMenu && (
          <>
            <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-[100]" />
            <div id="employee-user-dropdown" className="fixed right-8 top-[88px] w-64 bg-white rounded-xl shadow-2xl border border-gray-200 overflow-hidden z-[110]">
              <div className="px-5 py-4 bg-gradient-to-r from-[#ffe55c]/10 to-[#e6b42b]/10 border-b border-gray-200">
                <div className="text-sm font-semibold text-gray-900">{user?.name}</div>
                <div className="text-xs text-gray-600 mt-1">{user?.email}</div>
                <div className="mt-2 inline-block px-3 py-1 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white text-xs font-medium rounded-full">Employee</div>
              </div>
              <button onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleLogout(); }} type="button" className="w-full text-left px-5 py-3 text-sm text-red-600 hover:bg-red-50 transition-colors flex items-center gap-3 font-medium cursor-pointer">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                Logout
              </button>
            </div>
          </>
        )}

        <div className="pt-[88px] p-8 mt-4">{children}</div>
      </main>
    </div>
  );
}
