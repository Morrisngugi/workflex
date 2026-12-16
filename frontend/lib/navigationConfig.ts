export interface MenuItem {
  name: string;
  href: string;
  icon: string;
  description?: string;
}

// Role-based navigation configuration
export const roleMenuConfig: Record<string, MenuItem[]> = {
  system_admin: [
    { name: "Dashboard", href: "/dashboard", icon: "📊", description: "System overview" },
    { name: "Companies", href: "/dashboard/companies", icon: "🏢", description: "Manage companies" },
    { name: "Settings", href: "/dashboard/settings", icon: "⚙️", description: "System settings" },
  ],

  ceo: [
    { name: "Executive Dashboard", href: "/dashboard", icon: "📊", description: "Executive summary" },
    { name: "My Attendance", href: "/dashboard/my-attendance", icon: "⏱️", description: "Clock in or out" },
    { name: "Employees", href: "/dashboard/employees", icon: "👥", description: "Employee directory" },
    { name: "Shift Management", href: "/dashboard/shifts", icon: "🕒", description: "Configure employee shifts" },
    { name: "Payroll Overview", href: "/dashboard/payroll", icon: "💰", description: "Payroll status" },
    { name: "Leave Requests", href: "/dashboard/leave", icon: "🏖️", description: "Leave approvals" },
    { name: "CEO Reports", href: "/dashboard/reports/ceo", icon: "📈", description: "CEO analytics & trends" },
    { name: "Settings", href: "/dashboard/settings", icon: "⚙️", description: "Company settings" },
  ],

  managing_director: [
    { name: "Executive Dashboard", href: "/dashboard", icon: "📊", description: "Executive summary" },
    { name: "My Attendance", href: "/dashboard/my-attendance", icon: "⏱️", description: "Clock in or out" },
    { name: "Employees", href: "/dashboard/employees", icon: "👥", description: "Employee directory" },
    { name: "Shift Management", href: "/dashboard/shifts", icon: "🕒", description: "Configure employee shifts" },
    { name: "Attendance", href: "/dashboard/attendance", icon: "📅", description: "Attendance tracking" },
    { name: "Leave Requests", href: "/dashboard/leave", icon: "🏖️", description: "Leave approvals" },
    { name: "CEO Reports", href: "/dashboard/reports/ceo", icon: "📈", description: "CEO analytics & trends" },
    { name: "Payroll Overview", href: "/dashboard/payroll", icon: "💰", description: "Payroll status" },
    { name: "Settings", href: "/dashboard/settings", icon: "⚙️", description: "Company settings" },
  ],

  cfo: [
    { name: "Financial Dashboard", href: "/dashboard", icon: "💼", description: "Financial summary" },
    { name: "My Attendance", href: "/dashboard/my-attendance", icon: "⏱️", description: "Clock in or out" },
    { name: "Payroll Processing", href: "/dashboard/payroll", icon: "💰", description: "Payroll pipeline" },
    { name: "Employees", href: "/dashboard/employees", icon: "👥", description: "Employee directory" },
    { name: "Settings", href: "/dashboard/settings", icon: "⚙️", description: "Settings" },
  ],

  finance_manager: [
    { name: "Finance Dashboard", href: "/dashboard", icon: "💼", description: "Finance overview" },
    { name: "My Attendance", href: "/dashboard/my-attendance", icon: "⏱️", description: "Clock in or out" },
    { name: "Payroll Processing", href: "/dashboard/payroll", icon: "💰", description: "Payroll pipeline" },
    { name: "Deductions", href: "/dashboard/payroll?tab=deductions", icon: "📋", description: "Deduction management" },
    { name: "Settings", href: "/dashboard/settings", icon: "⚙️", description: "Settings" },
  ],

  hr_manager: [
    { name: "HR Dashboard", href: "/dashboard", icon: "📊", description: "HR overview" },
    { name: "My Attendance", href: "/dashboard/my-attendance", icon: "⏱️", description: "Clock in or out" },
    { name: "Employees", href: "/dashboard/employees", icon: "👥", description: "Employee management" },
    { name: "Shift Management", href: "/dashboard/shifts", icon: "🕒", description: "Configure employee shifts" },
    { name: "Attendance", href: "/dashboard/attendance", icon: "📅", description: "Attendance tracking" },
    { name: "Leave Management", href: "/dashboard/leave", icon: "🏖️", description: "Leave approvals" },
    { name: "Payroll", href: "/dashboard/payroll", icon: "💰", description: "Payroll processing" },
    { name: "Documents", href: "/dashboard/documents", icon: "📄", description: "HR documents" },
    { name: "HR Reports", href: "/dashboard/reports", icon: "📈", description: "HR analytics" },
    { name: "Settings", href: "/dashboard/settings", icon: "⚙️", description: "Settings" },
  ],

  hr_officer: [
    { name: "HR Dashboard", href: "/dashboard", icon: "📊", description: "HR overview" },
    { name: "My Attendance", href: "/dashboard/my-attendance", icon: "⏱️", description: "Clock in or out" },
    { name: "Employees", href: "/dashboard/employees", icon: "👥", description: "Employee management" },
    { name: "Shift Management", href: "/dashboard/shifts", icon: "🕒", description: "Configure employee shifts" },
    { name: "Attendance", href: "/dashboard/attendance", icon: "📅", description: "Attendance tracking" },
    { name: "Leave Requests", href: "/dashboard/leave", icon: "🏖️", description: "Leave requests" },
    { name: "Documents", href: "/dashboard/documents", icon: "📄", description: "HR documents" },
  ],

  payroll_officer: [
    { name: "Payroll Dashboard", href: "/dashboard", icon: "💰", description: "Payroll overview" },
    { name: "My Attendance", href: "/dashboard/my-attendance", icon: "⏱️", description: "Clock in or out" },
    { name: "Payroll Processing", href: "/dashboard/payroll", icon: "⚙️", description: "Process payroll" },
    { name: "Employees", href: "/dashboard/employees", icon: "👥", description: "Employee info" },
  ],

  accountant: [
    { name: "Finance Dashboard", href: "/dashboard", icon: "📊", description: "Finance overview" },
    { name: "My Attendance", href: "/dashboard/my-attendance", icon: "⏱️", description: "Clock in or out" },
    { name: "Payroll Reports", href: "/dashboard/payroll", icon: "💰", description: "Payroll reports" },
  ],

  department_head: [
    { name: "Department Dashboard", href: "/dashboard", icon: "📊", description: "Department overview" },
    { name: "My Attendance", href: "/dashboard/my-attendance", icon: "⏱️", description: "Clock in or out" },
    { name: "Team Members", href: "/dashboard/employees", icon: "👥", description: "Team members" },
    { name: "Attendance", href: "/dashboard/attendance", icon: "📅", description: "Team attendance" },
    { name: "Leave Approvals", href: "/dashboard/leave", icon: "🏖️", description: "Leave approvals" },
  ],

  employee: [
    { name: "My Dashboard", href: "/employee", icon: "📊", description: "My overview" },
    { name: "Payslips", href: "/employee/payslips", icon: "📄", description: "View payslips" },
    { name: "Leave Requests", href: "/employee/leave", icon: "🏖️", description: "Request leave" },
    { name: "Attendance", href: "/employee/attendance", icon: "📅", description: "My attendance" },
    { name: "Profile", href: "/employee/profile", icon: "👤", description: "Update profile" },
  ],
};

