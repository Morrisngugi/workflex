"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { Holiday } from "@/lib/types";

export default function EmployeeHolidaysPage() {
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const data = await apiClient.getUpcomingHolidays();
        setHolidays(Array.isArray(data) ? data : []);
      } catch (e: any) {
        console.error(e);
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

  // Group holidays by Month/Year for a tidy display
  const groupedByMonth = holidays.reduce((acc: Record<string, Holiday[]>, h: Holiday) => {
    // Use EAT timezone to avoid date shifting
    const label = new Date(h.date + 'T00:00:00').toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "Africa/Nairobi" });
    if (!acc[label]) acc[label] = [];
    acc[label].push(h);
    return acc;
  }, {});
  const monthKeys = Object.keys(groupedByMonth);

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-2xl font-bold text-gray-900">Upcoming Holidays</h2>
        <div className="text-sm text-gray-600">View-only</div>
      </div>

      {holidays.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-300 p-8 text-center bg-gray-50">
          <div className="text-3xl mb-2">🎉</div>
          <p className="text-gray-700 font-medium">No upcoming holidays found.</p>
          <p className="text-gray-500 text-sm mt-1">Check back later or contact HR.</p>
        </div>
      ) : (
        <div className="space-y-8">
          {monthKeys.map((month) => (
            <div key={month}>
              <h3 className="text-lg font-semibold text-gray-900 mb-3 flex items-center gap-2">
                <span className="text-xl">📅</span>
                <span>{month}</span>
              </h3>
              <ul className="space-y-2">
                {groupedByMonth[month].map((h) => (
                  <li
                    key={h.id}
                    className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 hover:bg-gray-100 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-xl">🎉</span>
                      <div>
                        <div className="font-medium text-gray-900">{h.name}</div>
                        <div className="flex items-center gap-2 mt-1">
                          {h.isRecurring && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-800 border border-purple-200">
                              Recurring
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="text-sm font-medium text-gray-800 bg-white border border-gray-200 rounded-md px-3 py-1">
                      {new Date(h.date + 'T00:00:00').toLocaleDateString("en-US", { weekday: "short", year: "numeric", month: "short", day: "numeric", timeZone: "Africa/Nairobi" })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
