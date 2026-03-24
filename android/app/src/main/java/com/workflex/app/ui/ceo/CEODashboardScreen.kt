package com.workflex.app.ui.ceo

import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.workflex.app.data.model.LeaveRequest
import com.workflex.app.utils.UrlBuilder
import java.text.SimpleDateFormat
import java.util.*

sealed class CEOTab(
    val title: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val route: String
) {
    object Overview : CEOTab(
        "Overview",
        Icons.Filled.Dashboard,
        Icons.Outlined.Dashboard,
        "overview"
    )
    object HR : CEOTab(
        "HR",
        Icons.Filled.People,
        Icons.Outlined.People,
        "hr"
    )
    object Finance : CEOTab(
        "Finance",
        Icons.Filled.AttachMoney,
        Icons.Outlined.AttachMoney,
        "finance"
    )
    object Management : CEOTab(
        "Management",
        Icons.Filled.Settings,
        Icons.Outlined.Settings,
        "management"
    )
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalAnimationApi::class)
@Composable
fun CEODashboardScreen(
    onLogout: () -> Unit,
    onNavigateToManagement: () -> Unit = {},
    viewModel: CEOViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var selectedTab by remember { mutableStateOf<CEOTab>(CEOTab.Overview) }
    
    LaunchedEffect(Unit) {
        viewModel.loadDashboardData()
    }
    
    Scaffold(
        topBar = {
            TopAppBar(
                navigationIcon = {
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
                },
                title = {
                    Text(selectedTab.title)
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
        },
        bottomBar = {
            CEOBottomNavigation(
                selectedTab = selectedTab,
                onTabSelected = { selectedTab = it }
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
            AnimatedContent(
                targetState = selectedTab,
                transitionSpec = {
                    fadeIn(animationSpec = tween(300)) with
                            fadeOut(animationSpec = tween(300))
                },
                label = "ceo_tab_transition"
            ) { tab ->
                when (tab) {
                    CEOTab.Overview -> CEOOverviewContent(
                        padding = padding,
                        uiState = uiState,
                        viewModel = viewModel,
                        onNavigateToManagement = onNavigateToManagement
                    )
                    CEOTab.HR -> CEOHRContent(padding = padding)
                    CEOTab.Finance -> CEOFinanceContent(padding = padding)
                    CEOTab.Management -> CEOManagementContent(
                        padding = padding,
                        onNavigateToManagement = onNavigateToManagement
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CEOOverviewContent(
    padding: PaddingValues,
    uiState: CEOUiState,
    viewModel: CEOViewModel,
    onNavigateToManagement: () -> Unit
) {
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
                // Welcome Header
                item {
                    Text(
                        text = "Welcome, ${uiState.userName}",
                        style = MaterialTheme.typography.headlineSmall,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                }
                
                // CEO Notice Card
                item {
                    CEONoticeCard()
                }
                
                // Company Overview
                item {
                    CompanyOverviewCard(uiState.company)
                }
                
                // Quick Stats Grid
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        StatCard(
                            title = "Employees",
                            value = uiState.employeeCount.toString(),
                            icon = Icons.Default.People,
                            modifier = Modifier.weight(1f),
                            color = MaterialTheme.colorScheme.primary
                        )
                        StatCard(
                            title = "Attendance",
                            value = "${uiState.attendanceSummary?.present ?: 0}/${uiState.attendanceSummary?.total ?: 0}",
                            icon = Icons.Default.CheckCircle,
                            modifier = Modifier.weight(1f),
                            color = MaterialTheme.colorScheme.tertiary
                        )
                    }
                }
                
                // Workforce Analytics Section
                if (uiState.workforceAnalytics != null) {
                    item {
                        Text(
                            "Workforce Analytics",
                            style = MaterialTheme.typography.titleLarge
                        )
                    }
                    item {
                        WorkforceAnalyticsCard(
                            analytics = uiState.workforceAnalytics!!
                        )
                    }
                }
                
                // Payroll Overview Section
                if (uiState.payrollOverview != null) {
                    item {
                        Text(
                            "Payroll & Financial Overview",
                            style = MaterialTheme.typography.titleLarge
                        )
                    }
                    item {
                        PayrollFinancialCard(
                            payroll = uiState.payrollOverview!!
                        )
                    }
                }
                
                // Approval Queue Section
                if (uiState.approvalQueue != null) {
                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                "Executive Approval Queue",
                                style = MaterialTheme.typography.titleLarge
                            )
                            if (uiState.approvalQueue!!.pendingCount > 0) {
                                Badge(containerColor = MaterialTheme.colorScheme.error) {
                                    Text("${uiState.approvalQueue!!.pendingCount}")
                                }
                            }
                        }
                    }
                    
                    if (uiState.approvalQueue!!.pendingCount == 0) {
                        item {
                            EmptyStateCard("No pending approvals - keep up the great work!")
                        }
                    } else {
                        items(uiState.approvalQueue!!.payrollApprovals.take(3)) { approval ->
                            ApprovalItemCard(approval)
                        }
                        items(uiState.approvalQueue!!.leaveApprovals.take(3)) { approval ->
                            ApprovalItemCard(approval)
                        }
                    }
                }
                
                // Employee Engagement Section
                if (uiState.engagement != null) {
                    item {
                        Text(
                            "Culture & Engagement",
                            style = MaterialTheme.typography.titleLarge
                        )
                    }
                    item {
                        EngagementMetricsCard(
                            engagement = uiState.engagement!!
                        )
                    }
                }
                
                // Critical Alerts Section
                if (uiState.alerts != null && uiState.alerts!!.totalAlerts > 0) {
                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                "Critical Alerts",
                                style = MaterialTheme.typography.titleLarge
                            )
                            if (uiState.alerts!!.unreadAlerts > 0) {
                                Badge(containerColor = MaterialTheme.colorScheme.error) {
                                    Text("${uiState.alerts!!.unreadAlerts}")
                                }
                            }
                        }
                    }
                    
                    items(uiState.alerts!!.alerts.values.flatten().take(3)) { alert ->
                        CriticalAlertCard(alert)
                    }
                }
                
                // Pending Leave Requests Section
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
                        EmptyStateCard("No pending leave requests")
                    }
                } else {
                    items(uiState.pendingLeaves.take(5)) { leave ->
                        LeaveRequestCard(
                            leaveRequest = leave,
                            onApprove = { viewModel.approveLeave(it) },
                            onReject = { id, reason -> viewModel.rejectLeave(id, reason) }
                        )
                    }
                    
                    if (uiState.pendingLeaves.size > 5) {
                        item {
                            Text(
                                text = "View all ${uiState.pendingLeaves.size} requests in Leave Management",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.padding(horizontal = 16.dp)
                            )
                        }
                    }
                }
                
                // Quick Actions Section
                item {
                    Text(
                        "Quick Actions",
                        style = MaterialTheme.typography.titleLarge
                    )
                }
                
                item {
                    QuickActionsGrid(
                        onNavigateToManagement = onNavigateToManagement
                    )
                }
            }
}

