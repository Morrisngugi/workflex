package com.workflex.app.ui.employee

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.workflex.app.data.model.LeaveRequest
import com.workflex.app.data.model.Notification
import com.workflex.app.data.model.Company
import com.workflex.app.data.model.Payslip
import com.workflex.app.data.model.LateEarlyStatus
import com.workflex.app.data.repository.Result
import com.workflex.app.data.repository.WorkFlexRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import okhttp3.MultipartBody
import javax.inject.Inject
import android.util.Log

private const val TAG = "WorkFlexCheckout"

data class EmployeeUiState(
    val isLoading: Boolean = false,
    val error: String? = null,
    val successMessage: String? = null,
    val userName: String = "",
    val userEmail: String = "",
    val userPhone: String = "",
    val userProfileImageUrl: String? = null,
    val userRole: String = "employee",
    val company: Company? = null,
    val companyLogo: String? = null,
    val leaveRequests: List<LeaveRequest> = emptyList(),
    val pendingApprovalsLeaves: List<LeaveRequest> = emptyList(),
    // Annual leave fields
    val annualLeaveTotal: Int = 21,
    val annualLeaveAvailable: Int = 21,
    val annualLeaveUsed: Int = 0,
    val annualLeavePending: Int = 0,
    // Sick leave fields
    val sickLeaveTotal: Int = 7,
    val sickLeaveAvailable: Int = 7,
    val sickLeaveUsed: Int = 0,
    val sickLeavePending: Int = 0,
    // Legacy fields for backwards compatibility
    val totalAnnualLeaves: Int = 21,
    val availableLeaves: Int = 21,
    val usedLeaves: Int = 0,
    val pendingLeaves: Int = 0,
    // Attendance
    val presentDays: Int = 5,
    val absentDays: Int = 0,
    val leaveDays: Int = 0,
    val attendanceHistory: List<com.workflex.app.data.model.AttendanceRecord> = emptyList(),
    val isCheckedIn: Boolean = false,
    val hoursLateOrEarly: Double? = null,
    val hoursWorked: Double? = null,
    val lateEarlyStatus: LateEarlyStatus? = null,
    val shiftStart: String? = null,
    val shiftEnd: String? = null,
    // Notifications
    val notifications: List<Notification> = emptyList(),
    val unreadNotificationCount: Int = 0,
    // Payslips
    val payslips: List<Payslip> = emptyList(),
    val isLoadingPayslips: Boolean = false,
    val clockInAllowed: Boolean = true,
    val clockInDisabledReason: String? = null,
    val isOptionalAttendance: Boolean = false,
    val availableShifts: List<com.workflex.app.data.model.ShiftWindow> = emptyList(),
    val openShifts: List<com.workflex.app.data.model.ShiftWindow> = emptyList(),
    val requiresShiftSelection: Boolean = false,
    val assignedShiftCategory: String? = null
)

