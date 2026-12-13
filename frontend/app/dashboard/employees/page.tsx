"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { apiClient, getProfileImageUrl } from "@/lib/api";
import { User, CreateEmployeeRequest, UpdateEmployeeRequest, AllowanceType } from "@/lib/types";
import { formatCurrency } from "@/lib/currencyUtils";
import { filterAndSortEmployees, type EmployeeSortField } from "@/lib/employeeListUtils";
import AllowanceManager from "../components/AllowanceManager";
import SalaryCalculator from "../components/SalaryCalculator";
import { 
  hasPermission, 
  Permission, 
  UserRole,
  canManageEmployees,
  getRoleName
} from "@/lib/permissions";

// Helper function to determine role badge color
const getRoleBadgeColor = (role: string): string => {
  const executiveRoles = ['ceo', 'managing_director', 'cfo'];
  const managementRoles = ['finance_manager', 'hr_manager', 'department_head'];
  const specializedRoles = ['hr_officer', 'accountant', 'payroll_officer'];
  
  if (role === 'system_admin') return 'bg-purple-100 text-purple-800 border border-purple-200';
  if (executiveRoles.includes(role)) return 'bg-gradient-to-r from-[#ffe55c]/40 to-[#e6b42b]/40 text-[#9d6a0d] border border-[#e6b42b]/60 font-semibold';
  if (managementRoles.includes(role)) return 'bg-gradient-to-r from-[#ffe55c]/30 to-[#e6b42b]/30 text-[#9d6a0d] border border-[#e6b42b]/50';
  if (specializedRoles.includes(role)) return 'bg-blue-100 text-blue-800 border border-blue-200';
  return 'bg-green-100 text-green-800 border border-green-200';
};

// Helper function to format date for HTML input (YYYY-MM-DD format)
const formatDateForInput = (dateString: string | null | undefined): string => {
  if (!dateString) return '';
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  } catch {
    return '';
  }
};

