package com.workflex.app.ui.ceo

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.workflex.app.data.local.PreferencesManager
import com.workflex.app.data.model.*
import com.workflex.app.data.remote.ApiService
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import org.json.JSONException
import org.json.JSONObject
import javax.inject.Inject

private fun parseAttendanceErrorMessage(errorBody: String?, fallback: String): String {
    if (errorBody.isNullOrBlank()) return fallback

    return try {
        JSONObject(errorBody).optString("message").takeIf { it.isNotBlank() } ?: fallback
    } catch (_: JSONException) {
        fallback
    }
}

data class CEOUiState(
    val isLoading: Boolean = true,
    val userName: String = "",
    val company: Company? = null,
    val attendanceSummary: AttendanceSummary? = null,
    val pendingLeaves: List<LeaveRequest> = emptyList(),
    val pendingPayrollCount: Int = 0,
    val employeeCount: Int = 0,
    
    // New CEO Metrics
    val workforceAnalytics: WorkforceAnalytics? = null,
    val payrollOverview: PayrollOverview? = null,
    val approvalQueue: ApprovalQueue? = null,
    val engagement: EmployeeEngagement? = null,
    val alerts: AlertsResponse? = null,
    
    val error: String? = null,
    val isOptionalAttendance: Boolean = false,
    val isClockingIn: Boolean = false,
    val clockInError: String? = null,
    val isCurrentlyCheckedIn: Boolean = false,
    val clockInTime: String? = null,
    val activeSessionTimestamp: String? = null,
    val activeWorkShiftId: Int? = null,
    val activeShiftName: String? = null,
    val activeShiftCategoryName: String? = null,
    val successMessage: String? = null,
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
}

