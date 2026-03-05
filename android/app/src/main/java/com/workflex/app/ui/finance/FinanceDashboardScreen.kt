package com.workflex.app.ui.finance

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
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
import com.workflex.app.utils.UrlBuilder

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FinanceDashboardScreen(
    onLogout: () -> Unit,
    onNavigateBack: (() -> Unit)? = null,
    viewModel: FinanceViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val userRole = viewModel.userRole
    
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
                // Welcome Header
                item {
                    Text(
                        text = "Welcome, ${uiState.userName}",
                        style = MaterialTheme.typography.headlineSmall
                    )
                }
                
                // Role Notice
                item {
                    FinanceNoticeCard(userRole)
                }
                
                // Financial Overview Statistics
                item {
                    Text(
                        "Financial Overview",
                        style = MaterialTheme.typography.titleLarge
                    )
                }
                
                // Key Financial Metrics
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            FinanceStatCard(
                                title = "Employees",
                                value = uiState.employeeCount.toString(),
                                icon = Icons.Default.People,
                                modifier = Modifier.weight(1f)
                            )
                            FinanceStatCard(
                                title = "Attendance",
                                value = "${uiState.attendanceSummary?.present ?: 0}",
                                icon = Icons.Default.CheckCircle,
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }
                
                // Payroll Information Section
                item {
                    Text(
                        "Payroll & Deductions",
                        style = MaterialTheme.typography.titleLarge
                    )
                }
                
                item {
                    WebOnlyFeatureCard(
                        title = "Payroll Processing",
                        description = "View detailed payroll runs, process payments, and manage deductions through the web application for enhanced security and detailed reporting.",
                        features = listOf(
                            "Payroll run history",
                            "Deduction breakdowns (PAYE, NSSF, NHIF)",
                            "Bank payment processing",
                            "Financial reports and analytics"
                        )
                    )
                }
                
                // Attendance Overview
                if (uiState.attendanceSummary != null) {
                    item {
                        Text(
                            "Today's Attendance",
                            style = MaterialTheme.typography.titleLarge
                        )
                    }
                    
                    item {
                        AttendanceOverviewCard(uiState.attendanceSummary!!)
                    }
                }
                
                // Quick Access
                item {
                    Text(
                        "Quick Access",
                        style = MaterialTheme.typography.titleLarge
                    )
                }
                
                item {
                    QuickAccessGrid(userRole)
                }
            }
        }
    }
}

@Composable
private fun FinanceNoticeCard(userRole: String) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.secondaryContainer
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
                Icons.Default.AccountBalance,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSecondaryContainer,
                modifier = Modifier.size(40.dp)
            )
            Column {
                Text(
                    text = getRoleDisplayName(userRole),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSecondaryContainer
                )
                Text(
                    text = "View financial data and reports. Payroll processing available on web app.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSecondaryContainer
                )
            }
        }
    }
}

@Composable
private fun FinanceStatCard(
    title: String,
    value: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    modifier: Modifier = Modifier
) {
    Card(modifier = modifier) {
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
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(32.dp)
            )
            Text(
                text = value,
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
            Text(
                text = title,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun AttendanceOverviewCard(summary: com.workflex.app.data.model.AttendanceSummary) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceEvenly
            ) {
                AttendanceColumn(
                    label = "Present",
                    value = summary.present.toString(),
                    icon = Icons.Default.CheckCircle,
                    color = MaterialTheme.colorScheme.primary
                )
                AttendanceColumn(
                    label = "Absent",
                    value = summary.absent.toString(),
                    icon = Icons.Default.Cancel,
                    color = MaterialTheme.colorScheme.error
                )
                AttendanceColumn(
                    label = "Total",
                    value = summary.total.toString(),
                    icon = Icons.Default.People,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
            
            val percentage = if (summary.total > 0) summary.present.toFloat() / summary.total else 0f
            LinearProgressIndicator(
                progress = percentage,
                modifier = Modifier.fillMaxWidth()
            )
        }
    }
}

@Composable
private fun AttendanceColumn(
    label: String,
    value: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    color: androidx.compose.ui.graphics.Color
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Icon(icon, null, tint = color, modifier = Modifier.size(24.dp))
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

@Composable
private fun WebOnlyFeatureCard(
    title: String,
    description: String,
    features: List<String>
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
            verticalArrangement = Arrangement.spacedBy(12.dp)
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
            
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                features.forEach { feature ->
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Default.CheckCircle,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = feature,
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            }
            
            OutlinedButton(
                onClick = { /* Open web browser */ },
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(Icons.Default.OpenInNew, null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Open Web Application")
            }
        }
    }
}

@Composable
private fun QuickAccessGrid(userRole: String) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            QuickAccessCard(
                title = "Employees",
                icon = Icons.Default.People,
                modifier = Modifier.weight(1f)
            )
            QuickAccessCard(
                title = "Attendance",
                icon = Icons.Default.EventAvailable,
                modifier = Modifier.weight(1f)
            )
        }
        
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            QuickAccessCard(
                title = "Reports",
                icon = Icons.Default.Assessment,
                modifier = Modifier.weight(1f)
            )
            QuickAccessCard(
                title = "Settings",
                icon = Icons.Default.Settings,
                modifier = Modifier.weight(1f)
            )
        }
    }
}

@Composable
private fun QuickAccessCard(
    title: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    modifier: Modifier = Modifier
) {
    Card(modifier = modifier) {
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
        }
    }
}

private fun getRoleDashboardTitle(role: String): String {
    return when (role) {
        "cfo" -> "CFO Dashboard"
        "finance_manager" -> "Finance Manager Dashboard"
        "accountant" -> "Accountant Dashboard"
        "payroll_officer" -> "Payroll Officer Dashboard"
        else -> "Finance Dashboard"
    }
}

private fun getRoleDisplayName(role: String): String {
    return when (role) {
        "cfo" -> "CFO"
        "finance_manager" -> "Finance Manager"
        "accountant" -> "Accountant"
        "payroll_officer" -> "Payroll Officer"
        else -> role.replace("_", " ").capitalize()
    }
}
