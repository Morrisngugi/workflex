package com.workpay.app.ui.hr

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.hilt.navigation.compose.hiltViewModel
import com.workpay.app.ui.hr.attendance.AttendanceScreen
import com.workpay.app.ui.hr.documents.DocumentsScreen
import com.workpay.app.ui.hr.employees.EmployeesScreen
import com.workpay.app.ui.hr.leaves.LeavesScreen
import com.workpay.app.ui.hr.settings.SettingsScreen

sealed class HRTab(val title: String, val icon: androidx.compose.ui.graphics.vector.ImageVector) {
    object Employees : HRTab("Employees", Icons.Default.Person)
    object Attendance : HRTab("Attendance", Icons.Default.DateRange)
    object Leaves : HRTab("Leaves", Icons.Default.Edit)
    object Documents : HRTab("Documents", Icons.Default.Add)
    object Settings : HRTab("Settings", Icons.Default.Settings)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HRDashboardMain(
    onLogout: () -> Unit,
    viewModel: HRViewModel = hiltViewModel()
) {
    var selectedTab by remember { mutableStateOf<HRTab>(HRTab.Employees) }
    
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("HR Manager - ${selectedTab.title}") },
                actions = {
                    IconButton(onClick = onLogout) {
                        Icon(Icons.Default.Logout, "Logout")
                    }
                }
            )
        },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(
                    icon = { Icon(HRTab.Employees.icon, contentDescription = null) },
                    label = { Text(HRTab.Employees.title) },
                    selected = selectedTab == HRTab.Employees,
                    onClick = { selectedTab = HRTab.Employees }
                )
                NavigationBarItem(
                    icon = { Icon(HRTab.Attendance.icon, contentDescription = null) },
                    label = { Text(HRTab.Attendance.title) },
                    selected = selectedTab == HRTab.Attendance,
                    onClick = { selectedTab = HRTab.Attendance }
                )
                NavigationBarItem(
                    icon = { Icon(HRTab.Leaves.icon, contentDescription = null) },
                    label = { Text(HRTab.Leaves.title) },
                    selected = selectedTab == HRTab.Leaves,
                    onClick = { selectedTab = HRTab.Leaves }
                )
                NavigationBarItem(
                    icon = { Icon(HRTab.Documents.icon, contentDescription = null) },
                    label = { Text(HRTab.Documents.title) },
                    selected = selectedTab == HRTab.Documents,
                    onClick = { selectedTab = HRTab.Documents }
                )
                NavigationBarItem(
                    icon = { Icon(HRTab.Settings.icon, contentDescription = null) },
                    label = { Text(HRTab.Settings.title) },
                    selected = selectedTab == HRTab.Settings,
                    onClick = { selectedTab = HRTab.Settings }
                )
            }
        }
    ) { padding ->
        Box(modifier = Modifier.padding(padding)) {
            when (selectedTab) {
                HRTab.Employees -> EmployeesScreen(viewModel)
                HRTab.Attendance -> AttendanceScreen(viewModel)
                HRTab.Leaves -> LeavesScreen(viewModel)
                HRTab.Documents -> DocumentsScreen(viewModel)
                HRTab.Settings -> SettingsScreen(viewModel)
            }
        }
    }
}