// Get menu items for a role
export function getMenuForRole(role: string | undefined): MenuItem[] {
  if (!role) return [];
  return roleMenuConfig[role] || [];
}

// Get dashboard title for role
export function getDashboardTitleForRole(role: string | undefined): string {
  const titles: Record<string, string> = {
    system_admin: "System Admin Dashboard",
    ceo: "Executive Dashboard",
    managing_director: "Executive Dashboard",
    cfo: "Financial Dashboard",
    finance_manager: "Finance Dashboard",
    hr_manager: "HR Dashboard",
    hr_officer: "HR Dashboard",
    payroll_officer: "Payroll Dashboard",
    accountant: "Finance Dashboard",
    department_head: "Department Dashboard",
    employee: "Employee Dashboard",
  };
  return titles[role || ""] || "Dashboard";
}

// Get default dashboard route for role
export function getDefaultDashboardRoute(role: string | undefined): string {
  const executiveRoles = ["ceo", "managing_director", "cfo"];
  const financeRoles = ["finance_manager", "accountant"];
  const hrRoles = ["hr_manager", "hr_officer"];

  if (executiveRoles.includes(role || "")) return "/dashboard";
  if (financeRoles.includes(role || "")) return "/dashboard";
  if (hrRoles.includes(role || "")) return "/dashboard";
  if (role === "department_head") return "/dashboard";
  if (role === "employee") return "/employee";
  if (role === "system_admin") return "/dashboard";

  return "/dashboard";
}
