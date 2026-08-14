import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { apiClient } from "@/lib/api";

interface Notification {
  id: number;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
  relatedId?: number;
  relatedType?: string;
}

export default function NotificationBell({ userRole }: { userRole: string }) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();

  useEffect(() => {
    fetchNotifications();
    // Optionally, poll every 60s
    const interval = setInterval(fetchNotifications, 60000);
    return () => clearInterval(interval);
  }, []);

  const fetchNotifications = async () => {
    try {
      // Use the correct endpoint for each role
      let data;
      if (userRole === "employee") {
        data = await apiClient.getEmployeeNotifications();
        setNotifications(data.notifications);
        setUnreadCount(data.unreadCount);
      } else if (userRole === "hr_manager" || userRole === "hr_officer") {
        // TODO: implement apiClient.getHRNotifications()
        // Placeholder: use employee notifications for now
        data = await apiClient.getEmployeeNotifications();
        setNotifications(data.notifications);
        setUnreadCount(data.unreadCount);
      } else if (userRole === "ceo" || userRole === "finance_manager" || userRole === "payroll_officer") {
        // TODO: implement apiClient.getCeoNotifications()
        data = await apiClient.getEmployeeNotifications();
        setNotifications(data.notifications);
        setUnreadCount(data.unreadCount);
      } else {
        data = await apiClient.getEmployeeNotifications();
        setNotifications(data.notifications);
        setUnreadCount(data.unreadCount);
      }
    } catch (e) {
      setNotifications([]);
      setUnreadCount(0);
    }
  };

  const getNotificationDestination = (notification: Notification) => {
    const normalizedRole = userRole?.toLowerCase();
    const target = notification.relatedType;

    if (target === "leave_request") {
      return normalizedRole === "employee" || normalizedRole === "department_head" || normalizedRole === "manager"
        ? "/employee/leave"
        : "/dashboard/leave";
    }

    if (target === "payslip") {
      return normalizedRole === "employee" || normalizedRole === "department_head" ? "/employee" : "/dashboard/payroll";
    }

    return normalizedRole === "employee" || normalizedRole === "department_head" ? "/employee" : "/dashboard";
  };

  const handleNotificationClick = async (notification: Notification) => {
    const destination = getNotificationDestination(notification);

    if (!notification.isRead) {
      try {
        await apiClient.markNotificationRead(notification.id);
        setNotifications((prev) =>
          prev.map((item) => item.id === notification.id ? { ...item, isRead: true } : item)
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      } catch (error) {
        console.error("Failed to mark notification as read", error);
      }
    }

    setOpen(false);
    router.push(destination);
  };

  const sortedNotifications = [...notifications].sort((a, b) => {
    if (a.isRead !== b.isRead) {
      return Number(a.isRead) - Number(b.isRead);
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const handleBellClick = () => {
    setOpen((prev) => !prev);
  };

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={bellRef}
        onClick={handleBellClick}
        className="relative flex items-center justify-center w-10 h-10 rounded-full hover:bg-yellow-50 transition"
        aria-label="Notifications"
      >
        <svg className="w-6 h-6 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 bg-red-500 text-white text-xs rounded-full px-1.5 py-0.5 font-bold min-w-[18px] text-center">
            {unreadCount}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-96 max-w-[90vw] bg-white rounded-xl shadow-2xl border border-gray-200 z-50 overflow-hidden">
          <div className="p-4 border-b border-gray-100 font-semibold text-gray-900 bg-gradient-to-r from-[#ffe55c]/10 to-[#e6b42b]/10">
            Notifications
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-gray-100">
            {sortedNotifications.length === 0 ? (
              <div className="p-6 text-center text-gray-500 text-sm">No notifications</div>
            ) : (
              sortedNotifications.slice(0, 10).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleNotificationClick(n)}
                  className={`w-full p-4 flex flex-col gap-1 text-left transition ${n.isRead ? "bg-gray-50 hover:bg-gray-100" : "bg-yellow-50 hover:bg-yellow-100"}`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${n.isRead ? "bg-gray-300" : "bg-yellow-400"}`}></span>
                    <span className={`font-medium text-sm ${n.isRead ? "text-gray-600" : "text-gray-900"}`}>{n.title}</span>
                    <span className={`ml-auto text-xs ${n.isRead ? "text-gray-400" : "text-gray-500"}`}>
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className={`text-xs ${n.isRead ? "text-gray-500" : "text-gray-700"}`}>{n.message}</div>
                </button>
              ))
            )}
          </div>
          <div className="p-2 text-center bg-gray-50 border-t border-gray-100">
            <a href="/dashboard/notifications" className="text-xs text-[#9d6a0d] font-semibold hover:underline">View all notifications</a>
          </div>
        </div>
      )}
    </div>
  );
}
