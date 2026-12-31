import {
  User,
  Company,
  AttendanceRecord,
  LeaveRequest,
  Holiday,
  PayrollSetting,
  PayrollDeductionConfig,
  LoginRequest,
  LoginResponse,
  CreateEmployeeRequest,
  UpdateEmployeeRequest,
  AttendanceStats,
  Payslip,
  PayrollEligibilityEmployee,
  PayrollEligibilityState,
  PayrollEligiblePopulationPreview,
  PayrollWorkflowAssigneeOption,
  PayrollWorkflowDefinition,
  PayrollWorkflowStageInput,
  PayrollRunWorkflowSnapshot,
  PayrollWorkflowExecutionView,
} from "./types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

type AttendanceHistoryResponse = {
  attendanceRecords: Array<{
    id: number;
    date: string;
    checkIn: string;
    checkOut: string | null;
    totalHours: number;
    totalMinutes: number;
    status: string;
    isCurrentlyCheckedIn: boolean;
    lateEarlyStatusDisplay?: string;
    shift?: string | null;
    shiftCategory?: string | null;
    shiftName?: string | null;
    isFlexible?: boolean;
    lateMinutes?: number | null;
    earlyDepartureMinutes?: number | null;
  }>;
  durationIssues?: Array<{
    attendanceId: number;
    reason: "INVALID_TIMESTAMP" | "INVALID_INTERVAL";
  }>;
};

/**
 * URL STORAGE STRATEGY (Critical for multi-platform accessibility):
 * - Backend stores RELATIVE PATHS: /uploads/profiles/filename, /uploads/logos/filename
 * - Web Frontend uses this helper to prepend the base URL
 * - Android uses UrlBuilder utility with same logic
 * - Result: Consistent image URLs accessible across all platforms and deployments
 * 
 * Example:
 * - Database stores: /uploads/profiles/profile-123-1234567890.jpg
 * - API_URL: https://your-api.up.railway.app/api
 * - getImageBaseUrl(): https://your-api.up.railway.app
 * - Final URL: https://your-api.up.railway.app/uploads/profiles/profile-123-1234567890.jpg
 */

// Get base URL for images/uploads (without /api suffix)
export const getImageBaseUrl = () => {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";
  // Remove /api or /api/ suffix to get the base domain URL
  return apiUrl.replace(/\/api\/?$/, "");
};

// Get company logo from user object (handles both company.logo and companyLogo)
export const getCompanyLogoFromUser = (user: any): string | null | undefined => {
  // Try company.logo first (from profile/company relation)
  if (user?.company?.logo) {
    return user.company.logo;
  }
  // Fallback to companyLogo (from login response)
  if (user?.companyLogo) {
    return user.companyLogo;
  }
  return null;
};

// Encode URL for use as query parameter
const encodeUrlParam = (url: string): string => {
  return encodeURIComponent(url);
};

// Convert relative logo path to full URL
export const getLogoUrl = (logoPath: string | null | undefined): string => {
  if (!logoPath) return "/logo.png";
  
  // If it's a Cloudinary URL, convert to JPEG for better browser support and proxy through backend
  if (logoPath.includes("res.cloudinary.com")) {
    // Add Cloudinary transformation to convert to JPEG with quality 85
    const transformedUrl = logoPath.replace(
      '/upload/',
      '/upload/q_85,f_jpg/'
    );
    return `${getImageBaseUrl()}/api/images/proxy?url=${encodeUrlParam(transformedUrl)}`;
  }
  
  // If it's already an absolute URL (but not Cloudinary)
  if (logoPath.startsWith("http")) return logoPath;
  
  // Otherwise, construct from base URL (for relative paths)
  return `${getImageBaseUrl()}${logoPath}`;
};

// Convert relative profile image path to full URL
export const getProfileImageUrl = (imagePath: string | null | undefined): string | null => {
  if (!imagePath) return null;
  
  // If it's a Cloudinary URL, convert to JPEG for better browser support and proxy through backend
  if (imagePath.includes("res.cloudinary.com")) {
    // Add Cloudinary transformation to convert to JPEG with quality 85
    const transformedUrl = imagePath.replace(
      '/upload/',
      '/upload/q_85,f_jpg/'
    );
    return `${getImageBaseUrl()}/api/images/proxy?url=${encodeUrlParam(transformedUrl)}`;
  }
  
  // If it's already an absolute URL (but not Cloudinary)
  if (imagePath.startsWith("http")) return imagePath;
  
  // Otherwise, construct from base URL (for relative paths)
  return `${getImageBaseUrl()}${imagePath}`;
};


