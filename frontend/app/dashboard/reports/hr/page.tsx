"use client";
import React, { useEffect, useState } from "react";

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

  useEffect(() => {
    async function fetchData() {
      setLoading(true);
      const [h, d, g, a, ab, l, t] = await Promise.all([
        fetch("/api/reports/hr/headcount").then(r => r.json()),
        fetch("/api/reports/hr/department-list").then(r => r.json()),
        fetch("/api/reports/hr/gender-diversity").then(r => r.json()),
        fetch("/api/reports/hr/attendance-summary").then(r => r.json()),
        fetch("/api/reports/hr/absenteeism-trends").then(r => r.json()),
        fetch("/api/reports/hr/leave-balances").then(r => r.json()),
        fetch("/api/reports/hr/turnover").then(r => r.json()),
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
  }, []);

  if (loading) return <div>Loading HR Reports...</div>;

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-4">HR Reports Dashboard</h1>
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
