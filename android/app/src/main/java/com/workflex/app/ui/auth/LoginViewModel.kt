package com.workflex.app.ui.auth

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

data class LoginUiState(
    val isLoading: Boolean = false,
    val user: User? = null,
    val error: String? = null,
    val isSuccess: Boolean = false
)

@HiltViewModel
class LoginViewModel @Inject constructor(
    private val repository: WorkFlexRepository
) : ViewModel() {
    
    private val _uiState = MutableStateFlow(LoginUiState())
    val uiState: StateFlow<LoginUiState> = _uiState.asStateFlow()
    
    fun login(email: String, password: String) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            when (val result = repository.login(email, password)) {
                is Result.Success -> {
                    // After login, fetch latest user profile from backend
                    when (val profileResult = repository.fetchAndSaveCurrentUserProfile()) {
                        is Result.Success -> {
                            _uiState.value = LoginUiState(
                                isLoading = false,
                                user = profileResult.data,
                                isSuccess = true
                            )
                        }
                        is Result.Error -> {
                            _uiState.value = LoginUiState(
                                isLoading = false,
                                error = profileResult.message
                            )
                        }
                        else -> {}
                    }
                }
                is Result.Error -> {
                    _uiState.value = LoginUiState(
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
}
