package com.workflex.app.ui.auth

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.workflex.app.data.model.User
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
    val requiresPasswordChange: Boolean = false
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
    
    fun clearError() {
        _uiState.value = _uiState.value.copy(error = null)
    }
}