@Composable
private fun CEONoticeCard() {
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
                Icons.Default.AdminPanelSettings,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onPrimaryContainer,
                modifier = Modifier.size(40.dp)
            )
            Column {
                Text(
                    text = "Executive Access",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onPrimaryContainer
                )
                Text(
                    text = "Full administrative control over all organizational operations",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onPrimaryContainer
                )
            }
        }
    }
}

@Composable
private fun CompanyOverviewCard(company: com.workflex.app.data.model.Company?) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    Icons.Default.Business,
                    contentDescription = null,
                    modifier = Modifier.size(24.dp),
                    tint = MaterialTheme.colorScheme.primary
                )
                Text(
                    text = company?.name ?: "Company",
                    style = MaterialTheme.typography.titleLarge
                )
            }
            
            Divider()
            
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column {
                    Text(
                        text = "Status",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Text(
                        text = if (company?.isActive == true) "Active" else "Inactive",
                        style = MaterialTheme.typography.bodyMedium,
                        color = if (company?.isActive == true) 
                            MaterialTheme.colorScheme.primary 
                        else 
                            MaterialTheme.colorScheme.error
                    )
                }
            }
        }
    }
}

@Composable
private fun StatCard(
    title: String,
    value: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    modifier: Modifier = Modifier,
    color: androidx.compose.ui.graphics.Color
) {
    Card(
        modifier = modifier,
        colors = CardDefaults.cardColors(
            containerColor = color.copy(alpha = 0.1f)
        )
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(
                icon,
                contentDescription = null,
                tint = color,
                modifier = Modifier.size(32.dp)
            )
            Text(
                text = value,
                style = MaterialTheme.typography.headlineMedium,
                color = color
            )
            Text(
                text = title,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PayrollOverviewCard(pendingCount: Int) {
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
                    Icons.Default.AttachMoney,
                    contentDescription = null,
                    modifier = Modifier.size(40.dp),
                    tint = MaterialTheme.colorScheme.secondary
                )
                Column {
                    Text(
                        text = "Pending Approvals",
                        style = MaterialTheme.typography.titleMedium
                    )
                    Text(
                        text = "$pendingCount payroll run(s) awaiting approval",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
            
            if (pendingCount > 0) {
                Badge(
                    containerColor = MaterialTheme.colorScheme.error
                ) {
                    Text(pendingCount.toString())
                }
            }
        }
    }
}

@Composable
private fun QuickActionsGrid(
    onNavigateToManagement: () -> Unit = {}
) {
    Column(
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            QuickActionCard(
                title = "Employees",
                icon = Icons.Default.People,
                description = "Manage team",
                modifier = Modifier.weight(1f),
                onClick = onNavigateToManagement
            )
            QuickActionCard(
                title = "Attendance",
                icon = Icons.Default.EventAvailable,
                description = "View records",
                modifier = Modifier.weight(1f),
                onClick = onNavigateToManagement
            )
        }
        
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            QuickActionCard(
                title = "Payroll",
                icon = Icons.Default.Payment,
                description = "Process payroll",
                modifier = Modifier.weight(1f),
                onClick = onNavigateToManagement
            )
            QuickActionCard(
                title = "Reports",
                icon = Icons.Default.Assessment,
                description = "View analytics",
                modifier = Modifier.weight(1f),
                onClick = onNavigateToManagement
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun QuickActionCard(
    title: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    description: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit = {}
) {
    Card(
        modifier = modifier,
        onClick = onClick
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(
                icon,
                contentDescription = null,
                modifier = Modifier.size(32.dp),
                tint = MaterialTheme.colorScheme.primary
            )
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall
            )
            Text(
                text = description,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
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
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = leaveRequest.employeeName ?: "Employee",
                    style = MaterialTheme.typography.titleMedium
                )
                Badge { Text(leaveRequest.leaveType) }
            }
            
            Text(
                text = "${formatDate(leaveRequest.startDate)} - ${formatDate(leaveRequest.endDate)} (${leaveRequest.days} days)",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            
            if (leaveRequest.reason.isNotBlank()) {
                Text(
                    text = leaveRequest.reason,
                    style = MaterialTheme.typography.bodySmall
                )
            }
            
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = { showRejectDialog = true },
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Default.Close, null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Reject")
                }
                
                Button(
                    onClick = { onApprove(leaveRequest.id) },
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Default.Check, null, modifier = Modifier.size(18.dp))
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
            OutlinedTextField(
                value = reason,
                onValueChange = { reason = it },
                label = { Text("Rejection Reason") },
                minLines = 3
            )
        },
        confirmButton = {
            Button(
                onClick = { onConfirm(reason) },
                enabled = reason.isNotBlank()
            ) {
                Text("Confirm")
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
private fun EmptyStateCard(message: String) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(32.dp),
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = message,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

private fun formatDate(dateString: String): String {
    return try {
        val inputFormat = SimpleDateFormat("yyyy-MM-dd", Locale.getDefault())
        val outputFormat = SimpleDateFormat("MMM dd", Locale.getDefault())
        val date = inputFormat.parse(dateString)
        date?.let { outputFormat.format(it) } ?: dateString
    } catch (e: Exception) {
        dateString
    }
}

@Composable
private fun CEOHRContent(padding: PaddingValues) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding)
            .padding(16.dp),
        contentAlignment = Alignment.Center
    ) {
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Icon(
                    Icons.Default.People,
                    contentDescription = null,
                    modifier = Modifier.size(64.dp),
                    tint = MaterialTheme.colorScheme.primary
                )
                Text(
                    text = "HR Management",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "View employee records, manage leaves, track attendance, and handle HR operations.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = "Access detailed HR features through the Management tab",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary
                )
            }
        }
    }
}

