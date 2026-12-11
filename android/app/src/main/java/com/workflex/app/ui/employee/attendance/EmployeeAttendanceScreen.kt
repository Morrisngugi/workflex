package com.workflex.app.ui.employee.attendance

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.workflex.app.ui.employee.EmployeeViewModel
import com.workflex.app.data.model.ShiftWindow
import androidx.compose.ui.platform.LocalContext
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource
import kotlin.math.sqrt
import kotlin.math.atan2
import android.util.Log
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import android.Manifest
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import android.content.Context
import android.location.Location
import android.content.Intent
import android.provider.Settings
import com.workflex.app.ui.employee.dialogs.CheckInDialog
import com.workflex.app.ui.employee.EmployeeUiState
import com.workflex.app.data.model.LateEarlyStatus
import com.workflex.app.data.model.ClockInLocation

const val TAG = "WorkFlexCheckout"

fun hasLocationPermission(context: Context): Boolean {
    return ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.ACCESS_FINE_LOCATION
    ) == android.content.pm.PackageManager.PERMISSION_GRANTED ||
    ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.ACCESS_COARSE_LOCATION
    ) == android.content.pm.PackageManager.PERMISSION_GRANTED
}

fun getCurrentLocation(context: Context, onLocation: (Location?) -> Unit) {
    Log.d(TAG, "getCurrentLocation called")
    Log.d(TAG, "Location permission status: ${hasLocationPermission(context)}")
    
    try {
        val fusedLocationClient = LocationServices.getFusedLocationProviderClient(context)
        Log.d(TAG, "FusedLocationClient created successfully")
        
        // First try cached location
        fusedLocationClient.lastLocation
            .addOnSuccessListener { location: Location? ->
                if (location != null) {
                    Log.d(TAG, "✅ Cached location found: lat=${location.latitude}, lng=${location.longitude}")
                    onLocation(location)
                } else {
                    // No cached location, request fresh location
                    Log.w(TAG, "⚠️ No cached location - requesting FRESH GPS location...")
                    Log.d(TAG, "This may take 10-60 seconds. Please wait...")
                    
                    try {
                        val cancellationTokenSource = CancellationTokenSource()
                        
                        // Set timeout for location request
                        android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
                            Log.e(TAG, "Location request timed out after 30 seconds")
                            cancellationTokenSource.cancel()
                            onLocation(null)
                        }, 30000) // 30 second timeout
                        
                        fusedLocationClient.getCurrentLocation(
                            Priority.PRIORITY_HIGH_ACCURACY,
                            cancellationTokenSource.token
                        ).addOnSuccessListener { freshLocation: Location? ->
                            if (freshLocation != null) {
                                Log.d(TAG, "✅ Fresh GPS location acquired: lat=${freshLocation.latitude}, lng=${freshLocation.longitude}")
                                onLocation(freshLocation)
                            } else {
                                Log.e(TAG, "❌ Fresh location is NULL. Possible causes:")
                                Log.e(TAG, "  1. Location services disabled in phone settings")
                                Log.e(TAG, "  2. No GPS signal (go outdoors or near window)")
                                Log.e(TAG, "  3. Google Play Services issue")
                                onLocation(null)
                            }
                        }.addOnFailureListener { exception ->
                            Log.e(TAG, "❌ Fresh location request FAILED: ${exception.message}")
                            exception.printStackTrace()
                            onLocation(null)
                        }.addOnCanceledListener {
                            Log.e(TAG, "❌ Fresh location request was CANCELLED")
                            onLocation(null)
                        }
                    } catch (e: SecurityException) {
                        Log.e(TAG, "❌ SecurityException requesting fresh location", e)
                        onLocation(null)
                    } catch (e: Exception) {
                        Log.e(TAG, "❌ Exception requesting fresh location", e)
                        e.printStackTrace()
                        onLocation(null)
                    }
                }
            }
            .addOnFailureListener { exception ->
                Log.e(TAG, "❌ lastLocation request failed: ${exception.message}", exception)
                onLocation(null)
            }
    } catch (e: SecurityException) {
        Log.e(TAG, "❌ SecurityException - location permission denied", e)
        onLocation(null)
    } catch (e: Exception) {
        Log.e(TAG, "❌ Exception in getCurrentLocation", e)
        e.printStackTrace()
        onLocation(null)
    }
}

