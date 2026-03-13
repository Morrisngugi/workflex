package com.workflex.app.ui.management

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.workflex.app.data.model.LeaveRequest
import com.workflex.app.utils.UrlBuilder
import java.text.SimpleDateFormat
import java.util.*

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ManagementDashboardScreen(
    onLogout: () -> Unit,
    onNavigateBack: (() -> Unit)? = null,
    viewModel: ManagementViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val userRole = viewModel.userRole
    var showCompanyEditDialog by remember { mutableStateOf(false) }
    var showApplyLeaveDialog by remember { mutableStateOf(false) }
    
    LaunchedEffect(Unit) {
        viewModel.loadDashboardData()
    }
    
    Scaffold(
        topBar = {
            TopAppBar(
                navigationIcon = {
                    if (onNavigateBack != null) {
                        IconButton(onClick = onNavigateBack) {
                            Icon(
                                Icons.Default.ArrowBack,
                                contentDescription = "Back",
                                tint = MaterialTheme.colorScheme.onSurface
                            )
                        }
                    } else {
                        val companyLogo = uiState.company?.logo
                        if (companyLogo != null) {
                            AsyncImage(
                                model = UrlBuilder.getLogoUrl(companyLogo),
                                contentDescription = "Company Logo",
                                modifier = Modifier
                                    .size(40.dp)
                                    .padding(8.dp)
                                    .clip(CircleShape),
                                contentScale = ContentScale.Crop
                            )
                        }
                    }
                },
                title = {
                    Text(getRoleDashboardTitle(userRole))
                },
                actions = {
                    IconButton(onClick = { viewModel.loadDashboardData() }) {
                        Icon(Icons.Default.Refresh, "Refresh")
                    }
                    IconButton(onClick = onLogout) {
                        Icon(Icons.Default.Logout, "Logout")
                    }
                }
            )
        }
    ) { padding ->
        if (uiState.isLoading) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator()
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                // Management notice for read-only access (CEO has full access)
                if (!isFullAccessRole(userRole)) {
                    item {
                        ManagementNoticeCard(userRole)
                    }
                } else if (userRole == "ceo") {
                    item {
                        CEOAccessNoticeCard()
                    }
                }
                
                // Company Overview Section
                item {
                    Text(
                        "Company Overview",
                        style = MaterialTheme.typography.titleLarge
                    )
                }
                
                item {
                    CompanyInfoCard(
                        company = uiState.company,
                        canEdit = canEditCompanyInfo(userRole),
                        onEditClick = { showCompanyEditDialog = true }
                    )
                }
                
                // Attendance Summary Section
                if (canViewAttendance(userRole)) {
                    item {
                        Text(
                            "Today's Attendance",
                            style = MaterialTheme.typography.titleLarge
                        )
                    }
                    
                    item {
                        AttendanceSummaryCard(uiState.attendanceSummary)
                    }
                }
                
                // My Leaves Section (for department heads and other management to apply for their own leaves)
                if (userRole in listOf("department_head", "hr_manager", "hr_officer", "managing_director", "cfo")) {
                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                "My Leave Requests",
                                style = MaterialTheme.typography.titleLarge
                            )
                            TextButton(onClick = { showApplyLeaveDialog = true }) {
                                Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(20.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("Apply")
                            }
                        }
                    }
                    
                    if (uiState.userLeaves.isEmpty()) {
                        item {
                            Card(
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(32.dp),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(
                                        "No leave requests yet",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    } else {
                        items(uiState.userLeaves) { leaveRequest ->
                            UserLeaveRequestCard(leaveRequest = leaveRequest)
                        }
                    }
                    
                    item {
                        Spacer(modifier = Modifier.height(8.dp))
                    }
                }
                
                // Leave Requests Section
                if (canApproveLeaves(userRole)) {
                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                "Pending Leave Requests",
                                style = MaterialTheme.typography.titleLarge
                            )
                            if (uiState.pendingLeaves.isNotEmpty()) {
                                Badge {
                                    Text("${uiState.pendingLeaves.size}")
                                }
                            }
                        }
                    }
                    
                    if (uiState.pendingLeaves.isEmpty()) {
                        item {
                            Card(
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(32.dp),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(
                                        "No pending leave requests",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    } else {
                        items(uiState.pendingLeaves) { leaveRequest ->
                            LeaveRequestCard(
                                leaveRequest = leaveRequest,
                                onApprove = { viewModel.approveLeave(it) },
                                onReject = { id, reason -> viewModel.rejectLeave(id, reason) }
                            )
                        }
                    }
                }
                
                // Employee Stats Section
                if (canViewEmployeeStats(userRole)) {
                    item {
                        Text(
                            "Employee Statistics",
                            style = MaterialTheme.typography.titleLarge
                        )
                    }
                    
                    item {
                        EmployeeStatsCard(uiState.employeeCount)
                    }
                }
                
                // Financial Reports Access (Web Only Notice)
                if (canViewFinancialReports(userRole)) {
                    item {
                        Text(
                            "Financial Reports",
                            style = MaterialTheme.typography.titleLarge
                        )
                    }
                    
                    item {
                        WebOnlyFeatureCard(
                            title = "Payroll & Financial Reports",
                            description = "Access detailed payroll processing, financial reports, and salary management through the web application for security reasons."
                        )
                    }
                }
            }
        }
    }
    
    // Company Edit Dialog
    if (showCompanyEditDialog && uiState.company != null) {
        CompanyInfoEditDialog(
            company = uiState.company!!,
            onDismiss = { showCompanyEditDialog = false },
            onSave = { logoUri, location ->
                viewModel.updateCompanyInfo(logoUri, location)
                showCompanyEditDialog = false
            }
        )
    }
    
    // Apply Leave Dialog
    if (showApplyLeaveDialog) {
        ApplyLeaveDialog(
            onDismiss = { showApplyLeaveDialog = false },
            onApply = { leaveType, startDate, endDate, reason ->
                viewModel.applyForLeave(leaveType, startDate, endDate, reason)
                showApplyLeaveDialog = false
            }
        )
    }
    
    // Show success/error messages
    LaunchedEffect(uiState.successMessage, uiState.error) {
        if (uiState.successMessage != null || uiState.error != null) {
            kotlinx.coroutines.delay(3000)
            viewModel.clearMessages()
        }
    }
    
    if (uiState.successMessage != null) {
        Snackbar(
            modifier = Modifier.padding(16.dp)
        ) {
            Text(uiState.successMessage!!)
        }
    }
    if (uiState.error != null) {
        Snackbar(
            modifier = Modifier.padding(16.dp),
            containerColor = MaterialTheme.colorScheme.error
        ) {
            Text(uiState.error!!)
        }
    }
}