@Composable
private fun CEOFinanceContent(padding: PaddingValues) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding)
            .padding(16.dp),
        contentAlignment = Alignment.Center
    ) {
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Icon(
                    Icons.Default.AttachMoney,
                    contentDescription = null,
                    modifier = Modifier.size(64.dp),
                    tint = MaterialTheme.colorScheme.primary
                )
                Text(
                    text = "Finance Overview",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "Monitor financial performance, review payroll, manage budgets, and track expenses.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = "Access detailed financial features through the Management tab",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary
                )
            }
        }
    }
}

@Composable
private fun CEOManagementContent(
    padding: PaddingValues,
    onNavigateToManagement: () -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding)
            .padding(16.dp),
        contentAlignment = Alignment.Center
    ) {
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Icon(
                    Icons.Default.Settings,
                    contentDescription = null,
                    modifier = Modifier.size(64.dp),
                    tint = MaterialTheme.colorScheme.primary
                )
                Text(
                    text = "Full Management Access",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "Access complete company management tools including employee management, payroll processing, leave approvals, and company settings.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Button(
                    onClick = onNavigateToManagement,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.ArrowForward, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Open Management Dashboard")
                }
            }
        }
    }
}

@Composable
private fun CEOBottomNavigation(
    selectedTab: CEOTab,
    onTabSelected: (CEOTab) -> Unit
) {
    NavigationBar(
        modifier = Modifier
            .navigationBarsPadding()
            .imePadding(),
        containerColor = MaterialTheme.colorScheme.surface,
        tonalElevation = 8.dp
    ) {
        listOf(
            CEOTab.Overview,
            CEOTab.HR,
            CEOTab.Finance,
            CEOTab.Management
        ).forEach { tab ->
            NavigationBarItem(
                selected = selectedTab == tab,
                onClick = { onTabSelected(tab) },
                icon = {
                    Icon(
                        imageVector = if (selectedTab == tab) tab.selectedIcon else tab.unselectedIcon,
                        contentDescription = tab.title
                    )
                },
                label = {
                    Text(
                        text = tab.title,
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = if (selectedTab == tab) FontWeight.Bold else FontWeight.Normal
                    )
                },
                colors = NavigationBarItemDefaults.colors(
                    selectedIconColor = MaterialTheme.colorScheme.onPrimaryContainer,
                    selectedTextColor = MaterialTheme.colorScheme.onSurface,
                    indicatorColor = MaterialTheme.colorScheme.primaryContainer,
                    unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                    unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant
                )
            )
        }
    }
}

