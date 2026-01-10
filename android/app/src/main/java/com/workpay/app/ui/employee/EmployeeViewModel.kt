package com.workpay.app.ui.employee

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.workpay.app.data.repository.WorkPayRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

data class EmployeeUiState(
    val isLoading: Boolean = false,
    val error: String? = null,
    val userName: String = "",
    val userEmail: String = "",
    val userRole: String = "Employee",
    val availableLeaves: Int = 12,
    val usedLeaves: Int = 5,
    val pendingLeaves: Int = 3,
    val presentDays: Int = 22,
    val absentDays: Int = 2,
    val lateDays: Int = 1
)

@HiltViewModel
class EmployeeViewModel @Inject constructor(
    private val repository: WorkPayRepository
) : ViewModel() {
    
    private val _uiState = MutableStateFlow(EmployeeUiState())
    val uiState: StateFlow<EmployeeUiState> = _uiState.asStateFlow()
    
    init {
        loadEmployeeData()
    }
    
    private fun loadEmployeeData() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true)
            try {
                // Load employee data from repository
                // This is a placeholder - implement actual API calls
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    userName = "John Doe",
                    userEmail = "john.doe@workpay.com"
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    error = e.message
                )
            }
        }
    }
    
    fun checkIn() {
        viewModelScope.launch {
            try {
                // Implement check-in logic
                // repository.checkIn()
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(error = e.message)
            }
        }
    }
    
    fun checkOut() {
        viewModelScope.launch {
            try {
                // Implement check-out logic
                // repository.checkOut()
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(error = e.message)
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
            try {
                // Implement leave application logic
                // repository.applyLeave(leaveType, startDate, endDate, reason)
                _uiState.value = _uiState.value.copy(
                    pendingLeaves = _uiState.value.pendingLeaves + 1
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(error = e.message)
            }
        }
    }
    
    fun refreshData() {
        loadEmployeeData()
    }
    
    fun clearError() {
        _uiState.value = _uiState.value.copy(error = null)
    }
}
