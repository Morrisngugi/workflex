package com.workflex.app.data.model

import com.google.gson.annotations.JsonAdapter

data class User(
    val id: Int,
    val email: String,
    val name: String?,
    val employeeNumber: String? = null,
    val phone: String? = null,
    val role: String,
    val companyId: Int?,
    val requirePasswordChange: Boolean,
    val isTemporaryPassword: Boolean,
    val forcePasswordChange: Boolean = false,
    val annualLeaveBalance: Int = 21,
    val sickLeaveBalance: Int = 7,
    val annualLeaveTaken: Int = 0,
    val sickLeaveTaken: Int = 0,
    // Identification Documents
    val nationalId: String? = null,
    val kraPin: String? = null,
    // Financial & Statutory Documents
    val nssfNumber: String? = null,
    val nhifNumber: String? = null,
    val bankAccountNumber: String? = null,
    val bankAccountName: String? = null,
    val bankName: String? = null,
    val position: String? = null,
    @field:JsonAdapter(DepartmentNameAdapter::class)
    val department: String? = null,
    // Salary
    val grossSalary: Double? = null,
    // Profile Image
    val profileImageUrl: String? = null,
    val createdAt: String? = null
)

data class LoginRequest(
    val email: String,
    val password: String,
    val companyId: Int? = null,
    val clientType: String = "mobile"
)

data class CompanySelectionOption(
    val id: Int,
    val name: String,
    val email: String,
    val role: String
)

data class LoginResponse(
    val token: String,
    val accessToken: String? = null,
    val refreshToken: String? = null,
    val user: User,
    val forcePasswordChange: Boolean = false,
    val companies: List<CompanySelectionOption>? = null,
    val message: String? = null
)

fun LoginResponse.resolvedAccessToken(): String =
    accessToken?.takeIf { it.isNotEmpty() } ?: token

fun LoginResponse.needsCompanySelection(): Boolean =
    !companies.isNullOrEmpty() && resolvedAccessToken().isEmpty()

data class RefreshTokenRequest(
    val refreshToken: String,
    val clientType: String = "mobile"
)

data class RefreshTokenResponse(
    val accessToken: String,
    val refreshToken: String? = null,
    val message: String? = null
)

data class CompanyStatusResponse(
    val isActive: Boolean,
    val companyId: Int? = null,
    val companyName: String? = null
)

data class ChangePasswordRequest(
    val email: String,
    val oldPassword: String,
    val newPassword: String
)

data class ForgotPasswordRequest(
    val email: String
)

data class CreateCompanyRequest(
    val companyName: String,
    val hrName: String,
    val hrEmail: String
)

data class DayWorkingHours(
    val start: String,
    val end: String,
    val enabled: Boolean
)

data class WorkingHours(
    val monday: DayWorkingHours? = null,
    val tuesday: DayWorkingHours? = null,
    val wednesday: DayWorkingHours? = null,
    val thursday: DayWorkingHours? = null,
    val friday: DayWorkingHours? = null,
    val saturday: DayWorkingHours? = null,
    val sunday: DayWorkingHours? = null
)

data class Company(
    val id: Int,
    val name: String,
    val logo: String?,
    val isActive: Boolean,
    val workingHours: WorkingHours? = null,
    val clockInLocation: ClockInLocation? = null
)

data class ClockInLocation(
    val latitude: Double,
    val longitude: Double,
    val radiusMeters: Double
)

data class CreateCompanyResponse(
    val message: String,
    val company: Company,
    val hrManager: User
)

data class CreateEmployeeRequest(
    val name: String,
    val email: String,
    val employeeNumber: String? = null,
    val phone: String? = null,
    // Identification Documents
    val nationalId: String? = null,
    val kraPin: String? = null,
    // Financial & Statutory Documents
    val nssfNumber: String? = null,
    val nhifNumber: String? = null,
    val bankAccountNumber: String? = null,
    val bankAccountName: String? = null,
    val bankName: String? = null,
    val position: String? = null,
    val department: String? = null,
    val grossSalary: Double? = null
)

data class UpdateEmployeeRequest(
    val name: String,
    val email: String,
    val employeeNumber: String? = null,
    val phone: String?,
    // Identification Documents
    val nationalId: String? = null,
    val kraPin: String? = null,
    // Financial & Statutory Documents
    val nssfNumber: String? = null,
    val nhifNumber: String? = null,
    val bankAccountNumber: String? = null,
    val bankAccountName: String? = null,
    val bankName: String? = null,
    val position: String? = null,
    val department: String? = null,
    // Salary
    val grossSalary: Double? = null
)

data class CreateEmployeeResponse(
    val message: String,
    val employee: User
)

data class ApiResponse(
    val message: String,
    val timestamp: String? = null,
    val hoursLateOrEarly: Double? = null,
    val hoursWorked: Double? = null,
    val lateEarlyStatus: LateEarlyStatus? = null,
    val shiftStart: String? = null,
    val shiftEnd: String? = null
)

data class LateEarlyStatus(
    val type: String, // "late", "early", "ontime"
    val minutes: Double,
    val display: String
)

