"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";

function getRangeFromMonthValue(monthValue: string) {
  if (!monthValue) return { startISO: "", endISO: "" };
  const [y, m] = monthValue.split("-").map((v) => parseInt(v, 10));
  const start = new Date(Date.UTC(y, (m - 1), 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999));
  return { startISO: start.toISOString(), endISO: end.toISOString() };
}

export default function EmployeePayslipsPage() {
  const [payslips, setPayslips] = useState<any[]>([]);
  const [month, setMonth] = useState<string>("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const data = await apiClient.getMyPayslips();
        setPayslips(data.payslips || []);
      } catch (e: any) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const filtered = payslips.filter((ps) => {
    if (!month) return true;
    const { startISO, endISO } = getRangeFromMonthValue(month);
    return ps.payPeriodStart >= startISO && ps.payPeriodEnd <= endISO;
  });

  const handleDownload = async (id: number) => {
    try {
      const blob = await apiClient.downloadMyPayslip(id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `payslip-${id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err?.message || "Failed to download payslip");
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold text-gray-900">My Payslips</h2>
        <div className="flex items-end gap-2">
          <div>
            <label className="block text-sm text-gray-600 mb-1">Month</label>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
          </div>
          <button
            onClick={() => setMonth("")}
            className="px-3 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200"
          >
            Reset
          </button>
        </div>
      </div>
      {loading ? (
        <div className="text-center py-12">
          <div className="w-12 h-12 border-4 border-[#e6b42b] border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading payslips...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-gray-500">No payslips found.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full bg-white border rounded-lg">
            <thead>
              <tr className="bg-gray-50 text-left text-sm text-gray-600">
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3">Gross</th>
                <th className="px-4 py-3">Net</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((ps: any) => (
                <tr key={ps.id} className="border-t">
                  <td className="px-4 py-3 text-sm text-gray-700">
                    {new Date(ps.payPeriodStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })} — {new Date(ps.payPeriodEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-700">{Number(ps.grossSalary).toLocaleString()}</td>
                  <td className="px-4 py-3 text-sm text-gray-700">{Number(ps.netSalary).toLocaleString()}</td>
                  <td className="px-4 py-3 text-sm">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                      ps.status === 'PAID' ? 'bg-green-100 text-green-800' :
                      ps.status === 'PROCESSED' ? 'bg-blue-100 text-blue-800' :
                      'bg-gray-100 text-gray-800'
                    }`}>{ps.status}</span>
                  </td>
                  <td className="px-4 py-3 text-sm">
                    <button
                      onClick={() => handleDownload(ps.id)}
                      className="px-3 py-1.5 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white rounded-md hover:from-[#e6b42b] hover:to-[#ffe55c]"
                    >
                      Download PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
