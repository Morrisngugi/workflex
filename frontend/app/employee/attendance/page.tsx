"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";

export default function EmployeeAttendancePage() {
  const [weekly, setWeekly] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    const [w, h] = await Promise.all([
      apiClient.getEmployeeWeeklyAttendance(),
      apiClient.getEmployeeAttendanceHistory(30),
    ]);
    setWeekly(w);
    setHistory(h.attendanceRecords || []);
  };

  const formatCheckTime = (timestamp: string | null) => {
    if (!timestamp) return "-";
    
    try {
      // Extract time directly from EAT ISO string format: "2026-02-17T07:30:45Z"
      // Time is already in EAT format, no conversion needed
      const timePart = timestamp.split('T')[1].split('Z')[0]; // Gets "07:30:45"
      const [hours, minutes] = timePart.split(':');
      
      // Convert to 12-hour format
      const hour = parseInt(hours);
      const period = hour >= 12 ? 'PM' : 'AM';
      const displayHour = hour > 12 ? hour - 12 : (hour === 0 ? 12 : hour);
      
      return `${String(displayHour).padStart(2, '0')}:${minutes} ${period}`;
    } catch (e) {
      return "-";
    }
  };

  useEffect(() => {
    (async () => {
      try {
        await refresh();
      } catch (e: any) {
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#e6b42b]"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
        <div className="mb-4">
          <h2 className="text-2xl font-bold text-gray-900">Attendance</h2>
          <div className="mt-2 p-3 bg-yellow-50 border border-yellow-200 rounded-lg text-sm text-yellow-900">
            Clock-in/out is available on the mobile app only. This page shows your weekly summary and attendance history.
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
            <p className="text-sm text-blue-700">Present</p>
            <p className="text-2xl font-bold text-blue-900">{weekly?.presentDays ?? 0}</p>
          </div>
          <div className="bg-yellow-50 p-4 rounded-lg border border-yellow-200">
            <p className="text-sm text-yellow-700">Leave</p>
            <p className="text-2xl font-bold text-yellow-900">{weekly?.leaveDays ?? 0}</p>
          </div>
          <div className="bg-red-50 p-4 rounded-lg border border-red-200">
            <p className="text-sm text-red-700">Absent</p>
            <p className="text-2xl font-bold text-red-900">{weekly?.absentDays ?? 0}</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
        <h3 className="text-xl font-semibold text-gray-900 mb-4">Recent History</h3>
        {history.length === 0 ? (
          <p className="text-gray-600">No attendance records.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full bg-white border rounded-lg">
              <thead>
                <tr className="bg-gray-50 text-left text-sm text-gray-600">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Clock In</th>
                  <th className="px-4 py-3">Clock Out</th>
                  <th className="px-4 py-3">Shift</th>
                  <th className="px-4 py-3">Late/Early</th>
                  <th className="px-4 py-3">Total Hrs Worked</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h: any) => (
                  <tr key={h.id} className="border-t">
                    <td className="px-4 py-3 text-sm text-gray-700">{h.date}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">{formatCheckTime(h.checkIn)}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">{h.checkOut ? formatCheckTime(h.checkOut) : "--"}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">{h.shift ? h.shift : "--"}</td>
                    <td className="px-4 py-3 text-sm">
                      {h.lateEarlyStatusDisplay ? (
                        <span className={`font-semibold ${
                          h.lateEarlyStatusDisplay.includes('late') ? 'text-red-600' :
                          h.lateEarlyStatusDisplay.includes('On time') ? 'text-teal-600' :
                          'text-teal-600'
                        }`}>
                          {h.lateEarlyStatusDisplay}
                        </span>
                      ) : (
                        <span className="text-gray-400">--</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700">{h.totalHours}h {h.totalMinutes}m</td>
                    <td className="px-4 py-3 text-sm">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                        h.isCurrentlyCheckedIn ? 'bg-blue-100 text-blue-800' :
                        h.checkOut ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                      }`}>
                          {h.isCurrentlyCheckedIn ? 'Clocked In' : h.checkOut ? 'Completed' : 'Incomplete'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
