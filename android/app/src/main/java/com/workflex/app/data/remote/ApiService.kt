package com.workflex.app.data.remote

import com.workflex.app.data.model.*
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.ResponseBody
import retrofit2.Response
import retrofit2.http.*

interface ApiService {
    
    @POST("auth/login")
    suspend fun login(@Body request: LoginRequest): Response<LoginResponse>
    
    @POST("auth/refresh")
    suspend fun refreshToken(@Body request: RefreshTokenRequest): Response<RefreshTokenResponse>

    @POST("auth/logout")
    suspend fun logout(@Header("Authorization") token: String): Response<Unit>
    
    @POST("auth/change-password")
    suspend fun changePassword(
        @Header("Authorization") token: String,
        @Body request: ChangePasswordRequest
    ): Response<ApiResponse>

    @POST("auth/forgot-password")
    suspend fun forgotPassword(
        @Body request: ForgotPasswordRequest
    ): Response<ApiResponse>
    
    @GET("auth/company-status")
    suspend fun getCompanyStatus(
        @Header("Authorization") token: String
    ): Response<CompanyStatusResponse>
    
    // Admin endpoints
    @POST("admin/companies")
    suspend fun createCompany(
        @Header("Authorization") token: String,
        @Body request: CreateCompanyRequest
    ): Response<CreateCompanyResponse>
    
    @GET("admin/companies")
    suspend fun getCompanies(
        @Header("Authorization") token: String
    ): Response<CompaniesResponse>
    
    // HR endpoints
    @POST("hr/employees")
    suspend fun createEmployee(
        @Header("Authorization") token: String,
        @Body request: CreateEmployeeRequest
    ): Response<CreateEmployeeResponse>
    
    @GET("hr/employees")
    suspend fun getEmployees(
        @Header("Authorization") token: String
    ): Response<EmployeesResponse>
    
    @GET("hr/employees/{id}")
    suspend fun getEmployeeById(
        @Header("Authorization") token: String,
        @Path("id") employeeId: Int
    ): Response<EmployeeResponse>
    
    @PUT("hr/employees/{id}")
    suspend fun updateEmployee(
        @Header("Authorization") token: String,
        @Path("id") employeeId: Int,
        @Body request: UpdateEmployeeRequest
    ): Response<CreateEmployeeResponse>
    
    @DELETE("hr/employees/{id}")
    suspend fun deleteEmployee(
        @Header("Authorization") token: String,
        @Path("id") employeeId: Int
    ): Response<ApiResponse>
    
    @Multipart
    @POST("hr/company/logo")
    suspend fun uploadCompanyLogo(
        @Header("Authorization") token: String,
        @Part logo: MultipartBody.Part
    ): Response<ApiResponse>
    
    // Holiday endpoints
    @GET("hr/holidays")
    suspend fun getHolidays(
        @Header("Authorization") token: String
    ): Response<HolidaysResponse>
    
    @POST("hr/holidays")
    suspend fun createHoliday(
        @Header("Authorization") token: String,
        @Body request: CreateHolidayRequest
    ): Response<CreateHolidayResponse>
    
    @DELETE("hr/holidays/{id}")
    suspend fun deleteHoliday(
        @Header("Authorization") token: String,
        @Path("id") holidayId: Int
    ): Response<ApiResponse>
    
    // Department endpoints
    @GET("hr/departments")
    suspend fun getDepartments(
        @Header("Authorization") token: String
    ): Response<List<com.workflex.app.data.model.Department>>
    
    // HR Notification endpoints
    @GET("hr/notifications")
    suspend fun getHRNotifications(
        @Header("Authorization") token: String
    ): Response<NotificationsResponse>
    
    @PUT("hr/notifications/{id}/read")
    suspend fun markHRNotificationAsRead(
        @Header("Authorization") token: String,
        @Path("id") notificationId: Int
    ): Response<ApiResponse>
    
    @PUT("hr/notifications/read-all")
    suspend fun markAllHRNotificationsAsRead(
        @Header("Authorization") token: String
    ): Response<ApiResponse>
    
    // HR Leave endpoints
    @GET("hr/leave-requests")
    suspend fun getHRLeaveRequests(
        @Header("Authorization") token: String
    ): Response<LeaveRequestsResponse>
    
    @PATCH("hr/leave-requests/{id}")
    suspend fun updateLeaveStatus(
        @Header("Authorization") token: String,
        @Path("id") leaveId: Int,
        @Body request: UpdateLeaveStatusRequest
    ): Response<UpdateLeaveStatusResponse>

    @PATCH("hr/leave-requests/{id}/edit-approval")
    suspend fun editLeaveApproval(
        @Header("Authorization") token: String,
        @Path("id") leaveId: Int,
        @Body request: Map<String, Any?>
    ): Response<UpdateLeaveStatusResponse>
    
    // HR Attendance endpoint
    @GET("hr/attendance")
    suspend fun getHRAttendance(
        @Header("Authorization") token: String,
        @Query("date") date: String? = null
    ): Response<HRAttendanceResponse>
    
    // Company Management endpoints
    @GET("hr/company")
    suspend fun getCompanyInfo(
        @Header("Authorization") token: String
    ): Response<CompanyResponse>
    
    @PUT("hr/company")
    suspend fun updateCompanyInfo(
        @Header("Authorization") token: String,
        @Body request: UpdateCompanyRequest
    ): Response<UpdateCompanyResponse>
    
    // Employee Leave endpoints
    @POST("employee/leave-requests")
    suspend fun createLeaveRequest(
        @Header("Authorization") token: String,
        @Body request: CreateLeaveRequest
    ): Response<CreateLeaveResponse>
    
