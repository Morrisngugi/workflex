package com.workflex.app.ui.employee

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
import androidx.compose.ui.platform.LocalContext
import coil.compose.AsyncImage
import com.workflex.app.ui.employee.attendance.EmployeeAttendanceScreen
import com.workflex.app.ui.employee.attendance.getCurrentLocation
import com.workflex.app.ui.employee.attendance.hasLocationPermission
import com.workflex.app.ui.employee.home.HomeScreen
import com.workflex.app.ui.employee.leaves.EmployeeLeavesScreen
import com.workflex.app.ui.employee.leaves.LeaveApprovalsScreen
import com.workflex.app.ui.employee.payslips.PayslipsScreen
import com.workflex.app.ui.employee.notifications.EmployeeNotificationsScreen
import com.workflex.app.ui.employee.profile.ProfileScreen
import com.workflex.app.ui.employee.dialogs.CheckInDialog
import com.workflex.app.utils.UrlBuilder
import android.Manifest
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import android.util.Log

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
    object Payslips : EmployeeTab(
        "Payslips",
        Icons.Filled.Receipt,
        Icons.Outlined.Receipt,
        "payslips"
    )
    object Approvals : EmployeeTab(
        "Approvals",
        Icons.Filled.CheckCircle,
        Icons.Outlined.CheckCircle,
        "approvals"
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
    var showCheckInDialog by remember { mutableStateOf(false) }
    var showCheckOutConfirmation by remember { mutableStateOf(false) }
    var pendingCheckInShift by remember { mutableStateOf<Triple<Int?, String?, String?>?>(null) }
    val uiState by viewModel.uiState.collectAsState()
    val context = LocalContext.current
    
    // Permission request launcher
    val locationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { isGranted ->
        Log.d("CheckInDialog", "Location permission result (Home): $isGranted")
        if (isGranted) {
            Log.d("CheckInDialog", "Permission granted")
            
            // If there's a pending check-in shift from dialog confirmation, proceed with location retrieval
            if (pendingCheckInShift != null) {
                Log.d("CheckInDialog", "Permission granted, proceeding with location retrieval for pending shift")
                val (shiftId, shiftStart, shiftEnd) = pendingCheckInShift!!
                getCurrentLocation(context) { location ->
                    if (location != null) {
                        viewModel.checkIn(location.latitude, location.longitude, shiftStart, shiftEnd, shiftId)
                    } else {
                        viewModel.setError("❌ Unable to get your location\n\n" +
                            "Please ensure:\n" +
                            "✓ Location is ON (Settings → Location)\n" +
                            "✓ Set to 'High accuracy' mode\n" +
                            "✓ You're outdoors or near a window\n" +
                            "✓ Wait 10-60 seconds for GPS signal\n\n" +
                            "Check your device's location settings and try again.")
                    }
                }
                pendingCheckInShift = null
            } else {
                Log.d("CheckInDialog", "Permission granted from shortcut, ready for check-in")
            }
        } else {
            Log.w("CheckInDialog", "Location permission denied")
            viewModel.setError("Location permission is required for check-in. Please enable it in Settings.")
            pendingCheckInShift = null
        }
    }
    
    // Load company info for logo
    LaunchedEffect(Unit) {
        viewModel.loadCompanyInfo()
    }
    
    Scaffold(
        topBar = {
            TopAppBar(
                navigationIcon = {
                    Row(
                        modifier = Modifier.padding(start = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (uiState.companyLogo != null) {
                            AsyncImage(
                                model = UrlBuilder.getLogoUrl(uiState.companyLogo),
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
                actions = {
                    // Profile Icon
                    IconButton(
                        onClick = { selectedTab = EmployeeTab.Profile }
                    ) {
                        if (uiState.userProfileImageUrl != null) {
                            AsyncImage(
                                model = UrlBuilder.getProfileImageUrl(uiState.userProfileImageUrl),
                                contentDescription = "Profile Photo",
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape),
                                contentScale = ContentScale.Crop
                            )
                        } else {
                            val initials = uiState.userName.split(" ")
                                .mapNotNull { it.firstOrNull()?.toString() }
                                .take(2)
                                .joinToString("")
                                .uppercase()
                                .ifEmpty { "E" }
                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .background(MaterialTheme.colorScheme.primaryContainer),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = initials,
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onPrimaryContainer
                                )
                            }
                        }
                    }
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
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface,
                    titleContentColor = MaterialTheme.colorScheme.onSurface
                )
            )
        },
        bottomBar = {
            ImprovedBottomNavigation(
                selectedTab = selectedTab,
                onTabSelected = { selectedTab = it },
                userRole = uiState.userRole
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
                        onCheckIn = {
                            // Request location permission first when shortcut is clicked
                            if (!hasLocationPermission(context)) {
                                Log.d("CheckInDialog", "Home shortcut: Requesting location permission")
                                locationPermissionLauncher.launch(Manifest.permission.ACCESS_FINE_LOCATION)
                            } else {
                                Log.d("CheckInDialog", "Home shortcut: Permission already granted")
                            }
                            
                            // Then check if clock-in is allowed
                            viewModel.checkIfClockInAllowed { allowed, reason ->
                                if (allowed) {
                                    showCheckInDialog = true
                                } else {
                                    viewModel.setError(reason ?: "Unable to check in at this time")
                                }
                            }
                        },
                        onCheckOut = { showCheckOutConfirmation = true }
                    )
                    EmployeeTab.Attendance -> EmployeeAttendanceScreen(viewModel)
                    EmployeeTab.Leaves -> EmployeeLeavesScreen(viewModel)
                    EmployeeTab.Approvals -> LeaveApprovalsScreen(viewModel)
                    EmployeeTab.Payslips -> PayslipsScreen(viewModel)
                    EmployeeTab.Profile -> ProfileScreen(
                        viewModel = viewModel,
                        onLogout = onLogout,
                        onNavigateToNotifications = { showNotificationsDialog = true }
                    )
                }
            }
        }
    }
    
    // Shared Check-In Dialog for Home tab
    if (showCheckInDialog) {
        CheckInDialog(
            onDismissRequest = { showCheckInDialog = false },
            availableShifts = uiState.availableShifts,
            openShifts = uiState.openShifts,
            requiresShiftSelection = uiState.requiresShiftSelection,
            categoryName = uiState.assignedShiftCategory,
            onCheckInConfirmed = { shiftId, shiftStart, shiftEnd ->
                showCheckInDialog = false
                
                // Request permission if needed
                if (!hasLocationPermission(context)) {
                    Log.d("CheckInDialog", "Home: Requesting location permission")
                    pendingCheckInShift = Triple(shiftId, shiftStart, shiftEnd)
                    locationPermissionLauncher.launch(Manifest.permission.ACCESS_FINE_LOCATION)
                } else {
                    Log.d("CheckInDialog", "Home: Permission already granted, proceeding with location retrieval")
                    getCurrentLocation(context) { location ->
                        if (location != null) {
                            viewModel.checkIn(location.latitude, location.longitude, shiftStart, shiftEnd, shiftId)
                        } else {
                            viewModel.setError("❌ Unable to get your location\n\n" +
                                "Please ensure:\n" +
                                "✓ Location is ON (Settings → Location)\n" +
                                "✓ Set to 'High accuracy' mode\n" +
                                "✓ You're outdoors or near a window\n" +
                                "✓ Wait 10-60 seconds for GPS signal\n\n" +
                                "Check your device's location settings and try again.")
                        }
                    }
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
                    getCurrentLocation(context) { location ->
                        if (location != null) {
                            viewModel.checkOut(location.latitude, location.longitude)
                        } else {
                            viewModel.setError("Unable to get current location. Please ensure:\n1. Location permission is granted\n2. Location services are enabled\n3. You have GPS signal")
                        }
                    }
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
        EmployeeNotificationsScreen(
            viewModel = viewModel,
            onBack = { showNotificationsDialog = false },
            onNavigateToPayslips = {
                showNotificationsDialog = false
                selectedTab = EmployeeTab.Payslips
            }
        )
    } else {
        Scaffold(
            topBar = {
                TopAppBar(
                    navigationIcon = {
                        if (uiState.companyLogo != null) {
                            AsyncImage(
                                model = UrlBuilder.getLogoUrl(uiState.companyLogo),
                                contentDescription = "Company Logo",
                                modifier = Modifier
                                    .size(56.dp)
                                    .padding(4.dp)
                                    .clip(CircleShape),
                                contentScale = ContentScale.Crop
                            )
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
                    onTabSelected = { selectedTab = it },
                    userRole = uiState.userRole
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
                        fadeIn(animationSpec = tween(300)) with
                                fadeOut(animationSpec = tween(300))
                    },
                    label = "tab_transition"
                ) { tab ->
                    when (tab) {
                        EmployeeTab.Home -> HomeScreen(
                            viewModel = viewModel,
                            onNavigateToLeaves = { selectedTab = EmployeeTab.Leaves },
                            onCheckIn = {
                            // Check if clock-in is allowed before showing dialog
                            viewModel.checkIfClockInAllowed { allowed, reason ->
                                if (allowed) {
                                    showCheckInDialog = true
                                } else {
                                    viewModel.setError(reason ?: "Unable to check in at this time")
                                }
                            }
                        },
                            onCheckOut = { showCheckOutConfirmation = true }
                        )
                        EmployeeTab.Attendance -> EmployeeAttendanceScreen(viewModel)
                        EmployeeTab.Leaves -> EmployeeLeavesScreen(viewModel)
                        EmployeeTab.Approvals -> LeaveApprovalsScreen(viewModel)
                        EmployeeTab.Payslips -> PayslipsScreen(viewModel)
                        EmployeeTab.Profile -> ProfileScreen(
                            viewModel = viewModel,
                            onLogout = onLogout,
                            onNavigateToNotifications = { showNotificationsDialog = true }
                        )
                    }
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

@OptIn(ExperimentalAnimationApi::class)
@Composable
fun ImprovedBottomNavigation(
    selectedTab: EmployeeTab,
    onTabSelected: (EmployeeTab) -> Unit,
    userRole: String = "employee",
    modifier: Modifier = Modifier
) {
    val tabs = mutableListOf(
        EmployeeTab.Home,
        EmployeeTab.Attendance,
        EmployeeTab.Leaves,
        EmployeeTab.Payslips
    )
    
    // Add Approvals tab for department heads and HR
    if (userRole == "department_head" || userRole == "hr_manager" || userRole == "hr_officer") {
        tabs.add(3, EmployeeTab.Approvals) // Insert before Payslips
    }
    
    tabs.add(EmployeeTab.Profile)
    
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
