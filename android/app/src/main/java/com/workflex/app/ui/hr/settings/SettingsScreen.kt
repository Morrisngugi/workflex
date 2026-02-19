package com.workflex.app.ui.hr.settings

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.workflex.app.ui.hr.HRViewModel
import com.workflex.app.ui.hr.profile.HRProfileScreen

@OptIn(ExperimentalMaterial3Api::class)

@Composable
fun SettingsScreen(
    viewModel: HRViewModel,
    onNavigateToNotifications: () -> Unit = {},
    onLogout: () -> Unit = {}
) {
    val uiState by viewModel.uiState.collectAsState()
    var showProfile by remember { mutableStateOf(false) }
    var showCompanyInfo by remember { mutableStateOf(false) }
    var showWorkingHours by remember { mutableStateOf(false) }
    var showHolidayCalendar by remember { mutableStateOf(false) }
    var showChangePassword by remember { mutableStateOf(false) }
    var showPayrollSettings by remember { mutableStateOf(false) }
    var showComingSoon by remember { mutableStateOf(false) }
    var showDepartments by remember { mutableStateOf(false) }
    
    if (showProfile) {
        HRProfileScreen(
            viewModel = viewModel,
            onLogout = onLogout,
            onNavigateToNotifications = onNavigateToNotifications,
            onBack = { showProfile = false }
        )
    } else if (showCompanyInfo) {
        CompanyInfoScreen(
            viewModel = viewModel,
            onBack = { showCompanyInfo = false }
        )
    } else if (showWorkingHours) {
        WorkingHoursScreen(
            viewModel = viewModel,
            onBack = { showWorkingHours = false }
        )
    } else if (showHolidayCalendar) {
        HolidayCalendarScreen(
            viewModel = viewModel,
            onBack = { showHolidayCalendar = false }
        )
    } else if (showChangePassword) {
        ChangePasswordScreen(
            viewModel = viewModel,
            onBack = { 
                showChangePassword = false
                viewModel.clearMessages()
            }
        )
    } else if (showPayrollSettings) {
        PayrollSettingsScreen(
            viewModel = viewModel,
            onBack = { showPayrollSettings = false }
        )
    } else if (showDepartments) {
        DepartmentsScreen(
            viewModel = viewModel,
            onBack = { showDepartments = false }
        )
    } else {
        SettingsMainScreen(
            onProfileClick = { showProfile = true },
            onCompanyInfoClick = { showCompanyInfo = true },
            onWorkingHoursClick = { showWorkingHours = true },
            onHolidayCalendarClick = { showHolidayCalendar = true },
            onPayrollSettingsClick = { showPayrollSettings = true },
            onDepartmentsClick = { showDepartments = true },
            onComingSoonClick = { showComingSoon = true }
        )
    }
    
    if (showComingSoon) {
        AlertDialog(
            onDismissRequest = { showComingSoon = false },
            icon = {
                Icon(
                    Icons.Default.Info,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary
                )
            },
            title = {
                Text("Coming Soon")
            },
            text = {
                Text("This feature is currently under development and will be available in a future update.")
            },
            confirmButton = {
                TextButton(onClick = { showComingSoon = false }) {
                    Text("OK")
                }
            }
        )
    }
}

@Composable
private fun SettingsMainScreen(
    onProfileClick: () -> Unit,
    onCompanyInfoClick: () -> Unit,
    onWorkingHoursClick: () -> Unit,
    onHolidayCalendarClick: () -> Unit,
    onPayrollSettingsClick: () -> Unit,
    onDepartmentsClick: () -> Unit,
    onComingSoonClick: () -> Unit
) {
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        item {
            Text(
                text = "Personal Settings",
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier.padding(vertical = 8.dp)
            )
        }
        
        item {
            SettingsCard(
                title = "My Profile",
                subtitle = "Edit your personal information and photo",
                icon = Icons.Default.Person,
                onClick = onProfileClick
            )
        }
        
        item {
            Text(
                text = "Company Settings",
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier.padding(vertical = 8.dp)
            )
        }
        
        item {
            SettingsCard(
                title = "Company Information",
                subtitle = "Update company details and logo",
                icon = Icons.Default.Settings,
                onClick = onCompanyInfoClick
            )
        }
        
        item {
            SettingsCard(
                title = "Working Hours",
                subtitle = "Set standard working hours",
                icon = Icons.Default.DateRange,
                onClick = onWorkingHoursClick
            )
        }
        
        item {
            SettingsCard(
                title = "Leave Policies",
                subtitle = "Configure leave types and rules",
                icon = Icons.Default.Edit,
                onClick = onComingSoonClick
            )
        }
        
        item {
            SettingsCard(
                title = "Holidays Calendar",
                subtitle = "Manage public holidays",
                icon = Icons.Default.Star,
                onClick = onHolidayCalendarClick
            )
        }
        
        item {
            SettingsCard(
                title = "Departments",
                subtitle = "Create and manage departments",
                icon = Icons.Default.Build,
                onClick = onDepartmentsClick
            )
        }
        
        item {
            SettingsCard(
                title = "Payroll Settings",
                subtitle = "Configure salary components",
                icon = Icons.Default.AccountBox,
                onClick = onPayrollSettingsClick
            )
        }
        
        item {
            SettingsCard(
                title = "Documents",
                subtitle = "Manage employee documents",
                icon = Icons.Default.Add,
                onClick = onComingSoonClick
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsCard(
    title: String,
    subtitle: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    onClick: () -> Unit = {}
) {
    Card(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Surface(
                color = MaterialTheme.colorScheme.primaryContainer,
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.size(48.dp)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        icon,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onPrimaryContainer
                    )
                }
            }
            
            Spacer(modifier = Modifier.width(16.dp))
            
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleMedium
                )
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            
            Icon(
                Icons.Default.ArrowForward,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}
