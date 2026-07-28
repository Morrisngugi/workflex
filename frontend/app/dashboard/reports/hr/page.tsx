"use client";
import React, { useEffect, useState } from "react";
import { PieChart, Pie, Cell, Legend, Tooltip, ResponsiveContainer } from "recharts";

interface HeadcountData { headcount: number }
interface Department { id: number; name: string; description?: string; manager?: string; budget?: number }
interface GenderDiversity { [gender: string]: number }
interface AttendanceSummary { attendanceToday: number }
interface AbsenteeismTrends { [date: string]: number }
interface LeaveBalances { [employeeId: string]: number }
interface Turnover { turnover: number }

export default function HRReportsPage() {
  const [headcount, setHeadcount] = useState<number | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [genderDiversity, setGenderDiversity] = useState<GenderDiversity>({});
  const [attendanceToday, setAttendanceToday] = useState<number | null>(null);
  const [absenteeism, setAbsenteeism] = useState<AbsenteeismTrends>({});
  const [leaveBalances, setLeaveBalances] = useState<LeaveBalances>({});
  const [turnover, setTurnover] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [dateRangeError, setDateRangeError] = useState<string | null>(null);
  const [startDate, setStartDate] = useState<string>(new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" }));
  const [endDate, setEndDate] = useState<string>(new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" }));

  useEffect(() => {
    async function fetchData() {
      if (new Date(endDate) < new Date(startDate)) {
        setDateRangeError("End date cannot be earlier than start date.");
        setLoading(false);
        return;
      }
      setDateRangeError(null);
      setLoading(true);
      const params = new URLSearchParams({ startDate, endDate }).toString();
      const [h, d, g, a, ab, l, t] = await Promise.all([
        fetch(`/api/reports/hr/headcount?${params}`).then(r => r.json()),
        fetch(`/api/reports/hr/department-list?${params}`).then(r => r.json()),
        fetch(`/api/reports/hr/gender-diversity?${params}`).then(r => r.json()),
        fetch(`/api/reports/hr/attendance-summary?${params}`).then(r => r.json()),
        fetch(`/api/reports/hr/absenteeism-trends?${params}`).then(r => r.json()),
        fetch(`/api/reports/hr/leave-balances?${params}`).then(r => r.json()),
        fetch(`/api/reports/hr/turnover?${params}`).then(r => r.json()),
      ]);
      setHeadcount(h.headcount);
      setDepartments(d.departments);
      setGenderDiversity(g.genderDiversity);
      setAttendanceToday(a.attendanceToday);
      setAbsenteeism(ab.absenteeismTrends);
      setLeaveBalances(l.leaveBalances);
      setTurnover(t.turnover);
      setLoading(false);
    }
    fetchData();
  }, [startDate, endDate]);

  if (loading) return <div>Loading HR Reports...</div>;

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-4">HR Reports Dashboard</h1>
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Start date</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-transparent focus:ring-2 focus:ring-[#e6b42b]"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">End date</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-transparent focus:ring-2 focus:ring-[#e6b42b]"
          />
        </div>
      </div>
      {dateRangeError && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {dateRangeError}
        </div>
      )}
      <div className="grid grid-cols-2 gap-4 mb-6">
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold">Headcount</h2>
          <div className="text-3xl">{headcount}</div>
        </div>
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold">Attendance Today</h2>
          <div className="text-3xl">{attendanceToday}</div>
        </div>
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold">Turnover (12mo)</h2>
          <div className="text-3xl">{turnover}</div>
        </div>
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold">Gender Diversity</h2>
          <ul>
            {Object.entries(genderDiversity).map(([gender, count]) => (
              <li key={gender}>{gender}: {count}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className="bg-white rounded shadow p-4 mb-6">
        <h2 className="font-semibold mb-2">Departments</h2>
        <ul>
          {departments.map(dep => (
            <li key={dep.id}>{dep.name} {dep.manager && <span>(Manager: {dep.manager})</span>}</li>
          ))}
        </ul>
      </div>
      <div className="bg-white rounded shadow p-4 mb-6">
        <h2 className="font-semibold mb-2">Today's Attendance Breakdown</h2>
        {(typeof headcount === "number" && typeof attendanceToday === "number" && headcount > 0) ? (
          <ResponsiveContainer width="100%" height={250}>
            <PieChart>
              <Pie
                data={[
                  { name: "Present", value: attendanceToday, color: "#34d399" },
                  { name: "Absent", value: headcount - attendanceToday, color: "#f87171" },
                ]}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                outerRadius={80}
                label
              >
                {["#34d399", "#f87171"].map((color, idx) => (
                  <Cell key={color} fill={color} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <div className="text-gray-500 text-center py-8">No attendance data available for today.</div>
        )}
      </div>
      <div className="bg-white rounded shadow p-4 mb-6">
        <h2 className="font-semibold mb-2">Absenteeism (Last 30 Days)</h2>
        <ul>
          {Object.entries(absenteeism).map(([date, count]) => (
            <li key={date}>{date}: {count}</li>
          ))}
        </ul>
      </div>
      <div className="bg-white rounded shadow p-4 mb-6">
        <h2 className="font-semibold mb-2">Leave Balances</h2>
        <ul>
          {Object.entries(leaveBalances).map(([emp, count]) => (
            <li key={emp}>Employee ID {emp}: {count} approved leaves</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