class ApiClient {
  private baseUrl: string;
  private token: string | null = null;
  private refreshPromise: Promise<boolean> | null = null;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
    // Try to load token from localStorage on client side
    if (typeof window !== "undefined") {
      this.token = localStorage.getItem("token");
    }
  }

  setToken(token: string) {
    this.token = token;
    if (typeof window !== "undefined") {
      localStorage.setItem("token", token);
    }
  }

  clearToken() {
    this.token = null;
    if (typeof window !== "undefined") {
      localStorage.removeItem("token");
    }
  }

  private async fetch<T>(
    endpoint: string,
    options: RequestInit = {},
    retryAfterRefresh = true
  ): Promise<T> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(options.headers as Record<string, string>),
    };

    if (this.token) {
      headers["Authorization"] = `Bearer ${this.token}`;
    }

    let response = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      headers,
      credentials: "include",
    });

    if (
      response.status === 401 &&
      retryAfterRefresh &&
      !endpoint.startsWith("/auth/login") &&
      !endpoint.startsWith("/auth/refresh") &&
      !endpoint.startsWith("/auth/forgot-password") &&
      !endpoint.startsWith("/auth/reset-password")
    ) {
      if (await this.refreshAccessToken()) {
        return this.fetch<T>(endpoint, options, false);
      }
    }

    if (!response.ok) {
      const error = await response.json().catch(() => ({
        message: "An error occurred",
      }));
      throw new Error(error.message || `HTTP error ${response.status}`);
    }

    if (response.status === 204) return undefined as T;
    return response.json();
  }

  private async refreshAccessToken(): Promise<boolean> {
    if (!this.refreshPromise) {
      this.refreshPromise = fetch(`${this.baseUrl}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ clientType: "web" }),
      })
        .then(async (response) => {
          if (!response.ok) return false;
          const data = await response.json();
          if (typeof data.accessToken !== "string" || !data.accessToken) return false;
          this.setToken(data.accessToken);
          return true;
        })
        .catch(() => false)
        .finally(() => {
          this.refreshPromise = null;
        });
    }
    return this.refreshPromise;
  }

  // Auth endpoints
  async login(credentials: LoginRequest): Promise<any> {
    // Use form-encoded POST to avoid CORS preflight (simple request)
    const formData = new URLSearchParams();
    formData.append('email', credentials.email);
    formData.append('password', credentials.password);
    formData.append('clientType', 'web');
    if (credentials.companyId) {
      formData.append('companyId', credentials.companyId.toString());
    }
    
    const response = await fetch(`${this.baseUrl}/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formData.toString(),
      credentials: "include",
    });

    const data = await response.json();

    // Handle company selector response (multiple companies with same email)
    // The backend returns 200 with companies array when user has multiple accounts
    if (response.status === 200 && data.companies && Array.isArray(data.companies) && data.companies.length > 0) {
      return {
        statusCode: 200,
        message: data.message,
        companies: data.companies
      };
    }

    if (!response.ok) {
      throw new Error(data.message || `HTTP error ${response.status}`);
    }

    return data;
  }

  async forgotPassword(email: string): Promise<{ message: string }> {
    return this.fetch<{ message: string }>(`/auth/forgot-password`, {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  }

  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    return this.fetch<{ message: string }>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, newPassword }),
    });
  }

  async logout(): Promise<void> {
    try {
      const headers: Record<string, string> = {};
      if (this.token) headers.Authorization = `Bearer ${this.token}`;

      const response = await fetch(`${this.baseUrl}/auth/logout`, {
        method: "POST",
        headers,
        credentials: "include",
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.message || `HTTP error ${response.status}`);
      }
    } finally {
      this.clearToken();
      if (typeof window !== "undefined") localStorage.removeItem("user");
    }
  }

  async getProfile(): Promise<User> {
    return this.fetch<User>("/auth/profile");
  }

  async getFinanceOverview(): Promise<any> {
    return this.fetch<any>("/reports/finance/overview");
  }

  // Employee endpoints (HR)
  async getEmployees(): Promise<User[]> {
    const response = await this.fetch<{ employees: User[] }>("/hr/employees");
    return response.employees;
  }

  async getEmployee(id: number): Promise<User> {
    return this.fetch<User>(`/hr/employees/${id}`);
  }

  async createEmployee(data: CreateEmployeeRequest): Promise<{ message: string; setupEmailSent: boolean; employee: User }> {
    return this.fetch<{ message: string; setupEmailSent: boolean; employee: User }>("/hr/employees", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateEmployee(id: number, data: UpdateEmployeeRequest): Promise<User> {
    return this.fetch<User>(`/hr/employees/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async deactivateEmployee(id: number): Promise<{ message: string }> {
    return this.fetch<{ message: string }>(`/hr/employees/${id}/deactivate`, {
      method: "PATCH",
    });
  }

  async reactivateEmployee(id: number): Promise<{ message: string }> {
    return this.fetch<{ message: string }>(`/hr/employees/${id}/reactivate`, {
      method: "PATCH",
    });
  }

  async getInactiveEmployees(): Promise<{ employees: User[] }> {
    return this.fetch<{ employees: User[] }>('/hr/employees/inactive');
  }

  async resetEmployeePassword(id: number): Promise<{ message: string }> {
    return this.fetch<{ message: string }>(`/hr/employees/${id}/reset-password`, {
      method: "POST",
    });
  }

  // Payroll endpoints
  async getPayrollDeductions(companyId: number): Promise<any[]> {
    const response = await this.fetch<{ deductions: any[] }>(`/payroll/deductions/${companyId}`);
    return response.deductions;
  }

  async toggleDeduction(companyId: number, deductionId: number): Promise<PayrollDeductionConfig> {
    return this.fetch<PayrollDeductionConfig>(`/payroll/deductions/${companyId}/${deductionId}/toggle`, {
      method: "PATCH",
    });
  }

  async getPayslips(companyId: number, params?: { startDate?: string; endDate?: string; employeeId?: number }): Promise<{ payslips: Payslip[]; count: number }> {
    let query = "";
    if (params) {
      const queryParams = new URLSearchParams();
      if (params.startDate) queryParams.append("startDate", params.startDate);
      if (params.endDate) queryParams.append("endDate", params.endDate);
      if (params.employeeId) queryParams.append("employeeId", params.employeeId.toString());
      if (queryParams.toString()) query = `?${queryParams.toString()}`;
    }
    return this.fetch<{ payslips: Payslip[]; count: number }>(`/payroll/payslips/${companyId}${query}`);
  }

  async getMyPayslips(): Promise<{ payslips: Payslip[]; count: number }> {
    return this.fetch<{ payslips: Payslip[]; count: number }>("/employee/my-payslips");
  }

  // Employee payslip download
  async downloadMyPayslip(payslipId: number): Promise<Blob> {
    const response = await fetch(`${this.baseUrl}/employee/payslips/${payslipId}/download`, {
      headers: {
        Authorization: `Bearer ${this.token}`,
      },
    });
    if (!response.ok) {
      throw new Error("Failed to download payslip");
    }
    return response.blob();
  }

  async downloadPayslip(payslipId: number): Promise<Blob> {
    // Standard endpoint: /payroll/payslips/{id}/download
    const response = await fetch(`${this.baseUrl}/payroll/payslips/${payslipId}/download`, {
      headers: {
        Authorization: `Bearer ${this.token}`,
      },
    });
    if (!response.ok) {
      throw new Error("Failed to download payslip");
    }
    return response.blob();
  }

  // Payroll Run endpoints (new multi-level approval system)
  async generatePayrollRun(data: { companyId: number; month: number; year: number; useAttendance?: boolean }): Promise<any> {
    return this.fetch<any>(`/payroll/runs/generate`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async getPayrollRuns(params?: { companyId?: number; status?: string; month?: number; year?: number; page?: number; limit?: number }): Promise<any> {
    let query = "";
    if (params) {
      const queryParams = new URLSearchParams();
      if (params.companyId) queryParams.append("companyId", params.companyId.toString());
      if (params.status) queryParams.append("status", params.status);
      if (params.month) queryParams.append("month", params.month.toString());
      if (params.year) queryParams.append("year", params.year.toString());
      if (params.page) queryParams.append("page", params.page.toString());
      if (params.limit) queryParams.append("limit", params.limit.toString());
      if (queryParams.toString()) query = `?${queryParams.toString()}`;
    }
    return this.fetch<any>(`/payroll/runs${query}`);
  }

  async getPayrollRun(id: number): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${id}`);
  }

  async getPayrollEligibility(companyId: number): Promise<{ employees: PayrollEligibilityEmployee[]; count: number }> {
    return this.fetch<{ employees: PayrollEligibilityEmployee[]; count: number }>(
      `/payroll/companies/${companyId}/eligibility`
    );
  }

  async previewEligiblePayrollPopulation(companyId: number): Promise<PayrollEligiblePopulationPreview> {
    return this.fetch<PayrollEligiblePopulationPreview>(
      `/payroll/companies/${companyId}/eligibility/preview`
    );
  }

  async updatePayrollEligibility(
    companyId: number,
    employeeId: number,
    data: { state: PayrollEligibilityState; expectedVersion: number; reason: string },
    idempotencyKey: string
  ): Promise<any> {
    return this.fetch<any>(`/payroll/companies/${companyId}/eligibility/${employeeId}`, {
      method: "PUT",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(data),
    });
  }

  async getPayrollWorkflowDefinitions(companyId: number): Promise<{
    definitions: PayrollWorkflowDefinition[];
    count: number;
  }> {
    return this.fetch(`/payroll-workflows/companies/${companyId}/workflows`);
  }

  async getPayrollWorkflowAssignees(companyId: number): Promise<{
    assignees: PayrollWorkflowAssigneeOption[];
    count: number;
  }> {
    return this.fetch(`/payroll-workflows/companies/${companyId}/workflow-assignees`);
  }

  async createPayrollWorkflow(
    companyId: number,
    data: { name: string; description?: string | null; stages: PayrollWorkflowStageInput[] }
  ): Promise<{ definition: PayrollWorkflowDefinition }> {
    return this.fetch(`/payroll-workflows/companies/${companyId}/workflows`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async createPayrollWorkflowVersion(
    companyId: number,
    workflowId: number
  ): Promise<{ definition: PayrollWorkflowDefinition }> {
    return this.fetch(`/payroll-workflows/companies/${companyId}/workflows/${workflowId}/versions`, {
      method: "POST",
    });
  }

  async updatePayrollWorkflowDraft(
    companyId: number,
    definitionId: number,
    data: {
      expectedRevision: number;
      name: string;
      description?: string | null;
      stages: PayrollWorkflowStageInput[];
    }
  ): Promise<{ definition: PayrollWorkflowDefinition }> {
    return this.fetch(`/payroll-workflows/companies/${companyId}/workflow-definitions/${definitionId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async activatePayrollWorkflow(
    companyId: number,
    definitionId: number,
    expectedRevision: number
  ): Promise<{ definition: PayrollWorkflowDefinition }> {
    return this.fetch(`/payroll-workflows/companies/${companyId}/workflow-definitions/${definitionId}/activate`, {
      method: "POST",
      body: JSON.stringify({ expectedRevision }),
    });
  }

  async archivePayrollWorkflow(
    companyId: number,
    definitionId: number,
    expectedRevision: number
  ): Promise<{ definition: PayrollWorkflowDefinition }> {
    return this.fetch(`/payroll-workflows/companies/${companyId}/workflow-definitions/${definitionId}/archive`, {
      method: "POST",
      body: JSON.stringify({ expectedRevision }),
    });
  }

  async getPayrollRunWorkflowSnapshot(
    payrollRunId: number
  ): Promise<{ snapshot: PayrollRunWorkflowSnapshot }> {
    return this.fetch(`/payroll-workflows/runs/${payrollRunId}/workflow-snapshot`);
  }

  async getPayrollWorkflowExecution(payrollRunId: number): Promise<{ execution: PayrollWorkflowExecutionView }> {
    return this.fetch(`/payroll-workflow-execution/runs/${payrollRunId}/execution`);
  }

  async startPayrollWorkflowExecution(payrollRunId: number, idempotencyKey: string): Promise<{ execution: PayrollWorkflowExecutionView }> {
    return this.fetch(`/payroll-workflow-execution/runs/${payrollRunId}/execution/start`, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
    });
  }

  async submitPayrollWorkflowDecision(
    payrollRunId: number,
    decision: "APPROVE" | "REJECT" | "RETURN_FOR_CORRECTION",
    expectedStageVersion: number,
    idempotencyKey: string,
    reason?: string,
    comment?: string
  ): Promise<{ execution: PayrollWorkflowExecutionView }> {
    return this.fetch(`/payroll-workflow-execution/runs/${payrollRunId}/execution/decisions`, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ decision, expectedStageVersion, reason, comment }),
    });
  }

  async submitPayrollWorkflowCorrection(
    payrollRunId: number,
    reason: string,
    idempotencyKey: string
  ): Promise<{ execution: PayrollWorkflowExecutionView }> {
    return this.fetch(`/payroll-workflow-execution/runs/${payrollRunId}/execution/corrections`, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ reason }),
    });
  }

  async reassignPayrollWorkflowStage(
    payrollRunId: number,
    stageOrder: number,
    oldAssigneeUserId: number,
    newAssigneeUserId: number,
    reason: string,
    expectedStageVersion: number,
    idempotencyKey: string
  ): Promise<{ execution: PayrollWorkflowExecutionView }> {
    return this.fetch(`/payroll-workflow-execution/runs/${payrollRunId}/execution/stages/${stageOrder}/reassign`, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ oldAssigneeUserId, newAssigneeUserId, reason, expectedStageVersion }),
    });
  }

  async reconcilePayrollPopulation(
    payrollRunId: number,
    employeeId: number,
    data: { expectedVersion: number; reason: string },
    idempotencyKey: string
  ): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${payrollRunId}/population/${employeeId}/reconcile`, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(data),
    });
  }

  async retryPayrollEmployee(payrollRunId: number, outcomeId: number): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${payrollRunId}/outcomes/${outcomeId}/retry`, {
      method: "POST",
    });
  }

  async resumePayrollRun(payrollRunId: number): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${payrollRunId}/resume`, {
      method: "POST",
    });
  }

  async submitForCEOApproval(payrollRunId: number, comments?: string): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${payrollRunId}/submit-ceo`, {
      method: "POST",
      body: JSON.stringify({ comments }),
    });
  }

  async approveByCEO(payrollRunId: number, comments?: string): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${payrollRunId}/approve-ceo`, {
      method: "POST",
      body: JSON.stringify({ comments }),
    });
  }

  async approveByFinance(payrollRunId: number, comments?: string): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${payrollRunId}/approve-finance`, {
      method: "POST",
      body: JSON.stringify( { comments }),
    });
  }

  async rejectPayrollRun(payrollRunId: number, reason: string): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${payrollRunId}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  }

  async sendBackForCorrection(payrollRunId: number, reason: string): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${payrollRunId}/send-back`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  }

  async getApprovalHistory(payrollRunId: number): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${payrollRunId}/approvals`);
  }

  async markAsProcessingPayment(payrollRunId: number, csvFilePath?: string): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${payrollRunId}/process-payment`, {
      method: "POST",
      body: JSON.stringify({ csvFilePath }),
    });
  }

  async markAsPaid(payrollRunId: number, bankPaymentReference: string): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${payrollRunId}/mark-paid`, {
      method: "POST",
      body: JSON.stringify({ bankPaymentReference }),
    });
  }

  async cancelPayrollRun(payrollRunId: number, reason?: string): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${payrollRunId}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  }

  async deletePayrollRun(payrollRunId: number): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${payrollRunId}`, {
      method: "DELETE",
    });
  }

  async updatePayrollItem(payrollRunId: number, itemId: number, updates: Partial<any>): Promise<any> {
    return this.fetch<any>(`/payroll/runs/${payrollRunId}/items/${itemId}`, {
      method: "PUT",
      body: JSON.stringify(updates),
    });
  }

  // Company endpoints
  async getCompany(): Promise<Company> {
    const response = await this.fetch<{ company: Company }>("/hr/company");
    return response.company;
  }

  async getCompanies(): Promise<Company[]> {
    const response = await this.fetch<{ companies: Company[] }>("/admin/companies");
    return response.companies;
  }

  async createCompany(data: any): Promise<any> {
    return this.fetch<any>("/admin/companies", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateCompany(data: Partial<Company>): Promise<Company> {
    return this.fetch<Company>("/hr/company", {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  // Attendance endpoints
  async getAttendanceRecords(date?: string): Promise<any> {
    const query = date ? `?date=${date}` : "";
    return this.fetch<any>(`/hr/attendance${query}`);
  }

  async getTodayAttendanceStats(): Promise<AttendanceStats> {
    return this.fetch<AttendanceStats>("/hr/attendance/today/stats");
  }

  async markAttendance(
    userId: number,
    data: { status: string; notes?: string }
  ): Promise<AttendanceRecord> {
    return this.fetch<AttendanceRecord>(`/hr/attendance/${userId}`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  // Employee endpoints (self-service)
  async employeeCheckIn(data?: { shiftId?: number; shiftStart?: string; shiftEnd?: string; latitude?: number; longitude?: number }): Promise<{ message: string; checkInTime: string; hoursLateOrEarly?: number }> {
    return this.fetch<{ message: string; checkInTime: string; hoursLateOrEarly?: number }>("/employee/check-in", {
      method: "POST",
      body: JSON.stringify(data || {})
    });
  }

  async getEmployeeCheckInAvailability(): Promise<{
    allowed: boolean;
    reason: string;
    clockInTime: string;
    clockOutTime: string;
    workingDays: string[];
    hasActiveSession?: boolean;
    activeSession?: {
      timestampIn?: string;
      workShiftName?: string | null;
      shiftStart?: string | null;
      shiftEnd?: string | null;
    } | null;
    availableShifts: Array<{ id?: number; name?: string; start: string | null; end: string | null; isFlexible?: boolean; gracePeriodMinutes?: number }>;
    openShifts: Array<{ id?: number; name?: string; start: string | null; end: string | null; isFlexible?: boolean; gracePeriodMinutes?: number }>;
    requiresShiftSelection: boolean;
    assignedCategory?: { id: number; name: string } | null;
    isOptionalAttendance?: boolean;
  }> {
    return this.fetch<{
      allowed: boolean;
      reason: string;
      clockInTime: string;
      clockOutTime: string;
      workingDays: string[];
      hasActiveSession?: boolean;
      activeSession?: {
        timestampIn?: string;
        workShiftName?: string | null;
        shiftStart?: string | null;
        shiftEnd?: string | null;
      } | null;
      availableShifts: Array<{ id?: number; name?: string; start: string | null; end: string | null; isFlexible?: boolean; gracePeriodMinutes?: number }>;
      openShifts: Array<{ id?: number; name?: string; start: string | null; end: string | null; isFlexible?: boolean; gracePeriodMinutes?: number }>;
      requiresShiftSelection: boolean;
      assignedCategory?: { id: number; name: string } | null;
      isOptionalAttendance?: boolean;
    }>("/employee/check-in/is-allowed");
  }

  async employeeCheckOut(data?: { latitude?: number; longitude?: number }): Promise<{ message: string; timestamp: string; hoursWorked: number }> {
    return this.fetch<{ message: string; timestamp: string; hoursWorked: number }>('/employee/check-out', {
      method: 'POST',
      body: JSON.stringify(data || {})
    });
  }

  async getEmployeeWeeklyAttendance(): Promise<{ presentDays: number; absentDays: number; leaveDays: number; totalWorkingDays: number; workingDays: string[] }> {
    return this.fetch<{ presentDays: number; absentDays: number; leaveDays: number; totalWorkingDays: number; workingDays: string[] }>("/employee/attendance/weekly");
  }

  async getEmployeeAttendanceHistory(limit = 30): Promise<AttendanceHistoryResponse> {
    return this.fetch<AttendanceHistoryResponse>(`/employee/attendance/history?limit=${limit}`);
  }

  async getShiftCategories(): Promise<{ categories: Array<any> }> {
    return this.fetch<{ categories: Array<any> }>("/shifts/categories");
  }

  async createShiftCategory(data: { name: string; description?: string }): Promise<any> {
    return this.fetch<any>("/shifts/categories", { method: "POST", body: JSON.stringify(data) });
  }

  async updateShiftCategory(id: number, data: { name?: string; description?: string | null; isActive?: boolean }): Promise<any> {
    return this.fetch<any>(`/shifts/categories/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async createWorkShift(categoryId: number, data: { name: string; startTime: string | null; endTime: string | null; isFlexible: boolean; gracePeriodMinutes: number }): Promise<any> {
    return this.fetch<any>(`/shifts/categories/${categoryId}/shifts`, { method: "POST", body: JSON.stringify(data) });
  }

  async updateWorkShift(id: number, data: { name?: string; startTime?: string | null; endTime?: string | null; isFlexible?: boolean; gracePeriodMinutes?: number; isActive?: boolean }): Promise<any> {
    return this.fetch<any>(`/shifts/shifts/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async assignEmployeeShiftCategory(employeeId: number, categoryId: number): Promise<{ message: string }> {
    return this.fetch<{ message: string }>(`/shifts/employees/${employeeId}/shift-category`, {
      method: "PUT",
      body: JSON.stringify({ categoryId })
    });
  }

  async getEmployeeShiftCategoryHistory(employeeId: number): Promise<{ history: Array<any> }> {
    return this.fetch<{ history: Array<any> }>(`/shifts/employees/${employeeId}/shift-category/history`);
  }

  async getEmployeeLeaveBalance(): Promise<{ annualLeaveBalance: number; sickLeaveBalance: number; annualLeavesUsed: number; sickLeavesUsed: number; annualLeavesPending: number; sickLeavesPending: number; annualLeavesAvailable: number; sickLeavesAvailable: number }> {
    return this.fetch<{ annualLeaveBalance: number; sickLeaveBalance: number; annualLeavesUsed: number; sickLeavesUsed: number; annualLeavesPending: number; sickLeavesPending: number; annualLeavesAvailable: number; sickLeavesAvailable: number }>("/employee/leave-balance");
  }

  async getMyLeaveRequests(): Promise<{ leaveRequests: Array<{ id: number; leaveType: string; startDate: string; endDate: string; days: number; reason: string; status: string; createdAt: string }> }> {
    return this.fetch<{ leaveRequests: Array<{ id: number; leaveType: string; startDate: string; endDate: string; days: number; reason: string; status: string; createdAt: string }> }>("/employee/leave-requests");
  }

  async createMyLeaveRequest(data: { type: string; startDate: string; endDate: string; reason: string }): Promise<{ message: string; leaveRequest: { id: number; type: string; startDate: string; endDate: string; status: string } }> {
    return this.fetch<{ message: string; leaveRequest: { id: number; type: string; startDate: string; endDate: string; status: string } }>("/employee/leave-requests", { method: "POST", body: JSON.stringify(data) });
  }

  async getEmployeeNotifications(): Promise<{ notifications: Array<{ id: number; title: string; message: string; type: string; isRead: boolean; createdAt: string }>; unreadCount: number }> {
    return this.fetch<{ notifications: Array<{ id: number; title: string; message: string; type: string; isRead: boolean; createdAt: string }>; unreadCount: number }>("/employee/notifications");
  }

  async markNotificationRead(id: number): Promise<{ message: string }> {
    return this.fetch<{ message: string }>(`/employee/notifications/${id}/read`, { method: "PUT" });
  }

  async markAllNotificationsRead(): Promise<{ message: string }> {
    return this.fetch<{ message: string }>("/employee/notifications/read-all", { method: "PUT" });
  }

  async updateEmployeeProfile(data: { name?: string; email?: string; phone?: string }): Promise<{ message: string; user: { id: number; name: string; email: string; phone?: string; role: string } }> {
    return this.fetch<{ message: string; user: { id: number; name: string; email: string; phone?: string; role: string } }>("/employee/profile", { method: "PUT", body: JSON.stringify(data) });
  }

  async updateEmployeeProfileWithImage(data: { name?: string; email?: string; phone?: string; profileImage?: File | null }): Promise<{ message: string; user: any }> {
    const formData = new FormData();
    if (data.name) formData.append('name', data.name);
    if (data.email) formData.append('email', data.email);
    if (data.phone) formData.append('phone', data.phone);
    if (data.profileImage) formData.append('profileImage', data.profileImage);

    const headers: Record<string, string> = {};
    if (this.token) {
      headers["Authorization"] = `Bearer ${this.token}`;
    }

    const response = await fetch(`${this.baseUrl}/employee/profile`, {
      method: "PUT",
      headers,
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({
        message: "An error occurred",
      }));
      throw new Error(error.message || `HTTP error ${response.status}`);
    }

    return response.json();
  }

  // Leave endpoints
  async getLeaveRequests(): Promise<{ leaveRequests: any[] }> {
    return this.fetch<{ leaveRequests: any[] }>("/hr/leave-requests");
  }

  async reviewLeaveRequest(
    id: number,
    status: "approved" | "rejected",
    rejectionReason?: string,
    approvedDays?: number,
    approvalReason?: string
  ): Promise<LeaveRequest> {
    const body: any = { status: status === "approved" ? "Approved" : "Rejected" };
    if (rejectionReason) {
      body.rejectionReason = rejectionReason;
    }
    if (status === "approved") {
      if (approvedDays !== undefined) {
        body.approvedDays = approvedDays;
      }
      if (approvalReason) {
        body.approvalReason = approvalReason;
      }
    }
    return this.fetch<LeaveRequest>(`/hr/leave-requests/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  }

  async editLeaveApproval(
    id: number,
    action: "edit" | "recall",
    newApprovedDays?: number,
    editReason?: string
  ): Promise<LeaveRequest> {
    const body: any = { action };
    if (action === "edit" && newApprovedDays !== undefined) {
      body.newApprovedDays = newApprovedDays;
    }
    if (editReason) {
      body.editReason = editReason;
    }
    return this.fetch<LeaveRequest>(`/hr/leave-requests/${id}/edit-approval`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  }

  // Holiday endpoints
  async getHolidays(): Promise<{ holidays: Holiday[] }> {
    return this.fetch<{ holidays: Holiday[] }>("/hr/holidays");
  }

  // Employee view: upcoming holidays
  async getUpcomingHolidays(): Promise<Holiday[]> {
    return this.fetch<Holiday[]>("/employee/holidays/upcoming");
  }

  async createHoliday(data: {
    name: string;
    date: Date | string;
  }): Promise<Holiday> {
    const body = {
      name: data.name,
      date: data.date instanceof Date ? data.date.toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' }) : data.date,
    };
    return this.fetch<Holiday>("/hr/holidays", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async deleteHoliday(id: number): Promise<{ message: string }> {
    return this.fetch<{ message: string }>(`/hr/holidays/${id}`, {
      method: "DELETE",
    });
  }

  // Leave Policy endpoints
  async getLeavePolices(): Promise<any[]> {
    return this.fetch<any[]>("/hr/leave-policies");
  }

  async createLeavePolicy(data: {
    leaveType: string;
    daysPerYear: number;
    description?: string;
    accrualPeriod?: string;
    isCarryoverAllowed?: boolean;
    maxCarryoverDays?: number;
    requiresApproval?: boolean;
    canRequestPartial?: boolean;
  }): Promise<any> {
    return this.fetch<any>("/hr/leave-policies", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateLeavePolicy(id: number, data: any): Promise<any> {
    return this.fetch<any>(`/hr/leave-policies/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async deleteLeavePolicy(id: number): Promise<{ message: string }> {
    return this.fetch<{ message: string }>(`/hr/leave-policies/${id}`, {
      method: "DELETE",
    });
  }

  // Company Info endpoints
  async getCompanyInfo(): Promise<{ company: any }> {
    return this.fetch<{ company: any }>("/hr/company");
  }

  async updateCompanyInfo(data: any): Promise<{ company: any }> {
    return this.fetch<{ company: any }>("/hr/company", {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  // Working Hours endpoints
  async updateWorkingHours(workingHours: any, workingDays: string[]): Promise<{ message: string }> {
    return this.fetch<{ message: string }>("/hr/company", {
      method: "PUT",
      body: JSON.stringify({ workingHours, workingDays }),
    });
  }

  // Department endpoints
  async getDepartments(): Promise<any[]> {
    return this.fetch<any[]>("/hr/departments");
  }

  async getDepartment(id: number): Promise<any> {
    return this.fetch<any>(`/hr/departments/${id}`);
  }

  // Get employees by department
  async getEmployeesByDepartment(departmentName: string): Promise<User[]> {
    const response = await this.fetch<{ employees: User[] }>("/hr/employees");
    const employees = response.employees || [];
    return employees.filter(e => e.department?.toLowerCase() === departmentName?.toLowerCase());
  }

  async createDepartment(data: {
    name: string;
    description?: string;
    manager?: string;
    budget?: number;
  }): Promise<any> {
    return this.fetch<any>("/hr/departments", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateDepartment(id: number, data: Partial<{
    name: string;
    description?: string;
    manager?: string;
    budget?: number;
  }>): Promise<any> {
    return this.fetch<any>(`/hr/departments/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async deleteDepartment(id: number): Promise<{ message: string }> {
    return this.fetch<{ message: string }>(`/hr/departments/${id}`, {
      method: "DELETE",
    });
  }

  // Payroll settings
  async getPayrollSettings(companyId: number): Promise<PayrollSetting> {
    const response = await this.fetch<{ payrollSetting: PayrollSetting }>(`/payroll/settings/${companyId}`);
    return response.payrollSetting;
  }

  async updatePayrollSettings(
    companyId: number,
    data: Partial<PayrollSetting>
  ): Promise<PayrollSetting> {
    return this.fetch<PayrollSetting>(`/payroll/settings/${companyId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  // Deduction configs
  async getDeductionConfigs(): Promise<PayrollDeductionConfig[]> {
    return this.fetch<PayrollDeductionConfig[]>("/payroll/deductions/configs");
  }

  async updateDeductionConfig(
    id: number,
    data: Partial<PayrollDeductionConfig>
  ): Promise<PayrollDeductionConfig> {
    return this.fetch<PayrollDeductionConfig>(
      `/payroll/deductions/configs/${id}`,
      {
        method: "PUT",
        body: JSON.stringify(data),
      }
    );
  }

  // Payroll calculation
  async calculatePayroll(userId: number, grossSalary: number): Promise<any> {
    return this.fetch<any>("/payroll/calculate", {
      method: "POST",
      body: JSON.stringify({ userId, grossSalary }),
    });
  }

  // Create HR Manager for a company
  async createHRManager(companyId: number, data: { name: string; email: string; phone: string; }): Promise<{ message: string; setupEmailSent: boolean; user: User }> {
    return this.fetch<{ message: string; setupEmailSent: boolean; user: User }>(`/admin/companies/${companyId}/hr`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  // Update company information (System Admin)
  async updateCompanyAsAdmin(companyId: number, data: Partial<Company>): Promise<Company> {
    return this.fetch<Company>(`/admin/companies/${companyId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  // Deactivate/Activate company (System Admin)
  async updateCompanyStatus(companyId: number, isActive: boolean): Promise<Company> {
    return this.fetch<Company>(`/admin/companies/${companyId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ isActive }),
    });
  }

  // Delete company (System Admin)
  async deleteCompany(companyId: number): Promise<{ message: string }> {
    return this.fetch<{ message: string }>(`/admin/companies/${companyId}`, {
      method: "DELETE",
    });
  }

  // Update profile (Admin or HR Manager)
  async updateProfile(data: { name: string; email: string }, role: string): Promise<any> {
    if (role === 'hr_manager') {
      return this.fetch<any>("/hr/profile", {
        method: "PUT",
        body: JSON.stringify(data),
      });
    } else {
      return this.fetch<any>("/admin/profile", {
        method: "PUT",
        body: JSON.stringify(data),
      });
    }
  }

  // Change password (Admin or HR Manager)
  async changePassword(data: { oldPassword: string; newPassword: string }, role: string): Promise<any> {
    return this.fetch<any>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  // ==================== ALLOWANCES API ====================
  
  // Get all allowance types
  async getAllowanceTypes(): Promise<{ allowanceTypes: Array<{ value: string; label: string }> }> {
    return this.fetch<{ allowanceTypes: Array<{ value: string; label: string }> }>("/hr/allowances/types");
  }

  // Get employee allowances
  async getEmployeeAllowances(employeeId: number): Promise<{ allowances: any[] }> {
    return this.fetch<{ allowances: any[] }>(`/hr/employees/${employeeId}/allowances`);
  }

  // Add allowance to employee
  async addEmployeeAllowance(employeeId: number, data: {
    allowanceType: string;
    amount: number;
    customAllowanceName?: string;
    description?: string;
  }): Promise<{ message: string; allowance: any }> {
    return this.fetch<{ message: string; allowance: any }>(`/hr/employees/${employeeId}/allowances`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  // Update allowance
  async updateAllowance(allowanceId: number, data: {
    amount?: number;
    customAllowanceName?: string;
    description?: string;
    isActive?: boolean;
  }): Promise<{ message: string; allowance: any }> {
    return this.fetch<{ message: string; allowance: any }>(`/hr/allowances/${allowanceId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  // Delete allowance
  async deleteAllowance(allowanceId: number): Promise<{ message: string }> {
    return this.fetch<{ message: string }>(`/hr/allowances/${allowanceId}`, {
      method: "DELETE",
    });
  }

  // Calculate salary (basic/gross/net)
  async calculateSalary(employeeId: number, data: {
    inputAmount: number;
    inputType: 'BASIC' | 'GROSS' | 'NET';
    allowances?: Array<{ allowanceType: string; amount: number }>;
  }): Promise<any> {
    return this.fetch<any>(`/hr/employees/${employeeId}/calculate-salary`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  // Update employee salary
  async updateEmployeeSalary(employeeId: number, data: {
    basicSalary?: number;
    grossSalary?: number;
    netSalary?: number;
    salaryType?: 'BASIC' | 'GROSS' | 'NET';
  }): Promise<{ message: string; employee: any }> {
    return this.fetch<{ message: string; employee: any }>(`/hr/employees/${employeeId}/salary`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }
}

export const apiClient = new ApiClient(API_URL);
