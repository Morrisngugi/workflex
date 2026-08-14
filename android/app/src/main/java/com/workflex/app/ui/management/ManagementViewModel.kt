package com.workflex.app.ui.management

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.workflex.app.data.local.PreferencesManager
import com.workflex.app.data.model.*
import com.workflex.app.data.remote.ApiService
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ManagementUiState(
    val isLoading: Boolean = true,
    val company: Company? = null,
    val attendanceSummary: AttendanceSummary? = null,
    val pendingLeaves: List<LeaveRequest> = emptyList(),
    val userLeaves: List<LeaveRequest> = emptyList(),
    val employeeCount: Int = 0,
    val error: String? = null,
    val successMessage: String? = null
)

@HiltViewModel
class ManagementViewModel @Inject constructor(
    private val apiService: ApiService,
    private val preferencesManager: PreferencesManager
) : ViewModel() {
    
    private val _uiState = MutableStateFlow(ManagementUiState())
    val uiState: StateFlow<ManagementUiState> = _uiState.asStateFlow()
    
    var userRole: String = "employee"
        private set
    
    private var authToken: String = ""
    
    init {
        viewModelScope.launch {
            preferencesManager.user.collect { user ->
                user?.let {
                    userRole = it.role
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
                // Load company info (all management roles can see this)
                loadCompanyInfo()
                
                // Load attendance data if user has permission
                if (canViewAttendance()) {
                    loadAttendanceData()
                }
                
                // Load pending leave requests if user can approve
                if (canApproveLeaves()) {
                    loadPendingLeaves()
                }
                
                // Load user's own leave requests (for department heads and managers)
                loadUserLeaves()
                
                // Load employee count if user has permission
                if (canViewEmployeeStats()) {
                    loadEmployeeCount()
                }
                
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
                val count = response.body()?.employees?.size ?: 0
                _uiState.update { it.copy(employeeCount = count) }
            }
        } catch (e: Exception) {
            // Silently fail, not critical
        }
    }
    
    private suspend fun loadUserLeaves() {
        try {
            val response = apiService.getEmployeeLeaveRequests(authToken)
            if (response.isSuccessful) {
                val leaves = response.body()?.leaveRequests ?: emptyList()
                _uiState.update { it.copy(userLeaves = leaves) }
            }
        } catch (e: Exception) {
            // Silently fail, not critical
        }
    }
    
    fun applyForLeave(
        leaveType: String,
        startDate: String,
        endDate: String,
        reason: String
    ) {
        viewModelScope.launch {
            try {
                val request = CreateLeaveRequest(
                    type = leaveType,
                    startDate = startDate,
                    endDate = endDate,
                    reason = reason
                )
                val response = apiService.createLeaveRequest(authToken, request)
                
                if (response.isSuccessful) {
                    _uiState.update { it.copy(successMessage = "Leave request submitted successfully") }
                    // Reload leaves
                    loadUserLeaves()
                    // Clear message after 3 seconds
                    kotlinx.coroutines.delay(3000)
                    _uiState.update { it.copy(successMessage = null) }
                } else {
                    _uiState.update { it.copy(error = "Failed to submit leave request") }
                }
            } catch (e: Exception) {
                _uiState.update { it.copy(error = e.message ?: "Failed to submit leave request") }
            }
        }
    }
    
    fun approveLeave(leaveId: Int) {
        viewModelScope.launch {
            try {
                val request = UpdateLeaveStatusRequest(status = "approved")
                val response = apiService.updateLeaveStatus(authToken, leaveId, request)
                
                if (response.isSuccessful) {
                    _uiState.update { it.copy(successMessage = "Leave approved successfully") }
                    // Remove from pending list
                    _uiState.update {
                        it.copy(
                            pendingLeaves = it.pendingLeaves.filter { leave -> leave.id != leaveId }
                        )
                    }
                    // Clear message after 3 seconds
                    kotlinx.coroutines.delay(3000)
                    _uiState.update { it.copy(successMessage = null) }
                } else {
                    _uiState.update { it.copy(error = "Failed to approve leave") }
                }
            } catch (e: Exception) {
                _uiState.update { it.copy(error = "Failed to approve leave: ${e.message}") }
            }
        }
    }
    
    fun approveLeaveWithDays(leaveId: Int, approvedDays: Int, approvalReason: String? = null) {
        viewModelScope.launch {
            try {
                val request = UpdateLeaveStatusRequest(
                    status = "approved",
                    approvedDays = approvedDays,
                    approvalReason = approvalReason
                )
                val response = apiService.updateLeaveStatus(authToken, leaveId, request)
                
                if (response.isSuccessful) {
                    val message = if (approvalReason != null) {
                        "Leave approved for $approvedDays days"
                    } else {
                        "Leave approved successfully"
                    }
                    _uiState.update { it.copy(successMessage = message) }
                    // Remove from pending list
                    _uiState.update {
                        it.copy(
                            pendingLeaves = it.pendingLeaves.filter { leave -> leave.id != leaveId }
                        )
                    }
                    // Clear message after 3 seconds
                    kotlinx.coroutines.delay(3000)
                    _uiState.update { it.copy(successMessage = null) }
                } else {
                    _uiState.update { it.copy(error = "Failed to approve leave") }
                }
            } catch (e: Exception) {
                _uiState.update { it.copy(error = "Failed to approve leave: ${e.message}") }
            }
        }
    }

    fun editLeaveApproval(leaveId: Int, action: String, newApprovedDays: Int? = null, editReason: String? = null) {
        viewModelScope.launch {
            try {
                val response = apiService.editLeaveApproval(
                    authToken,
                    leaveId,
                    mapOf(
                        "action" to action,
                        "newApprovedDays" to newApprovedDays,
                        "editReason" to editReason
                    )
                )

                if (response.isSuccessful) {
                    val message = if (action == "recall") {
                        "Leave recalled successfully"
                    } else {
                        "Leave approval updated successfully"
                    }
                    _uiState.update { it.copy(successMessage = message) }
                    // Reload leaves
                    loadPendingLeaves()
                    // Clear message after 3 seconds
                    kotlinx.coroutines.delay(3000)
                    _uiState.update { it.copy(successMessage = null) }
                } else {
                    _uiState.update { it.copy(error = "Failed to update leave") }
                }
            } catch (e: Exception) {
                _uiState.update { it.copy(error = "Failed to update leave: ${e.message}") }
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
                    // Remove from pending list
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
    
    fun updateCompanyInfo(logoUri: android.net.Uri?, clockInLocation: ClockInLocation?) {
        viewModelScope.launch {
            try {
                // Update clock-in location if provided
                if (clockInLocation != null) {
                    val request = UpdateCompanyRequest(
                        name = null,
                        workingDays = null,
                        workingHours = null,
                        clockInLocation = clockInLocation
                    )
                    val response = apiService.updateCompanyInfo(authToken, request)
                    if (response.isSuccessful) {
                        _uiState.update { it.copy(company = response.body()?.company) }
                    }
                }
                
                // Upload logo if provided
                if (logoUri != null) {
                    // TODO: Implement logo upload with MultipartBody
                    // This requires converting the Uri to a File and creating MultipartBody.Part
                }
                
                // Reload company info to get latest data
                loadCompanyInfo()
            } catch (e: Exception) {
                _uiState.update { it.copy(error = "Failed to update company info") }
            }
        }
    }
    
    fun clearMessages() {
        _uiState.update { it.copy(error = null, successMessage = null) }
    }
    
    // Permission helper functions
    private fun canViewAttendance(): Boolean {
        return userRole in listOf(
            "ceo", "managing_director", "cfo", "finance_manager",
            "hr_manager", "hr_officer", "payroll_officer", "accountant"
        )
    }
    
    private fun canApproveLeaves(): Boolean {
        return userRole in listOf("ceo", "managing_director", "hr_manager", "department_head")
    }
    
    private fun canViewEmployeeStats(): Boolean {
        return userRole in listOf(
            "system_admin", "ceo", "managing_director", "cfo", "finance_manager",
            "hr_manager", "hr_officer", "payroll_officer", "accountant"
        )
    }
}
