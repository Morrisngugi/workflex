"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";

interface AttendanceData {
  employeeId: number;
  employeeName: string;
  employeeEmail: string;
  firstCheckIn: string | null;
  lastCheckOut: string | null;
  totalHours: string;
  totalMinutes: number;
  hoursLateOrEarly: number | null;
  hoursWorked: number | null;
  statusDisplay: string | null;
  status: string;
  dailyEarning: number | null;
  shift?: string | null;
}

interface AttendanceResponse {
  date: string;
  attendance: AttendanceData[];
  summary: {
    present: number;
    absent: number;
    total: number;
  };
}

export default function AttendancePage() {
  const [attendanceData, setAttendanceData] = useState<AttendanceResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(
    new Date().toISOString().split("T")[0]
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadAttendance();
  }, [selectedDate]);

  const loadAttendance = async () => {
    try {
      setLoading(true);
      const response = await apiClient.getAttendanceRecords(selectedDate);
      setAttendanceData(response as any);
    } catch (error) {
    } finally {
      setLoading(false);
    }
  };

  const formatTime = (timestamp: string | null) => {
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

  const formatLateOrEarly = (hours: number | null, status: string) => {
    if (status.toLowerCase() === 'absent') return "Absent";
    if (hours === null) return "-";
    if (hours === 0) return "On Time";
    
    const absHours = Math.abs(hours);
    const hrs = Math.floor(absHours);
    const mins = Math.round((absHours - hrs) * 60);
    
    let timeStr = "";
    if (hrs > 0 && mins > 0) {
      timeStr = `${hrs}hr ${mins}min`;
    } else if (hrs > 0) {
      timeStr = `${hrs}hr`;
    } else {
      timeStr = `${mins}min`;
    }
    
    return hours > 0 ? `${timeStr} late` : `${timeStr} early`;
  };

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case "checked in":
        return "bg-blue-100 text-blue-800";
      case "checked out":
        return "bg-green-100 text-green-800";
      case "absent":
        return "bg-red-100 text-red-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-lg text-gray-600">Loading attendance...</div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-8 mt-8 grid grid-cols-3 items-center">
        <div></div>
        <div className="text-center">
          <h1 className="text-4xl font-extrabold bg-gradient-to-r from-gray-900 via-[#9d6a0d] to-gray-900 bg-clip-text text-transparent">
            Attendance
          </h1>
          <p className="text-gray-600 mt-2">Track daily attendance records</p>
        </div>
        <div className="flex justify-end">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
          />
        </div>
      </div>

      {/* Summary Cards */}
      {attendanceData?.summary && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="bg-blue-50 rounded-lg shadow p-6 border border-blue-200">
            <div className="text-sm text-blue-700 mb-1">Total Employees</div>
            <div className="text-3xl font-bold text-blue-900">
              {attendanceData.summary.total}
            </div>
          </div>
          <div className="bg-green-50 rounded-lg shadow p-6 border border-green-200">
            <div className="text-sm text-green-700 mb-1">Present</div>
            <div className="text-3xl font-bold text-green-900">
              {attendanceData.summary.present}
            </div>
          </div>
          <div className="bg-red-50 rounded-lg shadow p-6 border border-red-200">
            <div className="text-sm text-red-700 mb-1">Absent</div>
            <div className="text-3xl font-bold text-red-900">
              {attendanceData.summary.absent}
            </div>
          </div>
        </div>
      )}

      {/* Attendance Table */}
      <div className="bg-white rounded-lg shadow overflow-hidden border border-gray-200">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gradient-to-r from-gray-900 to-gray-800">
            <tr>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Employee
              </th>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Clock In
              </th>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Clock Out
              </th>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Shift
              </th>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Total Hours
              </th>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Daily Earning
              </th>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Late/Early
              </th>
              <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {attendanceData?.attendance.map((record, index) => (
              <tr key={record.employeeId} className={`${index % 2 === 0 ? 'bg-white' : 'bg-gray-50'} hover:bg-blue-50/50 transition duration-200`}>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="text-sm font-medium text-gray-900">
                    {record.employeeName}
                  </div>
                  <div className="text-sm text-gray-500">
                    {record.employeeEmail}
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                  {formatTime(record.firstCheckIn)} {/* Clock In */}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                  {formatTime(record.lastCheckOut)} {/* Clock Out */}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                  {record.shift ? record.shift : "-"}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                  {record.totalHours}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                  {record.dailyEarning !== null && record.dailyEarning !== undefined
                    ? `KES ${record.dailyEarning.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    : '-'
                  }
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm">
                  <span
                    className={
                      record.status.toLowerCase() === 'absent'
                        ? "text-gray-400 font-medium"
                        : record.statusDisplay === 'On time'
                        ? "text-green-600 font-medium"
                        : record.statusDisplay?.includes('early')
                        ? "text-green-600 font-medium"
                        : record.statusDisplay?.includes('h') && record.statusDisplay?.includes('late')
                        ? "text-red-600 font-semibold"
                        : record.statusDisplay?.includes('late')
                        ? "text-orange-600 font-semibold"
                        : "text-gray-400 font-medium"
                    }
                  >
                    {record.statusDisplay || formatLateOrEarly(record.hoursLateOrEarly, record.status)}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span
                    className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${getStatusColor(
                      record.status
                    )}`}
                  >
                    {record.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {attendanceData?.attendance.length === 0 && (
          <div className="text-center py-12 text-gray-500">
            No attendance records found for this date.
          </div>
        )}
      </div>
    </div>
  );
}