    @GET("employee/leave-requests")
    suspend fun getEmployeeLeaveRequests(
        @Header("Authorization") token: String
    ): Response<LeaveRequestsResponse>
    
    @GET("employee/leave-balance")
    suspend fun getEmployeeLeaveBalance(
        @Header("Authorization") token: String
    ): Response<LeaveBalanceResponse>
    
    // Employee Attendance endpoints
    @GET("employee/check-in/is-allowed")
    suspend fun checkIfClockInAllowed(
        @Header("Authorization") token: String
    ): Response<ClockInAllowedResponse>
    
    @POST("employee/check-in")
    suspend fun checkIn(
        @Header("Authorization") token: String,
        @Body request: CheckInRequest
    ): Response<ApiResponse>
    
    @POST("employee/check-out")
    suspend fun checkOut(
        @Header("Authorization") token: String,
        @Body request: CheckOutRequest
    ): Response<ApiResponse>
    
    @GET("employee/attendance/weekly")
    suspend fun getWeeklyAttendance(
        @Header("Authorization") token: String
    ): Response<WeeklyAttendanceResponse>
    
    @GET("employee/attendance/history")
    suspend fun getAttendanceHistory(
        @Header("Authorization") token: String,
        @Query("limit") limit: Int = 30
    ): Response<AttendanceHistoryResponse>
    
    // Employee Notification endpoints
    @GET("employee/notifications")
    suspend fun getNotifications(
        @Header("Authorization") token: String
    ): Response<NotificationsResponse>
    
    @PUT("employee/notifications/{id}/read")
    suspend fun markNotificationAsRead(
        @Header("Authorization") token: String,
        @Path("id") notificationId: Int
    ): Response<ApiResponse>
    
    @PUT("employee/notifications/read-all")
    suspend fun markAllNotificationsAsRead(
        @Header("Authorization") token: String
    ): Response<ApiResponse>
    
    @GET("employee/profile")
    suspend fun getProfile(
        @Header("Authorization") token: String
    ): Response<UpdateProfileResponse>

    @PUT("employee/profile")
    suspend fun updateProfile(
        @Header("Authorization") token: String,
        @Body request: UpdateProfileRequest
    ): Response<UpdateProfileResponse>

    @Multipart
    @PUT("employee/profile")
    suspend fun updateProfileWithImage(
        @Header("Authorization") token: String,
        @Part("name") name: okhttp3.RequestBody? = null,
        @Part("email") email: okhttp3.RequestBody? = null,
        @Part("phone") phone: okhttp3.RequestBody? = null,
        @Part profileImage: MultipartBody.Part? = null
    ): Response<UpdateProfileResponse>
    
    // Payroll endpoints
    // Payroll endpoints
    @GET("employee/my-payslips")
    suspend fun getMyPayslips(
        @Header("Authorization") token: String
    ): Response<PayslipsResponse>
    
    @Streaming
    @GET("employee/payslips/{payslipId}/download")
    suspend fun downloadMyPayslip(
        @Header("Authorization") token: String,
        @Path("payslipId") payslipId: Int
    ): ResponseBody?
    
    @GET("hr/payslips")
    suspend fun getPayslips(
        @Header("Authorization") token: String
    ): Response<PayslipsResponse>
    
    @Streaming
    @GET("hr/payslips/{payslipId}/download")
    suspend fun downloadPayslip(
        @Header("Authorization") token: String,
        @Path("payslipId") payslipId: Int
    ): ResponseBody?
    
    @GET("payroll/settings/{companyId}")
    suspend fun getPayrollSettings(
        @Header("Authorization") token: String,
        @Path("companyId") companyId: Int
    ): Response<PayrollSettingsResponse>
    
    @PUT("payroll/settings/{companyId}")
    suspend fun updatePayrollSettings(
        @Header("Authorization") token: String,
        @Path("companyId") companyId: Int,
        @Body request: UpdatePayrollSettingsRequest
    ): Response<PayrollSettingsResponse>
    
    @GET("payroll/deductions/{companyId}")
    suspend fun getPayrollDeductions(
        @Header("Authorization") token: String,
        @Path("companyId") companyId: Int
    ): Response<PayrollDeductionsResponse>
    
    @PATCH("payroll/deductions/{companyId}/{deductionId}/toggle")
    suspend fun toggleDeduction(
        @Header("Authorization") token: String,
        @Path("companyId") companyId: Int,
        @Path("deductionId") deductionId: Int
    ): Response<ApiResponse>
    
    @POST("payroll/init-defaults/{companyId}")
    suspend fun initializeDefaultDeductions(
        @Header("Authorization") token: String,
        @Path("companyId") companyId: Int
    ): Response<ApiResponse>
    
    // CEO Dashboard & Reports
    @GET("reports/ceo/overview")
    suspend fun getCEOOverview(
        @Header("Authorization") token: String
    ): Response<ApiResponse>
    
    @GET("reports/ceo/workforce-analytics")
    suspend fun getWorkforceAnalytics(
        @Header("Authorization") token: String
    ): Response<WorkforceAnalytics>
    
    @GET("reports/ceo/payroll-overview")
    suspend fun getPayrollOverview(
        @Header("Authorization") token: String
    ): Response<PayrollOverview>
    
    @GET("reports/ceo/approval-queue")
    suspend fun getApprovalQueue(
        @Header("Authorization") token: String
    ): Response<ApprovalQueue>
    
    @GET("reports/ceo/engagement")
    suspend fun getEmployeeEngagement(
        @Header("Authorization") token: String
    ): Response<EmployeeEngagement>
    
    @GET("reports/ceo/alerts")
    suspend fun getCriticalAlerts(
        @Header("Authorization") token: String
    ): Response<AlertsResponse>
}

