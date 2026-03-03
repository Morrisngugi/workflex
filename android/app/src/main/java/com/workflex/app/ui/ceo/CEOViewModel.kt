package com.workflex.app.ui.ceo

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.workflex.app.data.local.PreferencesManager
import com.workflex.app.data.model.*
import com.workflex.app.data.remote.ApiService
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

data class CEOUiState(
    val isLoading: Boolean = true,
    val userName: String = "",
    val company: Company? = null,
    val attendanceSummary: AttendanceSummary? = null,
    val pendingLeaves: List<LeaveRequest> = emptyList(),
    val pendingPayrollCount: Int = 0,
    val employeeCount: Int = 0,
    val error: String? = null
)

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
                
                // Load payroll status (if available)
                // loadPayrollStatus()
                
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
}