fun isWithinAllowedArea(
    userLat: Double, userLng: Double,
    allowedLat: Double, allowedLng: Double,
    allowedRadiusMeters: Double
): Boolean {
    val earthRadius = 6371000.0 // meters
    val dLat = Math.toRadians(allowedLat - userLat)
    val dLng = Math.toRadians(allowedLng - userLng)
    val a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(Math.toRadians(userLat)) * Math.cos(Math.toRadians(allowedLat)) *
            Math.sin(dLng / 2) * Math.sin(dLng / 2)
    val c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    val distance = earthRadius * c
    return distance <= allowedRadiusMeters
}

// Helper function to determine if shift is morning or night based on start time
fun getShiftType(shiftStart: String?): String {
    if (shiftStart.isNullOrEmpty()) return "Shift"
    try {
        val parts = shiftStart.split(":")
        val hour = parts[0].toIntOrNull() ?: 12
        // Morning: 00:00-11:59, Night: 12:00-23:59
        return if (hour < 12) "Morning Shift" else "Night Shift"
    } catch (e: Exception) {
        return "Shift"
    }
}

@Composable
fun EmployeeAttendanceScreen(viewModel: EmployeeViewModel) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var showCheckInDialog by remember { mutableStateOf(false) }
    var showCheckOutConfirmation by remember { mutableStateOf(false) }
    var showLocationSettingsDialog by remember { mutableStateOf(false) }
    val context = LocalContext.current

    // Permission request launcher
    val locationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { isGranted ->
        Log.d(TAG, "Location permission result: $isGranted")
        if (isGranted) {
            Log.d(TAG, "Permission granted")
            // Dialog will be shown automatically via showCheckOutConfirmation state
        } else {
            Log.w(TAG, "Location permission denied")
            viewModel.setError("Location permission is required for check-in/out. Please enable it in Settings.")
        }
    }
    
    LaunchedEffect(uiState.successMessage, uiState.error) {
        if (uiState.successMessage != null || uiState.error != null) {
            kotlinx.coroutines.delay(5000)
            viewModel.clearMessages()
        }
    }
    
    // Shared Check-In Dialog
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
                    Log.d(TAG, "CheckIn: Requesting location permission")
                    locationPermissionLauncher.launch(Manifest.permission.ACCESS_FINE_LOCATION)
                } else {
                    Log.d(TAG, "CheckIn: Permission already granted, proceeding with location retrieval")
                    getCurrentLocation(context) { location ->
                        Log.d(TAG, "Location callback received: $location")
                        if (location != null) {
                            Log.d(TAG, "Checkin with location - lat: ${location.latitude}, lng: ${location.longitude}")
                            viewModel.checkIn(
                                latitude = location.latitude,
                                longitude = location.longitude,
                                shiftStart = shiftStart,
                                shiftEnd = shiftEnd,
                                shiftId = shiftId
                            )
                        } else {
                            Log.e(TAG, "Location is null - check-in failed")
                            showLocationSettingsDialog = true
                        }
                    }
                }
            }
        )
    }
    
    // Location settings dialog
    if (showLocationSettingsDialog) {
        AlertDialog(
            onDismissRequest = { showLocationSettingsDialog = false },
            title = { Text("Enable Location Services") },
            text = {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text("To clock in or out, you need to enable location services.")
                    Text("""Please ensure:
• Location is ON (Settings → Location)
• Set to 'High accuracy' mode
• You're outdoors or near a window
• Wait 10-60 seconds for GPS signal""",
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showLocationSettingsDialog = false
                        // Open location settings
                        val intent = Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)
                        context.startActivity(intent)
                    }
                ) {
                    Text("Go to Settings")
                }
            },
            dismissButton = {
                TextButton(
                    onClick = { showLocationSettingsDialog = false }
                ) {
                    Text("Cancel")
                }
            }
        )
    }
    
    // Check-out confirmation dialog
    if (showCheckOutConfirmation) {
        AlertDialog(
            onDismissRequest = { showCheckOutConfirmation = false },
            title = { Text("Confirm Check-Out") },
            text = { Text("Are you sure you want to check out now?") },
            confirmButton = {
                TextButton(
                    onClick = {
                        showCheckOutConfirmation = false
                        Log.d(TAG, "Checkout button tapped - checking permission")
                        
                        // Request permission if needed
                        if (!hasLocationPermission(context)) {
                            Log.d(TAG, "CheckOut: Requesting location permission")
                            locationPermissionLauncher.launch(Manifest.permission.ACCESS_FINE_LOCATION)
                        } else {
                            Log.d(TAG, "CheckOut: Permission already granted, proceeding with location retrieval")
                            getCurrentLocation(context) { location ->
                                Log.d(TAG, "Location callback received: $location")
                                if (location != null) {
                                    Log.d(TAG, "Checkout with location - lat: ${location.latitude}, lng: ${location.longitude}")
                                    viewModel.checkOut(location.latitude, location.longitude)
                                } else {
                                    Log.e(TAG, "Location is null")
                                    showLocationSettingsDialog = true
                                }
                            }
                        }
                    }
                ) {
                    Text("Confirm")
                }
            },
            dismissButton = {
                TextButton(onClick = { showCheckOutConfirmation = false }) {
                    Text("Cancel")
                }
            }
        )
    }
    
    Box(modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            item {
                CheckInOutCard(
                    isCheckedIn = uiState.isCheckedIn,
                    onCheckIn = { showCheckInDialog = true },
                    onCheckOut = { showCheckOutConfirmation = true },
                    viewModel = viewModel,
                    clockInLocation = uiState.company?.clockInLocation,
                    lateEarlyStatus = uiState.lateEarlyStatus,
                    isOptionalAttendance = uiState.isOptionalAttendance
                )
            }
            
            item {
                WeeklyStatsCard(
                    presentDays = uiState.presentDays,
                    absentDays = uiState.absentDays,
                    leaveDays = uiState.leaveDays
                )
            }
            
            item {
                Text(
                    text = "Attendance History",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(vertical = 8.dp)
                )
            }
            
            if (uiState.attendanceHistory.isEmpty()) {
                item {
                    Text(
                        text = "No attendance records available",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                        modifier = Modifier.padding(16.dp)
                    )
                }
            } else {
                items(uiState.attendanceHistory) { record ->
                    AttendanceHistoryItem(record)
                }
            }
        }
        
        // Show success/error snackbar
        if (uiState.successMessage != null) {
            val lateEarlyStatus = uiState.lateEarlyStatus
            val displayMessage = if (lateEarlyStatus != null) {
                "${uiState.successMessage}\n${lateEarlyStatus.display}"
            } else {
                uiState.successMessage!!
            }
            
            val containerColor = if (lateEarlyStatus != null && lateEarlyStatus.type == "late") {
                Color(0xFFD32F2F) // Red for late
            } else {
                Color(0xFF4CAF50) // Green for on-time or early
            }
            
            Snackbar(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(16.dp),
                containerColor = containerColor,
                contentColor = Color.White
            ) {
                Text(
                    text = displayMessage,
                    fontWeight = FontWeight.Bold
                )
            }
        }
        if (uiState.error != null) {
            Snackbar(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(16.dp),
                containerColor = Color(0xFFD32F2F),
                contentColor = Color.White
            ) {
                Text(
                    text = uiState.error!!,
                    fontWeight = FontWeight.Bold
                )
            }
        }
    }
}

