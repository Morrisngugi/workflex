"use client";
import React, { useEffect, useState } from "react";
import { PieChart, Pie, Cell, Legend, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts";

export default function CEOReportsPage() {
  const [metrics, setMetrics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchData() {
      setLoading(true);
      setError(null);
      const apiBase = process.env.NEXT_PUBLIC_API_URL || "";
      try {
        // Fetch user profile to get companyId
        const profileRes = await fetch(`${apiBase}/auth/profile`, { credentials: 'include' });
        if (!profileRes.ok) {
          const text = await profileRes.text();
          setError(text || `Failed to load user profile (status ${profileRes.status})`);
          setLoading(false);
          return;
        }
        const profile = await profileRes.json();
        const companyId = profile.companyId || (profile.company && profile.company.id);
        if (!companyId) {
          setError('No companyId found in user profile.');
          setLoading(false);
          return;
        }
        // Now fetch CEO reports with the real companyId
        const res = await fetch(`${apiBase}/reports/ceo/overview?companyId=${companyId}`, {
          credentials: 'include',
        });
        if (!res.ok) {
          const text = await res.text();
          setMetrics(null);
          setError(text || `Request failed with status ${res.status}`);
          setLoading(false);
          return;
        }
        const data = await res.json();
        setMetrics(data);
      } catch (err: any) {
        setMetrics(null);
        setError(err.message || 'Failed to load CEO reports');
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  if (loading) return <div>Loading CEO Reports...</div>;
  if (error) return <div className="text-red-500 font-semibold">{error}</div>;

  // Example data structure for demo purposes
  const attendanceData = [
    { name: "Present", value: metrics.present, color: "#34d399" },
    { name: "Absent", value: metrics.absent, color: "#f87171" },
    { name: "On Leave", value: metrics.onLeave, color: "#fbbf24" },
  ];

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-4">CEO Reports Dashboard</h1>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold mb-2">Today's Attendance</h2>
          <ResponsiveContainer width="100%" height={250}>
            <PieChart>
              <Pie
                data={attendanceData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                outerRadius={80}
                label
              >
                {attendanceData.map((entry, idx) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold mb-2">Payroll Trend (Last 6 Months)</h2>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={metrics.payrollTrend} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Bar dataKey="payroll" fill="#6366f1" name="Payroll" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="bg-white rounded shadow p-4 mb-6">
        <h2 className="font-semibold mb-2">Headcount Trend (Last 6 Months)</h2>
        <ResponsiveContainer width="100%" height={250}>
          <BarChart data={metrics.headcountTrend} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="month" />
            <YAxis />
            <Tooltip />
            <Legend />
            <Bar dataKey="headcount" fill="#10b981" name="Headcount" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