@Composable
private fun WorkforceAnalyticsCard(
    analytics: com.workflex.app.data.model.WorkforceAnalytics
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Headcount Overview
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                StatCard(
                    title = "Total",
                    value = analytics.totalHeadcount.toString(),
                    icon = Icons.Default.People,
                    modifier = Modifier.weight(1f),
                    color = MaterialTheme.colorScheme.primary
                )
                StatCard(
                    title = "Active",
                    value = analytics.activeEmployees.toString(),
                    icon = Icons.Default.CheckCircle,
                    modifier = Modifier.weight(1f),
                    color = MaterialTheme.colorScheme.secondary
                )
            }
            
            // Turnover Rate
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.tertiaryContainer
                )
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            "Turnover Rate",
                            style = MaterialTheme.typography.labelMedium
                        )
                        Text(
                            String.format("%.1f%%", analytics.turnoverRate),
                            style = MaterialTheme.typography.headlineSmall,
                            color = MaterialTheme.colorScheme.tertiary
                        )
                    }
                    Icon(
                        Icons.Default.TrendingDown,
                        contentDescription = null,
                        modifier = Modifier.size(32.dp),
                        tint = MaterialTheme.colorScheme.tertiary
                    )
                }
            }
            
            // Department Breakdown
            if (analytics.departmentBreakdown.isNotEmpty()) {
                Text(
                    "Department Breakdown",
                    style = MaterialTheme.typography.labelMedium
                )
                Column(
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    analytics.departmentBreakdown.forEach { (dept, count) ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                dept,
                                style = MaterialTheme.typography.bodySmall
                            )
                            Badge {
                                Text(count.toString())
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PayrollFinancialCard(
    payroll: com.workflex.app.data.model.PayrollOverview
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Cost Comparison
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                StatCard(
                    title = "This Month",
                    value = "KES ${String.format("%.0f", payroll.currentMonthCost / 1000)}K",
                    icon = Icons.Default.AttachMoney,
                    modifier = Modifier.weight(1f),
                    color = MaterialTheme.colorScheme.primary
                )
                StatCard(
                    title = "Last Month",
                    value = "KES ${String.format("%.0f", payroll.lastMonthCost / 1000)}K",
                    icon = Icons.Default.ReceiptLong,
                    modifier = Modifier.weight(1f),
                    color = MaterialTheme.colorScheme.secondary
                )
            }
            
            // Variance Indicator
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = if (payroll.monthOverMonthVariance < 0) 
                        MaterialTheme.colorScheme.errorContainer 
                    else 
                        MaterialTheme.colorScheme.tertiaryContainer
                )
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            "Month-over-Month Variance",
                            style = MaterialTheme.typography.labelSmall
                        )
                        Text(
                            String.format("%.1f%%", payroll.monthOverMonthVariance),
                            style = MaterialTheme.typography.headlineSmall,
                            color = if (payroll.monthOverMonthVariance < 0) 
                                MaterialTheme.colorScheme.error 
                            else 
                                MaterialTheme.colorScheme.tertiary
                        )
                    }
                    Icon(
                        if (payroll.monthOverMonthVariance < 0) 
                            Icons.Default.TrendingDown 
                        else 
                            Icons.Default.TrendingUp,
                        contentDescription = null,
                        modifier = Modifier.size(32.dp),
                        tint = if (payroll.monthOverMonthVariance < 0) 
                            MaterialTheme.colorScheme.error 
                        else 
                            MaterialTheme.colorScheme.tertiary
                    )
                }
            }
            
            // Budget Status
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text("Budget Status", style = MaterialTheme.typography.labelMedium)
                        Text(
                            "KES ${String.format("%.0f", payroll.budgetVariance / 1000)}K variance",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    LinearProgressIndicator(
                        progress = ((payroll.currentMonthCost / payroll.budgetedAmount).toFloat()
                            .coerceIn(0f, 1f)),
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
            
            // Compliance Status
            Column(
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text("Statutory Compliance", style = MaterialTheme.typography.labelMedium)
                ComplianceItem("KRA Compliant", payroll.statutory.kraCompliant)
                ComplianceItem("NSSF Compliant", payroll.statutory.nssfCompliant)
                ComplianceItem("SACCO/SHIFR Compliant", payroll.statutory.shifrCompliant)
            }
        }
    }
}

