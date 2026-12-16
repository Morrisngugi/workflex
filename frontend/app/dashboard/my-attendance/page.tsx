"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiClient } from "@/lib/api";

type AttendanceAvailability = Awaited<ReturnType<typeof apiClient.getEmployeeCheckInAvailability>>;
type ShiftOption = AttendanceAvailability["availableShifts"][number];

function getShiftKey(shift: ShiftOption): string {
  return shift.id !== undefined ? `id:${shift.id}` : `${shift.start || ""}-${shift.end || ""}`;
}

function getShiftLabel(shift: ShiftOption): string {
  if (shift.name) return shift.name;
  if (shift.isFlexible) return "Flexible shift";
  return `${shift.start || "—"} - ${shift.end || "—"}`;
}

function getLocation(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Location services are not available in this browser."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      () => reject(new Error("Location is required to clock in or out. Allow location access and try again.")),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

export default function MyAttendancePage() {
  const [availability, setAvailability] = useState<AttendanceAvailability | null>(null);
  const [selectedShiftKey, setSelectedShiftKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadAvailability = useCallback(async () => {
    setError("");
    try {
      const current = await apiClient.getEmployeeCheckInAvailability();
      setAvailability(current);
      setSelectedShiftKey((previous) => {
        if (previous && current.availableShifts.some((shift) => getShiftKey(shift) === previous)) {
          return previous;
        }
        const firstOpen = current.openShifts[0];
        const firstAvailable = current.availableShifts[0];
        return firstOpen ? getShiftKey(firstOpen) : firstAvailable ? getShiftKey(firstAvailable) : "";
      });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load attendance status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAvailability();
  }, [loadAvailability]);

  const selectedShift = useMemo(
    () => availability?.availableShifts.find((shift) => getShiftKey(shift) === selectedShiftKey),
    [availability, selectedShiftKey]
  );
  const isCheckedIn = Boolean(availability?.hasActiveSession);

  const handleAttendance = async (action: "in" | "out") => {
    setWorking(true);
    setError("");
    setMessage("");
    try {
      const location = await getLocation();
      if (action === "in") {
        if (availability?.requiresShiftSelection && !selectedShift) {
          throw new Error("Select an available shift before clocking in.");
        }
        const result = await apiClient.employeeCheckIn({
          ...location,
          ...(selectedShift?.id !== undefined ? { shiftId: selectedShift.id } : {}),
          ...(selectedShift?.id === undefined && selectedShift?.start ? { shiftStart: selectedShift.start } : {}),
          ...(selectedShift?.id === undefined && selectedShift?.end ? { shiftEnd: selectedShift.end } : {}),
        });
        setMessage(result.message || "Clock-in recorded.");
      } else {
        const result = await apiClient.employeeCheckOut(location);
        setMessage(result.message || "Clock-out recorded.");
      }
      await loadAvailability();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to update attendance.");
    } finally {
      setWorking(false);
    }
  };

  const openShiftKeys = new Set((availability?.openShifts || []).map(getShiftKey));

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 md:p-8">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">My Attendance</h1>
        <p className="mt-1 text-gray-600">Clock in or out using your assigned shift and company attendance rules.</p>
      </header>

      <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        {loading ? (
          <p className="text-gray-600">Loading your attendance status…</p>
        ) : availability ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm text-gray-500">Current status</p>
                <p className="text-lg font-semibold text-gray-900">
                  {isCheckedIn ? "Currently clocked in" : "Not clocked in"}
                </p>
                {isCheckedIn && availability.activeSession?.timestampIn && (
                  <p className="mt-1 text-sm text-gray-600">
                    Since {new Date(availability.activeSession.timestampIn).toLocaleString()}
                    {availability.activeSession.workShiftName ? ` · ${availability.activeSession.workShiftName}` : ""}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void loadAvailability()}
                className="rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Refresh
              </button>
            </div>

            {!isCheckedIn && availability.availableShifts.length > 0 && (
              <label className="block space-y-2">
                <span className="text-sm font-medium text-gray-700">
                  {availability.requiresShiftSelection ? "Select an available shift" : "Shift"}
                </span>
                <select
                  value={selectedShiftKey}
                  onChange={(event) => setSelectedShiftKey(event.target.value)}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900"
                >
                  {availability.availableShifts.map((shift) => {
                    const key = getShiftKey(shift);
                    return (
                      <option key={key} value={key} disabled={!openShiftKeys.has(key)}>
                        {getShiftLabel(shift)}{openShiftKeys.has(key) ? "" : " (not open)"}
                      </option>
                    );
                  })}
                </select>
                {availability.assignedCategory?.name && (
                  <span className="block text-sm text-gray-500">Assigned category: {availability.assignedCategory.name}</span>
                )}
              </label>
            )}

            {!availability.allowed && !isCheckedIn && (
              <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">{availability.reason}</p>
            )}

            <button
              type="button"
              disabled={working || loading || (isCheckedIn ? false : !availability.allowed)}
              onClick={() => void handleAttendance(isCheckedIn ? "out" : "in")}
              className="rounded-md bg-[#9d6a0d] px-5 py-3 font-semibold text-white hover:bg-[#80560b] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {working ? "Updating…" : isCheckedIn ? "Clock Out" : "Clock In"}
            </button>
          </div>
        ) : (
          <p className="text-gray-600">Attendance status is unavailable.</p>
        )}

        {error && <p role="alert" className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="mt-4 rounded-md bg-green-50 p-3 text-sm text-green-700">{message}</p>}
      </section>
    </div>
  );
}
