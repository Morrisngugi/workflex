package com.workflex.app.ui.hr.attendance

import androidx.compose.foundation.border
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.ui.platform.LocalContext
import com.workflex.app.ui.hr.HRViewModel
import com.workflex.app.ui.employee.dialogs.CheckInDialog
import com.workflex.app.ui.employee.attendance.getCurrentLocation
import com.workflex.app.ui.employee.attendance.hasLocationPermission
import android.Manifest
import java.text.SimpleDateFormat
import java.util.*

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
fun AttendanceScreen(viewModel: HRViewModel) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var selectedDate by remember { mutableStateOf(Date()) }
    var selectedFilter by remember { mutableStateOf("Present") }
    val dateFormat = remember { SimpleDateFormat("EEEE, MMM dd, yyyy", Locale.getDefault()) }
    val apiDateFormat = remember { SimpleDateFormat("yyyy-MM-dd", Locale.getDefault()) }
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
                                shiftId = pendingShiftId,
                                refreshDate = apiDateFormat.format(selectedDate)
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
                        shiftId = shiftId,
                        refreshDate = apiDateFormat.format(selectedDate)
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
    
    // Check if HR/CEO should see check-in button
    LaunchedEffect(Unit) {
        viewModel.checkIfClockInAllowed()
    }
    
    // Load attendance data when date changes
    LaunchedEffect(selectedDate) {
        viewModel.loadAttendance(apiDateFormat.format(selectedDate))
    }
    
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
    ) {
        // Date selector
        Card(
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = {
                    val calendar = Calendar.getInstance()
                    calendar.time = selectedDate
                    calendar.add(Calendar.DAY_OF_MONTH, -1)
                    selectedDate = calendar.time
                }) {
                    Icon(Icons.Default.ArrowBack, "Previous Day")
                }
                
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = dateFormat.format(selectedDate),
                        style = MaterialTheme.typography.titleMedium
                    )
                    Text(
                        text = "Attendance Records",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                
                IconButton(onClick = {
                    val calendar = Calendar.getInstance()
                    calendar.time = selectedDate
                    calendar.add(Calendar.DAY_OF_MONTH, 1)
                    if (!calendar.time.after(Date())) {
                        selectedDate = calendar.time
                    }
                }) {
                    Icon(Icons.Default.ArrowForward, "Next Day")
                }
            }
        }
        
        Spacer(modifier = Modifier.height(16.dp))
        
        // Personal Check-in Section for HR/CEO
        if (uiState.isOptionalAttendance) {
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 16.dp),
                colors = CardDefaults.cardColors(
                    containerColor = Color(0xFFE1BEE7)
                )
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    // Header with Optional badge
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            "Your Check-in",
                            style = MaterialTheme.typography.titleMedium,
                            color = Color(0xFF7B1FA2)
                        )
                        Surface(
                            color = Color(0xFFE1BEE7),
                            modifier = Modifier.padding(horizontal = 8.dp)
                        ) {
                            Text(
                                "Optional",
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
                                style = MaterialTheme.typography.labelSmall,
                                color = Color(0xFF7B1FA2)
                            )
                        }
                    }
                    
                    // Check-in status
                    if (uiState.isCurrentlyCheckedIn) {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Icon(
                                    Icons.Filled.Check,
                                    "Checked in",
                                    tint = Color(0xFF7B1FA2),
                                    modifier = Modifier.size(20.dp)
                                )
                                Text(
                                    "Checked in at ${uiState.clockInTime ?: ""}",
                                    color = Color(0xFF7B1FA2),
                                    style = MaterialTheme.typography.bodyMedium
                                )
                            }
                            // Display shift info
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
                                    color = Color(0xFF7B1FA2),
                                    style = MaterialTheme.typography.bodySmall,
                                    modifier = Modifier.padding(start = 28.dp)
                                )
                            }
                        }
                    }
                    
                    // Check-in/out buttons
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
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
                                .height(44.dp),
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
                                            viewModel.checkOut(
                                                location.latitude,
                                                location.longitude,
                                                refreshDate = apiDateFormat.format(selectedDate)
                                            )
                                        } else {
                                            viewModel.setClockInError("Unable to get your current location. Please try again.")
                                        }
                                    }
                                }
                            },
                            modifier = Modifier
                                .weight(1f)
                                .height(44.dp),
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
                                Text("Check Out")
                            }
                        }
                    }
                    
                    // Error message
                    if (!uiState.clockInError.isNullOrEmpty()) {
                        Text(
                            uiState.clockInError ?: "",
                            color = MaterialTheme.colorScheme.error,
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.fillMaxWidth()
                        )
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
        
        // Check if the selected date is a working day
        val dayOfWeek = remember(selectedDate) {
            SimpleDateFormat("EEEE", Locale.getDefault()).format(selectedDate).lowercase()
        }
        
        // Check if the day is enabled in working hours
        val isWorkingDay = remember(dayOfWeek, uiState.company) {
            val workingHours = uiState.company?.workingHours
            when (dayOfWeek) {
                "monday" -> workingHours?.monday?.enabled ?: true
                "tuesday" -> workingHours?.tuesday?.enabled ?: true
                "wednesday" -> workingHours?.wednesday?.enabled ?: true
                "thursday" -> workingHours?.thursday?.enabled ?: true
                "friday" -> workingHours?.friday?.enabled ?: true
                "saturday" -> workingHours?.saturday?.enabled ?: false
                "sunday" -> workingHours?.sunday?.enabled ?: false
                else -> true
            }
        }
        
        // Summary cards
        val summary = uiState.attendanceData?.summary
        if (isWorkingDay) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                AttendanceSummaryCard(
                    title = "Present",
                    count = summary?.present ?: 0,
                    icon = Icons.Default.Check,
                    color = MaterialTheme.colorScheme.primary,
                    isSelected = selectedFilter == "Present",
                    onClick = { selectedFilter = "Present" },
                    modifier = Modifier.weight(1f)
                )
                AttendanceSummaryCard(
                    title = "Absent",
                    count = summary?.absent ?: 0,
                    icon = Icons.Default.Close,
                    color = MaterialTheme.colorScheme.error,
                    isSelected = selectedFilter == "Absent",
                    onClick = { selectedFilter = "Absent" },
                    modifier = Modifier.weight(1f)
                )
                AttendanceSummaryCard(
                    title = "All",
                    count = summary?.total ?: 0,
                    icon = Icons.Default.DateRange,
                    color = MaterialTheme.colorScheme.tertiary,
                    isSelected = selectedFilter == "All",
                    onClick = { selectedFilter = "All" },
                    modifier = Modifier.weight(1f)
                )
            }
        } else {
            // Show only total employees counter on non-working days
            AttendanceSummaryCard(
                title = "All Employees",
                count = summary?.total ?: 0,
                icon = Icons.Default.DateRange,
                color = MaterialTheme.colorScheme.tertiary,
                isSelected = true,
                onClick = { },
                modifier = Modifier.fillMaxWidth()
            )
        }
        
        Spacer(modifier = Modifier.height(16.dp))
        
        // Attendance list
        Text(
            text = "Employee Attendance",
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.padding(vertical = 8.dp)
        )
        
        if (uiState.isLoadingAttendance) {
            Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator()
            }
        } else {
            val attendanceData = uiState.attendanceData
            if (attendanceData == null || attendanceData.attendance.isEmpty()) {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center
                ) {
                    Text("No attendance records for this date")
                }
            } else {
                // Filter attendance based on selected filter
                val filteredAttendance = attendanceData.attendance.filter { attendance ->
                    when (selectedFilter) {
                        "Present" -> attendance.status != "Absent"
                        "Absent" -> attendance.status == "Absent"
                        "All" -> true
                        else -> true
                    }
                }
                
                // Sort attendance when "All" is selected: Present first, then Absent
                val sortedAttendance = if (selectedFilter == "All") {
                    filteredAttendance.sortedBy { it.status == "Absent" }
                } else {
                    filteredAttendance
                }
                
                if (sortedAttendance.isEmpty()) {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        Text("No ${selectedFilter.lowercase()} employees for this date")
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        items(sortedAttendance) { attendance ->
                            AttendanceEmployeeCard(
                                employeeName = attendance.employeeName,
                                status = attendance.status,
                                checkIn = attendance.firstCheckIn?.let {
                                    formatTime(it)
                                } ?: "N/A",
                                checkOut = attendance.lastCheckOut?.let {
                                    formatTime(it)
                                } ?: "N/A",
                                totalHours = attendance.totalHours,
                                hoursLateOrEarly = attendance.hoursLateOrEarly,
                                hoursWorked = attendance.hoursWorked,
                                statusDisplay = attendance.statusDisplay
                            )
                        }
                    }
                }
            }
        }
    }
}

