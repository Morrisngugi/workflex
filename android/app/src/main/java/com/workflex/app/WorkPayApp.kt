package com.workflex.app

import androidx.compose.runtime.*
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.workflex.app.data.local.PreferencesManager
import com.workflex.app.ui.admin.AdminDashboardScreen
import com.workflex.app.ui.auth.LoginScreen
import com.workflex.app.ui.auth.ChangePasswordScreen
import com.workflex.app.ui.ceo.CEODashboardScreen
import com.workflex.app.ui.employee.EmployeeDashboardMain
import com.workflex.app.ui.finance.FinanceDashboardScreen
import com.workflex.app.ui.hr.HRDashboardMain
import com.workflex.app.ui.management.ManagementDashboardScreen
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import javax.inject.Inject

sealed class Screen(val route: String) {
    object Login : Screen("login")
    object ChangePassword : Screen("change_password")
    object AdminDashboard : Screen("admin_dashboard")
    object CEODashboard : Screen("ceo_dashboard")
    object HRDashboard : Screen("hr_dashboard")
    object FinanceDashboard : Screen("finance_dashboard")
    object ManagementDashboard : Screen("management_dashboard")
    object EmployeeDashboard : Screen("employee_dashboard")
}

@HiltViewModel
class AuthCheckViewModel @Inject constructor(
    private val preferencesManager: PreferencesManager
) : ViewModel() {
    
    private val _authState = mutableStateOf<AuthState>(AuthState.Loading)
    val authState: State<AuthState> = _authState
    
    init {
        checkAuthStatus()
    }
    
    private fun checkAuthStatus() {
        viewModelScope.launch {
            val user = preferencesManager.user.first()
            val token = preferencesManager.token.first()
            
            _authState.value = if (user != null && !token.isNullOrEmpty()) {
                AuthState.Authenticated(user.role)
            } else {
                AuthState.Unauthenticated
            }
        }
    }
    
    sealed class AuthState {
        object Loading : AuthState()
        object Unauthenticated : AuthState()
        data class Authenticated(val role: String) : AuthState()
    }
}

@Composable
fun WorkFlexApp() {
    val navController = rememberNavController()
    val viewModel: AuthCheckViewModel = hiltViewModel()
    val authState by viewModel.authState
    
    // Determine start destination based on auth state
    val startDestination = when (val state = authState) {
        is AuthCheckViewModel.AuthState.Loading -> Screen.Login.route
        is AuthCheckViewModel.AuthState.Unauthenticated -> Screen.Login.route
        is AuthCheckViewModel.AuthState.Authenticated -> {
            when (state.role) {
                "system_admin" -> Screen.AdminDashboard.route
                "ceo", "managing_director" -> Screen.CEODashboard.route
                "cfo", "finance_manager", "accountant", "payroll_officer" -> Screen.FinanceDashboard.route
                "hr_manager", "hr_officer", "department_head" -> Screen.EmployeeDashboard.route
                "employee" -> Screen.EmployeeDashboard.route
                else -> Screen.Login.route
            }
        }
    }
    
    // Only show navigation once auth check is complete
    if (authState !is AuthCheckViewModel.AuthState.Loading) {
        NavHost(
            navController = navController,
            startDestination = startDestination
        ) {
        composable(Screen.Login.route) {
            LoginScreen(
                onLoginSuccess = { role ->
                    when (role) {
                        "system_admin" -> navController.navigate(Screen.AdminDashboard.route) {
                            popUpTo(Screen.Login.route) { inclusive = true }
                        }
                        "ceo", "managing_director" -> {
                            navController.navigate(Screen.CEODashboard.route) {
                                popUpTo(Screen.Login.route) { inclusive = true }
                            }
                        }
                        "hr_manager" -> navController.navigate(Screen.HRDashboard.route) {
                            popUpTo(Screen.Login.route) { inclusive = true }
                        }
                        "cfo", "finance_manager", "accountant", "payroll_officer" -> {
                            navController.navigate(Screen.FinanceDashboard.route) {
 popUpTo(Screen.Login.route) { inclusive = true }
                            }
                        }
                        "hr_manager", "hr_officer" -> {
                            navController.navigate(Screen.EmployeeDashboard.route) {
                                popUpTo(Screen.Login.route) { inclusive = true }
                            }
                        }
                        "department_head" -> {
                            navController.navigate(Screen.EmployeeDashboard.route) {
                                popUpTo(Screen.Login.route) { inclusive = true }
                            }
                        }
                        "employee" -> navController.navigate(Screen.EmployeeDashboard.route) {
                            popUpTo(Screen.Login.route) { inclusive = true }
                        }
                    }
                },
                onChangePasswordRequired = {
                    navController.navigate(Screen.ChangePassword.route) {
                        popUpTo(Screen.Login.route) { inclusive = false }
                    }
                }
            )
        }
        
        composable(Screen.ChangePassword.route) {
            ChangePasswordScreen(
                onPasswordChanged = {
                    navController.navigate(Screen.Login.route) {
                        popUpTo(0) { inclusive = true }
                    }
                }
            )
        }
        
        composable(Screen.AdminDashboard.route) {
            AdminDashboardScreen(
                onLogout = {
                    navController.navigate(Screen.Login.route) {
                        popUpTo(0) { inclusive = true }
                    }
                }
            )
        }
        
        composable(Screen.CEODashboard.route) {
            CEODashboardScreen(
                onLogout = {
                    navController.navigate(Screen.Login.route) {
                        popUpTo(0) { inclusive = true }
                    }
                },
                onNavigateToManagement = {
                    navController.navigate(Screen.ManagementDashboard.route)
                }
            )
        }
        
        composable(Screen.HRDashboard.route) {
            HRDashboardMain(
                onLogout = {
                    navController.navigate(Screen.Login.route) {
                        popUpTo(0) { inclusive = true }
                    }
                }
            )
        }
        
        composable(Screen.FinanceDashboard.route) {
            FinanceDashboardScreen(
                onLogout = {
                    navController.navigate(Screen.Login.route) {
                        popUpTo(0) { inclusive = true }
                    }
                }
            )
        }
        
        composable(Screen.ManagementDashboard.route) {
            ManagementDashboardScreen(
                onLogout = {
                    navController.navigate(Screen.Login.route) {
                        popUpTo(0) { inclusive = true }
                    }
                },
                onNavigateBack = if (navController.previousBackStackEntry != null) {
                    { navController.popBackStack() }
                } else null
            )
        }
        
        composable(Screen.EmployeeDashboard.route) {
            EmployeeDashboardMain(
                onLogout = {
                    navController.navigate(Screen.Login.route) {
                        popUpTo(0) { inclusive = true }
                    }
                }
            )
        }
        }
    }
}
