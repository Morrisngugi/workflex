package com.workpay.app.ui.employee

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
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
import com.workpay.app.BuildConfig
import com.workpay.app.ui.employee.attendance.EmployeeAttendanceScreen
import com.workpay.app.ui.employee.home.HomeScreen
import com.workpay.app.ui.employee.leaves.EmployeeLeavesScreen
import com.workpay.app.ui.employee.profile.ProfileScreen

sealed class EmployeeTab(
    val title: String, 
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val route: String
) {
    object Home : EmployeeTab(
        "Home", 
        Icons.Filled.Home,
        Icons.Outlined.Home,
        "home"
    )
    object Attendance : EmployeeTab(
        "Attendance", 
        Icons.Filled.DateRange,
        Icons.Outlined.DateRange,
        "attendance"
    )
    object Leaves : EmployeeTab(
        "Leaves", 
        Icons.Filled.Star,
        Icons.Outlined.Star,
        "leaves"
    )
    object Profile : EmployeeTab(
        "Profile", 
        Icons.Filled.Person,
        Icons.Outlined.Person,
        "profile"
    )
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalAnimationApi::class)
@Composable
fun EmployeeDashboardMain(
    onLogout: () -> Unit,
    viewModel: EmployeeViewModel = hiltViewModel()
) {
    var selectedTab by remember { mutableStateOf<EmployeeTab>(EmployeeTab.Home) }
    var showLogoutDialog by remember { mutableStateOf(false) }
    var showNotificationsDialog by remember { mutableStateOf(false) }
    var showCheckInConfirmation by remember { mutableStateOf(false) }
    var showCheckOutConfirmation by remember { mutableStateOf(false) }
    val uiState by viewModel.uiState.collectAsState()
    
    // Load company info for logo
    LaunchedEffect(Unit) {
        viewModel.loadCompanyInfo()
    }
    
    Scaffold(
        topBar = {
            CenterAlignedTopAppBar(
                title = { 
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        if (uiState.companyLogo != null) {
                            AsyncImage(
                                model = "${BuildConfig.BASE_URL.replace("/api/", "")}${uiState.companyLogo}",
                                contentDescription = "Company Logo",
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape),
                                contentScale = ContentScale.Crop
                            )
                        }
                        Text(
                            text = selectedTab.title,
                            style = MaterialTheme.typography.titleLarge
                        )
                    }
                },
                colors = TopAppBarDefaults.centerAlignedTopAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface,
                    titleContentColor = MaterialTheme.colorScheme.onSurface
                ),
                actions = {
                    // Notification Icon
                    IconButton(onClick = { showNotificationsDialog = true }) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            BadgedBox(
                                badge = {
                                    if (uiState.unreadNotificationCount > 0) {
                                        Badge(
                                            containerColor = MaterialTheme.colorScheme.error
                                        ) {
                                            Text(
                                                text = uiState.unreadNotificationCount.toString(),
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
                            if (uiState.unreadNotificationCount > 0) {
                                Text(
                                    text = "${uiState.unreadNotificationCount}",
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
            ImprovedBottomNavigation(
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
                    fadeIn(animationSpec = tween(300)) with
                            fadeOut(animationSpec = tween(300))
                },
                label = "tab_transition"
            ) { tab ->
                when (tab) {
                    EmployeeTab.Home -> HomeScreen(
                        viewModel = viewModel,
                        onNavigateToLeaves = { selectedTab = EmployeeTab.Leaves },
                        onCheckIn = { showCheckInConfirmation = true },
                        onCheckOut = { showCheckOutConfirmation = true }
                    )
                    EmployeeTab.Attendance -> EmployeeAttendanceScreen(viewModel)
                    EmployeeTab.Leaves -> EmployeeLeavesScreen(viewModel)
                    EmployeeTab.Profile -> ProfileScreen(viewModel, onLogout)
                }
            }
        }
    }
    
    if (showCheckInConfirmation) {
        AlertDialog(
            onDismissRequest = { showCheckInConfirmation = false },
            title = { Text("Confirm Check-In") },
            text = { Text("Are you sure you want to check in?") },
            confirmButton = {
                Button(onClick = {
                    showCheckInConfirmation = false
                    viewModel.checkIn()
                }) {
                    Text("Check In")
                }
            },
            dismissButton = {
                TextButton(onClick = { showCheckInConfirmation = false }) {
                    Text("Cancel")
                }
            }
        )
    }
    
    if (showCheckOutConfirmation) {
        AlertDialog(
            onDismissRequest = { showCheckOutConfirmation = false },
            title = { Text("Confirm Check-Out") },
            text = { Text("Are you sure you want to check out?") },
            confirmButton = {
                Button(onClick = {
                    showCheckOutConfirmation = false
                    viewModel.checkOut()
                }) {
                    Text("Check Out")
                }
            },
            dismissButton = {
                TextButton(onClick = { showCheckOutConfirmation = false }) {
                    Text("Cancel")
                }
            }
        )
    }
    
    if (showNotificationsDialog) {
        // Auto-refresh notifications when dialog opens
        LaunchedEffect(showNotificationsDialog) {
            if (showNotificationsDialog) {
                viewModel.loadNotifications()
            }
        }
        AlertDialog(
            onDismissRequest = { showNotificationsDialog = false },
            icon = {
                Icon(
                    Icons.Default.Notifications,
                    contentDescription = null
                )
            },
            title = {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Notifications")
                    if (uiState.unreadNotificationCount > 0) {
                        TextButton(onClick = { 
                            viewModel.markAllNotificationsAsRead()
                        }) {
                            Text("Mark all read", style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }
            },
            text = {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 500.dp)
                ) {
                    if (uiState.notifications.isEmpty()) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(32.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = "No notifications",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    } else {
                        // Table Header
                        Surface(
                            color = MaterialTheme.colorScheme.primaryContainer,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = "Status",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.weight(0.6f)
                                )
                                Text(
                                    text = "Notification",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.weight(2f)
                                )
                                Text(
                                    text = "Action",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.weight(0.8f)
                                )
                            }
                        }
                        
                        Divider()
                        
                        // Table Rows
                        LazyColumn(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(max = 400.dp)
                        ) {
                            items(uiState.notifications.size) { index ->
                                val notification = uiState.notifications[index]
                                Surface(
                                    color = if (notification.isRead) 
                                        Color.Transparent
                                    else 
                                        MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.1f),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(12.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        // Status Column
                                        Row(
                                            modifier = Modifier.weight(0.6f),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            if (!notification.isRead) {
                                                Surface(
                                                    shape = CircleShape,
                                                    color = MaterialTheme.colorScheme.primary,
                                                    modifier = Modifier.size(8.dp)
                                                ) {}
                                                Spacer(modifier = Modifier.width(4.dp))
                                            }
                                            Text(
                                                text = if (notification.isRead) "Read" else "New",
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = if (!notification.isRead) FontWeight.Bold else FontWeight.Normal,
                                                color = if (notification.isRead) 
                                                    MaterialTheme.colorScheme.onSurfaceVariant 
                                                else 
                                                    MaterialTheme.colorScheme.primary
                                            )
                                        }
                                        
                                        // Notification Content Column
                                        Column(
                                            modifier = Modifier.weight(2f)
                                        ) {
                                            Text(
                                                text = notification.title,
                                                style = MaterialTheme.typography.bodyMedium,
                                                fontWeight = if (!notification.isRead) FontWeight.Bold else FontWeight.Normal
                                            )
                                            Text(
                                                text = notification.message,
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                maxLines = 2
                                            )
                                        }
                                        
                                        // Action Column
                                        Box(
                                            modifier = Modifier.weight(0.8f),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            if (!notification.isRead) {
                                                TextButton(
                                                    onClick = { 
                                                        viewModel.markNotificationAsRead(notification.id)
                                                    }
                                                ) {
                                                    Text(
                                                        text = "Mark Read",
                                                        style = MaterialTheme.typography.labelSmall
                                                    )
                                                }
                                            } else {
                                                Icon(
                                                    Icons.Default.Check,
                                                    contentDescription = "Read",
                                                    tint = MaterialTheme.colorScheme.primary,
                                                    modifier = Modifier.size(20.dp)
                                                )
                                            }
                                        }
                                    }
                                }
                                
                                if (index < uiState.notifications.size - 1) {
                                    Divider()
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showNotificationsDialog = false }) {
                    Text("Close")
                }
            }
        )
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
@OptIn(ExperimentalAnimationApi::class)@Composable
fun ImprovedBottomNavigation(
    selectedTab: EmployeeTab,
    onTabSelected: (EmployeeTab) -> Unit,
    modifier: Modifier = Modifier
) {
    val tabs = listOf(
        EmployeeTab.Home,
        EmployeeTab.Attendance,
        EmployeeTab.Leaves,
        EmployeeTab.Profile
    )
    
    Surface(
        modifier = modifier
            .fillMaxWidth()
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
                BottomNavItem(
                    tab = tab,
                    isSelected = selectedTab == tab,
                    onClick = { onTabSelected(tab) }
                )
            }
        }
    }
}

@Composable
fun BottomNavItem(
    tab: EmployeeTab,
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
