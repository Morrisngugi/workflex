package com.workpay.app

import androidx.compose.runtime.*
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.workpay.app.ui.admin.AdminDashboardScreen
import com.workpay.app.ui.auth.LoginScreen
import com.workpay.app.ui.employee.EmployeeDashboardMain
import com.workpay.app.ui.hr.HRDashboardMain

sealed class Screen(val route: String) {
    object Login : Screen("login")
    object AdminDashboard : Screen("admin_dashboard")
    object HRDashboard : Screen("hr_dashboard")
    object EmployeeDashboard : Screen("employee_dashboard")
}

@Composable
fun WorkPayApp() {
    val navController = rememberNavController()
    
    NavHost(
        navController = navController,
        startDestination = Screen.Login.route
    ) {
        composable(Screen.Login.route) {
            LoginScreen(
                onLoginSuccess = { role ->
                    when (role) {
                        "system_admin" -> navController.navigate(Screen.AdminDashboard.route) {
                            popUpTo(Screen.Login.route) { inclusive = true }
                        }
                        "hr_manager" -> navController.navigate(Screen.HRDashboard.route) {
                            popUpTo(Screen.Login.route) { inclusive = true }
                        }
                        "employee" -> navController.navigate(Screen.EmployeeDashboard.route) {
                            popUpTo(Screen.Login.route) { inclusive = true }
                        }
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
        
        composable(Screen.HRDashboard.route) {
            HRDashboardMain(
                onLogout = {
                    navController.navigate(Screen.Login.route) {
                        popUpTo(0) { inclusive = true }
                    }
                }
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
