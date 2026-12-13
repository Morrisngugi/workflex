package com.workflex.app.ui.hr

import android.content.Context
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.workflex.app.data.model.LeaveRequest
import com.workflex.app.data.model.User
import com.workflex.app.data.model.HRAttendanceResponse
import com.workflex.app.data.model.Company
import com.workflex.app.data.model.ClockInAllowedResponse
import com.workflex.app.data.model.WorkingHours
import com.workflex.app.data.model.hasActiveAttendanceSession
import com.workflex.app.data.repository.Result
import com.workflex.app.data.repository.WorkFlexRepository
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.asRequestBody
import java.io.File
import java.io.FileOutputStream
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import javax.inject.Inject

data class HRUiState(
    val isLoading: Boolean = false,
    val userEmail: String = "",
    val hrName: String = "",
    val hrPhone: String = "",
    val hrProfileImageUrl: String? = null,
    val employees: List<User> = emptyList(),
    val selectedEmployee: User? = null,
    val isLoadingEmployeeDetails: Boolean = false,
    val leaveRequests: List<LeaveRequest> = emptyList(),
    val attendanceData: HRAttendanceResponse? = null,
    val isLoadingAttendance: Boolean = false,
    val company: Company? = null,
    val isLoadingCompany: Boolean = false,
    val holidays: List<com.workflex.app.data.model.Holiday> = emptyList(),
    val isLoadingHolidays: Boolean = false,
    val notifications: List<com.workflex.app.data.model.Notification> = emptyList(),
    val isLoadingNotifications: Boolean = false,
    val error: String? = null,
    val successMessage: String? = null,
    val isOptionalAttendance: Boolean = false,
    val isClockingIn: Boolean = false,
    val clockInError: String? = null,
    val isCurrentlyCheckedIn: Boolean = false,
    val clockInTime: String? = null,
    val activeSessionTimestamp: String? = null,
    val activeWorkShiftId: Int? = null,
    val activeShiftName: String? = null,
    val activeShiftCategoryName: String? = null,
    val openShifts: List<com.workflex.app.data.model.ShiftWindow> = emptyList(),
    val availableShifts: List<com.workflex.app.data.model.ShiftWindow> = emptyList(),
    val assignedShiftCategory: String? = null,
    val requiresShiftSelection: Boolean = false,
    val shiftStart: String? = null,
    val shiftEnd: String? = null,
    val shiftIsFlexible: Boolean? = null,
    val shiftGracePeriodMinutes: Int? = null,
    val showClockOutReminder: Boolean = false
) {
    val canCheckIn: Boolean
        get() = !isCurrentlyCheckedIn && !isClockingIn
    val canCheckOut: Boolean
        get() = isCurrentlyCheckedIn && !isClockingIn

    val pendingLeaveRequestsCount: Int
        get() = leaveRequests.count { it.status.equals("Pending", ignoreCase = true) }
    
    val unreadNotificationsCount: Int
        get() = notifications.count { !it.isRead }
}

internal fun HRUiState.withClockInAvailability(data: ClockInAllowedResponse): HRUiState {
    val hasActiveSession = data.hasActiveAttendanceSession()
    val activeSession = data.activeSession.takeIf { hasActiveSession }
    return copy(
        isClockingIn = false,
        isOptionalAttendance = data.isOptionalAttendance,
        isCurrentlyCheckedIn = hasActiveSession,
        clockInTime = activeSession?.displayCheckInTime() ?: data.clockInTime,
        activeSessionTimestamp = activeSession?.timestampIn,
        activeWorkShiftId = activeSession?.workShiftId,
        activeShiftName = activeSession?.workShiftName,
        activeShiftCategoryName = activeSession?.shiftCategoryName,
        openShifts = data.openShifts ?: emptyList(),
        availableShifts = data.availableShifts ?: emptyList(),
        assignedShiftCategory = data.assignedCategory?.name,
        requiresShiftSelection = data.requiresShiftSelection,
        shiftStart = activeSession?.shiftStart,
        shiftEnd = activeSession?.shiftEnd,
        shiftIsFlexible = activeSession?.shiftIsFlexible,
        shiftGracePeriodMinutes = activeSession?.shiftGracePeriodMinutes,
        showClockOutReminder = data.showClockOutReminder
    )
}