data class CompaniesResponse(
    val companies: List<CompanyWithUsers>
)

data class CompanyWithUsers(
    val id: Int,
    val name: String,
    val logo: String?,
    val isActive: Boolean,
    val users: List<User>
)

data class EmployeesResponse(
    val employees: List<User>
)

data class EmployeeResponse(
    val employee: User
)

data class LeaveRequest(
    val id: Int,
    val employeeId: Int? = null,
    val employeeName: String? = null,
    val leaveType: String,
    val startDate: String,
    val endDate: String,
    val days: Int,
    val reason: String,
    val status: String,
    val approvedDays: Int? = null,
    val approvalReason: String? = null,
    val createdAt: String? = null
)

data class CreateLeaveRequest(
    val type: String,
    val startDate: String,
    val endDate: String,
    val reason: String
)

data class CreateLeaveResponse(
    val message: String,
    val leaveRequest: LeaveRequest
)

data class LeaveRequestsResponse(
    val leaveRequests: List<LeaveRequest>
)

data class UpdateLeaveStatusRequest(
    val status: String,
    val rejectionReason: String? = null,
    val approvedDays: Int? = null,
    val approvalReason: String? = null
)

data class UpdateLeaveStatusResponse(
    val message: String,
    val leaveRequest: LeaveRequest
)

data class LeaveBalanceResponse(
    val annualLeaveBalance: Int,
    val sickLeaveBalance: Int,
    val annualLeavesUsed: Int,
    val sickLeavesUsed: Int,
    val annualLeavesPending: Int,
    val sickLeavesPending: Int,
    val annualLeavesAvailable: Int,
    val sickLeavesAvailable: Int
)

data class WeeklyAttendanceResponse(
    val presentDays: Int,
    val absentDays: Int,
    val leaveDays: Int,
    val totalWorkingDays: Int,
    val workingDays: List<String>
)

data class ShiftWindow(
    val start: String? = null,
    val end: String? = null,
    val id: Int? = null,
    val name: String? = null,
    val isFlexible: Boolean? = null,
    val gracePeriodMinutes: Int? = null
)

data class AssignedShiftCategory(
    val id: Int,
    val name: String
)

data class ActiveAttendanceSession(
    val timestampIn: String? = null,
    val shiftCategoryId: Int? = null,
    val shiftCategoryName: String? = null,
    val workShiftId: Int? = null,
    val workShiftName: String? = null,
    val shiftStart: String? = null,
    val shiftEnd: String? = null,
    val shiftIsFlexible: Boolean? = null,
    val shiftGracePeriodMinutes: Int? = null
) {
    fun displayCheckInTime(): String? {
        val time = timestampIn?.substringAfter('T')?.take(5) ?: return null
        return time.takeIf { it.matches(Regex("\\d{2}:\\d{2}")) }
    }
}

data class ClockInAllowedResponse(
    val allowed: Boolean,
    val reason: String,
    val clockInTime: String?,
    val clockOutTime: String?,
    val workingDays: List<String>,
    val hasActiveSession: Boolean? = null,
    val activeSession: ActiveAttendanceSession? = null,
    val availableShifts: List<ShiftWindow>? = null,
    val openShifts: List<ShiftWindow>? = null,
    val requiresShiftSelection: Boolean = false,
    val assignedCategory: AssignedShiftCategory? = null,
    val isOptionalAttendance: Boolean = false,
    val showClockOutReminder: Boolean = false
)

fun ClockInAllowedResponse.hasActiveAttendanceSession(): Boolean =
    hasActiveSession ?: (!clockInTime.isNullOrEmpty() && clockOutTime.isNullOrEmpty())

data class AttendanceRecord(
    val id: Int,
    val date: String,
    val checkIn: String,
    val checkOut: String?,
    val totalHours: Int? = null,
    val totalMinutes: Int? = null,
    val status: String,
    val isCurrentlyCheckedIn: Boolean? = null,
    val hoursLateOrEarly: Double? = null,
    val hoursWorked: Double? = null,
    val lateEarlyStatusDisplay: String? = null,  // Display string like "2h 15m late" or "30m early"
    val shift: String? = null,  // Shift time range like "09:00 - 17:00"
    val shiftCategory: String? = null,
    val shiftName: String? = null,
    val lateMinutes: Int? = null,
    val earlyDepartureMinutes: Int? = null,
    val isFlexible: Boolean? = null,
    val currentCheckIn: String? = null,
    val sessions: List<AttendanceSession>? = null
)

data class AttendanceSession(
    val checkIn: String,
    val checkOut: String? = null
)

data class AttendanceHistoryResponse(
    val attendanceRecords: List<AttendanceRecord>
)

data class Notification(
    val id: Int,
    val title: String,
    val message: String,
    val type: String,
    val isRead: Boolean,
    val createdAt: String,
    val relatedId: Int? = null,
    val relatedType: String? = null
)

data class NotificationsResponse(
    val notifications: List<Notification>,
    val unreadCount: Int
)