@Composable
private fun ManagementNoticeCard(userRole: String) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.primaryContainer
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                Icons.Default.Info,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onPrimaryContainer
            )
            Column {
                Text(
                    text = "Read-Only Dashboard",
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onPrimaryContainer
                )
                Text(
                    text = "As ${getRoleDisplayName(userRole)}, you have view-only access to most features. Use the web app for administrative actions.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onPrimaryContainer
                )
            }
        }
    }
}

@Composable
private fun CEOAccessNoticeCard() {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.tertiaryContainer
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                Icons.Default.AdminPanelSettings,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onTertiaryContainer
            )
            Column {
                Text(
                    text = "Full Administrative Access",
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onTertiaryContainer
                )
                Text(
                    text = "As CEO, you have complete access to all organizational features including employee management, payroll, and company settings. You can perform any action within the system.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onTertiaryContainer
                )
            }
        }
    }
}

@Composable
private fun AttendanceSummaryCard(
    summary: com.workflex.app.data.model.AttendanceSummary?
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (summary != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly
                ) {
                    AttendanceStatColumn(
                        label = "Present",
                        value = summary.present.toString(),
                        icon = Icons.Default.CheckCircle,
                        color = MaterialTheme.colorScheme.primary
                    )
                    AttendanceStatColumn(
                        label = "Absent",
                        value = summary.absent.toString(),
                        icon = Icons.Default.Cancel,
                        color = MaterialTheme.colorScheme.error
                    )
                    AttendanceStatColumn(
                        label = "Total",
                        value = summary.total.toString(),
                        icon = Icons.Default.People,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                }
                
                LinearProgressIndicator(
                    progress = if (summary.total > 0) summary.present.toFloat() / summary.total else 0f,
                    modifier = Modifier.fillMaxWidth()
                )
                
                Text(
                    text = "${((summary.present.toDouble() / summary.total) * 100).toInt()}% attendance rate",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            } else {
                Text("Loading attendance data...")
            }
        }
    }
}

