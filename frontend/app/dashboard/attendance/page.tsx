"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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

interface AttendanceRow extends AttendanceData {
  date: string;
}

interface EmployeeOption {
  id: number;
  name: string;
  email: string;
}

export default function AttendancePage() {
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [startDate, setStartDate] = useState<string>(new Date().toISOString().split("T")[0]);
  const [endDate, setEndDate] = useState<string>(new Date().toISOString().split("T")[0]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("all");
  const [employeeSearch, setEmployeeSearch] = useState<string>("");
  const [showEmployeeOptions, setShowEmployeeOptions] = useState<boolean>(false);
  const employeeInputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [dateRangeError, setDateRangeError] = useState<string | null>(null);
  const [now, setNow] = useState<number>(Date.now());

  useEffect(() => {
    void loadEmployees();
  }, []);

  useEffect(() => {
    void loadAttendance();
  }, [startDate, endDate, selectedEmployeeId]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const loadEmployees = async () => {
    try {
      const data = await apiClient.getEmployees();
      const employeeList = Array.isArray(data)
        ? data.map((employee: any) => ({
            id: employee.id,
            name: employee.name,
            email: employee.email,
          }))
        : [];
      setEmployees(employeeList);
    } catch (error) {
      console.error("Failed to load employees", error);
    }
  };

  const filteredEmployeeList = useMemo(() => {
    const search = employeeSearch.trim().toLowerCase();
    if (!search) {
      return employees;
    }
    return employees.filter((employee) =>
      employee.name.toLowerCase().includes(search) || employee.email.toLowerCase().includes(search)
    );
  }, [employeeSearch, employees]);

  const loadAttendance = async () => {
    if (!startDate || !endDate) return;

    const start = new Date(startDate);
    const end = new Date(endDate);

    if (end < start) {
      setDateRangeError("End date cannot be earlier than start date.");
      setAttendanceRows([]);
      setLoading(false);
      return;
    }

    setDateRangeError(null);
    setLoading(true);

    try {
      const dates: string[] = [];
      const current = new Date(start);
      while (current <= end) {
        dates.push(current.toISOString().split("T")[0]);
        current.setDate(current.getDate() + 1);
      }

      const responses = await Promise.all(
        dates.map(async (date) => {
          try {
            return await apiClient.getAttendanceRecords(date);
          } catch {
            return null;
          }
        })
      );

      const rows = responses.flatMap((response: any, index: number) => {
        if (!response?.attendance) return [];
        const day = dates[index];
        return response.attendance.map((record: AttendanceData) => ({
          ...record,
          date: response.date || day,
        }));
      });

      const filteredRows =
        selectedEmployeeId === "all"
          ? rows
          : rows.filter((record) => String(record.employeeId) === selectedEmployeeId);

      setAttendanceRows(filteredRows);
    } catch (error) {
      console.error("Failed to load attendance", error);
      setAttendanceRows([]);
    } finally {
      setLoading(false);
    }
  };

  const formatTime = (timestamp: string | null) => {
    if (!timestamp) return "-";

    try {
      const timePart = timestamp.split("T")[1].split("Z")[0];
      const [hours, minutes] = timePart.split(":");
      const hour = parseInt(hours);
      const period = hour >= 12 ? "PM" : "AM";
      const displayHour = hour > 12 ? hour - 12 : hour === 0 ? 12 : hour;
      return `${String(displayHour).padStart(2, "0")}:${minutes} ${period}`;
    } catch (e) {
      return "-";
    }
  };

  const formatLateOrEarly = (hours: number | null, status: string) => {
    if (status.toLowerCase() === "absent") return "Absent";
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

  // Parse different timestamp formats into epoch ms.
  const parseTimestampToMs = (ts: string | null, day?: string) => {
    if (!ts) return NaN;
    try {
      // If the timestamp is a full ISO datetime with explicit timezone, parse normally.
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/.test(ts)) {
        return new Date(ts).getTime();
      }

      const parseLocalDate = (date: string, time: string) => {
        const [year, month, dayNum] = date.split("-").map(Number);
        const [hour, minute, second = "0"] = time.split(":");
        return new Date(year, month - 1, dayNum, Number(hour), Number(minute), Number(second)).getTime();
      };

      // If contains AM/PM (e.g., "11:24 AM"), convert to 24h and combine with date if provided.
      const ampmMatch = ts.match(/^(\d{1,2}:\d{2})(?:[:\d\s]*)\s*(AM|PM)$/i);
      if (ampmMatch && day) {
        let [_, timePart, ampm] = ampmMatch;
        let [hh, mm] = timePart.split(":");
        let hour = parseInt(hh, 10);
        if (/^pm$/i.test(ampm) && hour !== 12) hour += 12;
        if (/^am$/i.test(ampm) && hour === 12) hour = 0;
        return parseLocalDate(day, `${String(hour).padStart(2, "0")}:${mm}:00`);
      }

      // If it's time-only like "11:24:00" or "11:24", combine with day.
      if (day && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(ts)) {
        const timeOnly = ts.length === 5 ? `${ts}:00` : ts;
        return parseLocalDate(day, timeOnly);
      }

      // Fallback: Date constructor for other supported formats.
      return new Date(ts).getTime();
    } catch {
      return NaN;
    }
  };

  const presentCount = attendanceRows.filter((record) => record.status.toLowerCase() !== "absent").length;
  const absentCount = attendanceRows.filter((record) => record.status.toLowerCase() === "absent").length;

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
          <p className="text-gray-600 mt-2">Track attendance records across a date range</p>
        </div>
        <div className="flex justify-end">
        </div>
      </div>

      <div className="mb-6 rounded-3xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="min-w-0 max-w-[170px]">
            <label className="mb-1 block text-xs font-medium text-gray-700">Employee</label>
            <input
              ref={employeeInputRef}
              type="text"
              value={employeeSearch}
              onChange={(e) => {
                const value = e.target.value;
                setEmployeeSearch(value);
                setShowEmployeeOptions(true);
                const match = employees.find(
                  (employee) =>
                    employee.name.toLowerCase() === value.toLowerCase().trim() ||
                    employee.email.toLowerCase() === value.toLowerCase().trim()
                );
                setSelectedEmployeeId(match ? String(match.id) : "all");
              }}
              onFocus={() => setShowEmployeeOptions(true)}
              onBlur={() => setTimeout(() => setShowEmployeeOptions(false), 100)}
              placeholder="Type to search employees..."
              className="w-full max-w-[170px] rounded-lg border border-gray-300 px-2 py-2 text-sm focus:border-transparent focus:ring-2 focus:ring-[#e6b42b]"
            />
            {showEmployeeOptions && filteredEmployeeList.length > 0 && (
              <div className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-xl">
                <ul>
                  {filteredEmployeeList.map((employee) => (
                    <li
                      key={employee.id}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        setEmployeeSearch(employee.name);
                        setSelectedEmployeeId(String(employee.id));
                        setShowEmployeeOptions(false);
                      }}
                      className="cursor-pointer px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
                    >
                      <div className="font-medium">{employee.name}</div>
                      <div className="text-xs text-gray-500">{employee.email}</div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <div className="min-w-0 max-w-[140px]">
            <label className="mb-1 block text-sm font-medium text-gray-700">Start date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-2 py-2 text-sm focus:border-transparent focus:ring-2 focus:ring-[#e6b42b]"
            />
          </div>
          <div className="min-w-0 max-w-[140px]">
            <label className="mb-1 block text-sm font-medium text-gray-700">End date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-2 py-2 text-sm focus:border-transparent focus:ring-2 focus:ring-[#e6b42b]"
            />
          </div>
          <div className="flex items-end justify-start min-w-0 max-w-[100px]">
            <button
              type="button"
              onClick={() => {
                setEmployeeSearch("");
                setSelectedEmployeeId("all");
              }}
              className="w-full rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
            >
              Clear
            </button>
          </div>
        </div>
      </div>

      {dateRangeError && (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {dateRangeError}
        </div>
      )}

      <div className="mb-8 grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-blue-50 rounded-lg shadow p-6 border border-blue-200">
          <div className="text-sm text-blue-700 mb-1">Total Records</div>
          <div className="text-3xl font-bold text-blue-900">{attendanceRows.length}</div>
        </div>
        <div className="bg-green-50 rounded-lg shadow p-6 border border-green-200">
          <div className="text-sm text-green-700 mb-1">Present</div>
          <div className="text-3xl font-bold text-green-900">{presentCount}</div>
        </div>
        <div className="bg-red-50 rounded-lg shadow p-6 border border-red-200">
          <div className="text-sm text-red-700 mb-1">Absent</div>
          <div className="text-3xl font-bold text-red-900">{absentCount}</div>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow overflow-hidden border border-gray-200">
        {/* Desktop table (md+) */}
        <div className="hidden md:block overflow-x-auto scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gradient-to-r from-gray-900 to-gray-800">
              <tr>
                <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                  Date
                </th>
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
                  Late/Early
                </th>
                <th className="px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 text-sm">
              {attendanceRows.map((record, index) => (
                <tr key={`${record.date}-${record.employeeId}`} className={`${index % 2 === 0 ? "bg-white" : "bg-gray-50"} hover:bg-blue-50/50 transition duration-200`}>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                    {record.date}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap align-top">
                    <div className="text-sm font-medium text-gray-900">{record.employeeName}</div>
                    <div className="text-sm text-gray-500">{record.employeeEmail}</div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {formatTime(record.firstCheckIn)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {formatTime(record.lastCheckOut)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {record.shift ? record.shift : "-"}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {(() => {
                      if (!record.firstCheckIn) return "-";
                      try {
                        const start = parseTimestampToMs(record.firstCheckIn, record.date);
                        const end = record.lastCheckOut
                          ? parseTimestampToMs(record.lastCheckOut, record.date)
                          : now;
                        if (isNaN(start) || isNaN(end) || end < start) return "-";
                        const mins = Math.round((end - start) / 60000);
                        const hrs = Math.floor(mins / 60);
                        const rem = mins % 60;
                        if (hrs > 0) return `${hrs}hr ${rem}min`;
                        return `${rem}min`;
                      } catch {
                        return "-";
                      }
                    })()}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm">
                    <span
                      className={
                        record.status.toLowerCase() === "absent"
                          ? "text-gray-400 font-medium"
                          : record.statusDisplay === "On time"
                          ? "text-green-600 font-medium"
                          : record.statusDisplay?.includes("early")
                          ? "text-green-600 font-medium"
                          : record.statusDisplay?.includes("h") && record.statusDisplay?.includes("late")
                          ? "text-red-600 font-semibold"
                          : record.statusDisplay?.includes("late")
                          ? "text-orange-600 font-semibold"
                          : "text-gray-400 font-medium"
                      }
                    >
                      {record.statusDisplay || formatLateOrEarly(record.hoursLateOrEarly, record.status)}
                    </span>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <span
                      className={`px-2 py-1 inline-flex text-[10px] leading-4 font-semibold rounded-full ${getStatusColor(record.status)}`}
                    >
                      {record.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile list (sm and below) */}
        <div className="md:hidden p-3 space-y-3">
          {attendanceRows.map((record) => (
            <div key={`${record.date}-${record.employeeId}-mobile`} className="border rounded-lg p-3 bg-white shadow-sm">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-sm font-semibold text-gray-900">{record.employeeName}</div>
                  <div className="text-xs text-gray-500">{record.employeeEmail}</div>
                  <div className="text-xs text-gray-600 mt-1">{record.date}</div>
                </div>
                <div className="text-right text-xs text-gray-500">
                  <div>{formatTime(record.firstCheckIn)} - {formatTime(record.lastCheckOut)}</div>
                  <div className="mt-1">
                    <span className={`inline-flex px-2 py-1 text-[10px] leading-4 font-semibold rounded-full ${getStatusColor(record.status)}`}>
                      {record.status}
                    </span>
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-3 text-xs text-gray-700">
                <div className="flex items-center gap-2"><span className="font-medium">Shift:</span> <span>{record.shift ?? '-'}</span></div>
                <div className="flex items-center gap-2"><span className="font-medium">Worked:</span> <span>{(() => { if(!record.firstCheckIn) return '-'; try{ const start=parseTimestampToMs(record.firstCheckIn, record.date); const end=record.lastCheckOut?parseTimestampToMs(record.lastCheckOut, record.date):now; if(isNaN(start)||isNaN(end)||end<start) return '-'; const mins=Math.round((end-start)/60000); const hrs=Math.floor(mins/60); const rem=mins%60; return hrs>0?`${hrs}hr ${rem}min`:`${rem}min`; }catch{return '-';}})()}</span></div>
                <div className="flex items-center gap-2"><span className="font-medium">Late/Early:</span> <span>{record.statusDisplay || formatLateOrEarly(record.hoursLateOrEarly, record.status)}</span></div>
              </div>
            </div>
          ))}
        </div>

        {attendanceRows.length === 0 && (
          <div className="text-center py-12 text-gray-500">
            No attendance records found for the selected filters.
          </div>
        )}
      </div>
    </div>
  );
}
