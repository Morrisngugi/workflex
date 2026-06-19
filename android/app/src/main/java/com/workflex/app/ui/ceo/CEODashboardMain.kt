package com.workflex.app.ui.ceo

import androidx.compose.animation.*
import androidx.compose.animation.core.*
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
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import coil.compose.AsyncImage
import com.workflex.app.ui.ceo.reports.CEOReportsScreen
import com.workflex.app.ui.ceo.analytics.CEOAnalyticsScreen
import com.workflex.app.utils.UrlBuilder

sealed class CEOTab(
    val title: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val route: String
) {
    object Dashboard : CEOTab(
        "Dashboard",
        Icons.Filled.Home,
        Icons.Outlined.Home,
        "dashboard"
    )
    object CheckIn : CEOTab(
        "Check-in",
        Icons.Filled.DateRange,
        Icons.Outlined.DateRange,
        "checkin"
    )
    object Analytics : CEOTab(
        "Analytics",
        Icons.Filled.BarChart,
        Icons.Outlined.BarChart,
        "analytics"
    )
    object Reports : CEOTab(
        "Reports",
        Icons.Filled.AssignmentTurnedIn,
        Icons.Outlined.AssignmentTurnedIn,
        "reports"
    )
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalAnimationApi::class)
@Composable
fun CEODashboardMain(
    onLogout: () -> Unit,
    viewModel: CEOViewModel = hiltViewModel()
) {
    var selectedTab by remember { mutableStateOf<CEOTab>(CEOTab.Dashboard) }
    var showLogoutDialog by remember { mutableStateOf(false) }
    var showNotifications by remember { mutableStateOf(false) }
    val uiState by viewModel.uiState.collectAsState()
    
    LaunchedEffect(Unit) {
        viewModel.loadDashboardData()
    }
    
    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(end = 16.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            "CEO Dashboard",
                            style = MaterialTheme.typography.headlineSmall,
                            fontWeight = FontWeight.Bold
                        )
                        
                        // Company Logo
                        uiState.company?.logo?.let { logo ->
                            AsyncImage(
                                model = UrlBuilder.getImageBaseUrl() + logo,
                                contentDescription = uiState.company?.name,
                                modifier = Modifier
                                    .size(40.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(MaterialTheme.colorScheme.primaryContainer),
                                contentScale = ContentScale.Crop
                            )
                        } ?: run {
                            Surface(
                                modifier = Modifier
                                    .size(40.dp)
                                    .clip(CircleShape),
                                color = MaterialTheme.colorScheme.primaryContainer
                            ) {
                                Icon(
                                    Icons.Filled.Business,
                                    contentDescription = null,
                                    modifier = Modifier
                                        .padding(8.dp)
                                        .size(24.dp),
                                    tint = MaterialTheme.colorScheme.onPrimaryContainer
                                )
                            }
                        }
                    }
                },
                actions = {
                    // Notification Bell for Pending Approvals
                    val pendingLeaveCount = uiState.approvalQueue?.leaveApprovals?.size ?: 0
                    Box {
                        IconButton(onClick = { showNotifications = true }) {
                            Icon(
                                Icons.Default.Notifications,
                                contentDescription = "Notifications",
                                tint = MaterialTheme.colorScheme.onSurface
                            )
                        }
                        if (pendingLeaveCount > 0) {
                            Badge(
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .offset(x = (-8).dp, y = 8.dp),
                                containerColor = MaterialTheme.colorScheme.error
                            ) {
                                Text(
                                    pendingLeaveCount.toString(),
                                    color = MaterialTheme.colorScheme.onError
                                )
                            }
                        }
                    }
                    
                    IconButton(onClick = { showLogoutDialog = true }) {
                        Icon(
                            Icons.Default.Logout,
                            contentDescription = "Logout",
                            tint = MaterialTheme.colorScheme.onSurface
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface,
                    titleContentColor = MaterialTheme.colorScheme.onSurface
                )
            )
        },
        bottomBar = {
            CEOBottomNavigation(
                selectedTab = selectedTab,
                onTabSelected = { selectedTab = it }
            )
        }
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            AnimatedContent(
                targetState = selectedTab,
                transitionSpec = {
                    fadeIn(animationSpec = tween(300)).togetherWith(
                            fadeOut(animationSpec = tween(300))
                    )
                },
                label = "ceo_tab_transition"
            ) { tab ->
                when (tab) {
                    CEOTab.Dashboard -> CEODashboardScreen(
                        viewModel = viewModel
                    )
                    CEOTab.CheckIn -> CEOCheckInScreen(
                        viewModel = viewModel
                    )
                    CEOTab.Analytics -> CEOAnalyticsScreen(
                        viewModel = viewModel
                    )
                    CEOTab.Reports -> CEOReportsScreen(
                        viewModel = viewModel
                    )
                }
            }
        }
    }
    
    if (showLogoutDialog) {
        AlertDialog(
            onDismissRequest = { showLogoutDialog = false },
            icon = {
                Icon(
                    Icons.Default.Logout,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.error
                )
            },
            title = {
                Text("Logout")
            },
            text = {
                Text("Are you sure you want to logout?")
            },
            confirmButton = {
                Button(
                    onClick = {
                        showLogoutDialog = false
                        onLogout()
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error
                    )
                ) {
                    Text("Logout")
                }
            },
            dismissButton = {
                TextButton(onClick = { showLogoutDialog = false }) {
                    Text("Cancel")
                }
            }
        )
    }
    
    if (showNotifications) {
        CEONotificationsDialog(
            uiState = uiState,
            onDismiss = { showNotifications = false },
            onApproveLeave = { leaveId -> viewModel.approveLeave(leaveId) },
            onRejectLeave = { leaveId, reason -> viewModel.rejectLeave(leaveId, reason) }
        )
    }
}

