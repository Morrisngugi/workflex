"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { apiClient } from "@/lib/api";
import { formatAttendanceDate, formatAttendanceTime, formatDuration, parseAttendanceTime } from "@/lib/timeUtils";
import { formatAttendanceDeviation } from "@/lib/attendanceReportUtils";

const NAIROBI_TIMEZONE = "Africa/Nairobi";

interface AttendanceData {
  employeeId: number;
  employeeName: string;
  employeeEmail: string;
  firstCheckIn: string | null;
  lastCheckOut: string | null;
  currentCheckIn?: string | null;
  isCurrentlyCheckedIn?: boolean;
  totalHours: string;
  totalMinutes: number;
  hoursLateOrEarly: number | null;
  hoursWorked: number | null;
  statusDisplay: string | null;
  status: string;
  dailyEarning: number | null;
  shift?: string | null;
  shiftCategory?: string | null;
  shiftName?: string | null;
  lateMinutes?: number | null;
  earlyDepartureMinutes?: number | null;
}

interface AttendanceRow extends AttendanceData {
  date: string;
}

interface AttendanceDurationIssue {
  employeeId: number;
  attendanceId: number;
  reason: "INVALID_TIMESTAMP" | "INVALID_INTERVAL";
  date: string;
}

interface EmployeeOption {
  id: number;
  name: string;
  email: string;
}

