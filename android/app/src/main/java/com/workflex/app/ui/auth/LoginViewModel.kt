package com.workflex.app.ui.auth

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.workflex.app.data.model.User
import com.workflex.app.data.model.CompanySelectionOption
import com.workflex.app.data.repository.Result
import com.workflex.app.data.repository.WorkFlexRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.first
import javax.inject.Inject

private const val TAG = "LoginViewModel"

data class LoginUiState(
    val isLoading: Boolean = false,
    val user: User? = null,
    val error: String? = null,
    val isSuccess: Boolean = false,
    val requiresPasswordChange: Boolean = false,
    val showCompanySelector: Boolean = false,
    val companies: List<CompanySelectionOption> = emptyList(),
    val selectedEmail: String? = null,
    val selectedPassword: String? = null
)

@HiltViewModel
class LoginViewModel @Inject constructor(
    private val repository: WorkFlexRepository
) : ViewModel() {
    
    private val _uiState = MutableStateFlow(LoginUiState())
    val uiState: StateFlow<LoginUiState> = _uiState.asStateFlow()
    
    fun login(email: String, password: String) {
        viewModelScope.launch {
            try {
                Log.d(TAG, "Login initiated for: $email")
                _uiState.value = _uiState.value.copy(isLoading = true, error = null)
                when (val result = repository.login(email, password)) {
                    is Result.Success -> {
                        val loginResponse = result.data
                        
                        // Check if multiple companies are available for this email
                        if (!loginResponse.companies.isNullOrEmpty() && loginResponse.companies.size > 1) {
                            Log.d(TAG, "Multiple companies found for this email, showing selector")
                            _uiState.value = LoginUiState(
                                isLoading = false,
                                showCompanySelector = true,
                                companies = loginResponse.companies,
                                selectedEmail = email,
                                selectedPassword = password
                            )
                            return@launch
                        }
                        
                        // Check if user needs to change password
                        if (loginResponse.forcePasswordChange || loginResponse.user.forcePasswordChange) {
                            Log.d(TAG, "User must change password before proceeding")
                            _uiState.value = LoginUiState(
                                isLoading = false,
                                user = loginResponse.user,
                                isSuccess = true,
                                requiresPasswordChange = true
                            )
                        } else {
                            Log.d(TAG, "Login successful, fetching user profile")
                            // After login, fetch latest user profile from backend
                            when (val profileResult = repository.fetchAndSaveCurrentUserProfile()) {
                                is Result.Success -> {
                                    Log.d(TAG, "Profile fetched successfully")
                                    _uiState.value = LoginUiState(
                                        isLoading = false,
                                        user = profileResult.data,
                                        isSuccess = true
                                    )
                                }
                                is Result.Error -> {
                                    Log.e(TAG, "Profile fetch error: ${profileResult.message}")
                                    _uiState.value = LoginUiState(
                                        isLoading = false,
                                        error = profileResult.message
                                    )
                                }
                                else -> {}
                            }
                        }
                    }
                    is Result.Error -> {
                        Log.e(TAG, "Login error: ${result.message}")
                        _uiState.value = LoginUiState(
                            isLoading = false,
                            error = result.message
                        )
                    }
                    else -> {}
                }
            } catch (e: Exception) {
                Log.e(TAG, "Unexpected error in login: ${e.javaClass.simpleName} - ${e.message}", e)
                e.printStackTrace()
                _uiState.value = LoginUiState(
                    isLoading = false,
                    error = "Unexpected error: ${e.message}"
                )
            }
        }
    }
    
    fun loginWithCompany(email: String, password: String, companyId: Int) {
        viewModelScope.launch {
            try {
                Log.d(TAG, "Login with company initiated for: $email, companyId: $companyId")
                _uiState.value = _uiState.value.copy(isLoading = true, error = null)
                when (val result = repository.login(email, password, companyId)) {
                    is Result.Success -> {
                        val loginResponse = result.data
                        
                        // Check if user needs to change password
                        if (loginResponse.forcePasswordChange || loginResponse.user.forcePasswordChange) {
                            Log.d(TAG, "User must change password before proceeding")
                            _uiState.value = LoginUiState(
                                isLoading = false,
                                user = loginResponse.user,
                                isSuccess = true,
                                requiresPasswordChange = true
                            )
                        } else {
                            Log.d(TAG, "Login successful, fetching user profile")
                            // After login, fetch latest user profile from backend
                            when (val profileResult = repository.fetchAndSaveCurrentUserProfile()) {
                                is Result.Success -> {
                                    Log.d(TAG, "Profile fetched successfully")
                                    _uiState.value = LoginUiState(
                                        isLoading = false,
                                        user = profileResult.data,
                                        isSuccess = true,
                                        showCompanySelector = false
                                    )
                                }
                                is Result.Error -> {
                                    Log.e(TAG, "Profile fetch error: ${profileResult.message}")
                                    _uiState.value = LoginUiState(
                                        isLoading = false,
                                        error = profileResult.message,
                                        showCompanySelector = false
                                    )
                                }
                                else -> {}
                            }
                        }
                    }
                    is Result.Error -> {
                        Log.e(TAG, "Login error: ${result.message}")
                        _uiState.value = LoginUiState(
                            isLoading = false,
                            error = result.message,
                            showCompanySelector = true,
                            companies = _uiState.value.companies,
                            selectedEmail = email,
                            selectedPassword = password
                        )
                    }
                    else -> {}
                }
            } catch (e: Exception) {
                Log.e(TAG, "Unexpected error in login: ${e.javaClass.simpleName} - ${e.message}", e)
                e.printStackTrace()
                _uiState.value = LoginUiState(
                    isLoading = false,
                    error = "Unexpected error: ${e.message}",
                    showCompanySelector = true,
                    companies = _uiState.value.companies,
                    selectedEmail = email,
                    selectedPassword = password
                )
            }
        }
    }
    
    fun dismissCompanySelector() {
        _uiState.value = _uiState.value.copy(
            showCompanySelector = false,
            companies = emptyList(),
            selectedEmail = null,
            selectedPassword = null
        )
    }
    
    fun clearError() {
        _uiState.value = _uiState.value.copy(error = null)
    }
}