@Composable
fun CheckInOutCard(
    isCheckedIn: Boolean,
    onCheckIn: () -> Unit,
    onCheckOut: () -> Unit,
    viewModel: EmployeeViewModel,
    clockInLocation: ClockInLocation?,
    lateEarlyStatus: LateEarlyStatus?,
    isOptionalAttendance: Boolean = false
) {
    var isLocationAllowed by remember { mutableStateOf(false) }
    var isClockInAllowed by remember { mutableStateOf(true) }
    var clockInDisabledReason by remember { mutableStateOf<String?>(null) }
    var isCheckingClockIn by remember { mutableStateOf(true) }
    val context = LocalContext.current
    
    // Check if clock-in is allowed based on time
    LaunchedEffect(Unit) {
        viewModel.checkIfClockInAllowed { allowed, reason ->
            isClockInAllowed = allowed
            clockInDisabledReason = reason
            isCheckingClockIn = false
        }
    }
    
    LaunchedEffect(clockInLocation) {
        getCurrentLocation(context) { location ->
            if (location != null && clockInLocation != null) {
                isLocationAllowed = isWithinAllowedArea(
                    location.latitude, location.longitude,
                    clockInLocation.latitude, clockInLocation.longitude, clockInLocation.radiusMeters
                )
            } else {
                isLocationAllowed = false
            }
        }
    }
    
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.primaryContainer
        ),
        shape = RoundedCornerShape(16.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Show optional indicator for CEO and HR
            if (isOptionalAttendance) {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 12.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = Color(0xFFE1BEE7) // Light purple for optional
                    ),
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(8.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Default.Info,
                            contentDescription = null,
                            tint = Color(0xFF7B1FA2),
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Optional Attendance",
                            style = MaterialTheme.typography.bodySmall,
                            color = Color(0xFF7B1FA2),
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
            
            Text(
                text = LocalDate.now().format(DateTimeFormatter.ofPattern("EEEE, MMM dd, yyyy")),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onPrimaryContainer
            )
            
            Spacer(modifier = Modifier.height(16.dp))
            
            Text(
                text = java.time.ZonedDateTime.now(java.time.ZoneId.of("Africa/Nairobi")).format(DateTimeFormatter.ofPattern("hh:mm a")),
                style = MaterialTheme.typography.displayMedium,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onPrimaryContainer
            )
            
            Spacer(modifier = Modifier.height(8.dp))
            
            Text(
                text = "Current Time",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.7f)
            )
            
            Spacer(modifier = Modifier.height(20.dp))
            
            // Show late/early status if checked in
            if (isCheckedIn) {
                lateEarlyStatus?.let { status ->
                    val statusColor = when (status.type) {
                        "late" -> Color(0xFFD32F2F) // Red for late
                        "early" -> Color(0xFF00897B) // Teal for early
                        "ontime" -> Color(0xFF00897B) // Teal for on time
                        else -> MaterialTheme.colorScheme.onPrimaryContainer
                    }
                    
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 16.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = statusColor.copy(alpha = 0.1f)
                        ),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = when (status.type) {
                                    "late" -> Icons.Default.Warning
                                    "early" -> Icons.Default.CheckCircle
                                    "ontime" -> Icons.Default.CheckCircle
                                    else -> Icons.Default.Info
                                },
                                contentDescription = null,
                                tint = statusColor,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = status.display,
                                style = MaterialTheme.typography.titleMedium,
                                color = statusColor,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
                
                Spacer(modifier = Modifier.height(12.dp))
            }
            
            // Show shift information if checked in
            if (isCheckedIn && (!viewModel.uiState.value.shiftStart.isNullOrEmpty() || !viewModel.uiState.value.shiftEnd.isNullOrEmpty())) {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 16.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = Color(0xFFF3E5F5) // Light purple background
                    ),
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            Icons.Filled.Schedule,
                            contentDescription = null,
                            tint = Color(0xFF7B1FA2),
                            modifier = Modifier.size(20.dp)
                        )
                        Column {
                            Text(
                                text = getShiftType(viewModel.uiState.value.shiftStart),
                                style = MaterialTheme.typography.labelMedium,
                                color = Color(0xFF7B1FA2)
                            )
                            Text(
                                text = "${viewModel.uiState.value.shiftStart} - ${viewModel.uiState.value.shiftEnd}",
                                style = MaterialTheme.typography.bodySmall,
                                color = Color(0xFF7B1FA2).copy(alpha = 0.7f)
                            )
                        }
                    }
                }
            }
            
            // Show only one button based on check-in status
            if (isCheckedIn) {
                // Show Check Out button - Yellow with X icon
                Button(
                    onClick = onCheckOut,
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFFFFC107) // Yellow color
                    )
                ) {
                    Icon(Icons.Default.Close, contentDescription = null)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Check Out", color = Color.Black)
                }
            } else {
                // Show Check In button - Green with tick icon, disabled if not allowed
                Button(
                    onClick = onCheckIn,
                    modifier = Modifier.fillMaxWidth(),
                    enabled = isClockInAllowed,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFF4CAF50), // Green color
                        disabledContainerColor = Color.LightGray
                    )
                ) {
                    Icon(Icons.Default.Check, contentDescription = null)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Check In")
                }
                
                // Show reason if clock-in is disabled
                if (!isClockInAllowed && clockInDisabledReason != null) {
                    Text(
                        text = clockInDisabledReason!!,
                        style = MaterialTheme.typography.bodySmall,
                        color = Color(0xFFF44336),
                        modifier = Modifier.padding(top = 8.dp)
                    )
                }
            }
        }
    }
}

