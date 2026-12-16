package com.workflex.app.ui.ceo

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.ui.platform.LocalContext
import com.workflex.app.ui.ceo.CEOViewModel
import com.workflex.app.ui.employee.dialogs.CheckInDialog
import com.workflex.app.ui.employee.attendance.getCurrentLocation
import com.workflex.app.ui.employee.attendance.hasLocationPermission
import android.Manifest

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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CEOCheckInScreen(viewModel: CEOViewModel) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var pendingClockAction by remember { mutableStateOf<String?>(null) }
    var pendingShiftId by remember { mutableStateOf<Int?>(null) }
    var pendingShiftStart by remember { mutableStateOf<String?>(null) }
    var pendingShiftEnd by remember { mutableStateOf<String?>(null) }
    var showCheckInDialog by remember { mutableStateOf(false) }

    val locationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { isGranted ->
        if (isGranted) {
            getCurrentLocation(context) { location ->
                when (pendingClockAction) {
                    "check-in" -> {
                        if (location != null) {
                            viewModel.checkIn(
                                location.latitude,
                                location.longitude,
                                pendingShiftStart,
                                pendingShiftEnd,
                                pendingShiftId
                            )
                        } else {
                            viewModel.setClockInError("Unable to get your current location. Please try again.")
                        }
                    }
                    "check-out" -> {
                        if (location != null) {
                            viewModel.checkOut(location.latitude, location.longitude)
                        } else {
                            viewModel.setClockInError("Unable to get your current location. Please try again.")
                        }
                    }
                }
            }
        } else {
            viewModel.setClockInError("Location permission is required for check-in/out. Please enable it in Settings.")
        }
        pendingClockAction = null
        pendingShiftId = null
        pendingShiftStart = null
        pendingShiftEnd = null
    }

    val requestCheckIn: (Int?, String?, String?) -> Unit = { shiftId, shiftStart, shiftEnd ->
        if (!hasLocationPermission(context)) {
            pendingClockAction = "check-in"
            pendingShiftId = shiftId
            pendingShiftStart = shiftStart
            pendingShiftEnd = shiftEnd
            locationPermissionLauncher.launch(Manifest.permission.ACCESS_FINE_LOCATION)
        } else {
            getCurrentLocation(context) { location ->
                if (location != null) {
                    viewModel.checkIn(
                        location.latitude,
                        location.longitude,
                        shiftStart,
                        shiftEnd,
                        shiftId
                    )
                } else {
                    viewModel.setClockInError("Unable to get your current location. Please try again.")
                }
            }
        }
    }

    if (showCheckInDialog) {
        CheckInDialog(
            onDismissRequest = { showCheckInDialog = false },
            availableShifts = uiState.availableShifts,
            openShifts = uiState.openShifts,
            requiresShiftSelection = uiState.requiresShiftSelection,
            categoryName = uiState.assignedShiftCategory,
            onCheckInConfirmed = { shiftId, shiftStart, shiftEnd ->
                showCheckInDialog = false
                requestCheckIn(shiftId, shiftStart, shiftEnd)
            }
        )
    }
    
    // Check check-in availability on launch
    LaunchedEffect(Unit) {
        viewModel.checkIfClockInAllowed()
    }
    
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Text(
                "Your Attendance",
                style = MaterialTheme.typography.headlineSmall,
                modifier = Modifier.padding(vertical = 8.dp)
            )
        }
        
        item {
            // Personal Check-in Card
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = Color(0xFFE1BEE7)
                )
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    // Header with Optional badge
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text(
                                "Check-in Status",
                                style = MaterialTheme.typography.titleLarge,
                                color = Color(0xFF7B1FA2)
                            )
                            if (uiState.isCurrentlyCheckedIn) {
                                Text(
                                    "Currently Checked In",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = Color(0xFF7B1FA2).copy(alpha = 0.8f)
                                )
                            }
                        }
                        
                        Surface(
                            color = Color(0xFF7B1FA2),
                            modifier = Modifier
                                .padding(horizontal = 12.dp)
                                .padding(vertical = 4.dp)
                        ) {
                            Text(
                                "Optional",
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                style = MaterialTheme.typography.labelMedium,
                                color = Color.White,
                                fontSize = 12.sp
                            )
                        }
                    }
                    
                    // Current Status
                    if (uiState.isCurrentlyCheckedIn) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp)
                                .height(50.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Icon(
                                Icons.Filled.Check,
                                "Checked in",
                                tint = Color(0xFF7B1FA2),
                                modifier = Modifier.size(24.dp)
                            )
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(
                                    "Checked In",
                                    color = Color(0xFF7B1FA2),
                                    style = MaterialTheme.typography.bodyMedium
                                )
                                Text(
                                    "at ${uiState.clockInTime ?: ""}",
                                    color = Color(0xFF7B1FA2).copy(alpha = 0.7f),
                                    style = MaterialTheme.typography.bodySmall
                                )
                                val savedShiftName = listOfNotNull(
                                    uiState.activeShiftCategoryName,
                                    uiState.activeShiftName
                                ).filter { it.isNotBlank() }.joinToString(" - ")
                                val shiftTimeRange = listOfNotNull(
                                    uiState.shiftStart,
                                    uiState.shiftEnd
                                ).filter { it.isNotBlank() }.joinToString(" - ")
                                if (savedShiftName.isNotEmpty() || shiftTimeRange.isNotEmpty()) {
                                    val shiftDetails = when {
                                        savedShiftName.isNotEmpty() && shiftTimeRange.isNotEmpty() ->
                                            "$savedShiftName ($shiftTimeRange)"
                                        savedShiftName.isNotEmpty() -> savedShiftName
                                        else -> "${getShiftType(uiState.shiftStart)} ($shiftTimeRange)"
                                    }
                                    Text(
                                        shiftDetails,
                                        color = Color(0xFF7B1FA2).copy(alpha = 0.7f),
                                        style = MaterialTheme.typography.bodySmall
                                    )
                                }
                            }
                        }
                    } else {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Icon(
                                Icons.Filled.Schedule,
                                "Not checked in",
                                tint = Color(0xFF7B1FA2),
                                modifier = Modifier.size(24.dp)
                            )
                            Text(
                                "Not Checked In",
                                color = Color(0xFF7B1FA2),
                                style = MaterialTheme.typography.bodyMedium
                            )
                        }
                    }
                    
                    Divider(color = Color(0xFF7B1FA2).copy(alpha = 0.2f))
                    
                    // Check-in/out buttons
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Button(
                            onClick = {
                                if (uiState.availableShifts.isNotEmpty()) {
                                    showCheckInDialog = true
                                } else {
                                    requestCheckIn(null, null, null)
                                }
                            },
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp),
                            enabled = uiState.canCheckIn,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = Color(0xFF7B1FA2),
                                disabledContainerColor = Color(0xFF7B1FA2).copy(alpha = 0.5f)
                            )
                        ) {
                            if (uiState.isClockingIn) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(20.dp),
                                    color = Color.White,
                                    strokeWidth = 2.dp
                                )
                            } else {
                                Icon(
                                    Icons.Filled.Login,
                                    "Check In",
                                    modifier = Modifier.size(20.dp),
                                    tint = Color.White
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text("Check In")
                            }
                        }
                        
                        Button(
                            onClick = {
                                if (!hasLocationPermission(context)) {
                                    pendingClockAction = "check-out"
                                    locationPermissionLauncher.launch(Manifest.permission.ACCESS_FINE_LOCATION)
                                } else {
                                    getCurrentLocation(context) { location ->
                                        if (location != null) {
                                            viewModel.checkOut(location.latitude, location.longitude)
                                        } else {
                                            viewModel.setClockInError("Unable to get your current location. Please try again.")
                                        }
                                    }
                                }
                            },
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp),
                            enabled = uiState.canCheckOut,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = Color(0xFF7B1FA2),
                                disabledContainerColor = Color(0xFF7B1FA2).copy(alpha = 0.5f)
                            )
                        ) {
                            if (uiState.isClockingIn) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(20.dp),
                                    color = Color.White,
                                    strokeWidth = 2.dp
                                )
                            } else {
                                Icon(
                                    Icons.Filled.Logout,
                                    "Check Out",
                                    modifier = Modifier.size(20.dp),
                                    tint = Color.White
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text("Check Out")
                            }
                        }
                    }
                    
                    // Error message
                    if (!uiState.clockInError.isNullOrEmpty()) {
                        Surface(
                            color = MaterialTheme.colorScheme.errorContainer,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Icon(
                                    Icons.Filled.Error,
                                    "Error",
                                    tint = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.size(20.dp)
                                )
                                Text(
                                    uiState.clockInError ?: "",
                                    color = MaterialTheme.colorScheme.error,
                                    style = MaterialTheme.typography.bodySmall
                                )
                            }
                        }
                    }
                    
                    // Success message
                    if (!uiState.successMessage.isNullOrEmpty()) {
                        Surface(
                            color = MaterialTheme.colorScheme.tertiaryContainer,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Icon(
                                    Icons.Filled.Check,
                                    "Success",
                                    tint = Color(0xFF7B1FA2),
                                    modifier = Modifier.size(20.dp)
                                )
                                Text(
                                    uiState.successMessage ?: "",
                                    color = Color(0xFF7B1FA2),
                                    style = MaterialTheme.typography.bodySmall
                                )
                            }
                        }
                    }
                    
                    // Clock-out reminder (shown 20 minutes past shift end)
                    if (uiState.showClockOutReminder && uiState.isCurrentlyCheckedIn) {
                        Card(
                            modifier = Modifier
                                .fillMaxWidth()
                                .border(2.dp, Color(0xFFFF9800), RoundedCornerShape(8.dp)),
                            colors = CardDefaults.cardColors(
                                containerColor = Color(0xFFFFF3E0)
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
                                    Icons.Filled.Warning,
                                    "Reminder",
                                    tint = Color(0xFFFF9800),
                                    modifier = Modifier.size(20.dp)
                                )
                                Text(
                                    "Shift ended. Please check out.",
                                    color = Color(0xFF7B1FA2),
                                    style = MaterialTheme.typography.bodySmall
                                )
                            }
                        }
                    }
                }
            }
        }
        
        item {
            InfoCard()
        }
    }
}

@Composable
fun InfoCard() {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f)
        )
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(
                    Icons.Filled.Info,
                    "Info",
                    modifier = Modifier.size(20.dp),
                    tint = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Column {
                    Text(
                        "Optional Attendance",
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Text(
                        "Attendance tracking is optional for your role. Check-in and check-out still require GPS and an approved company location.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.8f)
                    )
                }
            }
        }
    }
}