data class UpdateProfileRequest(
    val name: String?,
    val email: String?,
    val phone: String?
)

data class UpdateProfileResponse(
    val message: String,
    val user: User
)
// HR Attendance Models
data class EmployeeAttendance(
    val employeeId: Int,
    val employeeName: String,
    val employeeEmail: String,
    val firstCheckIn: String?,
    val lastCheckOut: String?,
    val totalHours: String,
    val totalMinutes: Int,
    val status: String,
    val hoursLateOrEarly: Double? = null,
    val hoursWorked: Double? = null,
    val statusDisplay: String? = null,
    val shift: String? = null
)

data class AttendanceSummary(
    val present: Int,
    val absent: Int,
    val total: Int
)

data class HRAttendanceResponse(
    val date: String,
    val attendance: List<EmployeeAttendance>,
    val summary: AttendanceSummary
)

// Company Management Models
data class UpdateCompanyRequest(
    val name: String?,
    val workingDays: List<String>?,
    val workingHours: WorkingHours?,
    val clockInLocation: ClockInLocation?
)

data class CompanyResponse(
    val company: Company
)

// CEO Dashboard Models
data class WorkforceAnalytics(
    val totalHeadcount: Int,
    val activeEmployees: Int,
    val inactiveEmployees: Int,
    val departmentBreakdown: Map<String, Int>,
    val turnoverRate: Double
)

data class PayrollOverview(
    val currentMonthCost: Double,
    val lastMonthCost: Double,
    val monthOverMonthVariance: Double,
    val budgetedAmount: Double,
    val budgetVariance: Double,
    val statutory: StatutoryCompliance
)

data class StatutoryCompliance(
    val kraCompliant: Boolean,
    val shifrCompliant: Boolean,
    val nssfCompliant: Boolean,
    val lastReminedDate: String
)

data class ApprovalItem(
    val id: Int,
    val type: String, // PAYROLL, LEAVE, EXPENSE
    val title: String,
    val amount: Double? = null,
    val submittedBy: String? = null,
    val employee: String? = null,
    val status: String,
    val priority: String? = null,
    val createdAt: String
)

data class ApprovalQueue(
    val payrollApprovals: List<ApprovalItem>,
    val leaveApprovals: List<ApprovalItem>,
    val pendingCount: Int
)

data class EmployeeEngagement(
    val enps: Int, // -100 to 100
    val promoters: Int, // %
    val passives: Int, // %
    val detractors: Int, // %
    val lastSurveyDate: String,
    val respondents: Int,
    val trend: String // up, down, stable
)

data class CriticalAlert(
    val id: String,
    val severity: String, // critical, warning, info
    val title: String,
    val description: String,
    val action: String? = null,
    val createdAt: String
)

data class AlertsResponse(
    val alerts: Map<String, List<CriticalAlert>>,
    val totalAlerts: Int,
    val unreadAlerts: Int
)

data class UpdateCompanyResponse(
    val message: String,
    val company: Company
)

// Holiday Models
data class Holiday(
    val id: Int,
    val name: String,
    val date: String,
    val isRecurring: Boolean,
    val isDefault: Boolean,
    val companyId: Int? = null
)

data class HolidaysResponse(
    val holidays: List<Holiday>
)

data class CreateHolidayRequest(
    val name: String,
    val date: String,
    val isRecurring: Boolean = false
)

data class CreateHolidayResponse(
    val message: String,
    val holiday: Holiday
)

// Payroll Models
data class Payslip(
    val id: Int,
    val employeeId: Int,
    val companyId: Int,
    val payPeriodStart: String,
    val payPeriodEnd: String,
    val grossSalary: Double,
    val deductions: List<DeductionDetail> = emptyList(),
    val totalDeductions: Double,
    val netSalary: Double,
    val status: String,
    val pdfPath: String?,
    val createdAt: String
)

data class DeductionDetail(
    val name: String,
    val type: String,
    val amount: Double,
    val appliedTo: String
)

data class PayslipsResponse(
    val payslips: List<Payslip>,
    val count: Int
)

data class PayrollSettingsResponse(
    val payrollSetting: com.workflex.app.ui.hr.settings.PayrollSettings
)

data class UpdatePayrollSettingsRequest(
    val payPeriod: String,
    val payDay: Int,
    val currency: String,
    val taxYearStart: String
)

data class PayrollDeductionsResponse(
    val deductions: List<com.workflex.app.ui.hr.settings.PayrollDeduction>
)

data class CheckInRequest(
    val latitude: Double,
    val longitude: Double,
    val shiftStart: String? = null,
    val shiftEnd: String? = null,
    val shiftId: Int? = null
)

data class CheckOutRequest(
    val latitude: Double,
    val longitude: Double
)
data class Department(
    val id: Int = 0,
    val name: String,
    val description: String? = null,
    val manager: String? = null,
    val budget: Double? = null,
    val companyId: Int = 0,
    val createdAt: String = "",
    val updatedAt: String = ""
)

data class DepartmentsResponse(
    val departments: List<Department>
)