@Composable
fun WeeklyStatsCard(
    presentDays: Int,
    absentDays: Int,
    leaveDays: Int
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
        ),
        shape = RoundedCornerShape(16.dp),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp)
        ) {
            Text(
                text = "This Week",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(bottom = 12.dp)
            )
            
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceEvenly
            ) {
                WeekStatItem("$presentDays", "Present", Color(0xFF4CAF50))
                WeekStatItem("$absentDays", "Absent", Color(0xFFF44336))
                WeekStatItem("$leaveDays", "On Leave", Color(0xFFFF9800))
            }
        }
    }
}

@Composable
fun WeekStatItem(value: String, label: String, color: Color) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(
            modifier = Modifier
                .size(56.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(color.copy(alpha = 0.1f)),
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = value,
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                color = color
            )
        }
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
        )
    }
}

@Composable
fun AttendanceHistoryItem(record: com.workflex.app.data.model.AttendanceRecord) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
        ),
        shape = RoundedCornerShape(12.dp),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            // Date and Status
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = formatDate(record.date),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold
                )
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = Color(0xFF4CAF50).copy(alpha = 0.1f)
                ) {
                    Text(
                        text = record.status.capitalize(),
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        style = MaterialTheme.typography.labelSmall,
                        color = Color(0xFF4CAF50),
                        fontWeight = FontWeight.Medium
                    )
                }
            }
            
            val sessions = record.sessions.orEmpty()
            if (sessions.isEmpty()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Default.Login,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                            tint = Color(0xFF4CAF50)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = formatTime(record.checkIn),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
                        )
                    }
                    AttendanceLatenessStatus(record)
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    sessions.forEachIndexed { index, session ->
                        AttendanceSessionRow(index + 1, session)
                    }
                    AttendanceLatenessStatus(record)
                }
            }

            if (record.isCurrentlyCheckedIn == true && sessions.isEmpty()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        Icons.Default.Login,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp),
                        tint = MaterialTheme.colorScheme.primary
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(
                        text = "Active session since ${formatTime(record.currentCheckIn ?: record.checkIn)}",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            }

            val lastCompletedCheckOut = if (sessions.isEmpty()) {
                record.checkOut
            } else {
                null
            }
            if (lastCompletedCheckOut != null || sessions.isNotEmpty()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (lastCompletedCheckOut != null) {
                        Icon(
                            Icons.Default.Logout,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                            tint = Color(0xFFFF9800)
                        )
                        Text(
                            text = if (record.isCurrentlyCheckedIn == true) {
                                "Last completed checkout: ${formatTime(lastCompletedCheckOut)}"
                            } else {
                                formatTime(lastCompletedCheckOut)
                            },
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
                        )
                    }
                    WorkedTimeLabel(record)
                }
            }
        }
    }
}