internal fun CEOUiState.withClockInAvailability(data: ClockInAllowedResponse): CEOUiState {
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
class CEOViewModel @Inject constructor(
    private val apiService: ApiService,
    private val preferencesManager: PreferencesManager
) : ViewModel() {
    
    private val _uiState = MutableStateFlow(CEOUiState())
    val uiState: StateFlow<CEOUiState> = _uiState.asStateFlow()
    
    private var authToken: String = ""
    
    init {
        viewModelScope.launch {
            preferencesManager.user.collect { user ->
                user?.let {
                    _uiState.update { state -> state.copy(userName = it.name ?: "CEO") }
                }
            }
        }
        
        viewModelScope.launch {
            preferencesManager.token.collect { token ->
                authToken = "Bearer $token"
            }
        }
    }
    
    fun loadDashboardData() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            
            try {
                // Load company info
                loadCompanyInfo()
                
                // Load attendance data
                loadAttendanceData()
                
                // Load pending leave requests
                loadPendingLeaves()
                
                // Load employee count
                loadEmployeeCount()
                
                // Load new CEOmetrics
                loadWorkforceAnalytics()
                loadPayrollOverview()
                loadApprovalQueue()
                loadEngagementMetrics()
                loadCriticalAlerts()
                
                _uiState.update { it.copy(isLoading = false) }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        error = e.message ?: "Failed to load dashboard data"
                    )
                }
            }
        }
    }
    
    private suspend fun loadCompanyInfo() {
        try {
            val response = apiService.getCompanyInfo(authToken)
            if (response.isSuccessful) {
                _uiState.update { it.copy(company = response.body()?.company) }
            }
        } catch (e: Exception) {
            // Silently fail, not critical
        }
    }
    
    private suspend fun loadAttendanceData() {
        try {
            val response = apiService.getHRAttendance(authToken)
            if (response.isSuccessful) {
                val data = response.body()
                _uiState.update { it.copy(attendanceSummary = data?.summary) }
            }
        } catch (e: Exception) {
            // Silently fail, not critical
        }
    }
    
    private suspend fun loadPendingLeaves() {
        try {
            val response = apiService.getHRLeaveRequests(authToken)
            if (response.isSuccessful) {
                val allLeaves = response.body()?.leaveRequests ?: emptyList()
                val pending = allLeaves.filter { it.status == "pending" }
                _uiState.update { it.copy(pendingLeaves = pending) }
            }
        } catch (e: Exception) {
            // Silently fail, not critical
        }
    }
    
    private suspend fun loadEmployeeCount() {
        try {
            val response = apiService.getEmployees(authToken)
            if (response.isSuccessful) {
                val employees = response.body()?.employees ?: emptyList()
                // Filter out system admins
                val count = employees.filter { !it.role.contains("system_admin") }.size
                _uiState.update { it.copy(employeeCount = count) }
            }
        } catch (e: Exception) {
            // Silently fail, not critical
        }
    }
    
    fun approveLeave(leaveId: Int) {
        viewModelScope.launch {
            try {
                val request = UpdateLeaveStatusRequest(status = "approved")
                val response = apiService.updateLeaveStatus(authToken, leaveId, request)
                
                if (response.isSuccessful) {
                    _uiState.update {
                        it.copy(
                            pendingLeaves = it.pendingLeaves.filter { leave -> leave.id != leaveId }
                        )
                    }
                }
            } catch (e: Exception) {
                _uiState.update { it.copy(error = "Failed to approve leave") }
            }
        }
    }
    
    fun rejectLeave(leaveId: Int, reason: String) {
        viewModelScope.launch {
            try {
                val request = UpdateLeaveStatusRequest(
                    status = "rejected",
                    rejectionReason = reason
                )
                val response = apiService.updateLeaveStatus(authToken, leaveId, request)
                
                if (response.isSuccessful) {
                    _uiState.update {
                        it.copy(
                            pendingLeaves = it.pendingLeaves.filter { leave -> leave.id != leaveId }
                        )
                    }
                }
            } catch (e: Exception) {
                _uiState.update { it.copy(error = "Failed to reject leave") }
            }
        }
    }
    
    // New CEO Metrics Loading Methods
    private suspend fun loadWorkforceAnalytics() {
        try {
            val response = apiService.getWorkforceAnalytics(authToken)
            if (response.isSuccessful && response.body() != null) {
                _uiState.update { it.copy(workforceAnalytics = response.body()) }
            }
        } catch (e: Exception) {
            // Silently fail, not critical
        }
    }
    
    private suspend fun loadPayrollOverview() {
        try {
            val response = apiService.getPayrollOverview(authToken)
            if (response.isSuccessful && response.body() != null) {
                _uiState.update { it.copy(payrollOverview = response.body()) }
            }
        } catch (e: Exception) {
            // Silently fail, not critical
        }
    }
    
    private suspend fun loadApprovalQueue() {
        try {
            val response = apiService.getApprovalQueue(authToken)
            if (response.isSuccessful && response.body() != null) {
                _uiState.update { it.copy(approvalQueue = response.body()) }
            }
        } catch (e: Exception) {
            // Silently fail, not critical
        }
    }
    
    private suspend fun loadEngagementMetrics() {
        try {
            val response = apiService.getEmployeeEngagement(authToken)
            if (response.isSuccessful && response.body() != null) {
                _uiState.update { it.copy(engagement = response.body()) }
            }
        } catch (e: Exception) {
            // Silently fail, not critical
        }
    }
    
    private suspend fun loadCriticalAlerts() {
        try {
            val response = apiService.getCriticalAlerts(authToken)
            if (response.isSuccessful && response.body() != null) {
                _uiState.update { it.copy(alerts = response.body()) }
            }
        } catch (e: Exception) {
            // Silently fail, not critical
        }
    }
    
    fun checkIfClockInAllowed() {
        viewModelScope.launch {
            _uiState.update { it.copy(isClockingIn = true, clockInError = null) }
            
            try {
                val response = apiService.checkIfClockInAllowed(authToken)
                if (response.isSuccessful && response.body() != null) {
                    val data = response.body()!!
                    _uiState.update { it.withClockInAvailability(data) }
                } else {
                    _uiState.update { it.copy(
                        isClockingIn = false,
                        clockInError = "Failed to check availability"
                    )}
                }
            } catch (e: Exception) {
                _uiState.update { it.copy(
                    isClockingIn = false,
                    clockInError = e.message ?: "Error checking availability"
                )}
            }
        }
    }
    
    fun setClockInError(message: String) {
        _uiState.update { it.copy(clockInError = message) }
    }

    fun checkIn(
        latitude: Double,
        longitude: Double,
        shiftStart: String? = null,
        shiftEnd: String? = null,
        shiftId: Int? = null
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(isClockingIn = true, clockInError = null) }
            
            try {
                val resolvedShiftStart = shiftStart ?: _uiState.value.openShifts.firstOrNull()?.start ?: _uiState.value.availableShifts.firstOrNull()?.start ?: ""
                val resolvedShiftEnd = shiftEnd ?: _uiState.value.openShifts.firstOrNull()?.end ?: _uiState.value.availableShifts.firstOrNull()?.end ?: ""
                
                val request = CheckInRequest(
                    latitude = latitude,
                    longitude = longitude,
                    shiftStart = resolvedShiftStart,
                    shiftEnd = resolvedShiftEnd,
                    shiftId = shiftId
                )
                val response = apiService.checkIn(authToken, request)
                if (response.isSuccessful && response.body() != null) {
                    val data = response.body()!!
                    _uiState.update { it.copy(
                        isClockingIn = false,
                        isCurrentlyCheckedIn = true,
                        clockInTime = data.timestamp ?: "",
                        shiftStart = data.shiftStart,
                        shiftEnd = data.shiftEnd,
                        successMessage = data.message
                    )}
                } else {
                    val errorMessage = parseAttendanceErrorMessage(
                        response.errorBody()?.string(),
                        "Failed to check in"
                    )
                    if (errorMessage.contains("Already checked in", ignoreCase = true)) {
                        checkIfClockInAllowed()
                        _uiState.update { it.copy(isClockingIn = false, clockInError = "Already checked in. Please check out first.") }
                    } else {
                        _uiState.update { it.copy(isClockingIn = false, clockInError = errorMessage) }
                    }
                }
            } catch (e: Exception) {
                _uiState.update { it.copy(
                    isClockingIn = false,
                    clockInError = e.message ?: "Error during check-in"
                )}
            }
        }
    }
    
    fun checkOut(latitude: Double, longitude: Double) {
        viewModelScope.launch {
            _uiState.update { it.copy(isClockingIn = true, clockInError = null) }
            
            try {
                val request = CheckOutRequest(latitude = latitude, longitude = longitude)
                val response = apiService.checkOut(authToken, request)
                if (response.isSuccessful && response.body() != null) {
                    val data = response.body()!!
                    _uiState.update { it.copy(
                        isClockingIn = false,
                        isCurrentlyCheckedIn = false,
                        successMessage = data.message
                    )}
                } else {
                    val errorMessage = parseAttendanceErrorMessage(
                        response.errorBody()?.string(),
                        "Failed to check out"
                    )
                    _uiState.update { it.copy(
                        isClockingIn = false,
                        clockInError = errorMessage
                    )}
                }
            } catch (e: Exception) {
                _uiState.update { it.copy(
                    isClockingIn = false,
                    clockInError = e.message ?: "Error during check-out"
                )}
            }
        }
    }
}
