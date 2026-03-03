package com.workflex.app.ui.finance

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.workflex.app.data.local.PreferencesManager
import com.workflex.app.data.model.*
import com.workflex.app.data.remote.ApiService
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

data class FinanceUiState(
    val isLoading: Boolean = true,
    val userName: String = "",
    val company: Company? = null,
    val attendanceSummary: AttendanceSummary? = null,
    val employeeCount: Int = 0,
    val error: String? = null
)

@HiltViewModel
class FinanceViewModel @Inject constructor(
    private val apiService: ApiService,
    private val preferencesManager: PreferencesManager
) : ViewModel() {
    
    private val _uiState = MutableStateFlow(FinanceUiState())
    val uiState: StateFlow<FinanceUiState> = _uiState.asStateFlow()
    
    var userRole: String = "employee"
        private set
    
    private var authToken: String = ""
    
    init {
        viewModelScope.launch {
            preferencesManager.user.collect { user ->
                user?.let {
                    userRole = it.role
                    _uiState.update { state -> state.copy(userName = it.name ?: "Finance") }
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
                
                // Load employee count
                loadEmployeeCount()
                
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
    
    private suspend fun loadEmployeeCount() {
        try {
            val response = apiService.getEmployees(authToken)
            if (response.isSuccessful) {
                val employees = response.body()?.employees ?: emptyList()
                val count = employees.filter { !it.role.contains("system_admin") }.size
                _uiState.update { it.copy(employeeCount = count) }
            }
        } catch (e: Exception) {
            // Silently fail, not critical
        }
    }
}