@Composable
private fun AttendanceSessionRow(
    sessionNumber: Int,
    session: com.workflex.app.data.model.AttendanceSession
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            Icons.Default.Login,
            contentDescription = null,
            modifier = Modifier.size(16.dp),
            tint = Color(0xFF4CAF50)
        )
        Text(
            text = if (session.checkOut == null) {
                "Active session since ${formatTime(session.checkIn)}"
            } else {
                "Session $sessionNumber: ${formatTime(session.checkIn)} - ${formatTime(session.checkOut)}"
            },
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
        )
    }
}

@Composable
private fun AttendanceLatenessStatus(record: com.workflex.app.data.model.AttendanceRecord) {
    val statusDisplay = record.lateEarlyStatusDisplay
    if (statusDisplay != null) {
        val textColor = when {
            statusDisplay.contains("On time", ignoreCase = true) -> Color(0xFF00897B)
            statusDisplay.contains("late", ignoreCase = true) -> Color(0xFFD32F2F)
            else -> Color(0xFF00897B)
        }
        Text(
            text = statusDisplay,
            style = MaterialTheme.typography.labelMedium,
            color = textColor,
            fontWeight = FontWeight.Medium
        )
        return
    }

    record.hoursLateOrEarly?.let { hours ->
        val absHours = kotlin.math.abs(hours)
        val hoursInt = absHours.toInt()
        val minutes = ((absHours - hoursInt) * 60).toInt()
        val timeStr = if (hoursInt > 0) "${hoursInt}h ${minutes}m" else "${minutes}m"
        val statusText = if (hours > 0) "Late: $timeStr" else "Early: $timeStr"
        Text(
            text = statusText,
            style = MaterialTheme.typography.labelMedium,
            color = if (hours > 0) Color(0xFFD32F2F) else Color(0xFF00897B),
            fontWeight = FontWeight.Medium
        )
    }
}