export default function AttendancePage() {
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRow[]>([]);
  const [durationIssues, setDurationIssues] = useState<AttendanceDurationIssue[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [startDate, setStartDate] = useState<string>(new Date().toLocaleDateString("en-CA", { timeZone: NAIROBI_TIMEZONE }));
  const [endDate, setEndDate] = useState<string>(new Date().toLocaleDateString("en-CA", { timeZone: NAIROBI_TIMEZONE }));
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("all");
  const [employeeSearch, setEmployeeSearch] = useState<string>("");
  const [showEmployeeOptions, setShowEmployeeOptions] = useState<boolean>(false);
  const employeeInputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [dateRangeError, setDateRangeError] = useState<string | null>(null);

  useEffect(() => {
    void loadEmployees();
  }, []);

  useEffect(() => {
    void loadAttendance();
  }, [startDate, endDate, selectedEmployeeId]);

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
      setDurationIssues([]);
      setLoading(false);
      return;
    }

    setDateRangeError(null);
    setLoading(true);
    setDurationIssues([]);

    try {
      const dates: string[] = [];
      const current = new Date(start);
      while (current <= end) {
        dates.push(current.toLocaleDateString("en-CA", { timeZone: NAIROBI_TIMEZONE }));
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

      const issues = responses.flatMap((response: any, index: number) =>
        (response?.durationIssues || []).map((issue: Omit<AttendanceDurationIssue, "date">) => ({
          ...issue,
          date: response.date || dates[index],
        }))
      );
      setDurationIssues(issues);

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
      setDurationIssues([]);
    } finally {
      setLoading(false);
    }
  };

  const formatTime = (timestamp: string | null, baseDate?: string) => {
    return formatAttendanceTime(timestamp, baseDate);
  };

  const formatCheckoutTime = (record: AttendanceRow) => {
    const time = formatTime(record.lastCheckOut, record.date);
    const checkoutDate = formatAttendanceDate(record.lastCheckOut);
    return checkoutDate !== "-" && checkoutDate !== record.date
      ? `${time} (${checkoutDate})`
      : time;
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

  const getClockInStatusColor = (display: string | null | undefined, status: string) => {
    const normalized = (display || status || "").toLowerCase();
    if (normalized.includes("late")) {
      return "bg-red-100 text-red-800";
    }
    if (normalized.includes("early") || normalized === "on time") {
      return "bg-emerald-100 text-emerald-800";
    }
    return getStatusColor(status);
  };

  const parseTimestampToMs = (ts: string | null, day?: string) => {
    return parseAttendanceTime(ts, day);
  };

  const presentCount = attendanceRows.filter((record) => record.status.toLowerCase() !== "absent").length;
  const absentCount = attendanceRows.filter((record) => record.status.toLowerCase() === "absent").length;
  const visibleDurationIssues = durationIssues.filter((issue) =>
    selectedEmployeeId === "all" || String(issue.employeeId) === selectedEmployeeId
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-lg text-gray-600">Loading attendance...</div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-screen-xl px-4 sm:px-6 lg:px-8">
      <div className="mb-8 mt-8 space-y-4">
        <div className="rounded-[2rem] border border-gray-200 bg-white p-5 shadow-sm shadow-slate-200/40">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-gray-900 sm:text-4xl">
                Attendance
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600 sm:text-base">
                Track attendance records across a date range, employees, and live clock-out status.
              </p>
            </div>
            <div className="inline-flex items-center gap-4 rounded-[1.75rem] bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700 shadow-inner shadow-slate-100">
              <span className="rounded-full bg-gradient-to-r from-slate-900 to-slate-700 px-3 py-1 text-white">{attendanceRows.length}</span>
              <span>Records</span>
            </div>
          </div>
        </div>

        <div className="rounded-[2rem] border border-gray-200 bg-white p-5 shadow-sm shadow-slate-200/40">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="relative min-w-0">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.18em] text-gray-500">Employee</label>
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
                placeholder="Search employees..."
                className="w-full rounded-3xl border border-gray-300 bg-slate-50 px-4 py-3 text-sm text-gray-900 outline-none transition focus:border-transparent focus:ring-2 focus:ring-[#e6b42b]"
              />
              {showEmployeeOptions && filteredEmployeeList.length > 0 && (
                <div className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-3xl border border-gray-200 bg-white shadow-xl">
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
                        className="cursor-pointer px-4 py-3 text-sm text-gray-700 hover:bg-slate-100"
                      >
                        <div className="font-medium">{employee.name}</div>
                        <div className="text-xs text-gray-500">{employee.email}</div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.18em] text-gray-500">Start date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-3xl border border-gray-300 bg-slate-50 px-4 py-3 text-sm text-gray-900 outline-none transition focus:border-transparent focus:ring-2 focus:ring-[#e6b42b]"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.18em] text-gray-500">End date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-3xl border border-gray-300 bg-slate-50 px-4 py-3 text-sm text-gray-900 outline-none transition focus:border-transparent focus:ring-2 focus:ring-[#e6b42b]"
              />
            </div>
            <div className="flex items-end min-w-0">
              <button
                type="button"
                onClick={() => {
                  setEmployeeSearch("");
                  setSelectedEmployeeId("all");
                }}
                className="w-full rounded-3xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-700"
              >
                Clear filters
              </button>
            </div>
          </div>
        </div>
      </div>

      {dateRangeError && (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {dateRangeError}
        </div>
      )}

      {visibleDurationIssues.length > 0 && (
        <div role="alert" className="mb-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">Some attendance records have invalid timestamps or intervals and were excluded from worked-time totals.</p>
          <ul className="mt-2 list-inside list-disc">
            {visibleDurationIssues.map((issue) => (
              <li key={`${issue.date}-${issue.attendanceId}`}>
                {issue.date}: Employee #{issue.employeeId}, attendance record #{issue.attendanceId} — {issue.reason === "INVALID_INTERVAL" ? "checkout is earlier than check-in" : "invalid timestamp"}.
              </li>
            ))}
          </ul>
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
                    {record.isCurrentlyCheckedIn
                      ? `Active since ${formatTime(record.currentCheckIn ?? null)}`
                      : formatCheckoutTime(record)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    <div>{record.shift ? record.shift : "-"}</div>
                    {record.shiftCategory && <div className="text-xs text-gray-500">{record.shiftCategory}{record.shiftName ? ` · ${record.shiftName}` : ""}</div>}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {formatDuration(record.totalMinutes)}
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
                      {record.statusDisplay || formatAttendanceDeviation(record.hoursLateOrEarly, record.status)}
                      {record.earlyDepartureMinutes ? <div className="mt-1 text-xs text-gray-600">{record.earlyDepartureMinutes}m early departure</div> : null}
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
        <div className="md:hidden space-y-4 px-1 pb-3">
          {attendanceRows.map((record) => (
            <div key={`${record.date}-${record.employeeId}-mobile`} className="overflow-hidden rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/50">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="text-base font-semibold text-slate-900">{record.employeeName}</div>
                  <div className="mt-1 text-sm text-slate-500">{record.employeeEmail}</div>
                  <div className="mt-2 inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.15em] text-slate-600">{record.date}</div>
                </div>
                <div className="flex items-start gap-2 text-right text-sm text-slate-600 sm:flex-col sm:items-end">
                  <div className="font-medium text-slate-900">
                    {formatTime(record.firstCheckIn)} - {record.isCurrentlyCheckedIn
                      ? `Active since ${formatTime(record.currentCheckIn ?? null)}`
                      : formatCheckoutTime(record)}
                  </div>
                  <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] ${getClockInStatusColor(record.statusDisplay, record.status)}`}>
                    {record.statusDisplay || record.status}
                  </span>
                </div>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-3xl bg-slate-50 p-3 text-sm text-slate-700">
                  <div className="text-[11px] uppercase tracking-[0.18em] text-slate-500">Shift</div>
                  <div className="mt-1 font-medium text-slate-900">{record.shift ?? '-'}</div>
                  {record.shiftCategory && <div className="mt-1 text-xs text-slate-500">{record.shiftCategory}{record.shiftName ? ` · ${record.shiftName}` : ""}</div>}
                </div>
                <div className="rounded-3xl bg-slate-50 p-3 text-sm text-slate-700">
                  <div className="text-[11px] uppercase tracking-[0.18em] text-slate-500">Worked</div>
                  <div className="mt-1 font-medium text-slate-900">{formatDuration(record.totalMinutes)}</div>
                </div>
                <div className="rounded-3xl bg-slate-50 p-3 text-sm text-slate-700 sm:col-span-2">
                  <div className="text-[11px] uppercase tracking-[0.18em] text-slate-500">Late / Early</div>
                  <div className="mt-1 font-medium text-slate-900">{record.statusDisplay || formatAttendanceDeviation(record.hoursLateOrEarly, record.status)}</div>
                  {record.earlyDepartureMinutes ? <div className="mt-1 text-xs text-slate-600">{record.earlyDepartureMinutes}m early departure</div> : null}
                </div>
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