@Composable
fun CEONotificationsDialog(
    uiState: CEOUiState,
    onDismiss: () -> Unit,
    onApproveLeave: (Int) -> Unit,
    onRejectLeave: (Int, String) -> Unit
) {
    var rejectingLeaveId by remember { mutableStateOf<Int?>(null) }
    var rejectionReason by remember { mutableStateOf("") }
    
    val pendingLeaves = uiState.approvalQueue?.leaveApprovals ?: emptyList()
    val pendingPayrolls = uiState.approvalQueue?.payrollApprovals ?: emptyList()
    
    if (rejectingLeaveId != null) {
        AlertDialog(
            onDismissRequest = { rejectingLeaveId = null },
            title = { Text("Reject Leave Request") },
            text = {
                Column {
                    Text("Please provide a reason for rejection:")
                    Spacer(modifier = Modifier.height(8.dp))
                    TextField(
                        value = rejectionReason,
                        onValueChange = { rejectionReason = it },
                        modifier = Modifier.fillMaxWidth(),
                        placeholder = { Text("Reason...") },
                        minLines = 3
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        onRejectLeave(rejectingLeaveId!!, rejectionReason)
                        rejectingLeaveId = null
                        rejectionReason = ""
                    }
                ) {
                    Text("Reject")
                }
            },
            dismissButton = {
                TextButton(onClick = { rejectingLeaveId = null }) {
                    Text("Cancel")
                }
            }
        )
    }
    
    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                "Pending Approvals",
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold
            )
        },
        text = {
            LazyColumn(
                modifier = Modifier.fillMaxWidth()
            ) {
                if (pendingLeaves.isEmpty() && pendingPayrolls.isEmpty()) {
                    item {
                        Text(
                            "No pending approvals",
                            color = MaterialTheme.colorScheme.primary,
                            style = MaterialTheme.typography.bodyMedium
                        )
                    }
                } else {
                    // Pending Leaves
                    if (pendingLeaves.isNotEmpty()) {
                        item {
                            Text(
                                "Leave Requests (${pendingLeaves.size})",
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(bottom = 12.dp)
                            )
                        }
                        
                        items(pendingLeaves.size) { index ->
                            val leave = pendingLeaves[index]
                            Card(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(bottom = 12.dp),
                                colors = CardDefaults.cardColors(
                                    containerColor = MaterialTheme.colorScheme.primaryContainer
                                )
                            ) {
                                Column(modifier = Modifier.padding(12.dp)) {
                                    Text(
                                        leave.employee ?: "Unknown",
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 12.sp
                                    )
                                    Text(
                                        leave.title,
                                        fontSize = 11.sp,
                                        modifier = Modifier.padding(top = 4.dp)
                                    )
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(top = 8.dp),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Button(
                                            onClick = { onApproveLeave(leave.id) },
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(32.dp),
                                            colors = ButtonDefaults.buttonColors(
                                                containerColor = MaterialTheme.colorScheme.primary
                                            )
                                        ) {
                                            Text("Approve", fontSize = 10.sp)
                                        }
                                        Button(
                                            onClick = { rejectingLeaveId = leave.id },
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(32.dp),
                                            colors = ButtonDefaults.buttonColors(
                                                containerColor = MaterialTheme.colorScheme.error
                                            )
                                        ) {
                                            Text("Reject", fontSize = 10.sp)
                                        }
                                    }
                                }
                            }
                        }
                    }
                    
                    // Pending Payrolls - Web-only notice
                    if (pendingPayrolls.isNotEmpty()) {
                        item {
                            Spacer(modifier = Modifier.height(12.dp))
                            Divider()
                            Spacer(modifier = Modifier.height(12.dp))
                        }
                        item {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    Icons.Default.Info,
                                    "Info",
                                    modifier = Modifier.size(24.dp),
                                    tint = MaterialTheme.colorScheme.primary
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        "Payroll Approvals (${pendingPayrolls.size})",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    Text(
                                        "Must be completed on the web application.",
                                        fontSize = 11.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(onClick = onDismiss) {
                Text("Done")
            }
        }
    )
}

@Composable
fun CEOBottomNavigation(
    selectedTab: CEOTab,
    onTabSelected: (CEOTab) -> Unit,
    modifier: Modifier = Modifier
) {
    val tabs = listOf(
        CEOTab.Dashboard,
        CEOTab.Analytics,
        CEOTab.Reports
    )
    
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .imePadding()
            .shadow(
                elevation = 8.dp,
                shape = RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp),
                clip = false
            ),
        color = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 12.dp, horizontal = 16.dp),
            horizontalArrangement = Arrangement.SpaceAround,
            verticalAlignment = Alignment.CenterVertically
        ) {
            tabs.forEach { tab ->
                CEOBottomNavItem(
                    tab = tab,
                    isSelected = selectedTab == tab,
                    onClick = { onTabSelected(tab) }
                )
            }
        }
    }
}