@Composable
private fun WorkedTimeLabel(record: com.workflex.app.data.model.AttendanceRecord) {
    record.hoursWorked?.let { hours ->
        val hoursInt = hours.toInt()
        val minutes = ((hours - hoursInt) * 60).toInt()
        Text(
            text = "Worked: ${hoursInt}h ${minutes}m",
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.primary,
            fontWeight = FontWeight.Medium
        )
    } ?: run {
        if ((record.totalHours ?: 0) > 0 || (record.totalMinutes ?: 0) > 0) {
            Text(
                text = formatWorkDuration(record.totalHours, record.totalMinutes),
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.SemiBold
            )
        }
    }
}

fun formatDate(dateStr: String): String {
    return try {
        val date = LocalDate.parse(dateStr, DateTimeFormatter.ISO_DATE)
        date.format(DateTimeFormatter.ofPattern("EEE, MMM dd, yyyy"))
    } catch (e: Exception) {
        dateStr
    }
}

fun formatTime(timeStr: String?): String {
    // Handle null or empty strings
    if (timeStr.isNullOrBlank()) {
        return "N/A"
    }
    
    return try {
        // Extract time directly from EAT ISO string format: "2026-02-17T07:30:45Z" or "2026-02-17T07:30:45.000Z"
        // Time is already in EAT, no conversion needed
        if (!timeStr.contains("T") || !timeStr.contains("Z")) {
            // If not in expected format, try parsing as ISO instant
            val instant = java.time.Instant.parse(timeStr)
            val zdt = instant.atZone(java.time.ZoneId.of("Africa/Nairobi"))
            zdt.format(DateTimeFormatter.ofPattern("hh:mm a"))
        } else {
            var timePart = timeStr.split("T")[1].split("Z")[0] // Gets "07:30:45" or "07:30:45.000"
            // Remove milliseconds if present (everything after the first decimal point)
            if (timePart.contains(".")) {
                timePart = timePart.split(".")[0] // Gets just "07:30:45"
            }
            val timeFormatter = DateTimeFormatter.ofPattern("HH:mm:ss")
            val localTime = java.time.LocalTime.parse(timePart, timeFormatter)
            localTime.format(DateTimeFormatter.ofPattern("hh:mm a"))
        }
    } catch (e: Exception) {
        Log.w("formatTime", "Failed to format time: $timeStr - ${e.message}")
        "N/A"
    }
}

fun calculateWorkDuration(checkInStr: String, checkOutStr: String): String {
    return try {
        val checkInInstant = java.time.Instant.parse(checkInStr)
        val checkOutInstant = java.time.Instant.parse(checkOutStr)
        
        val duration = java.time.Duration.between(checkInInstant, checkOutInstant)
        val hours = duration.toHours()
        val minutes = duration.toMinutes() % 60
        
        when {
            hours > 0 && minutes > 0 -> "$hours hrs $minutes mins"
            hours > 0 -> "$hours hrs"
            else -> "$minutes mins"
        }
    } catch (e: Exception) {
        ""
    }
}

fun formatWorkDuration(totalHours: Int?, totalMinutes: Int?): String {
    if (totalHours == null && totalMinutes == null) return ""
    
    val hours = totalHours ?: 0
    val minutes = totalMinutes ?: 0
    
    return when {
        hours > 0 && minutes > 0 -> "$hours hrs $minutes mins"
        hours > 0 -> "$hours hrs"
        minutes > 0 -> "$minutes mins"
        else -> "0 mins"
    }
}
