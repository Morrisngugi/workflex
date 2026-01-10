package com.workpay.app.ui.employee

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.workpay.app.data.model.LeaveRequest
import com.workpay.app.data.repository.Result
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
    val successMessage: String? = null,
    val userName: String = "",
    val userEmail: String = "",
    val userRole: String = "Employee",
    val leaveRequests: List<LeaveRequest> = emptyList(),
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
        loadLeaveRequests()
    }
    
    private fun loadEmployeeData() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true)
            try {
                repository.getCurrentUser().collect { user ->
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        userName = user?.name ?: "Employee",
                        userEmail = user?.email ?: ""
                    )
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
                    val leaves = result.data
                    val pending = leaves.count { it.status == "Pending" }
                    val approved = leaves.count { it.status == "Approved" }
                    
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        leaveRequests = leaves,
                        pendingLeaves = pending,
                        usedLeaves = approved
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
    
    fun clearMessages() {
        _uiState.value = _uiState.value.copy(error = null, successMessage = null)
    }
    
    fun refreshData() {
        loadEmployeeData()
    }
    
    fun clearError() {
        _uiState.value = _uiState.value.copy(error = null)
    }
}
