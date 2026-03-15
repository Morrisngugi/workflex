"use client";
import React, { useEffect, useState } from "react";

export default function FinanceReportsPage() {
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
        // Now fetch Finance reports with the real companyId
        const res = await fetch(`${apiBase}/reports/finance/overview?companyId=${companyId}`, {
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
        setError(err.message || 'Failed to load Finance reports');
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  if (loading) return <div>Loading Finance Reports...</div>;
  if (error) return <div className="text-red-500 font-semibold">{error}</div>;

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-4">Finance Manager Reports Dashboard</h1>
      <div className="grid grid-cols-2 gap-4 mb-6">
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold">Total Payroll</h2>
          <div className="text-3xl">{metrics?.totalPayroll?.toLocaleString?.() ?? 0}</div>
        </div>
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold">Monthly Budget</h2>
          <div className="text-3xl">{metrics?.monthlyBudget?.toLocaleString?.() ?? 0}</div>
        </div>
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold">PAYE Total</h2>
          <div className="text-3xl">{metrics?.payeTotal?.toLocaleString?.() ?? 0}</div>
        </div>
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold">NSSF Total</h2>
          <div className="text-3xl">{metrics?.nssfTotal?.toLocaleString?.() ?? 0}</div>
        </div>
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold">NHIF Total</h2>
          <div className="text-3xl">{metrics?.nhifTotal?.toLocaleString?.() ?? 0}</div>
        </div>
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold">SHIF Total</h2>
          <div className="text-3xl">{metrics?.shifTotal?.toLocaleString?.() ?? 0}</div>
        </div>
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold">Housing Levy Total</h2>
          <div className="text-3xl">{metrics?.housingLevyTotal?.toLocaleString?.() ?? 0}</div>
        </div>
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold">Other Deductions</h2>
          <div className="text-3xl">{metrics?.otherDeductionsTotal?.toLocaleString?.() ?? 0}</div>
        </div>
      </div>
      {/* TODO: Add charts/tables for payroll cost breakdown, statutory compliance, budget vs. actual, audit trails, deductions/benefits */}
    </div>
  );
}