// Helper function to format time - extract directly from EAT ISO string
private fun formatTime(timestamp: String?): String {
    // Handle null or empty strings
    if (timestamp.isNullOrBlank()) {
        return "N/A"
    }
    
    return try {
        // Extract time directly from EAT ISO string format: "2026-02-17T07:30:45Z" or "2026-02-17T07:30:45.000Z"
        // Time is already in EAT, no conversion needed
        if (!timestamp.contains("T") || !timestamp.contains("Z")) {
            // If not in expected format, try parsing as ISO instant
            val instant = java.time.Instant.parse(timestamp)
            val zdt = instant.atZone(java.time.ZoneId.of("Africa/Nairobi"))
            zdt.format(java.time.format.DateTimeFormatter.ofPattern("hh:mm a"))
        } else {
            var timePart = timestamp.split("T")[1].split("Z")[0] // Gets "07:30:45" or "07:30:45.000"
            // Remove milliseconds if present (everything after the first decimal point)
            if (timePart.contains(".")) {
                timePart = timePart.split(".")[0] // Gets just "07:30:45"
            }
            val timeFormatter = java.time.format.DateTimeFormatter.ofPattern("HH:mm:ss")
            val localTime = java.time.LocalTime.parse(timePart, timeFormatter)
            localTime.format(java.time.format.DateTimeFormatter.ofPattern("hh:mm a"))
        }
    } catch (e: Exception) {
        "N/A"
    }
}