@Composable
fun CEOBottomNavItem(
    tab: CEOTab,
    isSelected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val animatedAlpha by animateFloatAsState(
        targetValue = if (isSelected) 1f else 0.6f,
        animationSpec = tween(300),
        label = "nav_alpha"
    )
    
    Surface(
        onClick = onClick,
        modifier = modifier,
        color = Color.Transparent,
        shape = RoundedCornerShape(16.dp)
    ) {
        Column(
            modifier = Modifier
                .padding(vertical = 8.dp, horizontal = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Icon(
                imageVector = if (isSelected) tab.selectedIcon else tab.unselectedIcon,
                contentDescription = tab.title,
                modifier = Modifier.size(24.dp),
                tint = if (isSelected) {
                    MaterialTheme.colorScheme.primary
                } else {
                    MaterialTheme.colorScheme.onSurface.copy(alpha = animatedAlpha)
                }
            )
            
            Spacer(modifier = Modifier.height(4.dp))
            
            Text(
                text = tab.title,
                style = MaterialTheme.typography.labelSmall,
                color = if (isSelected) {
                    MaterialTheme.colorScheme.primary
                } else {
                    MaterialTheme.colorScheme.onSurface.copy(alpha = animatedAlpha)
                },
                maxLines = 1
            )
        }
    }
}