@Composable
private fun ComplianceItem(label: String, isCompliant: Boolean) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, style = MaterialTheme.typography.bodySmall)
        Icon(
            if (isCompliant) Icons.Default.CheckCircle else Icons.Default.Error,
            contentDescription = null,
            modifier = Modifier.size(20.dp),
            tint = if (isCompliant) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error
        )
    }
}

@Composable
private fun ApprovalItemCard(approval: com.workflex.app.data.model.ApprovalItem) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = when (approval.priority?.lowercase() ?: "normal") {
                "critical" -> MaterialTheme.colorScheme.errorContainer
                "high" -> MaterialTheme.colorScheme.tertiaryContainer
                else -> MaterialTheme.colorScheme.surface
            }
        )
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        when (approval.type) {
                            "PAYROLL" -> Icons.Default.AttachMoney
                            "LEAVE" -> Icons.Default.EventNote
                            "EXPENSE" -> Icons.Default.Receipt
                            else -> Icons.Default.Info
                        },
                        contentDescription = null,
                        modifier = Modifier.size(20.dp)
                    )
                    Text(
                        approval.title,
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Bold
                    )
                }
                Badge {
                    Text(approval.type)
                }
            }
            
            if (approval.amount != null) {
                Text(
                    "KES ${String.format("%.2f", approval.amount!!)}",
                    style = MaterialTheme.typography.headlineSmall
                )
            }
            
            if (approval.submittedBy != null || approval.employee != null) {
                Text(
                    "${approval.submittedBy ?: approval.employee ?: "Unknown"}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            
            Text(
                formatDate(approval.createdAt),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun EngagementMetricsCard(
    engagement: com.workflex.app.data.model.EmployeeEngagement
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // eNPS Score with Visual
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
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            "Employee NPS Score",
                            style = MaterialTheme.typography.labelLarge
                        )
                        Text(
                            engagement.enps.toString(),
                            style = MaterialTheme.typography.displaySmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Text(
                            "From ${engagement.respondents} respondents",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onPrimaryContainer
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(80.dp)
                            .clip(CircleShape)
                            .background(
                                when {
                                    engagement.enps >= 50 -> MaterialTheme.colorScheme.primary.copy(alpha = 0.2f)
                                    engagement.enps >= 0 -> MaterialTheme.colorScheme.tertiary.copy(alpha = 0.2f)
                                    else -> MaterialTheme.colorScheme.error.copy(alpha = 0.2f)
                                }
                            ),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            String.format("%d", engagement.enps),
                            style = MaterialTheme.typography.headlineMedium,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
            
            // Sentiment Breakdown
            Text("Sentiment Breakdown", style = MaterialTheme.typography.labelMedium)
            
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                EngagementBar("Promoters", engagement.promoters, MaterialTheme.colorScheme.primary)
                EngagementBar("Passives", engagement.passives, MaterialTheme.colorScheme.tertiary)
                EngagementBar("Detractors", engagement.detractors, MaterialTheme.colorScheme.error)
            }
            
            // Trend
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                        shape = RoundedCornerShape(8.dp)
                    )
                    .padding(12.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Trend", style = MaterialTheme.typography.labelMedium)
                Row(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        when (engagement.trend.lowercase()) {
                            "up" -> Icons.Default.TrendingUp
                            "down" -> Icons.Default.TrendingDown
                            else -> Icons.Default.Favorite
                        },
                        contentDescription = null,
                        modifier = Modifier.size(16.dp),
                        tint = when (engagement.trend.lowercase()) {
                            "up" -> MaterialTheme.colorScheme.primary
                            "down" -> MaterialTheme.colorScheme.error
                            else -> MaterialTheme.colorScheme.tertiary
                        }
                    )
                    Text(
                        engagement.trend,
                        style = MaterialTheme.typography.labelMedium
                    )
                }
            }
            
            Text(
                "Last survey: ${formatDate(engagement.lastSurveyDate)}",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun EngagementBar(label: String, percentage: Int, color: androidx.compose.ui.graphics.Color) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(label, style = MaterialTheme.typography.labelSmall)
            Text("$percentage%", style = MaterialTheme.typography.labelSmall, color = color)
        }
        LinearProgressIndicator(
            progress = (percentage / 100f),
            modifier = Modifier.fillMaxWidth(),
            color = color
        )
    }
}

