"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { formatAttendanceTime, formatDuration } from "@/lib/timeUtils";

type AvailableShift = {
  id?: number;
  name?: string;
  start: string | null;
  end: string | null;
  isFlexible?: boolean;
  gracePeriodMinutes?: number;
};

type AttendanceDurationIssue = {
  attendanceId: number;
  reason: "INVALID_TIMESTAMP" | "INVALID_INTERVAL";
};

export default function EmployeeAttendancePage() {
  const [weekly, setWeekly] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [durationIssues, setDurationIssues] = useState<AttendanceDurationIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [isChecking, setIsChecking] = useState(false);
  
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isCheckedIn, setIsCheckedIn] = useState(false);
  const [locationStatus, setLocationStatus] = useState<'idle' | 'prompt' | 'denied'>('idle');
  const [availableShifts, setAvailableShifts] = useState<AvailableShift[]>([]);
  const [assignedCategory, setAssignedCategory] = useState<string | null>(null);
  const [requiresShiftSelection, setRequiresShiftSelection] = useState(false);
  const [selectedShift, setSelectedShift] = useState<AvailableShift | null>(null);
  const [shiftSelectionError, setShiftSelectionError] = useState<string | null>(null);

  const refresh = async () => {
    const [w, h, availability] = await Promise.all([
      apiClient.getEmployeeWeeklyAttendance(),
      apiClient.getEmployeeAttendanceHistory(30),
      apiClient.getEmployeeCheckInAvailability(),
    ]);
    const records = h.attendanceRecords || [];
    setWeekly(w);
    setHistory(records);
    setDurationIssues(h.durationIssues || []);
    setIsCheckedIn(records.some((item: any) => item.isCurrentlyCheckedIn));

    const shifts = availability.availableShifts?.length
      ? availability.availableShifts
      : availability.openShifts || [];
    setAvailableShifts(shifts);
    setAssignedCategory(availability.assignedCategory?.name || null);
    setRequiresShiftSelection(Boolean(availability.requiresShiftSelection));

    if (shifts.length === 1) {
      setSelectedShift(shifts[0]);
    } else if (!shifts.some((shift: AvailableShift) =>
      shift.id ? shift.id === selectedShift?.id : shift.start === selectedShift?.start && shift.end === selectedShift?.end
    )) {
      setSelectedShift(null);
    }
  };

  const formatCheckTime = (timestamp: string | null, baseDate?: string) => {
    return formatAttendanceTime(timestamp, baseDate);
  };

  const getWorkedMinutes = (record: any): number => {
    if (Number.isFinite(record.totalWorkedMinutes)) return record.totalWorkedMinutes;
    return (Number(record.totalHours) || 0) * 60 + (Number(record.totalMinutes) || 0);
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

  useEffect(() => {
    if (!statusMessage) {
      return;
    }

    const timer = setTimeout(() => setStatusMessage(null), 3000);
    return () => clearTimeout(timer);
  }, [statusMessage]);

  const requestLocation = async (): Promise<{ latitude: number; longitude: number }> => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      throw new Error("Location access is not supported in this browser.");
    }

    if (typeof navigator.permissions?.query === "function") {
      try {
        const permission = await navigator.permissions.query({ name: "geolocation" as PermissionName });
        if (permission.state === "denied") {
          setLocationStatus("denied");
          const settingsUrl = /iPhone|iPad|iPod/i.test(navigator.userAgent) || /Android/i.test(navigator.userAgent)
            ? "app-settings:"
            : "https://support.google.com/chrome/answer/142065";
          window.location.assign(settingsUrl);
          throw new Error("Location access is disabled. Please enable location services and try again.");
        }
      } catch {
        // Ignore permission API failures and continue to geolocation prompt.
      }
    }

    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocationStatus("idle");
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          });
        },
        (error) => {
          if (error.code === error.PERMISSION_DENIED) {
            setLocationStatus("denied");
            const settingsUrl = /iPhone|iPad|iPod/i.test(navigator.userAgent) || /Android/i.test(navigator.userAgent)
              ? "app-settings:"
              : "https://support.google.com/chrome/answer/142065";
            window.location.assign(settingsUrl);
            reject(new Error("Location access is disabled. Please enable location services and try again."));
            return;
          }

          reject(new Error("We could not access your location right now. Please try again."));
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    });
  };

  const handleClockAction = async () => {
    setIsChecking(true);
    setStatusMessage(null);
    setShiftSelectionError(null);
    setLocationStatus("prompt");

    try {
      const location = await requestLocation();

      if (!isCheckedIn && (requiresShiftSelection || availableShifts.length > 1) && !selectedShift) {
        setShiftSelectionError("Please select a shift before clocking in.");
        setStatusMessage(null);
        return;
      }

      if (isCheckedIn) {
        const response = await apiClient.employeeCheckOut(location);
        setStatusMessage(response.message || "You have been clocked out successfully.");
      } else {
        const payload: { latitude: number; longitude: number; shiftId?: number; shiftStart?: string; shiftEnd?: string } = {
          latitude: location.latitude,
          longitude: location.longitude,
        };

        if (selectedShift) {
          if (selectedShift.id) {
            payload.shiftId = selectedShift.id;
          } else if (selectedShift.start && selectedShift.end) {
            payload.shiftStart = selectedShift.start;
            payload.shiftEnd = selectedShift.end;
          }
        }

        const response = await apiClient.employeeCheckIn(payload);
        setStatusMessage(response.message || "You have been clocked in successfully.");
      }
      await refresh();
    } catch (e: any) {
      setStatusMessage(e?.message || "Unable to complete the attendance action right now.");
    } finally {
      setIsChecking(false);
      setLocationStatus("idle");
    }
  };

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

        <div className="mt-6 rounded-xl border border-blue-100 bg-blue-50 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-semibold text-blue-900">Web clock-in/out</p>
                  <p className="text-sm text-blue-700">
                    {isCheckedIn ? "You are currently clocked in." : "You are not clocked in right now."}
                  </p>
                </div>
                {!isCheckedIn && (requiresShiftSelection || availableShifts.length > 1) && (
                  <div className="space-y-2">
                    {assignedCategory && <p className="text-sm text-gray-600">Shift category: <span className="font-semibold">{assignedCategory}</span></p>}
                    <label htmlFor="shift-select" className="block text-sm font-medium text-gray-700">
                      Select shift
                    </label>
                    <select
                      id="shift-select"
                      value={selectedShift ? (selectedShift.id ? `id:${selectedShift.id}` : `legacy:${selectedShift.start}|${selectedShift.end}`) : ""}
                      onChange={(e) => {
                        const selected = availableShifts.find((shift) =>
                          shift.id
                            ? e.target.value === `id:${shift.id}`
                            : e.target.value === `legacy:${shift.start}|${shift.end}`
                        );
                        setSelectedShift(selected || null);
                        setShiftSelectionError(null);
                      }}
                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 focus:border-transparent focus:ring-2 focus:ring-[#e6b42b]"
                    >
                      <option value="">Choose a shift</option>
                      {availableShifts.map((shift) => (
                        <option
                          key={shift.id || `${shift.start}-${shift.end}`}
                          value={shift.id ? `id:${shift.id}` : `legacy:${shift.start}|${shift.end}`}
                        >
                          {shift.name
                            ? `${shift.name}${shift.isFlexible ? " (Flexible)" : ` (${shift.start} - ${shift.end})`}`
                            : `${shift.start} - ${shift.end}`}
                        </option>
                      ))}
                    </select>
                    {shiftSelectionError && (
                      <p className="text-sm text-red-600">{shiftSelectionError}</p>
                    )}
                  </div>
                )}
              </div>
              <button
                onClick={handleClockAction}
                disabled={isChecking}
                className="rounded-lg bg-[#9d6a0d] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#e6b42b] disabled:cursor-not-allowed disabled:opacity-70"
              >
                {isChecking ? "Processing..." : isCheckedIn ? "Clock Out" : "Clock In"}
              </button>
            </div>
            {statusMessage && (
              <div className="mt-3 space-y-2">
                <p className="text-sm text-blue-800">{statusMessage}</p>
                {locationStatus === "denied" && (
                  <p className="text-sm font-medium text-amber-700">
                    Enable location permissions for this browser and try again.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
        <h3 className="text-xl font-semibold text-gray-900 mb-4">Recent History</h3>
        {durationIssues.length > 0 && (
          <div role="alert" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Some attendance records have invalid timestamps or intervals and were excluded from worked-time totals.</p>
            <ul className="mt-2 list-inside list-disc">
              {durationIssues.map((issue) => (
                <li key={issue.attendanceId}>
                  Attendance record #{issue.attendanceId}: {issue.reason === "INVALID_INTERVAL" ? "checkout is earlier than check-in" : "invalid timestamp"}.
                </li>
              ))}
            </ul>
            <p className="mt-2">Please contact HR to review these records.</p>
          </div>
        )}
        {history.length === 0 ? (
          <p className="text-gray-600">No attendance records.</p>
        ) : (
          <>
            <div className="space-y-4 md:hidden">
              {history.map((h: any) => (
                <div key={h.id} className="rounded-3xl border border-slate-200 bg-slate-50 p-4 shadow-sm">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{h.date}</p>
                      <p className="text-sm text-slate-600">{h.shift ? h.shift : 'No shift assigned'}</p>
                      {h.shiftCategory && <p className="text-xs text-slate-500">{h.shiftCategory}{h.shiftName ? ` · ${h.shiftName}` : ""}</p>}
                    </div>
                    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] ${
                      h.isCurrentlyCheckedIn ? 'bg-blue-100 text-blue-800' :
                      h.checkOut ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                    }`}>
                      {h.isCurrentlyCheckedIn ? 'Clocked In' : h.checkOut ? 'Completed' : 'Incomplete'}
                    </span>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-3xl bg-white p-3 text-sm text-slate-700 shadow-sm">
                      <div className="text-[11px] uppercase tracking-[0.18em] text-slate-500">Clock In</div>
                      <div className="mt-1 font-medium text-slate-900">{formatCheckTime(h.checkIn, h.date)}</div>
                    </div>
                    <div className="rounded-3xl bg-white p-3 text-sm text-slate-700 shadow-sm">
                      <div className="text-[11px] uppercase tracking-[0.18em] text-slate-500">Clock Out</div>
                      <div className="mt-1 font-medium text-slate-900">
                        {h.isCurrentlyCheckedIn && h.currentCheckIn
                          ? `Active since ${formatCheckTime(h.currentCheckIn, h.date)}`
                          : h.checkOut ? formatCheckTime(h.checkOut, h.date) : '--'}
                      </div>
                    </div>
                    <div className="rounded-3xl bg-white p-3 text-sm text-slate-700 shadow-sm sm:col-span-2">
                      <div className="text-[11px] uppercase tracking-[0.18em] text-slate-500">Worked</div>
                      <div className="mt-1 font-medium text-slate-900">{formatDuration(getWorkedMinutes(h))}</div>
                    </div>
                    <div className="rounded-3xl bg-white p-3 text-sm text-slate-700 sm:col-span-2">
                      <div className="text-[11px] uppercase tracking-[0.18em] text-slate-500">Late / Early</div>
                      <div className="mt-1 font-medium text-slate-900">
                        {h.lateEarlyStatusDisplay || '--'}
                      </div>
                      {h.earlyDepartureMinutes ? <div className="mt-1 text-xs text-gray-600">{h.earlyDepartureMinutes}m early departure</div> : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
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
                      <td className="px-4 py-3 text-sm text-gray-700">{formatCheckTime(h.checkIn, h.date)}</td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {h.isCurrentlyCheckedIn && h.currentCheckIn
                          ? `Active since ${formatCheckTime(h.currentCheckIn, h.date)}`
                          : h.checkOut ? formatCheckTime(h.checkOut, h.date) : "--"}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {h.shift ? h.shift : "--"}
                        {h.shiftCategory && <div className="text-xs text-gray-500">{h.shiftCategory}{h.shiftName ? ` · ${h.shiftName}` : ""}</div>}
                      </td>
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
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {formatDuration(getWorkedMinutes(h))}
                      </td>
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
          </>
        )}
      </div>
    </div>
  );
}