// Helper function to format total hours from "Xh Ym" to "X hrs Y Min"
private fun formatTotalHours(totalHours: String): String {
    return try {
        // Parse "8h 30m" format to "8 hrs 30 Min"
        val parts = totalHours.split(" ")
        if (parts.size == 2) {
            val hours = parts[0].replace("h", "").trim()
            val minutes = parts[1].replace("m", "").trim()
            "$hours hrs $minutes Min"
        } else {
            totalHours
        }
    } catch (e: Exception) {
        totalHours
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AttendanceSummaryCard(
    title: String,
    count: Int,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    color: androidx.compose.ui.graphics.Color,
    isSelected: Boolean = false,
    onClick: () -> Unit = {},
    modifier: Modifier = Modifier
) {
    ElevatedCard(
        onClick = onClick,
        modifier = modifier,
        colors = CardDefaults.elevatedCardColors(
            containerColor = if (isSelected) color.copy(alpha = 0.2f) else color.copy(alpha = 0.1f)
        )
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Icon(
                icon,
                contentDescription = null,
                tint = color,
                modifier = Modifier.size(32.dp)
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = count.toString(),
                style = MaterialTheme.typography.headlineMedium,
                color = color
            )
            Text(
                text = title,
                style = MaterialTheme.typography.bodySmall
            )
        }
    }
}

@Composable
fun AttendanceEmployeeCard(
    employeeName: String,
    status: String,
    checkIn: String,
    checkOut: String,
    totalHours: String = "0h 0m",
    hoursLateOrEarly: Double? = null,
    hoursWorked: Double? = null,
    statusDisplay: String? = null
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                Icons.Default.Person,
                contentDescription = null,
                modifier = Modifier.size(40.dp)
            )
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = employeeName,
                    style = MaterialTheme.typography.titleMedium
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.padding(top = 4.dp)
                ) {
                    Text(
                        text = "In: $checkIn",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = "Out: $checkOut",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.secondary
                    )
                }
                if (status != "Absent") {
                    // Show hours late/early after check-in (using statusDisplay from backend with grace period applied)
                    statusDisplay?.let { display ->
                        val isLate = display.lowercase().contains("late")
                        val isEarly = display.lowercase().contains("early")
                        val isOnTime = display.lowercase().contains("on time")
                        
                        val color = when {
                            isOnTime || isEarly -> Color(0xFF059669) // Green (like web app)
                            isLate && display.contains("h") && display.contains("late") -> Color(0xFFDC2626) // Red for hours late (like web app)
                            isLate -> Color(0xFFEA580C) // Orange for minutes late (like web app)
                            else -> MaterialTheme.colorScheme.onSurface // Default color
                        }
                        
                        Text(
                            text = display,
                            style = MaterialTheme.typography.labelSmall,
                            color = color,
                            modifier = Modifier.padding(top = 2.dp)
                        )
                    } ?: hoursLateOrEarly?.let { hours ->
                        // Fallback if statusDisplay is not available (shouldn't happen)
                        val absHours = kotlin.math.abs(hours)
                        val hoursInt = absHours.toInt()
                        val minutes = ((absHours - hoursInt) * 60).toInt()
                        val timeStr = if (hoursInt > 0) "${hoursInt}h ${minutes}m" else "${minutes}m"
                        val statusText = if (hours > 0) "Late by: $timeStr" else "Early by: $timeStr"
                        
                        val isLate = hours > 0
                        val isVeryLate = hours >= 0.5
                        val color = when {
                            !isLate -> Color(0xFF059669) // Green for early (like web app)
                            isVeryLate -> Color(0xFFDC2626) // Red for hours late (like web app)
                            else -> Color(0xFFEA580C) // Orange for minutes late (like web app)
                        }
                        
                        Text(
                            text = statusText,
                            style = MaterialTheme.typography.labelSmall,
                            color = color,
                            modifier = Modifier.padding(top = 2.dp)
                        )
                    }
                    
                    // Show hours worked after check-out
                    hoursWorked?.let { hours ->
                        val hoursInt = hours.toInt()
                        val minutes = ((hours - hoursInt) * 60).toInt()
                        Text(
                            text = "Worked: ${hoursInt}h ${minutes}m",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.padding(top = 2.dp)
                        )
                    }
                }
            }
            Surface(
                color = when (status) {
                    "Checked In" -> MaterialTheme.colorScheme.primaryContainer
                    "Checked Out" -> MaterialTheme.colorScheme.secondaryContainer
                    "Absent" -> MaterialTheme.colorScheme.errorContainer
                    else -> MaterialTheme.colorScheme.tertiaryContainer
                },
                shape = MaterialTheme.shapes.small
            ) {
                Text(
                    text = status,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                    style = MaterialTheme.typography.labelSmall
                )
            }
        }
    }
}
