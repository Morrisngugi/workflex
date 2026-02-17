"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { apiClient, getLogoUrl, getImageBaseUrl, getCompanyLogoFromUser } from "@/lib/api";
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
  { name: "Company Info", href: "/dashboard/company-info", icon: "🏢" },
  { name: "Working Hours", href: "/dashboard/working-hours", icon: "🕐" },
  { name: "Documents", href: "/dashboard/documents", icon: "📄" },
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
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const menuItems = user?.role === "system_admin" ? systemAdminMenuItems : hrMenuItems;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        // Check if click is on the dropdown menu itself
        const dropdownMenu = document.getElementById('user-dropdown-menu');
        if (dropdownMenu && !dropdownMenu.contains(event.target as Node)) {
          setShowUserMenu(false);
        }
      }
    };
    if (showUserMenu) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showUserMenu]);

  // Close sidebar on route change (mobile)
  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    // Prevent body scroll when menu or sidebar is open
    if (showUserMenu || sidebarOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [showUserMenu, sidebarOpen]);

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
      if (userData.role === "employee") {
        router.push("/employee");
        return;
      }
      if (userData.role !== "admin" && userData.role !== "system_admin" && userData.role !== "hr_manager") {
        router.push("/login");
        return;
      }
      
      // Fetch latest profile data from server to get updated profileImageUrl
      const fetchLatestProfile = async () => {
        try {
          const latestProfile = await apiClient.getProfile();
          setUser(latestProfile as User);
        } catch (error) {
          console.error("Failed to fetch latest profile:", error);
          // Fall back to localStorage data if fetch fails
          setUser(userData as User);
        } finally {
          setLoading(false);
        }
      };
      
      fetchLatestProfile();
    } catch {
      router.push("/login");
      return;
    }
  }, [router]);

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
      {/* Sidebar for desktop */}
      <aside className="hidden md:flex fixed left-0 top-0 h-full w-64 bg-white border-r border-gray-200 flex-col z-40">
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
      </aside>

      {/* Sidebar Drawer for mobile */}
      {sidebarOpen && (
        <>
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-50" onClick={() => setSidebarOpen(false)} />
          <aside className="fixed left-0 top-0 h-full w-64 bg-white border-r border-gray-200 flex flex-col z-60 animate-slide-in">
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
                    onClick={() => setSidebarOpen(false)}
                  >
                    <span className="text-xl mr-3">{item.icon}</span>
                    <span>{item.name}</span>
                  </Link>
                );
              })}
            </nav>
          </aside>
        </>
      )}

      {/* Main content */}
      <main className="md:ml-64 min-h-screen">
        {/* Top Navigation Bar */}
        <div className="fixed top-0 right-0 md:left-64 left-0 z-[90] h-[56px] md:h-[88px] flex items-center">
          {/* Nav Background with Gradient */}
          <div className="absolute inset-0 bg-gradient-to-r from-white via-[#ffe55c]/5 to-white"></div>
          <div className="absolute inset-0 backdrop-blur-md bg-white/70"></div>
          {/* Nav Content */}
          <div className="relative h-full px-4 md:px-8 border-b border-gray-200/50 shadow-md flex items-center w-full">
            {/* Hamburger for mobile */}
            <button
              className="md:hidden flex items-center justify-center mr-3 p-2 rounded-lg hover:bg-gray-100 focus:outline-none z-[91]"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar menu"
            >
              <svg className="w-7 h-7 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <div className="flex-1" />
            {/* Right Section - User Menu */}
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
                <div className="hidden sm:block text-left">
                  <div className="text-sm font-semibold text-gray-900">
                    {user?.email}
                  </div>
                  <div className="text-xs text-gray-500 capitalize font-medium">{user?.role?.replace('_', ' ')}</div>
                </div>
                <svg
                  className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${showUserMenu ? 'rotate-180' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* Backdrop Overlay - Outside nav to cover all content */}
        {showUserMenu && (
          <>
            <div 
              className="fixed inset-0 bg-black/30 backdrop-blur-sm z-[100]"
            />
            {/* Dropdown Menu - Highest z-index */}
            <div 
              id="user-dropdown-menu"
              className="fixed right-4 md:right-8 top-[56px] md:top-[88px] w-64 bg-white rounded-xl shadow-2xl border border-gray-200 overflow-hidden z-[110]"
            >
              <div className="px-5 py-4 bg-gradient-to-r from-[#ffe55c]/10 to-[#e6b42b]/10 border-b border-gray-200">
                <div className="text-sm font-semibold text-gray-900">
                  {user?.name}
                </div>
                <div className="text-xs text-gray-600 mt-1">{user?.email}</div>
                <div className="mt-2 inline-block px-3 py-1 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white text-xs font-medium rounded-full">
                  {user?.role?.replace('_', ' ')}
                </div>
              </div>
              <button
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleLogout();
                }}
                type="button"
                className="w-full text-left px-5 py-3 text-sm text-red-600 hover:bg-red-50 transition-colors flex items-center gap-3 font-medium cursor-pointer"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                Logout
              </button>
            </div>
          </>
        )}

        <div className="pt-[56px] md:pt-[88px] p-4 md:p-8">{children}</div>
      </main>
      {/* Add slide-in animation for sidebar */}
      <style>{`
        @keyframes slide-in {
          from { transform: translateX(-100%); }
          to { transform: translateX(0); }
        }
        .animate-slide-in {
          animation: slide-in 0.2s ease-out;
        }
      `}</style>
    </div>
  );
}