@Composable
private fun AttendanceStatColumn(
    label: String,
    value: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    color: androidx.compose.ui.graphics.Color
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Icon(
            icon,
            contentDescription = null,
            tint = color,
            modifier = Modifier.size(24.dp)
        )
        Text(
            text = value,
            style = MaterialTheme.typography.headlineSmall,
            color = color
        )
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LeaveRequestCard(
    leaveRequest: LeaveRequest,
    onApprove: (Int) -> Unit,
    onReject: (Int, String) -> Unit
) {
    var showRejectDialog by remember { mutableStateOf(false) }
    
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = leaveRequest.employeeName ?: "Employee",
                    style = MaterialTheme.typography.titleMedium
                )
                Badge {
                    Text(leaveRequest.leaveType)
                }
            }
            
            InfoRow(
                icon = Icons.Default.CalendarToday,
                label = "Period",
                value = "${formatDate(leaveRequest.startDate)} - ${formatDate(leaveRequest.endDate)}"
            )
            
            InfoRow(
                icon = Icons.Default.AccessTime,
                label = "Days",
                value = "${leaveRequest.days} day(s)"
            )
            
            if (leaveRequest.reason.isNotBlank()) {
                InfoRow(
                    icon = Icons.Default.Message,
                    label = "Reason",
                    value = leaveRequest.reason
                )
            }
            
            Divider()
            
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = { showRejectDialog = true },
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.outlinedButtonColors(
                        contentColor = MaterialTheme.colorScheme.error
                    )
                ) {
                    Icon(Icons.Default.Close, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Reject")
                }
                
                Button(
                    onClick = { onApprove(leaveRequest.id) },
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Default.Check, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Approve")
                }
            }
        }
    }
    
    if (showRejectDialog) {
        RejectLeaveDialog(
            onDismiss = { showRejectDialog = false },
            onConfirm = { reason ->
                onReject(leaveRequest.id, reason)
                showRejectDialog = false
            }
        )
    }
}

@Composable
private fun RejectLeaveDialog(
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit
) {
    var reason by remember { mutableStateOf("") }
    
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Reject Leave Request") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Please provide a reason for rejection:")
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    label = { Text("Rejection Reason") },
                    modifier = Modifier.fillMaxWidth(),
                    minLines = 3
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onConfirm(reason) },
                enabled = reason.isNotBlank()
            ) {
                Text("Confirm Rejection")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel")
            }
        }
    )
}

@Composable
private fun EmployeeStatsCard(count: Int) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    Icons.Default.People,
                    contentDescription = null,
                    modifier = Modifier.size(40.dp),
                    tint = MaterialTheme.colorScheme.primary
                )
                Column {
                    Text(
                        text = count.toString(),
                        style = MaterialTheme.typography.headlineMedium
                    )
                    Text(
                        text = "Total Employees",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }
    }
}

@Composable
private fun WebOnlyFeatureCard(
    title: String,
    description: String
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant
        )
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    Icons.Default.Web,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleMedium
                )
            }
            
            Text(
                text = description,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            
            OutlinedButton(
                onClick = { /* Could open web browser */ },
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(Icons.Default.OpenInNew, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Open Web Application")
            }
        }
    }
}

@Composable
private fun InfoRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    value: String
) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            icon,
            contentDescription = null,
            modifier = Modifier.size(20.dp),
            tint = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Column {
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Text(
                text = value,
                style = MaterialTheme.typography.bodyMedium
            )
        }
    }
}