@Composable
private fun CriticalAlertCard(alert: com.workflex.app.data.model.CriticalAlert) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = when (alert.severity.lowercase()) {
                "critical" -> MaterialTheme.colorScheme.errorContainer
                "warning" -> MaterialTheme.colorScheme.tertiaryContainer
                else -> MaterialTheme.colorScheme.secondaryContainer
            }
        )
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        when (alert.severity.lowercase()) {
                            "critical" -> Icons.Default.Error
                            "warning" -> Icons.Default.Warning
                            else -> Icons.Default.Info
                        },
                        contentDescription = null,
                        modifier = Modifier.size(20.dp),
                        tint = when (alert.severity.lowercase()) {
                            "critical" -> MaterialTheme.colorScheme.error
                            "warning" -> MaterialTheme.colorScheme.tertiary
                            else -> MaterialTheme.colorScheme.secondary
                        }
                    )
                    Text(
                        alert.title,
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Bold
                    )
                }
                Badge {
                    Text(alert.severity)
                }
            }
            
            Text(
                alert.description,
                style = MaterialTheme.typography.bodySmall
            )
            
            if (alert.action != null) {
                Button(
                    onClick = {},
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = when (alert.severity.lowercase()) {
                            "critical" -> MaterialTheme.colorScheme.error
                            "warning" -> MaterialTheme.colorScheme.tertiary
                            else -> MaterialTheme.colorScheme.secondary
                        }
                    )
                ) {
                    Text(alert.action!!)
                }
            }
            
            Text(
                formatDate(alert.createdAt),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

