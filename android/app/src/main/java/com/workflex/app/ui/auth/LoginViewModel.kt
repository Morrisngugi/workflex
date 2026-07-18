package com.workflex.app.ui.auth

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.workflex.app.data.model.CompanySelectionOption
import com.workflex.app.data.model.LoginResponse
import com.workflex.app.data.model.User
import com.workflex.app.data.model.needsCompanySelection
import com.workflex.app.data.model.resolvedAccessToken
import com.workflex.app.data.repository.Result
import com.workflex.app.data.repository.WorkFlexRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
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
    val selectedPassword: String? = null,
    val selectingCompanyId: Int? = null
    ,
    val forgotLoading: Boolean = false,
    val forgotMessage: String? = null,
    val forgotError: String? = null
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
                _uiState.value = _uiState.value.copy(
                    isLoading = true,
                    error = null,
                    selectingCompanyId = null
                )
                when (val result = repository.login(email, password)) {
                    is Result.Success -> handleLoginResponse(
                        loginResponse = result.data,
                        email = email,
                        password = password
                    )
                    is Result.Error -> {
                        Log.e(TAG, "Login error: ${result.message}")
                        _uiState.value = _uiState.value.copy(
                            isLoading = false,
                            error = result.message
                        )
                    }
                    else -> Unit
                }
            } catch (e: Exception) {
                Log.e(TAG, "Unexpected error in login: ${e.javaClass.simpleName} - ${e.message}", e)
                _uiState.value = _uiState.value.copy(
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
                _uiState.value = _uiState.value.copy(
                    isLoading = true,
                    error = null,
                    selectingCompanyId = companyId
                )
                when (val result = repository.login(email, password, companyId)) {
                    is Result.Success -> handleLoginResponse(
                        loginResponse = result.data,
                        email = email,
                        password = password
                    )
                    is Result.Error -> {
                        Log.e(TAG, "Login error: ${result.message}")
                        _uiState.value = _uiState.value.copy(
                            isLoading = false,
                            selectingCompanyId = null,
                            error = result.message,
                            showCompanySelector = true
                        )
                    }
                    else -> Unit
                }
            } catch (e: Exception) {
                Log.e(TAG, "Unexpected error in login: ${e.javaClass.simpleName} - ${e.message}", e)
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    selectingCompanyId = null,
                    error = "Unexpected error: ${e.message}",
                    showCompanySelector = true
                )
            }
        }
    }

    private suspend fun handleLoginResponse(
        loginResponse: LoginResponse,
        email: String,
        password: String
    ) {
        Log.d(
            TAG,
            "Login response: companies count = ${loginResponse.companies?.size ?: 0}, " +
                "hasToken = ${loginResponse.resolvedAccessToken().isNotEmpty()}, " +
                "companies = ${loginResponse.companies}, " +
                "token = '${loginResponse.token}', " +
                "accessToken = '${loginResponse.accessToken}'"
        )

        // Check if company selection is needed using the extension function
        if (loginResponse.needsCompanySelection()) {
            Log.d(TAG, "Companies found in response (via needsCompanySelection), showing selector. Count: ${loginResponse.companies!!.size}")
            _uiState.value = LoginUiState(
                isLoading = false,
                showCompanySelector = true,
                companies = loginResponse.companies,
                selectedEmail = email,
                selectedPassword = password
            )
            return
        }
        
        // Explicit fallback check: if we have companies but no valid tokens, show selector
        // This handles edge cases where needsCompanySelection() might not work correctly
        if (!loginResponse.companies.isNullOrEmpty() && loginResponse.resolvedAccessToken().isEmpty()) {
            Log.d(TAG, "Companies found in response (via explicit check), showing selector. Count: ${loginResponse.companies.size}")
            _uiState.value = LoginUiState(
                isLoading = false,
                showCompanySelector = true,
                companies = loginResponse.companies,
                selectedEmail = email,
                selectedPassword = password
            )
            return
        }

        if (loginResponse.forcePasswordChange || loginResponse.user.forcePasswordChange) {
            Log.d(TAG, "User must change password before proceeding")
            _uiState.value = LoginUiState(
                isLoading = false,
                user = loginResponse.user,
                isSuccess = true,
                requiresPasswordChange = true
            )
            return
        }

        Log.d(TAG, "Login successful, fetching user profile")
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
            else -> Unit
        }
    }

    fun dismissCompanySelector() {
        _uiState.value = _uiState.value.copy(
            showCompanySelector = false,
            companies = emptyList(),
            selectedEmail = null,
            selectedPassword = null,
            selectingCompanyId = null
        )
    }

    fun requestForgotPassword(email: String) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(forgotLoading = true, forgotError = null, forgotMessage = null)
            try {
                when (val result = repository.forgotPassword(email)) {
                    is Result.Success -> {
                        _uiState.value = _uiState.value.copy(forgotLoading = false, forgotMessage = result.data.message)
                    }
                    is Result.Error -> {
                        _uiState.value = _uiState.value.copy(forgotLoading = false, forgotError = result.message)
                    }
                    else -> _uiState.value = _uiState.value.copy(forgotLoading = false, forgotError = "Unknown error")
                }
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(forgotLoading = false, forgotError = e.message ?: "Network error")
            }
        }
    }

    fun clearError() {
        _uiState.value = _uiState.value.copy(error = null)
    }
}