export default function EmployeesPage() {
  const searchParams = useSearchParams();
  const [employees, setEmployees] = useState<User[]>([]);
  const [inactiveEmployees, setInactiveEmployees] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<User | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [currentUserRole, setCurrentUserRole] = useState<UserRole | undefined>();
  const [showNewEmployeePassword, setShowNewEmployeePassword] = useState(false);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [employeeSortField, setEmployeeSortField] = useState<EmployeeSortField>("name");
  const [employeeSortAscending, setEmployeeSortAscending] = useState(true);

  const visibleEmployees = useMemo(
    () => filterAndSortEmployees(employees, employeeSearch, employeeSortField, employeeSortAscending),
    [employees, employeeSearch, employeeSortField, employeeSortAscending]
  );
  const visibleInactiveEmployees = useMemo(
    () => filterAndSortEmployees(inactiveEmployees, employeeSearch, employeeSortField, employeeSortAscending),
    [inactiveEmployees, employeeSearch, employeeSortField, employeeSortAscending]
  );

  useEffect(() => {
    // Get current user role from localStorage
    const userStr = typeof window !== "undefined" ? localStorage.getItem("user") : null;
    if (userStr) {
      try {
        const userData = JSON.parse(userStr);
        setCurrentUserRole(userData.role as UserRole);
      } catch (error) {
      }
    }
    
    loadEmployees();

    // Check for viewId query parameter to auto-open employee details
    const viewId = searchParams?.get("viewId");
    if (viewId) {
      const employeeId = parseInt(viewId, 10);
      if (!isNaN(employeeId)) {
        loadEmployeeDetails(employeeId);
      }
    }
  }, [searchParams]);

  const loadEmployees = async () => {
    try {
      const data = await apiClient.getEmployees();
      setEmployees(data);
    } catch (error) {
    } finally {
      setLoading(false);
    }
  };

  const loadInactiveEmployees = async () => {
    try {
      const data = await apiClient.getInactiveEmployees();
      setInactiveEmployees(data.employees);
      setShowInactive(true);
    } catch (error) {
      alert("Failed to load inactive employees");
    }
  };

  const loadEmployeeDetails = async (employeeId: number) => {
    try {
      const response = await apiClient.getEmployee(employeeId);
      const fullEmployee = (response as any).employee || response;
      setSelectedEmployee(fullEmployee);
      setEditMode(false);
    } catch (error: any) {
      console.error("Failed to load employee details:", error);
    }
  };

  const handleCreateEmployee = async (data: CreateEmployeeRequest) => {
    try {
      await apiClient.createEmployee(data);
      await loadEmployees();
      setShowCreateModal(false);
    } catch (error: any) {
      throw error; // Let modal handle error display
    }
  };

  const handleDeactivateEmployee = async (id: number) => {
    // Find the employee to deactivate
    const employee = employees.find(e => e.id === id);
    const userStr = typeof window !== "undefined" ? localStorage.getItem("user") : null;
    let currentUserId = null;
    let currentUserRoleStr = null;
    if (userStr) {
      try {
        const userData = JSON.parse(userStr);
        currentUserId = userData.id;
        currentUserRoleStr = userData.role;
      } catch {}
    }

    // CEO cannot deactivate self
    if (employee && employee.role === 'ceo' && employee.id === currentUserId) {
      alert("You cannot deactivate your own CEO account.");
      return;
    }
    // HR cannot deactivate self, CEO, managing director, or another HR manager
    if (currentUserRoleStr === 'hr_manager') {
      if (employee && (employee.role === 'ceo' || employee.role === 'managing_director' || employee.role === 'hr_manager' || employee.id === currentUserId)) {
        alert("HR cannot deactivate executives, HR users, or their own account.");
        return;
      }
    }
    // CEO cannot deactivate another CEO
    if (currentUserRoleStr === 'ceo' && employee && employee.role === 'ceo') {
      alert("A CEO cannot deactivate another CEO account.");
      return;
    }

    if (!confirm("Are you sure you want to deactivate this employee? They can be reactivated later.")) return;

    try {
      await apiClient.deactivateEmployee(id);
      await loadEmployees();
    } catch (error: any) {
      alert(error.message || "Failed to deactivate employee");
    }
  };

  const handleReactivateEmployee = async (id: number) => {
    if (!confirm("Are you sure you want to reactivate this employee?")) return;

    try {
      await apiClient.reactivateEmployee(id);
      await loadInactiveEmployees();
      await loadEmployees();
    } catch (error: any) {
      alert(error.message || "Failed to reactivate employee");
    }
  };

  const handleUpdateEmployee = async (id: number, data: any) => {
    try {
      await apiClient.updateEmployee(id, data);
      await loadEmployees();
      setSelectedEmployee(null);
      setEditMode(false);
    } catch (error: any) {
      throw error;
    }
  };

  const handleViewEmployee = async (employeeId: number) => {
    try {
      const response = await apiClient.getEmployee(employeeId);
      // The response has { employee: {...} } structure from backend
      const fullEmployee = (response as any).employee || response;
      setSelectedEmployee(fullEmployee);
    } catch (error: any) {
      alert(error.message || 'Failed to load employee details');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center space-y-4">
          <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          <div className="text-lg font-medium text-gray-600">Loading employees...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="px-2 sm:px-4 md:px-8">
      <div className="mb-6 mt-6 sm:mb-8 sm:mt-8 flex flex-col items-center text-center md:grid md:grid-cols-3 md:items-center gap-2 md:gap-0">
        <div className="hidden md:block"></div>
        <div className="w-full">
          <h1 className="text-2xl xs:text-3xl md:text-4xl font-extrabold bg-gradient-to-r from-gray-900 via-[#9d6a0d] to-gray-900 bg-clip-text text-transparent break-words leading-tight">
            User Management
          </h1>
          <p className="text-gray-600 mt-2 text-base sm:text-lg">Manage team members and access levels</p>
          {(hasPermission(currentUserRole, Permission.CREATE_EMPLOYEE) || currentUserRole === 'ceo') && (
            <div className="mt-4 md:hidden">
              <button
                onClick={() => setShowCreateModal(true)}
                className="w-full px-4 py-2 text-sm bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition-all duration-200 ease-in-out transform hover:scale-105 hover:shadow-lg flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Add User
              </button>
            </div>
          )}
        </div>
        {(hasPermission(currentUserRole, Permission.CREATE_EMPLOYEE) || currentUserRole === 'ceo') && (
          <div className="hidden md:flex justify-end items-center">
            <button
              onClick={() => setShowCreateModal(true)}
              className="px-4 py-2 text-sm bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition-all duration-200 ease-in-out transform hover:scale-105 hover:shadow-lg flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Add User
            </button>
          </div>
        )}
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <input
          type="search"
          value={employeeSearch}
          onChange={(event) => setEmployeeSearch(event.target.value)}
          placeholder="Search by name, email, or user ID"
          aria-label="Search employees by name, email, or user ID"
          className="w-full rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-900 outline-none focus:border-[#e6b42b] focus:ring-2 focus:ring-[#e6b42b]/30"
        />
        <select
          value={employeeSortField}
          onChange={(event) => setEmployeeSortField(event.target.value as EmployeeSortField)}
          aria-label="Sort employees by"
          className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-[#e6b42b] focus:ring-2 focus:ring-[#e6b42b]/30"
        >
          <option value="name">Sort by name</option>
          <option value="id">Sort by user ID</option>
          <option value="role">Sort by role</option>
          <option value="department">Sort by department</option>
          <option value="createdAt">Sort by date added</option>
        </select>
        <button
          type="button"
          onClick={() => setEmployeeSortAscending((ascending) => !ascending)}
          aria-label={`Sort ${employeeSortAscending ? "descending" : "ascending"}`}
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          {employeeSortAscending ? "Ascending ↑" : "Descending ↓"}
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-xl overflow-x-auto border border-gray-200">
        <table className="min-w-[860px] w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gradient-to-r from-gray-900 to-gray-800">
            <tr>
              <th className="px-4 sm:px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest whitespace-nowrap">User</th>
              <th className="px-4 sm:px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest whitespace-nowrap">Employee Number</th>
              <th className="px-4 sm:px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest whitespace-nowrap">Email</th>
              <th className="px-4 sm:px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest whitespace-nowrap">Role</th>
              <th className="px-4 sm:px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest whitespace-nowrap">Shift Category</th>
              <th className="px-4 sm:px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest whitespace-nowrap">Gross Salary</th>
              <th className="px-4 sm:px-6 py-4 text-left text-xs font-bold text-white uppercase tracking-widest whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {visibleEmployees.map((employee, index) => {
              const name = employee.name || 'N/A';
              const initials = name.split(' ').map((n: string) => n[0] || '').join('').slice(0, 2).toUpperCase() || 'NA';
              // Determine if Deactivate button should be disabled
              let deactivateDisabled = false;
              if (currentUserRole === 'ceo' && employee.role === 'ceo') {
                deactivateDisabled = true;
              }
              if (currentUserRole === 'hr_manager' && (employee.role === 'ceo' || employee.role === 'managing_director' || employee.role === 'hr_manager')) {
                deactivateDisabled = true;
              }
              return (
                <tr key={employee.id} className={`${index % 2 === 0 ? 'bg-white' : 'bg-gray-50'} hover:bg-[#ffe55c]/15 transition duration-200 border-b border-gray-100`}>
                  <td className="px-4 sm:px-6 py-4 whitespace-normal min-w-[180px]">
                    <div className="flex items-center min-w-0">
                      {employee.profileImageUrl ? (
                        <img 
                          src={getProfileImageUrl(employee.profileImageUrl) || ''} 
                          alt={name}
                          className="w-10 h-10 rounded-full object-cover shadow-sm"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#e6b42b] to-[#9d6a0d] text-white flex items-center justify-center font-medium shadow-sm">
                          {initials}
                        </div>
                      )}
                      <div className="ml-4 min-w-0">
                        <div className="text-sm font-medium text-gray-900 break-words">
                          {name}
                        </div>
                        
                      </div>
                    </div>
                  </td>
                  <td className="px-4 sm:px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-gray-700">
                      {employee.employeeNumber || <span className="text-gray-400 italic">Not set</span>}
                    </div>
                  </td>
                  <td className="px-4 sm:px-6 py-4 max-w-[220px] whitespace-normal break-words">
                    <div className="text-sm text-gray-700">{employee.email}</div>
                  </td>
                  <td className="px-4 sm:px-6 py-4 max-w-[160px] whitespace-normal">
                    <span className={`px-3 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${getRoleBadgeColor(employee.role)}`}>
                      {getRoleName(employee.role as any)}
                    </span>
                  </td>
                  <td className="px-4 sm:px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                    {employee.shiftCategory?.name || <span className="text-gray-400 italic">Unassigned</span>}
                  </td>
                  <td className="px-4 sm:px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                    {employee.grossSalary
                      ? formatCurrency(employee.grossSalary)
                      : <span className="text-gray-400">Not set</span>}
                  </td>
                  <td className="px-4 sm:px-6 py-4 whitespace-normal text-sm font-medium min-w-[130px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                      onClick={() => handleViewEmployee(employee.id)}
                      className="text-[#e6b42b] hover:text-[#9d6a0d] mr-4 transition duration-150 font-medium"
                    >
                      View
                    </button>
                      <button
                        onClick={() => handleDeactivateEmployee(employee.id)}
                        className={`text-orange-600 hover:text-orange-800 transition duration-150 font-medium ${deactivateDisabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                        disabled={deactivateDisabled}
                      >
                        Deactivate
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {employees.length === 0 && (
          <div className="p-6 text-center text-gray-500">No users found.</div>
        )}
        {employees.length > 0 && visibleEmployees.length === 0 && (
          <div className="p-6 text-center text-gray-500">No employees match your search.</div>
        )}
      </div>

      {/* View Inactive Employees Button */}
      {!showInactive && (
        <div className="mt-6 flex justify-center">
          <button
            onClick={loadInactiveEmployees}
            className="px-6 py-3 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition font-medium flex items-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
            View Inactive Users
          </button>
        </div>
      )}

      {/* Inactive Employees Table */}
      {showInactive && (
        <div className="mt-8">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-2xl font-bold text-gray-900">Inactive Users</h2>
            <button
              onClick={() => setShowInactive(false)}
              className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition font-medium"
            >
              Hide Inactive
            </button>
          </div>
          <div className="bg-white rounded-xl shadow-md overflow-hidden border border-gray-200">
            <table className="min-w-[720px] w-full divide-y divide-gray-200">
              <thead className="bg-gradient-to-r from-gray-50 to-gray-100">
                <tr>
                  <th className="px-4 sm:px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Name</th>
                  <th className="px-4 sm:px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Email</th>
                  <th className="px-4 sm:px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Phone</th>
                  <th className="px-4 sm:px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Position</th>
                  <th className="px-4 sm:px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Gross Salary</th>
                  <th className="px-4 sm:px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-100">
                {visibleInactiveEmployees.map((employee) => (
                  <tr key={employee.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-4 sm:px-6 py-4 whitespace-normal min-w-[180px]">
                      <div className="flex items-center min-w-0">
                        <div className="flex-shrink-0 h-10 w-10">
                          <div className="h-10 w-10 rounded-full bg-gray-200 flex items-center justify-center">
                            <span className="text-gray-500 font-medium text-sm">
                              {employee.name?.split(' ').map(n => n[0]).join('').toUpperCase() || '?'}
                            </span>
                          </div>
                        </div>
                        <div className="ml-4 min-w-0">
                          <div className="text-sm font-medium text-gray-900 break-words">{employee.name || 'N/A'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 sm:px-6 py-4 max-w-[220px] whitespace-normal break-words">
                      <div className="text-sm text-gray-700">{employee.email}</div>
                    </td>
                    <td className="px-4 sm:px-6 py-4 whitespace-normal text-sm text-gray-700">
                      {employee.phone || <span className="text-gray-400">N/A</span>}
                    </td>
                    <td className="px-4 sm:px-6 py-4 whitespace-normal text-sm text-gray-700">
                      {employee.position || <span className="text-gray-400">N/A</span>}
                    </td>
                    <td className="px-4 sm:px-6 py-4 whitespace-normal text-sm text-gray-700">
                      {employee.grossSalary
                        ? formatCurrency(employee.grossSalary)
                        : <span className="text-gray-400">Not set</span>}
                    </td>
                    <td className="px-4 sm:px-6 py-4 whitespace-normal text-sm font-medium min-w-[130px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                        onClick={() => handleViewEmployee(employee.id)}
                        className="text-[#e6b42b] hover:text-[#9d6a0d] mr-4 transition duration-150 font-medium"
                      >
                        View
                      </button>
                        <button
                          onClick={() => handleReactivateEmployee(employee.id)}
                          className="text-green-600 hover:text-green-800 transition duration-150 font-medium"
                        >
                          Reactivate
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {inactiveEmployees.length === 0 ? (
              <div className="p-6 text-center text-gray-500">No inactive employees found.</div>
            ) : visibleInactiveEmployees.length === 0 ? (
              <div className="p-6 text-center text-gray-500">No inactive employees match your search.</div>
            ) : null}
          </div>
        </div>
      )}

      {showCreateModal && (
        <CreateEmployeeModal
          onClose={() => setShowCreateModal(false)}
          onCreate={handleCreateEmployee}
          showNewEmployeePassword={showNewEmployeePassword}
          setShowNewEmployeePassword={setShowNewEmployeePassword}
        />
      )}

      {selectedEmployee && (
        <EmployeeDetailModal
          employee={selectedEmployee}
          onClose={() => {
            setSelectedEmployee(null);
            setEditMode(false);
          }}
          onUpdate={handleUpdateEmployee}
          editMode={editMode}
          setEditMode={setEditMode}
        />
      )}
    </div>
  );
}

function CreateEmployeeModal({
  onClose,
  onCreate,
  showNewEmployeePassword,
  setShowNewEmployeePassword,
}: {
  onClose: () => void;
  onCreate: (data: CreateEmployeeRequest) => Promise<void>;
  showNewEmployeePassword: boolean;
  setShowNewEmployeePassword: (value: boolean) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [companyPrefix, setCompanyPrefix] = useState("");
  const [employeeNumberSuffix, setEmployeeNumberSuffix] = useState("001");
  const [departments, setDepartments] = useState<any[]>([]);
  const [allowances, setAllowances] = useState<Array<{ allowanceType: AllowanceType; amount: number; customAllowanceName?: string; description?: string }>>([]);
  const [salaryData, setSalaryData] = useState<{ basicSalary: number; grossSalary: number; netSalary: number; salaryType: 'BASIC' | 'GROSS' | 'NET' } | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    watch,
  } = useForm<CreateEmployeeRequest & { position?: string; departmentId?: number; department?: string }>({
    defaultValues: {
      email: "",
      password: "",
      name: "",
      position: "",
      department: "",
      departmentId: undefined,
      annualLeaveBalance: 21,
      sickLeaveBalance: 14,
      dateOfJoining: new Date().toISOString().split('T')[0],
    },
  });

  useEffect(() => {
    // Fetch company info, employee number, and departments
    const fetchCompanyAndEmployeeNumber = async () => {
      try {
        // Fetch departments
        try {
          const depts = await apiClient.getDepartments();
          setDepartments(depts);
        } catch (error) {
        }

        const user = JSON.parse(localStorage.getItem("user") || "{}");
        if (user.companyId) {
          // Determine endpoint based on user role
          let company;
          if (user.role === 'hr_manager') {
            const companyResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}/hr/company`, {
              headers: {
                'Authorization': `Bearer ${localStorage.getItem('token')}`
              }
            });
            company = await companyResponse.json();
          } else {
            const companyResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}/admin/companies/${user.companyId}`, {
              headers: {
                'Authorization': `Bearer ${localStorage.getItem('token')}`
              }
            });
            company = await companyResponse.json();
          }
          // Handle both { company: ... } and flat response
          const companyData = company.company || company;
          setCompanyName(companyData.name);

          // Generate company initials (e.g., "Cab Yetu Kenya Limited" -> "CYKL")
          const initials = (companyData.name || "")
            .split(' ')
            .filter((word: string) => word.length > 0)
            .map((word: string) => word[0].toUpperCase())
            .join('');
          setCompanyPrefix(initials);

          // Fetch all employees to get the next number
          const employeesResponse = await apiClient.getEmployees();
          const employeesWithPrefix = employeesResponse.filter(
            (emp: any) => emp.employeeNumber && emp.employeeNumber.startsWith(initials)
          );

          let nextNumber = 1;
          if (employeesWithPrefix.length > 0) {
            const numbers = employeesWithPrefix
              .map((emp: any) => {
                const numPart = emp.employeeNumber.replace(initials, '');
                return parseInt(numPart) || 0;
              })
              .filter((num: number) => !isNaN(num));
            if (numbers.length > 0) {
              nextNumber = Math.max(...numbers) + 1;
            }
          }

          const suggestedSuffix = nextNumber.toString().padStart(3, '0');
          setEmployeeNumberSuffix(suggestedSuffix);
          setValue('employeeNumber', `${initials}${suggestedSuffix}`);
        }
      } catch (error) {
      }
    };

    fetchCompanyAndEmployeeNumber();
  }, [setValue]);

  const handleSuffixChange = (value: string) => {
    // Only allow digits and max 3 characters
    const filtered = value.replace(/\D/g, '').slice(0, 3);
    setEmployeeNumberSuffix(filtered);
    setValue('employeeNumber', `${companyPrefix}${filtered}`);
  };

  const onSubmit = async (data: CreateEmployeeRequest) => {
    setLoading(true);
    setError("");
    try {
      // Include salary data and allowances
      const employeeData = {
        ...data,
        ...(salaryData && {
          basicSalary: salaryData.basicSalary,
          grossSalary: salaryData.grossSalary,
          netSalary: salaryData.netSalary,
          salaryType: salaryData.salaryType,
        }),
        allowances: allowances.length > 0 ? allowances : undefined,
      };
      await onCreate(employeeData);
    } catch (err: any) {
      setError(err.message || "Failed to create user");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[200] p-4">
      <div className="bg-gradient-to-br from-white to-gray-50 rounded-2xl shadow-2xl p-8 max-w-4xl w-full max-h-[90vh] overflow-y-auto border border-gray-200">
        <div className="flex justify-between items-start mb-8">
          <div>
            <h2 className="text-3xl font-bold bg-gradient-to-r from-gray-900 via-[#9d6a0d] to-gray-900 bg-clip-text text-transparent">
              Add New User
            </h2>
            <p className="text-gray-600 mt-1">Create a new user profile with role-based access</p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors p-2 hover:bg-gray-100 rounded-full"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        
        {error && (
          <div className="mb-6 bg-red-50 border-l-4 border-red-500 p-4 rounded">
            <div className="flex items-start">
              <svg className="w-5 h-5 text-red-500 mt-0.5 mr-3 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
              <p className="text-red-700 text-sm font-medium">{error}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          {/* Personal Information */}
          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
            <div className="flex items-center gap-2 mb-4">
              <svg className="w-5 h-5 text-[#e6b42b]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              <h3 className="text-lg font-bold text-gray-900">Personal Information</h3>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  {...register("name", {
                    required: "Full name is required",
                    minLength: {
                      value: 2,
                      message: "Name must be at least 2 characters",
                    },
                  })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                />
                {errors.name && (
                  <p className="mt-1 text-sm text-red-600">{errors.name.message}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Employee Number
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={companyPrefix}
                    readOnly
                    className="w-24 px-3 py-2 border border-gray-300 rounded-lg bg-gray-100 text-gray-600 font-semibold text-center"
                  />
                  <input
                    type="text"
                    value={employeeNumberSuffix}
                    onChange={(e) => handleSuffixChange(e.target.value)}
                    placeholder="001"
                    maxLength={3}
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                  />
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  Format: {companyPrefix}{employeeNumberSuffix} (prefix locked, edit last 3 digits)
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Email *
                </label>
                <input
                  type="email"
                  {...register("email", {
                    required: "Email is required",
                    pattern: {
                      value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                      message: "Please enter a valid email address",
                    },
                  })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                />
                {errors.email && (
                  <p className="mt-1 text-sm text-red-600">{errors.email.message}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  {...register("phone")}
                  placeholder="e.g., +254712345678"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Date Joined *
                </label>
                <div className="flex gap-2">
                  <input
                    type="date"
                    {...register("dateOfJoining", {
                      required: "Date joined is required",
                      validate: (value) => {
                        if (!value) return "Date is required";
                        const date = new Date(value);
                        if (isNaN(date.getTime())) return "Invalid date format";
                        return true;
                      },
                    })}
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                    placeholder="YYYY-MM-DD"
                  />
                </div>
                {errors.dateOfJoining && (
                  <p className="mt-1 text-sm text-red-600">{errors.dateOfJoining.message}</p>
                )}
                <p className="mt-1 text-xs text-gray-500">Use calendar picker or type date as YYYY-MM-DD (e.g., 2025-01-15)</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Password *
                </label>
                <div className="relative">
                  <input
                    type={showNewEmployeePassword ? "text" : "password"}
                    {...register("password", {
                      required: "Password is required",
                      minLength: {
                        value: 6,
                        message: "Password must be at least 6 characters",
                      },
                    })}
                    className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewEmployeePassword(!showNewEmployeePassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 transition"
                    aria-label={showNewEmployeePassword ? "Hide password" : "Show password"}
                  >
                    {showNewEmployeePassword ? (
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                      </svg>
                    ) : (
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    )}
                  </button>
                </div>
                {errors.password && (
                  <p className="mt-1 text-sm text-red-600">{errors.password.message}</p>
                )}
              </div>

              {/* Job Information */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Position/Job Title
                </label>
                <input
                  type="text"
                  {...register("position")}
                  placeholder="e.g., Software Engineer"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Department *
                </label>
                <select
                  {...register("departmentId", {
                    required: "Department is required. Every employee must be assigned to a department",
                    valueAsNumber: true,
                  })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                  disabled={departments.length === 0}
                >
                  <option value="">-- Select a Department --</option>
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </select>
                {errors.departmentId && (
                  <p className="mt-1 text-sm text-red-600">{errors.departmentId.message as string}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Role/Position Level *
                </label>
                <select
                  {...register("role", { required: "Role is required" })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                >
                  <option value="employee">Employee (General Staff)</option>
                  <option value="department_head">Department Head</option>
                  <option value="hr_officer">HR Officer</option>
                  <option value="hr_manager">HR Manager</option>
                  <option value="payroll_officer">Payroll Officer</option>
                  <option value="accountant">Accountant</option>
                  <option value="finance_manager">Finance Manager</option>
                  <option value="cfo">CFO (Chief Financial Officer)</option>
                  <option value="ceo">CEO</option>
                  <option value="managing_director">Managing Director</option>
                </select>
                {errors.role && (
                  <p className="mt-1 text-sm text-red-600">{errors.role.message}</p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  Select the organizational role for payroll approval and system access
                </p>
              </div>
            </div>
          </div>

          {/* Statutory Information */}
          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
            <div className="flex items-center gap-2 mb-4">
              <svg className="w-5 h-5 text-[#e6b42b]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <h3 className="text-lg font-bold text-gray-900">Statutory Information</h3>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  National ID
                </label>
                <input
                  type="text"
                  {...register("nationalId")}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  KRA PIN
                </label>
                <input
                  type="text"
                  {...register("kraPin")}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  NSSF Number
                </label>
                <input
                  type="text"
                  {...register("nssfNumber")}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  NHIF Number
                </label>
                <input
                  type="text"
                  {...register("nhifNumber")}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                />
              </div>
            </div>
          </div>

          {/* Financial Information */}
          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
            <div className="flex items-center gap-2 mb-4">
              <svg className="w-5 h-5 text-[#e6b42b]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
              </svg>
              <h3 className="text-lg font-bold text-gray-900">Bank Details</h3>
            </div>
            <div className="space-y-4">
                <h4 className="text-md font-semibold text-gray-800 mb-4">Bank Details</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Bank Name
                    </label>
                    <input
                      type="text"
                      {...register("bankName")}
                      placeholder="e.g., Kenya Commercial Bank"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Account Name
                    </label>
                    <input
                      type="text"
                      {...register("bankAccountName")}
                      placeholder="Name on account"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Account Number
                    </label>
                    <input
                      type="text"
                      {...register("bankAccountNumber")}
                      placeholder="e.g., 0123456789"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                    />
                  </div>
                </div>
              </div>
          </div>

          {/* Allowances Section */}
          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
            <div className="flex items-center gap-2 mb-4">
              <svg className="w-5 h-5 text-[#e6b42b]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <h3 className="text-lg font-bold text-gray-900">Allowances</h3>
            </div>
            <AllowanceManager
              mode="create"
              onAllowancesChange={setAllowances}
              initialAllowances={allowances}
            />
          </div>

          {/* Salary Calculator Section */}
          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
            <div className="flex items-center gap-2 mb-4">
              <svg className="w-5 h-5 text-[#e6b42b]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
              </svg>
              <h3 className="text-lg font-bold text-gray-900">Salary Calculation</h3>
            </div>
            <SalaryCalculator
              mode="create"
              allowances={allowances}
              onSalaryCalculated={setSalaryData}
            />
          </div>

          <div className="flex justify-end space-x-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-5 py-2.5 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "Creating..." : "Create User"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EmployeeDetailModal({
  employee,
  onClose,
  onUpdate,
  editMode,
  setEditMode,
}: {
  employee: User;
  onClose: () => void;
  onUpdate: (id: number, data: any) => Promise<void>;
  editMode: boolean;
  setEditMode: (mode: boolean) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [tempPassword, setTempPassword] = useState("");
  const [resetting, setResetting] = useState(false);
  const [allowances, setAllowances] = useState<Array<{ allowanceType: AllowanceType; amount: number; customAllowanceName?: string; description?: string }>>([]);
  const [calculatedSalary, setCalculatedSalary] = useState<{ basicSalary: number; grossSalary: number; netSalary: number; salaryType: 'BASIC' | 'GROSS' | 'NET' } | null>(null);
  const [companyPrefix, setCompanyPrefix] = useState<string>('');
  const [employeeNumberSuffix, setEmployeeNumberSuffix] = useState<string>('');
  const employeeName = employee.name || 'N/A';
  
  const { register, handleSubmit, formState: { errors }, setValue, watch } = useForm<UpdateEmployeeRequest & { departmentId?: number; department?: string }>({
    defaultValues: {
      name: employee.name || '',
      email: employee.email || '',
      phone: employee.phone || '',
      role: employee.role || 'employee',
      employeeNumber: employee.employeeNumber || '',
      nationalId: employee.nationalId || '',
      kraPin: employee.kraPin || '',
      nssfNumber: employee.nssfNumber || '',
      nhifNumber: employee.nhifNumber || '',
      grossSalary: employee.grossSalary || 0,
      bankName: employee.bankName || '',
      bankAccountNumber: employee.bankAccountNumber || '',
      bankAccountName: employee.bankAccountName || '',
      dateOfJoining: formatDateForInput(employee.dateOfJoining),
      department: employee.department || '',
      departmentId: employee.departmentId || undefined,
    },
  });

  // Generate employee number if not provided
  useEffect(() => {
    if (!editMode || employee.employeeNumber) return;

    const fetchCompanyAndGenerateEmployeeNumber = async () => {
      try {
        const user = JSON.parse(localStorage.getItem("user") || "{}");
        if (user.companyId) {
          // Fetch company data
          let company;
          if (user.role === 'hr_manager') {
            const companyResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}/hr/company`, {
              headers: {
                'Authorization': `Bearer ${localStorage.getItem('token')}`
              }
            });
            company = await companyResponse.json();
          } else {
            const companyResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}/admin/companies/${user.companyId}`, {
              headers: {
                'Authorization': `Bearer ${localStorage.getItem('token')}`
              }
            });
            company = await companyResponse.json();
          }
          
          const companyData = company.company || company;

          // Generate company initials (e.g., "Cab Yetu Kenya Limited" -> "CYKL")
          const initials = (companyData.name || "")
            .split(' ')
            .filter((word: string) => word.length > 0)
            .map((word: string) => word[0].toUpperCase())
            .join('');
          setCompanyPrefix(initials);

          // Fetch all employees to get the next number
          const employeesResponse = await apiClient.getEmployees();
          const employeesWithPrefix = employeesResponse.filter(
            (emp: any) => emp.employeeNumber && emp.employeeNumber.startsWith(initials)
          );

          let nextNumber = 1;
          if (employeesWithPrefix.length > 0) {
            const numbers = employeesWithPrefix
              .map((emp: any) => {
                const numPart = emp.employeeNumber.replace(initials, '');
                return parseInt(numPart) || 0;
              })
              .filter((num: number) => !isNaN(num));
            if (numbers.length > 0) {
              nextNumber = Math.max(...numbers) + 1;
            }
          }

          const suggestedSuffix = nextNumber.toString().padStart(3, '0');
          setEmployeeNumberSuffix(suggestedSuffix);
          setValue('employeeNumber', `${initials}${suggestedSuffix}`);
        }
      } catch (error) {
        console.error('Error generating employee number:', error);
      }
    };

    fetchCompanyAndGenerateEmployeeNumber();
  }, [editMode, employee.employeeNumber]);

  const handleSuffixChange = (value: string) => {
    // Only allow digits and max 3 characters
    const filtered = value.replace(/\D/g, '').slice(0, 3);
    setEmployeeNumberSuffix(filtered);
    setValue('employeeNumber', `${companyPrefix}${filtered}`);
  };

  const onSubmit = async (data: any) => {
    setLoading(true);
    setError("");
    try {
      // If salary was calculated, include it in the update
      const updateData = calculatedSalary 
        ? {
            ...data,
            grossSalary: calculatedSalary.grossSalary,
            basicSalary: calculatedSalary.basicSalary,
            netSalary: calculatedSalary.netSalary,
            salaryType: calculatedSalary.salaryType,
          }
        : data;
      
      await onUpdate(employee.id, updateData);
    } catch (err: any) {
      setError(err.message || "Failed to update employee");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    setResetting(true);
    setError("");
    try {
      const response = await apiClient.resetEmployeePassword(employee.id);
      setTempPassword(response.temporaryPassword);
      setShowPasswordModal(true);
    } catch (err: any) {
      setError(err.message || "Failed to reset password");
    } finally {
      setResetting(false);
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(tempPassword);
    alert("Password copied to clipboard!");
  };

  if (editMode) {
    return (
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[200] p-4">
        <div className="bg-gradient-to-br from-white to-gray-50 rounded-2xl shadow-2xl p-8 max-w-4xl w-full max-h-[90vh] overflow-y-auto border border-gray-200">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-gray-900">Edit User</h2>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 transition text-3xl leading-none"
            >
              ×
            </button>
          </div>

          {error && (
            <div className="mb-4 bg-red-50 border-l-4 border-red-500 p-4 rounded">
              <p className="text-red-700 text-sm font-medium">{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3">Personal Information</h3>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Full Name <span className="text-red-500">*</span></label>
                  <input 
                    type="text" 
                    {...register("name", { required: "Name is required" })} 
                    placeholder="Enter full name"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900" 
                  />
                  {errors.name && <p className="mt-1 text-xs text-red-500">{errors.name.message as string}</p>}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email <span className="text-red-500">*</span></label>
                  <input 
                    type="email" 
                    {...register("email", { required: "Email is required" })} 
                    placeholder="user@company.com"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900" 
                  />
                  {errors.email && <p className="mt-1 text-xs text-red-500">{errors.email.message as string}</p>}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Phone Number</label>
                  <input 
                    type="tel" 
                    {...register("phone")} 
                    placeholder="+254 712 345 678"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900" 
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Date Joined</label>
                  <input 
                    type="date" 
                    {...register("dateOfJoining", {
                      validate: (value) => {
                        if (!value) return true; // Optional field
                        const date = new Date(value);
                        if (isNaN(date.getTime())) return "Invalid date format";
                        return true;
                      },
                    })} 
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900" 
                  />
                  <p className="mt-1 text-xs text-gray-500">Use calendar picker or type date as YYYY-MM-DD (e.g., 2025-01-15)</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Employee Number</label>
                  {employee.employeeNumber ? (
                    <input 
                      type="text" 
                      {...register("employeeNumber")} 
                      placeholder="e.g., EMP001"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900" 
                    />
                  ) : companyPrefix ? (
                    <div>
                      <div className="flex gap-2">
                        <div className="flex-1 flex items-center px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-700 font-semibold">
                          {companyPrefix}
                        </div>
                        <input
                          type="text"
                          value={employeeNumberSuffix}
                          onChange={(e) => handleSuffixChange(e.target.value)}
                          placeholder="001"
                          maxLength={3}
                          className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                        />
                      </div>
                      <p className="mt-1 text-xs text-gray-500">
                        Format: {companyPrefix}{employeeNumberSuffix} (prefix locked, edit last 3 digits)
                      </p>
                    </div>
                  ) : (
                    <input 
                      type="text" 
                      {...register("employeeNumber")} 
                      placeholder="e.g., EMP001"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900" 
                    />
                  )}
                  <p className="mt-1 text-xs text-gray-500">Unique identifier for payslips and reports</p>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3">Role & Access Level</h3>
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Role/Position Level <span className="text-red-500">*</span>
                  </label>
                  <select
                    {...register("role", { required: "Role is required" })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                  >
                    <option value="employee">Employee (General Staff)</option>
                    <option value="department_head">Department Head</option>
                    <option value="hr_officer">HR Officer</option>
                    <option value="hr_manager">HR Manager</option>
                    <option value="payroll_officer">Payroll Officer</option>
                    <option value="accountant">Accountant</option>
                    <option value="finance_manager">Finance Manager</option>
                    <option value="cfo">CFO (Chief Financial Officer)</option>
                    <option value="ceo">CEO</option>
                    <option value="managing_director">Managing Director</option>
                  </select>
                  {errors.role && (
                    <p className="mt-1 text-sm text-red-600">{errors.role.message as string}</p>
                  )}
                  <p className="mt-1 text-xs text-gray-500">
                    Change the organizational role for payroll approval and system access
                  </p>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3">Statutory Information</h3>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">National ID</label>
                  <input type="text" {...register("nationalId")} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">KRA PIN</label>
                  <input type="text" {...register("kraPin")} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">NSSF Number</label>
                  <input type="text" {...register("nssfNumber")} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">NHIF Number</label>
                  <input type="text" {...register("nhifNumber")} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent" />
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3">Bank Details</h3>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Bank Name</label>
                  <input type="text" {...register("bankName")} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Account Number</label>
                  <input type="text" {...register("bankAccountNumber")} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent" />
                </div>
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Account Name</label>
                  <input type="text" {...register("bankAccountName")} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent" />
                </div>
              </div>
            </div>

            {/* Allowances Section */}
            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3">Allowances</h3>
              <AllowanceManager
                mode="edit"
                employeeId={employee.id}
                onAllowancesChange={setAllowances}
              />
            </div>

            {/* Salary Calculator Section */}
            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3">Salary Calculation</h3>
              <SalaryCalculator
                mode="edit"
                employeeId={employee.id}
                allowances={allowances}
                onSalaryCalculated={setCalculatedSalary}
                currentBasicSalary={employee.basicSalary}
                currentGrossSalary={employee.grossSalary}
                currentNetSalary={employee.netSalary}
              />
            </div>

            <div className="flex justify-end space-x-3 pt-4">
              <button type="button" onClick={() => setEditMode(false)} disabled={loading} className="px-5 py-2.5 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition font-medium">
                Cancel
              </button>
              <button type="submit" disabled={loading} className="px-5 py-2.5 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition">
                {loading ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[200] p-4">
        <div className="bg-gradient-to-br from-white to-gray-50 rounded-2xl shadow-2xl p-8 max-w-4xl w-full max-h-[90vh] overflow-y-auto border border-gray-200">
          {/* Header */}
          <div className="flex justify-between items-start mb-8">
            <div className="flex items-start gap-4">
              {employee.profileImageUrl ? (
                <img 
                  src={getProfileImageUrl(employee.profileImageUrl) || ''} 
                  alt={employeeName}
                  className="w-20 h-20 rounded-full object-cover shadow-lg border-4 border-[#e6b42b]/20"
                />
              ) : (
                <div className="w-20 h-20 rounded-full bg-gradient-to-br from-[#e6b42b] to-[#9d6a0d] text-white flex items-center justify-center font-bold text-2xl shadow-lg border-4 border-[#e6b42b]/20">
                  {employeeName.split(' ').map((n: string) => n[0] || '').join('').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div>
                <h2 className="text-3xl font-bold bg-gradient-to-r from-gray-900 via-[#9d6a0d] to-gray-900 bg-clip-text text-transparent">
                  {employeeName}
                </h2>
                <p className="text-gray-600 mt-1">{employee.email}</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 transition-colors p-2 hover:bg-gray-100 rounded-full"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {error && (
            <div className="mb-6 bg-red-50 border-l-4 border-red-500 p-4 rounded">
              <p className="text-red-700 text-sm font-medium">{error}</p>
            </div>
          )}

          <div className="space-y-6">
            {/* Personal Information */}
            <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
              <div className="flex items-center gap-2 mb-4">
                <svg className="w-5 h-5 text-[#e6b42b]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                <h3 className="text-lg font-bold text-gray-900">Personal Information</h3>
              </div>
              <div className="grid grid-cols-3 gap-6">
                <FancyInfoItem label="Full Name" value={employeeName} icon="👤" />
                <FancyInfoItem label="Employee Number" value={employee.employeeNumber} icon="🔢" />
                <FancyInfoItem label="Email" value={employee.email} icon="✉️" />
                <FancyInfoItem 
                  label="Role" 
                  value={getRoleName(employee.role as any)}
                  icon="💼"
                />
              </div>
            </div>

            {/* Statutory Information */}
            <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
              <div className="flex items-center gap-2 mb-4">
                <svg className="w-5 h-5 text-[#e6b42b]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <h3 className="text-lg font-bold text-gray-900">Statutory Information</h3>
              </div>
              <div className="grid grid-cols-2 gap-6">
                <FancyInfoItem label="National ID" value={employee.nationalId} icon="🆔" />
                <FancyInfoItem label="KRA PIN" value={employee.kraPin} icon="📋" />
                <FancyInfoItem label="NSSF Number" value={employee.nssfNumber} icon="🏦" />
                <FancyInfoItem label="NHIF Number" value={employee.nhifNumber} icon="🏥" />
              </div>
            </div>

            {/* Salary Information */}
            <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
              <div className="flex items-center gap-2 mb-4">
                <svg className="w-5 h-5 text-[#e6b42b]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <h3 className="text-lg font-bold text-gray-900">Salary Information</h3>
              </div>
              <div className="grid grid-cols-3 gap-6 mb-4">
                <FancyInfoItem 
                  label="Basic Salary" 
                  value={employee.basicSalary ? formatCurrency(employee.basicSalary) : undefined}
                  icon="💵"
                />
                <FancyInfoItem 
                  label="Gross Salary" 
                  value={employee.grossSalary ? formatCurrency(employee.grossSalary) : undefined}
                  icon="💰"
                  highlight
                />
                <FancyInfoItem 
                  label="Net Salary" 
                  value={employee.netSalary ? formatCurrency(employee.netSalary) : undefined}
                  icon="💸"
                  highlight
                />
              </div>
              <div className="grid grid-cols-2 gap-6">
                <FancyInfoItem 
                  label="Salary Type" 
                  value={employee.salaryType ? employee.salaryType.toUpperCase() : undefined}
                  icon="📊"
                />
                <FancyInfoItem 
                  label="Total Allowances" 
                  value={employee.salaryStructure?.totalAllowances ? formatCurrency(employee.salaryStructure.totalAllowances) : undefined}
                  icon="➕"
                />
              </div>
            </div>

            {/* Allowances */}
            {employee.allowances && employee.allowances.length > 0 && (
              <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
                <div className="flex items-center gap-2 mb-4">
                  <svg className="w-5 h-5 text-[#e6b42b]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  <h3 className="text-lg font-bold text-gray-900">Allowances</h3>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  {employee.allowances.map((allowance: any) => (
                    <div key={allowance.id} className="bg-gradient-to-br from-green-50 to-green-100 rounded-lg p-4 border border-green-200">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-medium text-green-900">
                          {allowance.allowanceType === 'OTHER' && allowance.customAllowanceName 
                            ? allowance.customAllowanceName 
                            : allowance.allowanceType.replace(/_/g, ' ')}
                        </span>
                        {allowance.isActive && (
                          <span className="text-xs bg-green-600 text-white px-2 py-1 rounded-full">Active</span>
                        )}
                      </div>
                      <div className="text-2xl font-bold text-green-700">
                        {formatCurrency(allowance.amount)}
                      </div>
                      {allowance.description && (
                        <div className="text-xs text-green-600 mt-1">{allowance.description}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Salary Structure Details */}
            {employee.salaryStructure && (
              <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
                <div className="flex items-center gap-2 mb-4">
                  <svg className="w-5 h-5 text-[#e6b42b]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                  </svg>
                  <h3 className="text-lg font-bold text-gray-900">Salary Structure Breakdown</h3>
                  <span className="ml-auto text-xs text-gray-500">
                    Effective from: {new Date(employee.salaryStructure.effectiveFrom).toLocaleDateString()}
                  </span>
                </div>
                
                {/* Deductions */}
                {employee.salaryStructure.deductionBreakdown && employee.salaryStructure.deductionBreakdown.length > 0 && (
                  <div className="mb-4">
                    <h4 className="text-sm font-semibold text-gray-700 mb-3">Deductions</h4>
                    <div className="space-y-2">
                      {employee.salaryStructure.deductionBreakdown.map((deduction: any, idx: number) => (
                        <div key={idx} className="flex justify-between items-center bg-red-50 rounded-lg p-3 border border-red-100">
                          <div>
                            <span className="text-sm font-medium text-gray-900">{deduction.name}</span>
                            <span className="text-xs text-gray-500 ml-2">({deduction.deductionType})</span>
                          </div>
                          <span className="text-sm font-bold text-red-600">
                            - {formatCurrency(deduction.employeeDeduction)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="flex justify-between items-center mt-3 pt-3 border-t border-gray-200">
                      <span className="text-sm font-semibold text-gray-700">Total Deductions</span>
                      <span className="text-lg font-bold text-red-600">
                        {formatCurrency(employee.salaryStructure.totalDeductions)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Bank Details */}
            <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
              <div className="flex items-center gap-2 mb-4">
                <svg className="w-5 h-5 text-[#e6b42b]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                </svg>
                <h3 className="text-lg font-bold text-gray-900">Bank Details</h3>
              </div>
              <div className="grid grid-cols-2 gap-6">
                <FancyInfoItem label="Bank Name" value={employee.bankName} icon="🏛️" />
                <FancyInfoItem label="Account Number" value={employee.bankAccountNumber} icon="🔢" />
                <FancyInfoItem label="Account Name" value={employee.bankAccountName} icon="👤" />
              </div>
            </div>

            {/* Leave Balance */}
            <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
              <div className="flex items-center gap-2 mb-4">
                <svg className="w-5 h-5 text-[#e6b42b]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <h3 className="text-lg font-bold text-gray-900">Leave Balance</h3>
              </div>
              <div className="grid grid-cols-2 gap-6">
                <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg p-4 border border-blue-200">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-blue-900">Annual Leave</span>
                    <span className="text-2xl">🏖️</span>
                  </div>
                  <div className="text-3xl font-bold text-blue-700">{employee.annualLeaveBalance - employee.annualLeaveTaken}</div>
                  <div className="text-xs text-blue-600 mt-1">days remaining • {employee.annualLeaveTaken} taken</div>
                </div>
                <div className="bg-gradient-to-br from-green-50 to-green-100 rounded-lg p-4 border border-green-200">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-green-900">Sick Leave</span>
                    <span className="text-2xl">🤒</span>
                  </div>
                  <div className="text-3xl font-bold text-green-700">{employee.sickLeaveBalance - employee.sickLeaveTaken}</div>
                  <div className="text-xs text-green-600 mt-1">days remaining • {employee.sickLeaveTaken} taken</div>
                </div>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex justify-between items-center mt-8 pt-6 border-t border-gray-200">
            <div className="flex gap-3">
              <button
                onClick={handleResetPassword}
                disabled={resetting}
                className="px-5 py-2.5 bg-red-500 text-white font-semibold rounded-lg shadow-md hover:bg-red-600 transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                </svg>
                {resetting ? "Resetting..." : "Reset Password"}
              </button>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setEditMode(true)}
                className="px-5 py-2.5 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition"
              >
                Edit User
              </button>
              <button
                onClick={onClose}
                className="px-5 py-2.5 bg-gray-100 text-gray-700 font-medium rounded-lg hover:bg-gray-200 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Password Modal */}
      {showPasswordModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[130] p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full">
            <div className="text-center">
              <div className="mx-auto w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mb-4">
                <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="text-2xl font-bold text-gray-900 mb-2">Password Reset Successful</h3>
              <p className="text-gray-600 mb-6">The employee's password has been reset to:</p>
              
              <div className="bg-gray-50 border-2 border-dashed border-gray-300 rounded-lg p-4 mb-6">
                <code className="text-2xl font-bold text-[#9d6a0d]">{tempPassword}</code>
              </div>

              <p className="text-sm text-gray-500 mb-6">
                The employee will be required to change this password upon their next login.
              </p>

              <div className="flex gap-3">
                <button
                  onClick={copyToClipboard}
                  className="flex-1 px-5 py-2.5 bg-gray-100 text-gray-700 font-medium rounded-lg hover:bg-gray-200 transition flex items-center justify-center gap-2"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  Copy Password
                </button>
                <button
                  onClick={() => setShowPasswordModal(false)}
                  className="flex-1 px-5 py-2.5 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function FancyInfoItem({
  label,
  value,
  icon,
  highlight = false,
}: {
  label: string;
  value?: string;
  icon?: string;
  highlight?: boolean;
}) {
  return (
    <div className={`p-4 rounded-lg border ${highlight ? 'bg-gradient-to-br from-yellow-50 to-orange-50 border-yellow-200' : 'bg-gray-50 border-gray-200'}`}>
      <div className="flex items-center gap-2 mb-1">
        {icon && <span className="text-lg">{icon}</span>}
        <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">{label}</p>
      </div>
      <p className={`text-sm font-bold ${highlight ? 'text-[#9d6a0d]' : 'text-gray-900'}`}>
        {value || <span className="text-gray-400 font-normal">Not provided</span>}
      </p>
    </div>
  );
}