@Composable
private fun UserLeaveRequestCard(leaveRequest: LeaveRequest) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
        ),
        shape = RoundedCornerShape(12.dp),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = leaveRequest.leaveType,
                    style = MaterialTheme.typography.titleMedium
                )
                Surface(
                    color = when (leaveRequest.status) {
                        "Pending" -> MaterialTheme.colorScheme.tertiary
                        "Approved" -> MaterialTheme.colorScheme.primary
                        "Rejected" -> MaterialTheme.colorScheme.error
                        else -> MaterialTheme.colorScheme.surface
                    },
                    modifier = Modifier.padding(4.dp)
                ) {
                    Text(
                        text = leaveRequest.status,
                        style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
            }
            
            Spacer(modifier = Modifier.height(8.dp))
            
            Text(
                text = "${leaveRequest.startDate} to ${leaveRequest.endDate}",
                style = MaterialTheme.typography.bodySmall
            )
            
            if (!leaveRequest.reason.isNullOrEmpty()) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = "Reason: ${leaveRequest.reason}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

@Composable
private fun ApplyLeaveDialog(
    onDismiss: () -> Unit,
    onApply: (leaveType: String, startDate: String, endDate: String, reason: String) -> Unit
) {
    var selectedLeaveType by remember { mutableStateOf("Annual") }
    var startDate by remember { mutableStateOf("") }
    var endDate by remember { mutableStateOf("") }
    var reason by remember { mutableStateOf("") }
    var showLeaveTypeMenu by remember { mutableStateOf(false) }
    
    val leaveTypes = listOf("Annual", "Sick", "Casual", "Maternity", "Other")
    
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Apply for Leave") },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                // Leave Type
                Text("Leave Type", style = MaterialTheme.typography.labelMedium)
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .wrapContentSize()
                ) {
                    Button(
                        onClick = { showLeaveTypeMenu = !showLeaveTypeMenu },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(selectedLeaveType)
                    }
                    DropdownMenu(
                        expanded = showLeaveTypeMenu,
                        onDismissRequest = { showLeaveTypeMenu = false }
                    ) {
                        leaveTypes.forEach { type ->
                            DropdownMenuItem(
                                text = { Text(type) },
                                onClick = {
                                    selectedLeaveType = type
                                    showLeaveTypeMenu = false
                                }
                            )
                        }
                    }
                }
                
                // Start Date
                Text("Start Date", style = MaterialTheme.typography.labelMedium)
                TextField(
                    value = startDate,
                    onValueChange = { startDate = it },
                    placeholder = { Text("YYYY-MM-DD") },
                    modifier = Modifier.fillMaxWidth()
                )
                
                // End Date
                Text("End Date", style = MaterialTheme.typography.labelMedium)
                TextField(
                    value = endDate,
                    onValueChange = { endDate = it },
                    placeholder = { Text("YYYY-MM-DD") },
                    modifier = Modifier.fillMaxWidth()
                )
                
                // Reason
                Text("Reason", style = MaterialTheme.typography.labelMedium)
                TextField(
                    value = reason,
                    onValueChange = { reason = it },
                    placeholder = { Text("Optional") },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 80.dp),
                    maxLines = 3
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (startDate.isNotEmpty() && endDate.isNotEmpty()) {
                        onApply(selectedLeaveType, startDate, endDate, reason)
                    }
                }
            ) {
                Text("Apply")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel")
            }
        }
    )
}

// Permission helper functions
private fun isFullAccessRole(role: String): Boolean {
    return role in listOf("system_admin", "ceo", "hr_manager")
}

private fun canEditCompanyInfo(role: String): Boolean {
    return role in listOf("system_admin", "ceo", "hr_manager", "hr_officer")
}

private fun canViewAttendance(role: String): Boolean {
    return role in listOf("ceo", "managing_director", "cfo", "finance_manager", "hr_manager", "hr_officer", "payroll_officer", "accountant")
}

private fun canApproveLeaves(role: String): Boolean {
    return role in listOf("ceo", "managing_director", "hr_manager", "department_head")
}

private fun canViewEmployeeStats(role: String): Boolean {
    return role in listOf("system_admin", "ceo", "managing_director", "cfo", "finance_manager", "hr_manager", "hr_officer", "payroll_officer", "accountant")
}

private fun canViewFinancialReports(role: String): Boolean {
    return role in listOf("ceo", "managing_director", "cfo", "finance_manager", "accountant")
}

private fun getRoleDashboardTitle(role: String): String {
    return when (role) {
        "ceo" -> "CEO Dashboard - Full Access"
        "managing_director" -> "Managing Director Dashboard"
        "cfo" -> "CFO Dashboard"
        "finance_manager" -> "Finance Manager Dashboard"
        "hr_manager" -> "HR Manager Dashboard"
        "hr_officer" -> "HR Officer Dashboard"
        "payroll_officer" -> "Payroll Officer Dashboard"
        "accountant" -> "Accountant Dashboard"
        "department_head" -> "Department Head Dashboard"
        else -> "Management Dashboard"
    }
}

private fun getRoleDisplayName(role: String): String {
    return when (role) {
        "ceo" -> "CEO (Super Admin)"
        "managing_director" -> "Managing Director"
        "cfo" -> "CFO"
        "finance_manager" -> "Finance Manager"
        "hr_manager" -> "HR Manager"
        "hr_officer" -> "HR Officer"
        "payroll_officer" -> "Payroll Officer"
        "accountant" -> "Accountant"
        "department_head" -> "Department Head"
        else -> role.replace("_", " ").capitalize()
    }
}

private fun formatDate(dateString: String): String {
    return try {
        val inputFormat = SimpleDateFormat("yyyy-MM-dd", Locale.getDefault())
        val outputFormat = SimpleDateFormat("MMM dd, yyyy", Locale.getDefault())
        val date = inputFormat.parse(dateString)
        date?.let { outputFormat.format(it) } ?: dateString
    } catch (e: Exception) {
        dateString
    }
}