@HiltViewModel
class HRViewModel @Inject constructor(
    private val repository: WorkFlexRepository
) : ViewModel() {
    
    private val _uiState = MutableStateFlow(HRUiState())
    val uiState: StateFlow<HRUiState> = _uiState.asStateFlow()
    
    private val _payrollSettings = MutableStateFlow<com.workflex.app.ui.hr.settings.PayrollSettings?>(null)
    val payrollSettings: StateFlow<com.workflex.app.ui.hr.settings.PayrollSettings?> = _payrollSettings.asStateFlow()
    
    private val _payrollDeductions = MutableStateFlow<List<com.workflex.app.ui.hr.settings.PayrollDeduction>>(emptyList())
    val payrollDeductions: StateFlow<List<com.workflex.app.ui.hr.settings.PayrollDeduction>> = _payrollDeductions.asStateFlow()
    
    private val _isLoading = MutableStateFlow(false)
    val isLoading: StateFlow<Boolean> = _isLoading.asStateFlow()
    
    private val _errorMessage = MutableStateFlow<String?>(null)
    val errorMessage: StateFlow<String?> = _errorMessage.asStateFlow()
    
    init {
        loadUserData()
        loadProfileData()
        loadEmployees()
        loadLeaveRequests()
        loadNotifications()
    }
    
    private fun loadUserData() {
        // User data is now loaded in loadProfileData() which fetches from API
        // This function is kept for potential future use
    }
    
    private fun loadProfileData() {
        viewModelScope.launch {
            try {
                // First, try to fetch fresh data from API
                val result = repository.fetchAndSaveCurrentUserProfile()
                when (result) {
                    is Result.Success -> {
                        val user = result.data
                        _uiState.value = _uiState.value.copy(
                            userEmail = user.email,
                            hrName = user.name ?: "",
                            hrPhone = user.phone ?: "",
                            hrProfileImageUrl = user.profileImageUrl
                        )
                    }
                    is Result.Error -> {
                        // If API fetch fails, fall back to stored preferences
                        repository.getCurrentUser().collect { user ->
                            _uiState.value = _uiState.value.copy(
                                userEmail = user?.email ?: "",
                                hrName = user?.name ?: "",
                                hrPhone = user?.phone ?: "",
                                hrProfileImageUrl = user?.profileImageUrl
                            )
                        }
                    }
                    else -> {} // Ignore Loading state
                }
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    error = e.message
                )
            }
        }
    }
    
    fun createEmployee(
        name: String, 
        email: String, 
        password: String,
        employeeNumber: String? = null,
        phone: String? = null,
        nationalId: String? = null,
        kraPin: String? = null,
        nssfNumber: String? = null,
        nhifNumber: String? = null,
        bankAccountNumber: String? = null,
        bankAccountName: String? = null,
        bankName: String? = null,
        position: String? = null,
        department: com.workflex.app.data.model.Department? = null,
        grossSalary: Double? = null
    ) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            
            when (val result = repository.createEmployee(
                name, email, password, employeeNumber, phone,
                nationalId, kraPin,
                nssfNumber, nhifNumber,
                bankAccountNumber, bankAccountName, bankName,
                position, department?.name, grossSalary
            )) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = "Employee created successfully"
                    )
                    loadEmployees()
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun loadEmployees() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true)
            
            when (val result = repository.getEmployees()) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        employees = result.data
                    )
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    suspend fun getCompanyInfo(): Result<com.workflex.app.data.model.Company> {
        return repository.getCompanyInfo()
    }
    
    fun clearMessages() {
        _uiState.value = _uiState.value.copy(error = null, successMessage = null)
    }
    
    fun loadLeaveRequests() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            
            when (val result = repository.getHRLeaveRequests()) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        leaveRequests = result.data
                    )
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun approveLeaveRequest(leaveId: Int) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null, successMessage = null)
            
            when (val result = repository.updateLeaveStatus(leaveId, "Approved")) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = "Leave request approved successfully"
                    )
                    loadLeaveRequests()
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun rejectLeaveRequest(leaveId: Int, reason: String) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null, successMessage = null)
            
            when (val result = repository.updateLeaveStatus(leaveId, "Rejected", reason)) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = "Leave request rejected"
                    )
                    loadLeaveRequests()
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun loadEmployeeDetails(employeeId: Int) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                isLoadingEmployeeDetails = true,
                selectedEmployee = null,
                error = null
            )
            
            when (val result = repository.getEmployeeById(employeeId)) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoadingEmployeeDetails = false,
                        selectedEmployee = result.data
                    )
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoadingEmployeeDetails = false,
                        selectedEmployee = null,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun clearSelectedEmployee() {
        _uiState.value = _uiState.value.copy(selectedEmployee = null)
    }
    
    fun updateEmployee(
        employeeId: Int, 
        name: String, 
        email: String, 
        employeeNumber: String? = null,
        phone: String?,
        nationalId: String? = null,
        kraPin: String? = null,
        nssfNumber: String? = null,
        nhifNumber: String? = null,
        bankAccountNumber: String? = null,
        bankAccountName: String? = null,
        bankName: String? = null,
        position: String? = null,
        department: String? = null,
        grossSalary: Double? = null
    ) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            
            when (val result = repository.updateEmployee(
                employeeId, name, email, employeeNumber, phone,
                nationalId, kraPin,
                nssfNumber, nhifNumber,
                bankAccountNumber, bankAccountName, bankName,
                position, department,
                grossSalary
            )) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = "Employee updated successfully"
                    )
                    loadEmployees()
                    loadEmployeeDetails(employeeId)
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun deleteEmployee(employeeId: Int) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            
            when (val result = repository.deleteEmployee(employeeId)) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = "Employee deleted successfully"
                    )
                    loadEmployees()
                    clearSelectedEmployee()
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun loadAttendance(date: String? = null) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoadingAttendance = true, error = null)
            
            when (val result = repository.getHRAttendance(date)) {
                is Result.Success -> {
                    // Log the attendance data for debugging
                    result.data.attendance.forEach { attendance ->
                        android.util.Log.d("HRViewModel", "Attendance: ${attendance.employeeName}, " +
                                "hoursLateOrEarly: ${attendance.hoursLateOrEarly}, " +
                                "hoursWorked: ${attendance.hoursWorked}, " +
                                "status: ${attendance.status}")
                    }
                    _uiState.value = _uiState.value.copy(
                        isLoadingAttendance = false,
                        attendanceData = result.data
                    )
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoadingAttendance = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    

    
    fun loadCompanyInfo() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoadingCompany = true, error = null)
            
            when (val result = repository.getCompanyInfo()) {
                is Result.Success -> {
                    android.util.Log.d("HRViewModel", "Company loaded: ${result.data.name}, Logo: ${result.data.logo}")
                    _uiState.value = _uiState.value.copy(
                        isLoadingCompany = false,
                        company = result.data
                    )
                }
                is Result.Error -> {
                    android.util.Log.e("HRViewModel", "Error loading company: ${result.message}")
                    _uiState.value = _uiState.value.copy(
                        isLoadingCompany = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun updateCompanyInfo(name: String?, workingDays: List<String>?, workingHours: WorkingHours?) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            
            when (val result = repository.updateCompanyInfo(name, workingDays, workingHours)) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        company = result.data.company,
                        successMessage = result.data.message
                    )
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun updateCompanyInfoWithLocation(
        name: String?,
        workingDays: List<String>?,
        clockInLocation: com.workflex.app.ui.hr.settings.ClockInLocation?
    ) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            
            when (val result = repository.updateCompanyInfoWithLocation(name, workingDays, clockInLocation)) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        company = result.data.company,
                        successMessage = result.data.message
                    )
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun uploadCompanyLogo(context: Context, imageUri: Uri) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            
            try {
                val contentResolver = context.contentResolver
                // Get the actual MIME type from the Uri
                val mimeType = contentResolver.getType(imageUri) ?: "image/jpeg"
                val extension = when (mimeType) {
                    "image/png" -> ".png"
                    "image/gif" -> ".gif"
                    else -> ".jpg"
                }
                
                val inputStream = contentResolver.openInputStream(imageUri)
                val file = File(context.cacheDir, "company_logo_${System.currentTimeMillis()}$extension")
                
                inputStream?.use { input ->
                    FileOutputStream(file).use { output ->
                        input.copyTo(output)
                    }
                }
                
                val requestBody = file.asRequestBody(mimeType.toMediaTypeOrNull())
                val multipartBody = MultipartBody.Part.createFormData("logo", file.name, requestBody)
                
                when (val result = repository.uploadCompanyLogo(multipartBody)) {
                    is Result.Success -> {
                        _uiState.value = _uiState.value.copy(
                            isLoading = false,
                            successMessage = result.data.message
                        )
                        // Reload company info to get updated logo
                        loadCompanyInfo()
                        file.delete()
                    }
                    is Result.Error -> {
                        _uiState.value = _uiState.value.copy(
                            isLoading = false,
                            error = result.message
                        )
                        file.delete()
                    }
                    else -> {
                        file.delete()
                    }
                }
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    error = e.message ?: "Failed to upload logo"
                )
            }
        }
    }
    
    // Holiday methods
    fun loadHolidays() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoadingHolidays = true, error = null)
            
            when (val result = repository.getHolidays()) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoadingHolidays = false,
                        holidays = result.data
                    )
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoadingHolidays = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun addHoliday(name: String, date: String, isRecurring: Boolean) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            
            when (val result = repository.createHoliday(name, date, isRecurring)) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = result.data.message
                    )
                    loadHolidays()
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun deleteHoliday(holidayId: Int) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            
            when (val result = repository.deleteHoliday(holidayId)) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = result.data.message
                    )
                    loadHolidays()
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun loadNotifications() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoadingNotifications = true, error = null)
            
            when (val result = repository.getHRNotifications()) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoadingNotifications = false,
                        notifications = result.data
                    )
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoadingNotifications = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun markNotificationAsRead(notificationId: Int) {
        viewModelScope.launch {
            when (repository.markHRNotificationAsRead(notificationId)) {
                is Result.Success -> {
                    loadNotifications()
                }
                is Result.Error -> {
                    // Silent fail
                }
                else -> {}
            }
        }
    }
    
    fun markAllNotificationsAsRead() {
        viewModelScope.launch {
            when (repository.markAllHRNotificationsAsRead()) {
                is Result.Success -> {
                    loadNotifications()
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(error = "Failed to mark notifications as read")
                }
                else -> {}
            }
        }
    }
    
    fun changePassword(email: String, oldPassword: String, newPassword: String) {
        viewModelScope.launch {
            // If email is empty, try to get it from preferences
            val actualEmail = if (email.isEmpty()) {
                repository.getCurrentUser().first()?.email ?: ""
            } else {
                email
            }
            
            if (actualEmail.isEmpty()) {
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    error = "Unable to retrieve user email. Please try logging out and back in."
                )
                return@launch
            }
            
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            when (val result = repository.changePassword(actualEmail, oldPassword, newPassword)) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = "Password changed successfully"
                    )
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun clearError() {
        _uiState.value = _uiState.value.copy(error = null)
    }
    
    fun loadPayrollSettings() {
        viewModelScope.launch {
            _isLoading.value = true
            _errorMessage.value = null
            try {
                val result = repository.getPayrollSettings()
                when (result) {
                    is Result.Success -> {
                        _payrollSettings.value = result.data
                        _isLoading.value = false
                    }
                    is Result.Error -> {
                        _errorMessage.value = result.message
                        _isLoading.value = false
                    }
                    else -> {
                        _isLoading.value = false
                    }
                }
            } catch (e: Exception) {
                _errorMessage.value = e.message ?: "Failed to load payroll settings"
                _isLoading.value = false
            }
        }
    }
    
    fun loadPayrollDeductions() {
        viewModelScope.launch {
            _isLoading.value = true
            _errorMessage.value = null
            try {
                val result = repository.getPayrollDeductions()
                when (result) {
                    is Result.Success -> {
                        _payrollDeductions.value = result.data
                        _isLoading.value = false
                    }
                    is Result.Error -> {
                        _errorMessage.value = result.message
                        _isLoading.value = false
                    }
                    else -> {
                        _isLoading.value = false
                    }
                }
            } catch (e: Exception) {
                _errorMessage.value = e.message ?: "Failed to load payroll deductions"
                _isLoading.value = false
            }
        }
    }
    
    fun updatePayrollSettings(settings: com.workflex.app.ui.hr.settings.PayrollSettings) {
        viewModelScope.launch {
            _isLoading.value = true
            _errorMessage.value = null
            try {
                val result = repository.updatePayrollSettings(settings)
                when (result) {
                    is Result.Success -> {
                        _payrollSettings.value = result.data
                        _uiState.value = _uiState.value.copy(successMessage = "Payroll settings updated successfully")
                        _isLoading.value = false
                    }
                    is Result.Error -> {
                        _errorMessage.value = result.message
                        _isLoading.value = false
                    }
                    else -> {
                        _isLoading.value = false
                    }
                }
            } catch (e: Exception) {
                _errorMessage.value = e.message ?: "Failed to update payroll settings"
                _isLoading.value = false
            }
        }
    }
    
    fun toggleDeduction(deductionId: Int) {
        viewModelScope.launch {
            try {
                val result = repository.toggleDeduction(deductionId)
                when (result) {
                    is Result.Success -> {
                        loadPayrollDeductions()
                    }
                    is Result.Error -> {
                        _errorMessage.value = result.message
                    }
                    else -> {}
                }
            } catch (e: Exception) {
                _errorMessage.value = e.message ?: "Failed to toggle deduction"
            }
        }
    }
    
    fun initializeDefaultDeductions() {
        viewModelScope.launch {
            _isLoading.value = true
            _errorMessage.value = null
            try {
                val result = repository.initializeDefaultDeductions()
                when (result) {
                    is Result.Success -> {
                        _uiState.value = _uiState.value.copy(successMessage = "Default deductions initialized successfully")
                        loadPayrollDeductions()
                        _isLoading.value = false
                    }
                    is Result.Error -> {
                        _errorMessage.value = result.message
                        _isLoading.value = false
                    }
                    else -> {
                        _isLoading.value = false
                    }
                }
            } catch (e: Exception) {
                _errorMessage.value = e.message ?: "Failed to initialize default deductions"
                _isLoading.value = false
            }
        }
    }
    
    fun updateProfile(name: String, email: String, phone: String) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            
            when (val result = repository.updateProfile(name, email, phone)) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = "Profile updated successfully",
                        hrName = name,
                        userEmail = email,
                        hrPhone = phone
                    )
                    // Refresh profile data
                    loadProfileData()
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {
                    _uiState.value = _uiState.value.copy(isLoading = false)
                }
            }
        }
    }
    
    fun updateProfileWithImage(
        name: String,
        email: String,
        phone: String,
        profileImagePart: MultipartBody.Part
    ) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            
            when (val result = repository.updateProfileWithImage(name, email, phone, profileImagePart)) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = "Profile updated successfully"
                    )
                    // Refresh profile data
                    loadProfileData()
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {
                    _uiState.value = _uiState.value.copy(isLoading = false)
                }
            }
        }
    }

    fun loadDepartments(onComplete: (departments: List<com.workflex.app.data.model.Department>, error: String?) -> Unit) {
        viewModelScope.launch {
            try {
                val result = repository.getDepartments()
                when (result) {
                    is Result.Success -> {
                        onComplete(result.data, null)
                    }
                    else -> {
                        onComplete(emptyList(), "Unknown error")
                    }
                }
            } catch (e: Exception) {
                onComplete(emptyList(), e.message ?: "Failed to load departments")
            }
        }
    }
    
    fun checkIfClockInAllowed() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isClockingIn = true, clockInError = null)
            
            when (val result = repository.checkIfClockInAllowed()) {
                is Result.Success<*> -> {
                    val data = result.data as com.workflex.app.data.model.ClockInAllowedResponse
                    _uiState.value = _uiState.value.withClockInAvailability(data)
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isClockingIn = false,
                        clockInError = result.message
                    )
                }
                else -> {
                    _uiState.value = _uiState.value.copy(isClockingIn = false)
                }
            }
        }
    }
    
    fun setClockInError(message: String) {
        _uiState.value = _uiState.value.copy(clockInError = message)
    }

    fun checkIn(
        latitude: Double = 0.0,
        longitude: Double = 0.0,
        shiftStart: String? = null,
        shiftEnd: String? = null,
        shiftId: Int? = null,
        refreshDate: String? = null
    ) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isClockingIn = true, clockInError = null)
            
            // Use first available/open shift for optional attendance if none was provided
            val resolvedShiftStart = shiftStart ?: _uiState.value.openShifts.firstOrNull()?.start ?: _uiState.value.availableShifts.firstOrNull()?.start ?: ""
            val resolvedShiftEnd = shiftEnd ?: _uiState.value.openShifts.firstOrNull()?.end ?: _uiState.value.availableShifts.firstOrNull()?.end ?: ""
            
            when (val result = repository.checkIn(
                latitude,
                longitude,
                resolvedShiftStart,
                resolvedShiftEnd,
                shiftId
            )) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isClockingIn = false,
                        isCurrentlyCheckedIn = true,
                        clockInTime = result.data.timestamp ?: "",
                        shiftStart = result.data.shiftStart,
                        shiftEnd = result.data.shiftEnd,
                        successMessage = result.data.message
                    )
                    if (!refreshDate.isNullOrEmpty()) {
                        loadAttendance(refreshDate)
                    }
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isClockingIn = false,
                        clockInError = result.message
                    )
                }
                else -> {
                    _uiState.value = _uiState.value.copy(isClockingIn = false)
                }
            }
        }
    }
    
    fun checkOut(latitude: Double = 0.0, longitude: Double = 0.0, refreshDate: String? = null) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isClockingIn = true, clockInError = null)
            
            when (val result = repository.checkOut(latitude, longitude)) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isClockingIn = false,
                        isCurrentlyCheckedIn = false,
                        successMessage = result.data.message
                    )
                    if (!refreshDate.isNullOrEmpty()) {
                        loadAttendance(refreshDate)
                    }
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isClockingIn = false,
                        clockInError = result.message
                    )
                }
                else -> {
                    _uiState.value = _uiState.value.copy(isClockingIn = false)
                }
            }
        }
    }
}