@HiltViewModel
class EmployeeViewModel @Inject constructor(
    private val repository: WorkFlexRepository
) : ViewModel() {
    
    private val _uiState = MutableStateFlow(EmployeeUiState())
    val uiState: StateFlow<EmployeeUiState> = _uiState.asStateFlow()
    
    init {
        Log.d("WorkFlexCheckout", "EmployeeViewModel init started")
        loadEmployeeData()
        loadLeaveBalance()
        loadLeaveRequests()
        loadWeeklyAttendance()
        Log.d("WorkFlexCheckout", "About to call loadAttendanceHistoryWithStatus")
        loadAttendanceHistoryWithStatus()
        loadNotifications()
        loadCompanyInfo()
        loadPayslips()
        Log.d("WorkFlexCheckout", "EmployeeViewModel init completed")
    }

    private fun loadEmployeeData() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true)
            try {
                repository.getCurrentUser().collect { user ->
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        userName = user?.name ?: "Employee",
                        userEmail = user?.email ?: "",
                        userPhone = user?.phone ?: "",
                        userProfileImageUrl = user?.profileImageUrl,
                        userRole = user?.role ?: "employee"
                    )
                    // Load pending approvals if this is a department head
                    if (user?.role == "department_head") {
                        loadPendingApprovalsLeaves()
                    }
                }
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    error = e.message
                )
            }
        }
    }
    
    fun loadLeaveRequests() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            
            when (val result = repository.getEmployeeLeaveRequests()) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        leaveRequests = result.data
                    )
                    // Reload balance after fetching requests
                    loadLeaveBalance()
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
    
    fun loadLeaveBalance() {
        viewModelScope.launch {
            when (val result = repository.getEmployeeLeaveBalance()) {
                is Result.Success -> {
                    val balance = result.data
                    _uiState.value = _uiState.value.copy(
                        annualLeaveTotal = balance.annualLeaveBalance,
                        annualLeaveAvailable = balance.annualLeavesAvailable,
                        annualLeaveUsed = balance.annualLeavesUsed,
                        annualLeavePending = balance.annualLeavesPending,
                        sickLeaveTotal = balance.sickLeaveBalance,
                        sickLeaveAvailable = balance.sickLeavesAvailable,
                        sickLeaveUsed = balance.sickLeavesUsed,
                        sickLeavePending = balance.sickLeavesPending,
                        // Update legacy fields for backwards compatibility
                        totalAnnualLeaves = balance.annualLeaveBalance,
                        availableLeaves = balance.annualLeavesAvailable + balance.sickLeavesAvailable,
                        usedLeaves = balance.annualLeavesUsed + balance.sickLeavesUsed,
                        pendingLeaves = balance.annualLeavesPending + balance.sickLeavesPending
                    )
                }
                is Result.Error -> {
                    // Keep defaults if balance fetch fails
                }
                else -> {}
            }
        }
    }
    
    fun checkIn(latitude: Double, longitude: Double, shiftStart: String? = null, shiftEnd: String? = null, shiftId: Int? = null) {
        Log.d(TAG, "ViewModel.checkIn called with lat=$latitude, lng=$longitude, shiftId=$shiftId")
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null, successMessage = null)
            
            when (val result = repository.checkIn(latitude, longitude, shiftStart, shiftEnd, shiftId)) {
                is Result.Success -> {
                    Log.d(TAG, "CheckIn success: ${result.data.message}")
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = result.data.message,
                        isCheckedIn = true,
                        hoursLateOrEarly = result.data.hoursLateOrEarly,
                        lateEarlyStatus = result.data.lateEarlyStatus,
                        shiftStart = result.data.shiftStart,
                        shiftEnd = result.data.shiftEnd,
                        hoursWorked = null // Reset hours worked on new check-in
                    )
                    loadWeeklyAttendance()
                    loadAttendanceHistory()
                }
                is Result.Error -> {
                    Log.e(TAG, "CheckIn error: ${result.message}")
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun checkOut(latitude: Double, longitude: Double) {
        Log.d(TAG, "ViewModel.checkOut called with lat=$latitude, lng=$longitude")
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null, successMessage = null)
            
            when (val result = repository.checkOut(latitude, longitude)) {
                is Result.Success -> {
                    Log.d(TAG, "CheckOut success: ${result.data.message}")
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = result.data.message,
                        isCheckedIn = false,
                        hoursWorked = result.data.hoursWorked
                    )
                    loadWeeklyAttendance()
                    loadAttendanceHistory()
                }
                is Result.Error -> {
                    Log.e(TAG, "CheckOut error: ${result.message}")
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    private fun loadWeeklyAttendance() {
        viewModelScope.launch {
            when (val result = repository.getWeeklyAttendance()) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        presentDays = result.data.presentDays,
                        absentDays = result.data.absentDays,
                        leaveDays = result.data.leaveDays
                    )
                }
                is Result.Error -> {
                    // Silently fail for attendance stats, don't show error to user
                }
                else -> {}
            }
        }
    }
    
    private fun loadAttendanceHistory() {
        viewModelScope.launch {
            when (val result = repository.getAttendanceHistory()) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        attendanceHistory = result.data
                    )
                }
                is Result.Error -> {
                    // Silently fail for attendance history
                }
                else -> {}
            }
        }
    }
    
    private fun loadAttendanceHistoryWithStatus() {
        viewModelScope.launch {
            when (val result = repository.getAttendanceHistory()) {
                is Result.Success -> {
                    // Check if currently checked in using the backend field
                    val isCurrentlyCheckedIn = result.data.firstOrNull()?.isCurrentlyCheckedIn == true
                    
                    Log.d("WorkFlexCheckout", "ViewModel: Received ${result.data.size} attendance records")
                    result.data.forEach { record ->
                        Log.d("WorkFlexCheckout", "ViewModel: ${record.date} - lateEarlyStatusDisplay=${record.lateEarlyStatusDisplay}")
                    }
                    
                    _uiState.value = _uiState.value.copy(
                        attendanceHistory = result.data,
                        isCheckedIn = isCurrentlyCheckedIn
                    )
                }
                is Result.Error -> {
                    Log.e("WorkFlexCheckout", "Error loading attendance history: ${result.message}")
                    // Silently fail for attendance history
                }
                else -> {}
            }
        }
    }
    
    fun applyLeave(
        leaveType: String,
        startDate: String,
        endDate: String,
        reason: String
    ) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null, successMessage = null)
            
            when (val result = repository.createLeaveRequest(leaveType, startDate, endDate, reason)) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = "Leave request submitted successfully"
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
    
    fun loadNotifications() {
        viewModelScope.launch {
            when (val result = repository.getNotifications()) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        notifications = result.data.notifications,
                        unreadNotificationCount = result.data.unreadCount
                    )
                }
                is Result.Error -> {
                    // Silently fail for notifications
                }
                else -> {}
            }
        }
    }
    
    fun markNotificationAsRead(notificationId: Int) {
        viewModelScope.launch {
            when (repository.markNotificationAsRead(notificationId)) {
                is Result.Success -> {
                    loadNotifications()
                }
                is Result.Error -> {
                    // Silently fail
                }
                else -> {}
            }
        }
    }
    
    fun markAllNotificationsAsRead() {
        viewModelScope.launch {
            when (repository.markAllNotificationsAsRead()) {
                is Result.Success -> {
                    loadNotifications()
                }
                is Result.Error -> {
                    // Silently fail
                }
                else -> {}
            }
        }
    }
    
    fun clearMessages() {
        _uiState.value = _uiState.value.copy(error = null, successMessage = null)
    }
    
    fun refreshData() {
        loadEmployeeData()
    }
    
    fun updateProfile(name: String, email: String, phone: String) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            when (val result = repository.updateProfile(name, email, phone)) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = "Profile updated successfully",
                        userName = result.data.name ?: "Employee",
                        userEmail = result.data.email,
                        userPhone = result.data.phone ?: "",
                        userProfileImageUrl = result.data.profileImageUrl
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
    
    fun updateProfileWithImage(
        name: String,
        email: String,
        phone: String,
        profileImagePart: MultipartBody.Part? = null
    ) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            when (val result = repository.updateProfileWithImage(name, email, phone, profileImagePart)) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        successMessage = "Profile updated successfully",
                        userName = result.data.name ?: "Employee",
                        userEmail = result.data.email,
                        userPhone = result.data.phone ?: "",
                        userProfileImageUrl = result.data.profileImageUrl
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
    
    fun changePassword(email: String, oldPassword: String, newPassword: String) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            when (val result = repository.changePassword(email, oldPassword, newPassword)) {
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
    
    fun setError(message: String) {
        _uiState.value = _uiState.value.copy(error = message)
    }
    
    fun loadCompanyInfo() {
        viewModelScope.launch {
            when (val result = repository.getCompanyInfo()) {
                is Result.Success -> {
                    android.util.Log.d("EmployeeViewModel", "Company loaded: ${result.data.name}, Logo: ${result.data.logo}")
                    _uiState.value = _uiState.value.copy(
                        company = result.data,
                        companyLogo = result.data.logo
                    )
                }
                is Result.Error -> {
                    android.util.Log.e("EmployeeViewModel", "Error loading company: ${result.message}")
                    // Silently fail for company info - not critical
                }
                else -> {}
            }
        }
    }

    fun loadPayslips() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoadingPayslips = true, error = null)
            when (val result = repository.getMyPayslips()) {
                is Result.Success -> {
                    _uiState.value = _uiState.value.copy(
                        isLoadingPayslips = false,
                        payslips = result.data.payslips
                    )
                }
                is Result.Error -> {
                    _uiState.value = _uiState.value.copy(
                        isLoadingPayslips = false,
                        error = result.message
                    )
                }
                else -> {}
            }
        }
    }
    
    fun checkIfClockInAllowed(callback: (Boolean, String?) -> Unit) {
        viewModelScope.launch {
            try {
                when (val result = repository.checkIfClockInAllowed()) {
                    is Result.Success -> {
                        _uiState.value = _uiState.value.copy(
                            clockInAllowed = result.data.allowed,
                            clockInDisabledReason = if (!result.data.allowed) result.data.reason else null,
                            isOptionalAttendance = result.data.isOptionalAttendance,
                            availableShifts = result.data.availableShifts ?: emptyList(),
                            openShifts = result.data.openShifts ?: emptyList(),
                            requiresShiftSelection = result.data.requiresShiftSelection,
                            assignedShiftCategory = result.data.assignedCategory?.name
                        )
                        callback(result.data.allowed, result.data.reason)
                    }
                    is Result.Error -> {
                        // Allow clock-in if API fails
                        _uiState.value = _uiState.value.copy(
                            clockInAllowed = true,
                            clockInDisabledReason = null,
                            isOptionalAttendance = false,
                            availableShifts = emptyList(),
                            openShifts = emptyList(),
                            requiresShiftSelection = false
                        )
                        callback(true, null)
                        Log.e("WorkFlexCheckout", "Error checking clock-in: ${result.message}")
                    }
                    is Result.Loading -> {
                        // Loading state - allow by default
                        callback(true, null)
                    }
                }
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    clockInAllowed = true,
                    clockInDisabledReason = null,
                    availableShifts = emptyList(),
                    openShifts = emptyList(),
                    requiresShiftSelection = false
                )
                callback(true, null)
                Log.e("WorkFlexCheckout", "Exception checking clock-in", e)
            }
        }
    }
    
    // Department head leave approval methods
    fun loadPendingApprovalsLeaves() {
        viewModelScope.launch {
            try {
                when (val result = repository.getHRLeaveRequests()) {
                    is Result.Success -> {
                        val pending = result.data.filter { it.status == "Pending" }
                        _uiState.value = _uiState.value.copy(
                            pendingApprovalsLeaves = pending
                        )
                    }
                    is Result.Error -> {
                        Log.e("WorkFlexCheckout", "Error loading pending approvals: ${result.message}")
                    }
                    else -> {}
                }
            } catch (e: Exception) {
                Log.e("WorkFlexCheckout", "Exception loading pending approvals", e)
            }
        }
    }
    
    fun approveLeave(leaveId: Int) {
        viewModelScope.launch {
            try {
                when (val result = repository.updateLeaveStatus(leaveId, "Approved", null)) {
                    is Result.Success -> {
                        _uiState.value = _uiState.value.copy(
                            successMessage = "Leave request approved successfully",
                            pendingApprovalsLeaves = _uiState.value.pendingApprovalsLeaves.filter { it.id != leaveId }
                        )
                        kotlinx.coroutines.delay(3000)
                        _uiState.value = _uiState.value.copy(successMessage = null)
                    }
                    is Result.Error -> {
                        _uiState.value = _uiState.value.copy(error = result.message)
                    }
                    else -> {}
                }
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(error = "Failed to approve leave: ${e.message}")
            }
        }
    }
    
    fun approveLeaveWithDays(leaveId: Int, approvedDays: Int, approvalReason: String? = null) {
        viewModelScope.launch {
            try {
                when (val result = repository.updateLeaveStatusWithDays(leaveId, "Approved", approvedDays, approvalReason)) {
                    is Result.Success -> {
                        val message = if (approvalReason != null) {
                            "Leave approved for $approvedDays days"
                        } else {
                            "Leave request approved successfully"
                        }
                        _uiState.value = _uiState.value.copy(
                            successMessage = message,
                            pendingApprovalsLeaves = _uiState.value.pendingApprovalsLeaves.filter { it.id != leaveId }
                        )
                        kotlinx.coroutines.delay(3000)
                        _uiState.value = _uiState.value.copy(successMessage = null)
                    }
                    is Result.Error -> {
                        _uiState.value = _uiState.value.copy(error = result.message)
                    }
                    else -> {}
                }
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(error = "Failed to approve leave: ${e.message}")
            }
        }
    }
    
    fun rejectLeave(leaveId: Int, reason: String) {
        viewModelScope.launch {
            try {
                when (val result = repository.updateLeaveStatus(leaveId, "Rejected", reason)) {
                    is Result.Success -> {
                        _uiState.value = _uiState.value.copy(
                            successMessage = "Leave request rejected",
                            pendingApprovalsLeaves = _uiState.value.pendingApprovalsLeaves.filter { it.id != leaveId }
                        )
                        kotlinx.coroutines.delay(3000)
                        _uiState.value = _uiState.value.copy(successMessage = null)
                    }
                    is Result.Error -> {
                        _uiState.value = _uiState.value.copy(error = result.message)
                    }
                    else -> {}
                }
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(error = "Failed to reject leave: ${e.message}")
            }
        }
    }
    
    fun getRepository(): WorkFlexRepository {
        return repository
    }
}
