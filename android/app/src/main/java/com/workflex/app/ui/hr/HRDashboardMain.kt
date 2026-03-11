package com.workflex.app.ui.hr

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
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
import androidx.hilt.navigation.compose.hiltViewModel
import coil.compose.AsyncImage
import com.workflex.app.BuildConfig
import com.workflex.app.ui.hr.attendance.AttendanceScreen
import com.workflex.app.ui.hr.employees.EmployeesScreen
import com.workflex.app.ui.hr.leaves.LeavesScreen
import com.workflex.app.ui.hr.settings.SettingsScreen
import com.workflex.app.ui.hr.notifications.NotificationsScreen
import com.workflex.app.utils.UrlBuilder

sealed class HRTab(
    val title: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val route: String
) {
    object Employees : HRTab(
        "Employees",
        Icons.Filled.Person,
        Icons.Outlined.Person,
        "employees"
    )
    object Attendance : HRTab(
        "Attendance",
        Icons.Filled.DateRange,
        Icons.Outlined.DateRange,
        "attendance"
    )
    object Leaves : HRTab(
        "Leaves",
        Icons.Filled.Star,
        Icons.Outlined.Star,
        "leaves"
    )
    object Settings : HRTab(
        "Settings",
        Icons.Filled.Settings,
        Icons.Outlined.Settings,
        "settings"
    )
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalAnimationApi::class)
@Composable
fun HRDashboardMain(
    onLogout: () -> Unit,
    viewModel: HRViewModel = hiltViewModel()
) {
    var selectedTab by remember { mutableStateOf<HRTab>(HRTab.Employees) }
    var showLogoutDialog by remember { mutableStateOf(false) }
    var showNotifications by remember { mutableStateOf(false) }
    var selectedLeaveRequestId by remember { mutableStateOf<Int?>(null) }
    val uiState by viewModel.uiState.collectAsState()
    
    // Load company info for logo
    LaunchedEffect(Unit) {
        viewModel.loadCompanyInfo()
    }
    
    if (showNotifications) {
        NotificationsScreen(
            viewModel = viewModel,
            onBack = { showNotifications = false },
            onViewLeaveRequest = { leaveRequestId ->
                selectedLeaveRequestId = leaveRequestId
                selectedTab = HRTab.Leaves
                showNotifications = false
            }
        )
    } else {
        Scaffold(
            topBar = {
            TopAppBar(
                navigationIcon = {
                    Row(
                        modifier = Modifier.padding(start = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (uiState.company?.logo != null) {
                            AsyncImage(
                                model = UrlBuilder.getLogoUrl(uiState.company?.logo),
                                contentDescription = "Company Logo",
                                modifier = Modifier
                                    .size(56.dp)
                                    .padding(4.dp)
                                    .clip(CircleShape),
                                contentScale = ContentScale.Crop
                            )
                        }
                    }
                },
                title = {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .wrapContentWidth(Alignment.CenterHorizontally),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = selectedTab.title,
                            style = MaterialTheme.typography.titleLarge
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface,
                    titleContentColor = MaterialTheme.colorScheme.onSurface
                ),
                actions = {
                    // Notification Icon
                    IconButton(onClick = { showNotifications = true }) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            BadgedBox(
                                badge = {
                                    if (uiState.unreadNotificationsCount > 0) {
                                        Badge(
                                            containerColor = MaterialTheme.colorScheme.error
                                        ) {
                                            Text(
                                                text = uiState.unreadNotificationsCount.toString(),
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.Bold
                                            )
                                        }
                                    }
                                }
                            ) {
                                Icon(
                                    Icons.Default.Notifications,
                                    contentDescription = "Notifications",
                                    tint = MaterialTheme.colorScheme.onSurface
                                )
                            }
                            if (uiState.unreadNotificationsCount > 0) {
                                Text(
                                    text = "${uiState.unreadNotificationsCount}",
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.error
                                )
                            }
                        }
                    }
                    // Logout Icon
                    IconButton(onClick = { showLogoutDialog = true }) {
                        Icon(
                            Icons.Default.Logout, 
                            contentDescription = "Logout",
                            tint = MaterialTheme.colorScheme.onSurface
                        )
                    }
                }
            )
        },
        bottomBar = {
            ImprovedHRBottomNavigation(
                selectedTab = selectedTab,
                onTabSelected = { selectedTab = it }
            )
        },
        containerColor = MaterialTheme.colorScheme.background
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            AnimatedContent(
                targetState = selectedTab,
                transitionSpec = {
                    fadeIn(animationSpec = tween(300)) togetherWith
                            fadeOut(animationSpec = tween(300))
                },
                label = "tab_transition"
            ) { tab ->
                when (tab) {
                    HRTab.Employees -> EmployeesScreen(viewModel)
                    HRTab.Attendance -> AttendanceScreen(viewModel)
                    HRTab.Leaves -> LeavesScreen(
                        viewModel = viewModel,
                        selectedLeaveRequestId = selectedLeaveRequestId,
                        onLeaveRequestSelected = { selectedLeaveRequestId = null }
                    )
                    HRTab.Settings -> SettingsScreen(
                        viewModel = viewModel,
                        onNavigateToNotifications = { showNotifications = true },
                        onLogout = onLogout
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
    }
}

@Composable
fun ImprovedHRBottomNavigation(
    selectedTab: HRTab,
    onTabSelected: (HRTab) -> Unit,
    modifier: Modifier = Modifier
) {
    val tabs = listOf(
        HRTab.Employees,
        HRTab.Attendance,
        HRTab.Leaves,
        HRTab.Settings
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
                HRBottomNavItem(
                    tab = tab,
                    isSelected = selectedTab == tab,
                    onClick = { onTabSelected(tab) }
                )
            }
        }
    }
}

@Composable
fun HRBottomNavItem(
    tab: HRTab,
    isSelected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val animatedAlpha by animateFloatAsState(
        targetValue = if (isSelected) 1f else 0.6f,
        animationSpec = tween(300),
        label = "alpha"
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
