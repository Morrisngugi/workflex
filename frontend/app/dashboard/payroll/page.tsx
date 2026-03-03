"use client";

import { useEffect, useState } from "react";
import { apiClient, getImageBaseUrl } from "@/lib/api";
import { PayrollDeductionConfig, PayrollSetting } from "@/lib/types";

export default function PayrollPage() {
  const [settings, setSettings] = useState<PayrollSetting | null>(null);
  const [deductions, setDeductions] = useState<PayrollDeductionConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"overview" | "deductions" | "settings" | "payslips">("overview");
  const [companyId, setCompanyId] = useState<number | null>(null);
  const [editingSettings, setEditingSettings] = useState(false);
  const [editedSettings, setEditedSettings] = useState<PayrollSetting | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [employees, setEmployees] = useState<any[]>([]);
  const [totalPayroll, setTotalPayroll] = useState(0);
  const [activeEmployeeCount, setActiveEmployeeCount] = useState(0);
  const [nextPaymentDate, setNextPaymentDate] = useState<string>("");
  const [showProcessModal, setShowProcessModal] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [payPeriodStart, setPayPeriodStart] = useState<string>("");
  const [payPeriodEnd, setPayPeriodEnd] = useState<string>("");
  const [processMonth, setProcessMonth] = useState<string>("");
  const [processResult, setProcessResult] = useState<{count: number} | null>(null);
  const [showProcessSingleModal, setShowProcessSingleModal] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | null>(null);
  const [processingSingle, setProcessingSingle] = useState(false);
  const [payslips, setPayslips] = useState<any[]>([]);
  const [payslipCount, setPayslipCount] = useState<number>(0);
  const [filterStartDate, setFilterStartDate] = useState<string>("");
  const [filterEndDate, setFilterEndDate] = useState<string>("");
  const [filterMonth, setFilterMonth] = useState<string>("");
  const [filterEmployeeId, setFilterEmployeeId] = useState<number | null>(null);
  const [loadingPayslips, setLoadingPayslips] = useState(false);
  const [showInitializeDialog, setShowInitializeDialog] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [togglingDeduction, setTogglingDeduction] = useState<number | null>(null);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [canManageDeductions, setCanManageDeductions] = useState(false);

  const getCurrentMonthRange = () => {
    const now = new Date();
    const start = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999));
    return { startISO: start.toISOString(), endISO: end.toISOString() };
  };

  const getRangeFromMonthValue = (monthValue: string) => {
    if (!monthValue) return { startISO: "", endISO: "" };
    const [y, m] = monthValue.split("-").map((v) => parseInt(v, 10));
    const start = new Date(Date.UTC(y, (m - 1), 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999));
    return { startISO: start.toISOString(), endISO: end.toISOString() };
  };

  useEffect(() => {
    loadCompanyAndPayrollData();
  }, []);

  const loadCompanyAndPayrollData = async () => {
    try {
      setLoading(true);
      
      // Get current user profile
      const userProfile = await apiClient.getProfile().catch(() => null);
      setCurrentUser(userProfile);
      
      // Determine if user can manage deductions (only HR Manager and CEO)
      const canManage = userProfile && (userProfile.role === 'hr_manager' || userProfile.role === 'ceo');
      setCanManageDeductions(canManage || false);
      
      // Get company first
      const company = await apiClient.getCompany();
      setCompanyId(company.id);
      
      // Then load payroll data with the company ID
      try {
        const settingsData = await apiClient.getPayrollSettings(company.id);
        setSettings(settingsData);
        
        // Calculate next payment date
        if (settingsData.payDay) {
          const today = new Date();
          const currentMonth = today.getMonth();
          const currentYear = today.getFullYear();
          let nextPayment = new Date(currentYear, currentMonth, settingsData.payDay);
          
          // If payment day has passed this month, set to next month
          if (today.getDate() > settingsData.payDay) {
            nextPayment = new Date(currentYear, currentMonth + 1, settingsData.payDay);
          }
          
          setNextPaymentDate(nextPayment.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }));
        }
      } catch (err: any) {
        // Settings load failed, continuing with other data
      }
      
      try {
        const deductionsData = await apiClient.getPayrollDeductions(company.id);
        setDeductions(deductionsData);
      } catch (err: any) {
        // Deductions load failed, continuing
      }
      
      // Load employees for payroll calculations
      try {
        const employeesData = await apiClient.getEmployees();
        setEmployees(employeesData);
        
        // Calculate total payroll and active employee count
        // Include all employees (excluding system_admin role)
        const activeEmployees = employeesData.filter((emp: any) => 
          emp.role !== 'system_admin' && 
          (emp.grossSalary || emp.salaryStructure?.grossSalary)
        );
        
        setActiveEmployeeCount(activeEmployees.length);
        
        // Calculate total by checking both top-level and nested salary structures
        const total = activeEmployees.reduce((sum: number, emp: any) => {
          const salary = emp.grossSalary || emp.salaryStructure?.grossSalary || 0;
          return sum + (Number(salary) || 0);
        }, 0);
        
        setTotalPayroll(total);
      } catch (err: any) {
        // Employees load failed, continuing
        console.error("Error loading employees for payroll:", err);
      }
      
    } catch (error: any) {
      // Error loading payroll data
    } finally {
      setLoading(false);
    }
  };

  const handleEditSettings = () => {
    setEditedSettings({ ...settings! });
    setEditingSettings(true);
  };

  const handleSaveSettings = async () => {
    if (!editedSettings || !companyId) return;
    
    try {
      setSavingSettings(true);
      await apiClient.updatePayrollSettings(companyId, editedSettings);
      setSettings(editedSettings);
      setEditingSettings(false);
      alert("Settings updated successfully!");
    } catch (error) {
      alert("Failed to save settings. Please try again.");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCancelEdit = () => {
    setEditingSettings(false);
    setEditedSettings(null);
  };

  const openProcessModal = () => {
    // Default to current month
    const now = new Date();
    const monthVal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    setProcessMonth(monthVal);
    const { startISO, endISO } = getRangeFromMonthValue(monthVal);
    setPayPeriodStart(startISO);
    setPayPeriodEnd(endISO);
    setProcessResult(null);
    setShowProcessModal(true);
  };

  const handleProcessPayroll = async () => {
    if (!companyId || !payPeriodStart || !payPeriodEnd) return;
    try {
      setProcessing(true);
      const res = await apiClient.processPayrollBulk(companyId, {
        payPeriodStart,
        payPeriodEnd,
      });
      setProcessResult({ count: res.count });
      alert(`Processed payroll for ${res.count} employees`);
      setShowProcessModal(false);
      await loadPayslips();
    } catch (err: any) {
      alert(err?.message || 'Failed to process payroll');
    } finally {
      setProcessing(false);
    }
  };

  const openProcessSingleModal = () => {
    const now = new Date();
    const monthVal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    setProcessMonth(monthVal);
    const { startISO, endISO } = getRangeFromMonthValue(monthVal);
    setPayPeriodStart(startISO);
    setPayPeriodEnd(endISO);
    setSelectedEmployeeId(null);
    setShowProcessSingleModal(true);
  };

  const handleProcessPayrollSingle = async () => {
    if (!selectedEmployeeId || !payPeriodStart || !payPeriodEnd) return;
    try {
      setProcessingSingle(true);
      const res = await apiClient.processPayrollSingle(selectedEmployeeId, {
        payPeriodStart,
        payPeriodEnd,
      });
      const selectedEmp = employees.find((e:any) => e.id === selectedEmployeeId);
      alert(`Payslip generated for employee ${selectedEmp?.employeeNumber} - ${selectedEmp?.name}`);
      setShowProcessSingleModal(false);
      await loadPayslips();
    } catch (err: any) {
      alert(err?.message || 'Failed to process payroll for employee');
    } finally {
      setProcessingSingle(false);
    }
  };

  const loadPayslips = async (overrides?: { startDate?: string; endDate?: string; employeeId?: number | null }) => {
    if (!companyId) return;
    try {
      setLoadingPayslips(true);
      const params: { startDate?: string; endDate?: string; employeeId?: number } = {};
      const start = overrides?.startDate ?? filterStartDate;
      const end = overrides?.endDate ?? filterEndDate;
      const empId = overrides?.employeeId ?? filterEmployeeId ?? undefined;
      if (start) params.startDate = start;
      if (end) params.endDate = end;
      if (empId) params.employeeId = empId;
      const res = await apiClient.getPayslips(companyId, params);
      setPayslips(res.payslips || []);
      setPayslipCount(res.count || 0);
    } catch (err: any) {
      alert(err?.message || 'Failed to load payslips');
    } finally {
      setLoadingPayslips(false);
    }
  };

  const handleInitializeDeductions = async () => {
    if (!companyId) return;
    try {
      setInitializing(true);
      await fetch(`${getImageBaseUrl()}/api/payroll/deductions/initialize/${companyId}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      // Reload deductions
      const deductionsData = await apiClient.getPayrollDeductions(companyId);
      setDeductions(deductionsData);
      setShowInitializeDialog(false);
      alert('Default deductions initialized successfully!');
    } catch (error: any) {
      alert(error.message || 'Failed to initialize deductions');
    } finally {
      setInitializing(false);
    }
  };

  const handleToggleDeduction = async (deductionId: number) => {
    try {
      setTogglingDeduction(deductionId);
      if (!companyId) {
        throw new Error('Company ID not loaded');
      }
      await fetch(`${getImageBaseUrl()}/api/payroll/deductions/${companyId}/${deductionId}/toggle`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      // Update local state
      setDeductions(deductions.map(d => 
        d.id === deductionId ? { ...d, isActive: !d.isActive } : d
      ));
    } catch (error: any) {
      alert(error.message || 'Failed to toggle deduction');
    } finally {
      setTogglingDeduction(null);
    }
  };

  useEffect(() => {
    if (activeTab === 'payslips' && companyId && payslips.length === 0) {
      // Default filter to current month (avoid state timing by passing overrides)
      const now = new Date();
      const monthVal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      setFilterMonth(monthVal);
      const { startISO, endISO } = getRangeFromMonthValue(monthVal);
      setFilterStartDate(startISO);
      setFilterEndDate(endISO);
      loadPayslips({ startDate: startISO, endDate: endISO, employeeId: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, companyId]);

  const handleDownloadPayslip = async (payslipId: number) => {
    try {
      const blob = await apiClient.downloadPayslip(payslipId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `payslip-${payslipId}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err?.message || 'Failed to download payslip');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#e6b42b] mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading payroll data...</p>
        </div>
      </div>
    );
  }

  return (

    <div className="p-4 md:p-8">
      {/* Header */}
      <div className="mb-6 mt-6 flex flex-col items-center md:grid md:grid-cols-3 md:items-center">
        <div className="hidden md:block"></div>
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-center bg-gradient-to-r from-gray-900 via-[#9d6a0d] to-gray-900 bg-clip-text text-transparent break-words">
          Payroll Management
        </h1>
        <div className="hidden md:block"></div>
      </div>

      {/* Tabs */}
      <div className="mb-4 border-b border-gray-200 overflow-x-auto">
        <div className="flex flex-wrap gap-2 md:gap-8">
          <button
            onClick={() => setActiveTab("overview")}
            className={`pb-2 px-2 font-medium transition-colors border-b-2 whitespace-nowrap ${
              activeTab === "overview"
                ? "border-[#e6b42b] text-[#9d6a0d]"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            Overview
          </button>
          <button
            onClick={() => setActiveTab("deductions")}
            className={`pb-2 px-2 font-medium transition-colors border-b-2 whitespace-nowrap ${
              activeTab === "deductions"
                ? "border-[#e6b42b] text-[#9d6a0d]"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            Deductions
          </button>
          <button
            onClick={() => setActiveTab("settings")}
            className={`pb-2 px-2 font-medium transition-colors border-b-2 whitespace-nowrap ${
              activeTab === "settings"
                ? "border-[#e6b42b] text-[#9d6a0d]"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            Settings
          </button>
          <button
            onClick={() => setActiveTab("payslips")}
            className={`pb-2 px-2 font-medium transition-colors border-b-2 whitespace-nowrap ${
              activeTab === "payslips"
                ? "border-[#e6b42b] text-[#9d6a0d]"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            Payslips
          </button>
        </div>
      </div>

      {/* Content */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-xl p-6 border border-blue-200">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-medium text-blue-900">Total Payroll</h3>
                <span className="text-2xl">💰</span>
              </div>
              <p className="text-3xl font-bold text-blue-700">
                {settings?.currency || 'KES'} {typeof totalPayroll === 'number' && !isNaN(totalPayroll) ? totalPayroll.toLocaleString() : '0'}
              </p>
              <p className="text-xs text-blue-600 mt-1">Current month gross salaries</p>
            </div>

            <div className="bg-gradient-to-br from-green-50 to-green-100 rounded-xl p-6 border border-green-200">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-medium text-green-900">Employees</h3>
                <span className="text-2xl">👥</span>
              </div>
              <p className="text-3xl font-bold text-green-700">{activeEmployeeCount}</p>
              <p className="text-xs text-green-600 mt-1">Active employees</p>
            </div>

            <div className="bg-gradient-to-br from-yellow-50 to-yellow-100 rounded-xl p-6 border border-yellow-200">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-medium text-yellow-900">Next Payment</h3>
                <span className="text-2xl">📅</span>
              </div>
              <p className="text-3xl font-bold text-yellow-700">
                {nextPaymentDate || '--'}
              </p>
              <p className="text-xs text-yellow-600 mt-1">
                {settings?.payPeriod || 'Monthly'} payment schedule
              </p>
            </div>
          </div>

          {/* Payroll Summary Details */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
            <h2 className="text-2xl font-bold text-gray-900 mb-6">Payroll Overview</h2>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Statutory Deductions Summary */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Statutory Deductions</h3>
                <div className="space-y-3">
                  {deductions.filter(d => d.companyId === null).map((deduction) => (
                    <div key={deduction.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                      <div className="flex items-center gap-3">
                        <div className={`w-3 h-3 rounded-full ${
                          deduction.deductionType === 'PAYE' ? 'bg-blue-500' :
                          deduction.deductionType === 'NSSF' ? 'bg-green-500' :
                          deduction.deductionType === 'SHIF' ? 'bg-purple-500' :
                          'bg-orange-500'
                        }`}></div>
                        <span className="font-medium text-gray-900">{deduction.name}</span>
                      </div>
                      <span className="text-sm text-gray-600">
                        {deduction.rate ? `${deduction.rate}%` : 'Tiered'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Payment Schedule */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Payment Schedule</h3>
                <div className="space-y-3">
                  <div className="p-3 bg-gray-50 rounded-lg">
                    <p className="text-sm text-gray-600 mb-1">Pay Frequency</p>
                    <p className="font-semibold text-gray-900">{settings?.payPeriod || 'MONTHLY'}</p>
                  </div>
                  <div className="p-3 bg-gray-50 rounded-lg">
                    <p className="text-sm text-gray-600 mb-1">Payment Day</p>
                    <p className="font-semibold text-gray-900">Day {settings?.payDay || '--'} of each month</p>
                  </div>
                  <div className="p-3 bg-gray-50 rounded-lg">
                    <p className="text-sm text-gray-600 mb-1">Currency</p>
                    <p className="font-semibold text-gray-900">{settings?.currency || 'KES'}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="mt-8 pt-6 border-t border-gray-200">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button
                  onClick={() => setActiveTab("deductions")}
                  className="p-4 bg-gradient-to-br from-blue-50 to-blue-100 border border-blue-200 rounded-lg hover:shadow-md transition text-left"
                >
                  <div className="text-2xl mb-2">📋</div>
                  <div className="font-semibold text-gray-900">Manage Deductions</div>
                  <div className="text-sm text-gray-600 mt-1">Configure payroll deductions</div>
                </button>
                
                <button
                  onClick={() => setActiveTab("settings")}
                  className="p-4 bg-gradient-to-br from-green-50 to-green-100 border border-green-200 rounded-lg hover:shadow-md transition text-left"
                >
                  <div className="text-2xl mb-2">⚙️</div>
                  <div className="font-semibold text-gray-900">Payroll Settings</div>
                  <div className="text-sm text-gray-600 mt-1">Update payment schedule</div>
                </button>
                
                <button
                  onClick={() => window.location.href = '/dashboard/employees'}
                  className="p-4 bg-gradient-to-br from-yellow-50 to-yellow-100 border border-yellow-200 rounded-lg hover:shadow-md transition text-left"
                >
                  <div className="text-2xl mb-2">👥</div>
                  <div className="font-semibold text-gray-900">View Employees</div>
                  <div className="text-sm text-gray-600 mt-1">Manage employee records</div>
                </button>

                {/* NEW - Payroll Runs System */}
                <button
                  onClick={() => window.location.href = '/dashboard/payroll/runs'}
                  className="p-4 bg-gradient-to-br from-blue-50 to-blue-100 border-2 border-blue-300 rounded-lg hover:shadow-lg transition text-left"
                >
                  <div className="text-2xl mb-2">📊</div>
                  <div className="font-semibold text-blue-900">Payroll Runs (NEW)</div>
                  <div className="text-sm text-blue-700 mt-1">Multi-level approval workflow</div>
                  <div className="text-xs text-blue-600 mt-1 font-medium">✨ Generate → CEO Approval → Finance Approval</div>
                </button>

                <button
                  onClick={openProcessModal}
                  className="p-4 bg-gradient-to-br from-[#ffe55c] to-[#e6b42b] border border-yellow-300 rounded-lg hover:shadow-md transition text-left text-yellow-900"
                >
                  <div className="text-2xl mb-2">🧾</div>
                  <div className="font-semibold">Process Payroll (All)</div>
                  <div className="text-sm mt-1">Generate payslips for current period</div>
                </button>

                <button
                  onClick={openProcessSingleModal}
                  className="p-4 bg-gradient-to-br from-[#ffd8d8] to-[#ff9b9b] border border-red-200 rounded-lg hover:shadow-md transition text-left text-red-900"
                >
                  <div className="text-2xl mb-2">🧑‍💼</div>
                  <div className="font-semibold">Process Payroll (Single)</div>
                  <div className="text-sm mt-1">Run for a specific employee</div>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === "deductions" && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-gray-900">Payroll Deductions</h2>
            {deductions.length === 0 ? (
              <button
                onClick={() => setShowInitializeDialog(true)}
                className="px-5 py-2.5 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition"
              >
                Initialize Default Deductions
              </button>
            ) : (
              <button
                onClick={() => alert("Add Deduction feature coming soon! You can customize deductions for your company policy.")}
                className="px-5 py-2.5 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition"
              >
                Add Custom Deduction
              </button>
            )}
          </div>

          {deductions.length === 0 ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
              </div>
              <p className="text-gray-500 text-lg font-semibold mb-2">No deductions configured yet</p>
              <p className="text-sm text-gray-400 mt-1 mb-4">Initialize default Kenyan statutory deductions (PAYE, NSSF, SHIF, Housing Levy)</p>
            </div>
          ) : (
            <div className="space-y-4">
              {deductions.map((deduction) => (
                <div key={deduction.id} className="bg-gradient-to-r from-gray-50 to-white border border-gray-200 rounded-lg p-6">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="text-lg font-bold text-gray-900">{deduction.name}</h3>
                        <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                          deduction.isActive 
                            ? 'bg-green-100 text-green-800' 
                            : 'bg-gray-100 text-gray-800'
                        }`}>
                          {deduction.isActive ? 'Active' : 'Inactive'}
                        </span>
                        <span className="px-3 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
                          {deduction.deductionType}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600 mb-3">{deduction.description}</p>
                      
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
                        <div>
                          <p className="text-xs text-gray-500 uppercase tracking-wider mb-1">Calculation Type</p>
                          <p className="text-sm font-semibold text-gray-900">{deduction.calculationType}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 uppercase tracking-wider mb-1">Applied To</p>
                          <p className="text-sm font-semibold text-gray-900">{deduction.appliedTo}</p>
                        </div>
                        {deduction.rate && (
                          <div>
                            <p className="text-xs text-gray-500 uppercase tracking-wider mb-1">Rate</p>
                            <p className="text-sm font-semibold text-gray-900">{deduction.rate}%</p>
                          </div>
                        )}
                        <div>
                          <p className="text-xs text-gray-500 uppercase tracking-wider mb-1">Remitted To</p>
                          <p className="text-sm font-semibold text-gray-900">{deduction.remittedTo}</p>
                        </div>
                      </div>

                      {deduction.tiers && deduction.tiers.length > 0 && (
                        <div className="mt-4 pt-4 border-t border-gray-200">
                          <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">Tax Tiers</p>
                          <div className="space-y-2">
                            {deduction.tiers.map((tier) => (
                              <div key={tier.id} className="flex items-center justify-between bg-white rounded p-2 text-sm">
                                <span className="font-medium text-gray-700">{tier.tierName}</span>
                                <span className="text-gray-600">
                                  {tier.minAmount.toLocaleString()} - {tier.maxAmount ? tier.maxAmount.toLocaleString() : 'Above'}
                                </span>
                                <span className="font-semibold text-[#9d6a0d]">{tier.rate}%</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                    
                    {/* Toggle Switch - Only for HR Manager and CEO */}
                    {canManageDeductions && (
                      <div className="ml-6 flex flex-col items-center gap-2">
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={deduction.isActive}
                            onChange={() => handleToggleDeduction(deduction.id)}
                            disabled={togglingDeduction === deduction.id}
                            className="sr-only peer"
                          />
                          <div className="w-14 h-7 bg-gray-300 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-yellow-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-gradient-to-r peer-checked:from-[#9d6a0d] peer-checked:to-[#e6b42b]"></div>
                        </label>
                        <span className="text-xs text-gray-600 font-medium">
                          {togglingDeduction === deduction.id ? 'Updating...' : (deduction.isActive ? 'Enabled' : 'Disabled')}
                        </span>
                      </div>
                    )}
                    {!canManageDeductions && (
                      <div className="ml-6 flex flex-col items-center gap-2">
                        <div className="w-14 h-7 bg-gray-200 rounded-full cursor-not-allowed"></div>
                        <span className="text-xs text-gray-500 font-medium">
                          {deduction.isActive ? 'Active' : 'Inactive'}
                        </span>
                        <span className="text-xs text-gray-400">Read-only</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "settings" && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-gray-900">Payroll Settings</h2>
            {canManageDeductions && (
              <>
                {!editingSettings ? (
                  <button
                    onClick={handleEditSettings}
                    disabled={!settings}
                    className="px-5 py-2.5 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Edit Settings
                  </button>
                ) : (
                  <div className="flex gap-3">
                    <button
                      onClick={handleCancelEdit}
                      disabled={savingSettings}
                      className="px-5 py-2.5 bg-gray-500 text-white font-semibold rounded-lg shadow-md hover:bg-gray-600 transition disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSaveSettings}
                      disabled={savingSettings}
                      className="px-5 py-2.5 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition disabled:opacity-50"
                    >
                      {savingSettings ? "Saving..." : "Save Changes"}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
          
          {settings && canManageDeductions ? (
            <div className="space-y-8">
              {/* Pay Period Settings */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Pay Period Configuration</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
                  <div className="bg-gray-50 p-4 rounded-lg">
                    <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">
                      Pay Period
                    </label>
                    {editingSettings ? (
                      <select
                        value={editedSettings?.payPeriod || ""}
                        onChange={(e) => setEditedSettings({ ...editedSettings!, payPeriod: e.target.value })}
                        className="w-full text-lg font-bold text-gray-900 bg-white border border-gray-300 rounded px-2 py-1"
                      >
                        <option value="MONTHLY">MONTHLY</option>
                        <option value="BI_WEEKLY">BI_WEEKLY</option>
                        <option value="WEEKLY">WEEKLY</option>
                      </select>
                    ) : (
                      <p className="text-lg font-bold text-gray-900">{settings.payPeriod}</p>
                    )}
                  </div>
                  <div className="bg-gray-50 p-4 rounded-lg">
                    <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">
                      Pay Day
                    </label>
                    {editingSettings ? (
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={editedSettings?.payDay || ""}
                        onChange={(e) => setEditedSettings({ ...editedSettings!, payDay: parseInt(e.target.value) })}
                        className="w-full text-lg font-bold text-gray-900 bg-white border border-gray-300 rounded px-2 py-1"
                      />
                    ) : (
                      <p className="text-lg font-bold text-gray-900">Day {settings.payDay}</p>
                    )}
                  </div>
                  <div className="bg-gray-50 p-4 rounded-lg">
                    <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">
                      Currency
                    </label>
                    <p className="text-lg font-bold text-gray-900">{settings.currency}</p>
                  </div>
                </div>
              </div>

              {/* PAYE Settings */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-4">PAYE Tax Settings</h3>
                <div className="grid grid-cols-3 gap-6">
                  <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
                    <label className="block text-xs font-medium text-blue-700 uppercase tracking-wider mb-2">
                      Personal Relief
                    </label>
                    {editingSettings ? (
                      <div className="flex items-center w-full min-w-0">
                        <span className="text-sm font-semibold text-blue-700 mr-2">KES</span>
                        <input
                          type="number"
                          min="0"
                          step="100"
                          value={editedSettings?.payePersonalRelief || ""}
                          onChange={(e) => setEditedSettings({ ...editedSettings!, payePersonalRelief: parseFloat(e.target.value) })}
                          className="w-full min-w-0 text-lg font-bold text-blue-900 bg-white border border-blue-300 rounded px-2 py-1"
                        />
                      </div>
                    ) : (
                      <p className="text-lg font-bold text-blue-900">KES {settings.payePersonalRelief.toLocaleString()}</p>
                    )}
                  </div>
                  <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
                    <label className="block text-xs font-medium text-blue-700 uppercase tracking-wider mb-2">
                      Insurance Relief Rate
                    </label>
                    {editingSettings ? (
                      <div className="flex items-center w-full min-w-0">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={editedSettings?.payeInsuranceReliefRate || ""}
                          onChange={(e) => setEditedSettings({ ...editedSettings!, payeInsuranceReliefRate: parseFloat(e.target.value) })}
                          className="w-full min-w-0 text-lg font-bold text-blue-900 bg-white border border-blue-300 rounded px-2 py-1"
                        />
                        <span className="text-sm font-semibold text-blue-700 ml-2">%</span>
                      </div>
                    ) : (
                      <p className="text-lg font-bold text-blue-900">{settings.payeInsuranceReliefRate}%</p>
                    )}
                  </div>
                  <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
                    <label className="block text-xs font-medium text-blue-700 uppercase tracking-wider mb-2">
                      Insurance Relief Cap
                    </label>
                    {editingSettings ? (
                      <div className="flex items-center w-full min-w-0">
                        <span className="text-sm font-semibold text-blue-700 mr-2">KES</span>
                        <input
                          type="number"
                          min="0"
                          step="100"
                          value={editedSettings?.payeInsuranceReliefCap || ""}
                          onChange={(e) => setEditedSettings({ ...editedSettings!, payeInsuranceReliefCap: parseFloat(e.target.value) })}
                          className="w-full min-w-0 text-lg font-bold text-blue-900 bg-white border border-blue-300 rounded px-2 py-1"
                        />
                      </div>
                    ) : (
                      <p className="text-lg font-bold text-blue-900">KES {settings.payeInsuranceReliefCap.toLocaleString()}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* NSSF Settings */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-4">NSSF Settings</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-4">
                    <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                      <label className="block text-xs font-medium text-green-700 uppercase tracking-wider mb-2">
                        Lower Earnings Limit
                      </label>
                      {editingSettings ? (
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="text-sm font-semibold text-green-700">KES</span>
                          <input
                            type="number"
                            min="0"
                            step="100"
                            value={editedSettings?.nssfLowerEarningsLimit || ""}
                            onChange={(e) => setEditedSettings({ ...editedSettings!, nssfLowerEarningsLimit: parseFloat(e.target.value) })}
                            className="min-w-0 flex-1 text-lg font-bold text-green-900 bg-white border border-green-300 rounded px-2 py-1"
                          />
                        </div>
                      ) : (
                        <p className="text-lg font-bold text-green-900">KES {settings.nssfLowerEarningsLimit.toLocaleString()}</p>
                      )}
                    </div>
                    <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                      <label className="block text-xs font-medium text-green-700 uppercase tracking-wider mb-2">
                        Upper Earnings Limit
                      </label>
                      {editingSettings ? (
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="text-sm font-semibold text-green-700">KES</span>
                          <input
                            type="number"
                            min="0"
                            step="100"
                            value={editedSettings?.nssfUpperEarningsLimit || ""}
                            onChange={(e) => setEditedSettings({ ...editedSettings!, nssfUpperEarningsLimit: parseFloat(e.target.value) })}
                            className="min-w-0 flex-1 text-lg font-bold text-green-900 bg-white border border-green-300 rounded px-2 py-1"
                          />
                        </div>
                      ) : (
                        <p className="text-lg font-bold text-green-900">KES {settings.nssfUpperEarningsLimit.toLocaleString()}</p>
                      )}
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                      <label className="block text-xs font-medium text-green-700 uppercase tracking-wider mb-2">
                        Employee Rate / Employer Rate
                      </label>
                      {editingSettings ? (
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.1"
                            value={editedSettings?.nssfEmployeeRate || ""}
                            onChange={(e) => setEditedSettings({ ...editedSettings!, nssfEmployeeRate: parseFloat(e.target.value) })}
                            className="min-w-0 flex-1 text-lg font-bold text-green-900 bg-white border border-green-300 rounded px-2 py-1"
                          />
                          <span className="text-sm font-semibold text-green-700">%</span>
                          <span className="text-gray-500">/</span>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.1"
                            value={editedSettings?.nssfEmployerRate || ""}
                            onChange={(e) => setEditedSettings({ ...editedSettings!, nssfEmployerRate: parseFloat(e.target.value) })}
                            className="min-w-0 flex-1 text-lg font-bold text-green-900 bg-white border border-green-300 rounded px-2 py-1"
                          />
                          <span className="text-sm font-semibold text-green-700">%</span>
                        </div>
                      ) : (
                        <p className="text-lg font-bold text-green-900">{settings.nssfEmployeeRate}% / {settings.nssfEmployerRate}%</p>
                      )}
                    </div>
                    <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                      <label className="block text-xs font-medium text-green-700 uppercase tracking-wider mb-2">
                        Max Deduction (Employee / Employer)
                      </label>
                      {editingSettings ? (
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="text-sm font-semibold text-green-700">KES</span>
                          <input
                            type="number"
                            min="0"
                            step="100"
                            value={editedSettings?.nssfMaxEmployeeDeduction || ""}
                            onChange={(e) => setEditedSettings({ ...editedSettings!, nssfMaxEmployeeDeduction: parseFloat(e.target.value) })}
                            className="min-w-0 flex-1 text-lg font-bold text-green-900 bg-white border border-green-300 rounded px-2 py-1"
                          />
                          <span className="text-gray-500">/</span>
                          <input
                            type="number"
                            min="0"
                            step="100"
                            value={editedSettings?.nssfMaxEmployerDeduction || ""}
                            onChange={(e) => setEditedSettings({ ...editedSettings!, nssfMaxEmployerDeduction: parseFloat(e.target.value) })}
                            className="min-w-0 flex-1 text-lg font-bold text-green-900 bg-white border border-green-300 rounded px-2 py-1"
                          />
                        </div>
                      ) : (
                        <p className="text-lg font-bold text-green-900">
                          KES {settings.nssfMaxEmployeeDeduction.toLocaleString()} / {settings.nssfMaxEmployerDeduction.toLocaleString()}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* SHIF and Housing Levy */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Other Statutory Contributions</h3>
                <div className="grid grid-cols-3 gap-6">
                  <div className="bg-purple-50 p-4 rounded-lg border border-purple-200">
                    <label className="block text-xs font-medium text-purple-700 uppercase tracking-wider mb-2">
                      SHIF Rate
                    </label>
                    {editingSettings ? (
                      <div className="flex items-center w-full">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={editedSettings?.shifRate || ""}
                          onChange={(e) => setEditedSettings({ ...editedSettings!, shifRate: parseFloat(e.target.value) })}
                          className="w-full text-lg font-bold text-purple-900 bg-white border border-purple-300 rounded px-2 py-1"
                        />
                        <span className="text-sm font-semibold text-purple-700 ml-2">%</span>
                      </div>
                    ) : (
                      <p className="text-lg font-bold text-purple-900">{settings.shifRate}%</p>
                    )}
                  </div>
                  <div className="bg-orange-50 p-4 rounded-lg border border-orange-200">
                    <label className="block text-xs font-medium text-orange-700 uppercase tracking-wider mb-2">
                      Housing Levy (Employee)
                    </label>
                    {editingSettings ? (
                      <div className="flex items-center w-full">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={editedSettings?.housingLevyEmployeeRate || ""}
                          onChange={(e) => setEditedSettings({ ...editedSettings!, housingLevyEmployeeRate: parseFloat(e.target.value) })}
                          className="w-full text-lg font-bold text-orange-900 bg-white border border-orange-300 rounded px-2 py-1"
                        />
                        <span className="text-sm font-semibold text-orange-700 ml-2">%</span>
                      </div>
                    ) : (
                      <p className="text-lg font-bold text-orange-900">{settings.housingLevyEmployeeRate}%</p>
                    )}
                  </div>
                  <div className="bg-orange-50 p-4 rounded-lg border border-orange-200">
                    <label className="block text-xs font-medium text-orange-700 uppercase tracking-wider mb-2">
                      Housing Levy (Employer)
                    </label>
                    {editingSettings ? (
                      <div className="flex items-center w-full">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={editedSettings?.housingLevyEmployerRate || ""}
                          onChange={(e) => setEditedSettings({ ...editedSettings!, housingLevyEmployerRate: parseFloat(e.target.value) })}
                          className="w-full text-lg font-bold text-orange-900 bg-white border border-orange-300 rounded px-2 py-1"
                        />
                        <span className="text-sm font-semibold text-orange-700 ml-2">%</span>
                      </div>
                    ) : (
                      <p className="text-lg font-bold text-orange-900">{settings.housingLevyEmployerRate}%</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="bg-blue-50 border-l-4 border-blue-500 p-4 rounded">
                <p className="text-sm text-blue-700">
                  {editingSettings ? (
                    <><strong>Editing:</strong> Make your changes above and click "Save Changes" to update the payroll settings.</>
                  ) : (
                    <><strong>Note:</strong> Click "Edit Settings" to modify the payroll configuration for your company.</>
                  )}
                </p>
              </div>
            </div>
          ) : settings ? (
            <div className="text-center py-12 bg-gray-50 rounded-lg border border-gray-200 p-6">
              <p className="text-gray-600 font-semibold mb-2">Read-Only Access</p>
              <p className="text-gray-500">You have read-only access to payroll settings. Only HR Manager and CEO can edit these settings.</p>
            </div>
          ) : (
            <div className="text-center py-12">
              <p className="text-gray-500">No payroll settings found</p>
            </div>
          )}
        </div>
      )}

      {activeTab === "payslips" && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-gray-900">Payslips</h2>
            <button
              onClick={() => loadPayslips()}
              className="px-5 py-2.5 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition"
            >
              Search
            </button>
          </div>

          {/* Filters */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <div>
              <label className="block text-sm text-gray-600 mb-1">Month</label>
              <input
                type="month"
                value={filterMonth}
                onChange={(e) => {
                  const value = e.target.value;
                  setFilterMonth(value);
                  if (value) {
                    const { startISO, endISO } = getRangeFromMonthValue(value);
                    setFilterStartDate(startISO);
                    setFilterEndDate(endISO);
                  } else {
                    setFilterStartDate("");
                    setFilterEndDate("");
                  }
                }}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">Employee</label>
              <select
                value={filterEmployeeId ?? ''}
                onChange={(e) => setFilterEmployeeId(e.target.value ? parseInt(e.target.value) : null)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              >
                <option value="">All employees</option>
                {employees.filter((emp: any) => emp.grossSalary && emp.grossSalary > 0).map((emp: any) => (
                  <option key={emp.id} value={emp.id}>{emp.name ?? `Employee ${emp.employeeNumber || emp.id}`} {emp.employeeNumber && `(${emp.employeeNumber})`}</option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <button
                onClick={() => {
                  const now = new Date();
                  const monthVal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
                  setFilterMonth(monthVal);
                  const { startISO, endISO } = getRangeFromMonthValue(monthVal);
                  setFilterStartDate(startISO);
                  setFilterEndDate(endISO);
                  setFilterEmployeeId(null);
                  loadPayslips({ startDate: startISO, endDate: endISO, employeeId: null });
                }}
                className="px-3 py-2 bg-yellow-100 text-yellow-800 border border-yellow-200 rounded-lg hover:bg-yellow-200"
              >
                This Month
              </button>
              <button
                onClick={() => { setFilterMonth(''); setFilterStartDate(''); setFilterEndDate(''); setFilterEmployeeId(null); loadPayslips({ startDate: undefined, endDate: undefined, employeeId: null }); }}
                className="px-3 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200"
              >
                Reset
              </button>
            </div>
          </div>

          {/* List */}
          {loadingPayslips ? (
            <div className="text-center py-12">
              <div className="w-12 h-12 border-4 border-[#e6b42b] border-t-transparent rounded-full animate-spin mx-auto"></div>
              <p className="mt-4 text-gray-600">Loading payslips...</p>
            </div>
          ) : payslips.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-gray-500">No payslips found for selected filters.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-[600px] w-full bg-white border border-gray-200 rounded-lg">
                <thead>
                  <tr className="bg-gray-50 text-left text-xs md:text-sm text-gray-600">
                    <th className="px-2 md:px-4 py-2 md:py-3">Employee</th>
                    <th className="px-2 md:px-4 py-2 md:py-3">Period</th>
                    <th className="px-2 md:px-4 py-2 md:py-3">Gross</th>
                    <th className="px-2 md:px-4 py-2 md:py-3">Net</th>
                    <th className="px-2 md:px-4 py-2 md:py-3">Status</th>
                    <th className="px-2 md:px-4 py-2 md:py-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {payslips.map((ps: any) => (
                    <tr key={ps.id} className="border-t">
                      <td className="px-2 md:px-4 py-2 md:py-3">
                        <div className="font-medium text-gray-900 text-xs md:text-base">{ps.employee?.name ?? `Employee ${ps.employeeId}`}</div>
                        <div className="text-xs text-gray-500">{ps.employee?.employeeNumber || `ID: ${ps.employeeId}`}</div>
                      </td>
                      <td className="px-2 md:px-4 py-2 md:py-3 text-xs md:text-sm text-gray-700">
                        {new Date(ps.payPeriodStart).toLocaleDateString()} — {new Date(ps.payPeriodEnd).toLocaleDateString()}
                      </td>
                      <td className="px-2 md:px-4 py-2 md:py-3 text-xs md:text-sm text-gray-700">{(settings?.currency || 'KES')} {Number(ps.grossSalary).toLocaleString()}</td>
                      <td className="px-2 md:px-4 py-2 md:py-3 text-xs md:text-sm text-gray-700">{(settings?.currency || 'KES')} {Number(ps.netSalary).toLocaleString()}</td>
                      <td className="px-2 md:px-4 py-2 md:py-3 text-xs md:text-sm">
                        <span className={`px-2 py-1 rounded-full text-xs font-semibold ${
                          ps.status === 'PAID' ? 'bg-green-100 text-green-800' :
                          ps.status === 'PROCESSED' ? 'bg-blue-100 text-blue-800' :
                          'bg-gray-100 text-gray-800'
                        }`}>{ps.status}</span>
                      </td>
                      <td className="px-2 md:px-4 py-2 md:py-3 text-xs md:text-sm">
                        <button
                          onClick={() => handleDownloadPayslip(ps.id)}
                          className="px-2 md:px-3 py-1.5 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white rounded-md hover:from-[#e6b42b] hover:to-[#ffe55c]"
                        >
                          Download PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 text-xs md:text-sm text-gray-600">Total: {payslipCount}</div>
            </div>
          )}
        </div>
      )}

      {showProcessModal && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-lg w-full max-w-lg p-6">
            <h3 className="text-xl font-semibold text-gray-900 mb-4">Process Payroll</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-600 mb-1">Pay Month</label>
                <input
                  type="month"
                  value={processMonth}
                  onChange={(e) => {
                    const value = e.target.value;
                    setProcessMonth(value);
                    const { startISO, endISO } = getRangeFromMonthValue(value);
                    setPayPeriodStart(startISO);
                    setPayPeriodEnd(endISO);
                  }}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setShowProcessModal(false)}
                className="px-4 py-2 bg-gray-200 rounded-lg text-gray-700"
                disabled={processing}
              >
                Cancel
              </button>
              <button
                onClick={handleProcessPayroll}
                className="px-4 py-2 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white rounded-lg"
                disabled={processing}
              >
                {processing ? 'Processing…' : 'Process Payroll'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showProcessSingleModal && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-lg w-full max-w-lg p-6">
            <h3 className="text-xl font-semibold text-gray-900 mb-4">Process Payroll (Single Employee)</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-600 mb-1">Select Employee</label>
                <select
                  value={selectedEmployeeId ?? ''}
                  onChange={(e) => setSelectedEmployeeId(e.target.value ? parseInt(e.target.value) : null)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2"
                >
                  <option value="">-- Choose employee --</option>
                  {employees.filter((emp: any) => emp.grossSalary && emp.grossSalary > 0).map((emp: any) => (
                    <option key={emp.id} value={emp.id}>{emp.name ?? `Employee ${emp.employeeNumber || emp.id}`} {emp.employeeNumber && `(${emp.employeeNumber})`}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm text-gray-600 mb-1">Pay Month</label>
                <input
                  type="month"
                  value={processMonth}
                  onChange={(e) => {
                    const value = e.target.value;
                    setProcessMonth(value);
                    const { startISO, endISO } = getRangeFromMonthValue(value);
                    setPayPeriodStart(startISO);
                    setPayPeriodEnd(endISO);
                  }}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-gray-600 mb-1">Configured Gross Salary</label>
                  <div className="w-full border border-gray-200 bg-gray-50 rounded-lg px-3 py-2 text-gray-800">
                    {(() => {
                      const emp = employees.find((e:any) => e.id === selectedEmployeeId);
                      const salary = emp?.grossSalary ? Number(emp.grossSalary) : 0;
                      return salary ? (settings?.currency || 'KES') + ' ' + salary.toLocaleString() : 'Not set';
                    })()}
                  </div>
                </div>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setShowProcessSingleModal(false)}
                className="px-4 py-2 bg-gray-200 rounded-lg text-gray-700"
                disabled={processingSingle}
              >
                Cancel
              </button>
              <button
                onClick={handleProcessPayrollSingle}
                className="px-4 py-2 bg-gradient-to-r from-red-600 to-red-400 text-white rounded-lg"
                disabled={processingSingle || !selectedEmployeeId}
              >
                {processingSingle ? 'Processing…' : 'Process Payroll'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Initialize Default Deductions Dialog */}
      {showInitializeDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-8">
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-gradient-to-br from-[#9d6a0d] to-[#e6b42b] rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="text-2xl font-bold text-gray-900 mb-2">Initialize Default Deductions</h3>
              <p className="text-gray-600 text-sm">This will create default Kenyan statutory deductions for your company:</p>
            </div>
            
            <div className="space-y-3 mb-6 bg-gray-50 p-4 rounded-lg">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 bg-[#9d6a0d] rounded-full"></div>
                <span className="text-gray-700 font-medium">PAYE (Pay As You Earn Tax)</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 bg-[#9d6a0d] rounded-full"></div>
                <span className="text-gray-700 font-medium">NSSF (National Social Security Fund)</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 bg-[#9d6a0d] rounded-full"></div>
                <span className="text-gray-700 font-medium">SHIF (Social Health Insurance Fund)</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 bg-[#9d6a0d] rounded-full"></div>
                <span className="text-gray-700 font-medium">Housing Levy</span>
              </div>
            </div>
            
            <p className="text-sm text-gray-600 mb-6">You can enable or disable these deductions anytime using the toggle switches.</p>
            
            <div className="flex gap-3">
              <button
                onClick={() => setShowInitializeDialog(false)}
                disabled={initializing}
                className="flex-1 px-6 py-3 bg-gray-200 text-gray-700 font-semibold rounded-lg hover:bg-gray-300 transition disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleInitializeDeductions}
                disabled={initializing}
                className="flex-1 px-6 py-3 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg hover:shadow-lg transition disabled:opacity-50"
              >
                {initializing ? 'Initializing...' : 'Initialize'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
