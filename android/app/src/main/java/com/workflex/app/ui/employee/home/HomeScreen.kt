package com.workflex.app.ui.employee.home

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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.workflex.app.ui.employee.EmployeeViewModel
import com.workflex.app.utils.AttendanceTimeFormatter
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

@Composable
fun HomeScreen(
    viewModel: EmployeeViewModel,
    onNavigateToLeaves: () -> Unit = {},
    onCheckIn: () -> Unit = {},
    onCheckOut: () -> Unit = {}
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val currentTime = remember { LocalDateTime.now() }
    val greeting = when (currentTime.hour) {
        in 0..11 -> "Good Morning"
        in 12..16 -> "Good Afternoon"
        else -> "Good Evening"
    }
    
    var showAbsentDaysDialog by remember { mutableStateOf(false) }
    var showLocationPermissionAlert by remember { mutableStateOf(false) }
    
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            GreetingCard(greeting, uiState.userName)
        }
        
        item {
            QuickActionsCard(
                isCheckedIn = uiState.isCheckedIn,
                hoursLateOrEarly = uiState.hoursLateOrEarly,
                lateEarlyStatusDisplay = uiState.lateEarlyStatus?.display,
                hoursWorked = uiState.hoursWorked,
                onCheckIn = onCheckIn,
                onCheckOut = onCheckOut,
                onNavigateToLeaves = onNavigateToLeaves,
                isOptionalAttendance = uiState.isOptionalAttendance
            )
        }
        
        item {
            TodayStatsCard(
                presentDays = uiState.presentDays,
                absentDays = uiState.absentDays,
                annualLeaveTaken = uiState.annualLeaveUsed,
                annualLeaveLeft = uiState.annualLeaveAvailable,
                sickLeaveTaken = uiState.sickLeaveUsed,
                sickLeaveLeft = uiState.sickLeaveAvailable,
                onAbsentDaysClick = { showAbsentDaysDialog = true }
            )
        }
    }
    
    if (showLocationPermissionAlert) {
        AlertDialog(
            onDismissRequest = { showLocationPermissionAlert = false },
            title = { Text("Location Permission Required") },
            text = { Text("Location permission is required to check in. Please enable it in Settings.") },
            confirmButton = {
                TextButton(onClick = { showLocationPermissionAlert = false }) {
                    Text("OK")
                }
            }
        )
    }
    
    if (showAbsentDaysDialog) {
        val absentDays = uiState.attendanceHistory.filter { it.status == "Absent" }
        
        AlertDialog(
            onDismissRequest = { showAbsentDaysDialog = false },
            icon = {
                Icon(
                    Icons.Default.Close,
                    contentDescription = null,
                    tint = Color(0xFFF44336)
                )
            },
            title = {
                Text("Absent Days")
            },
            text = {
                if (absentDays.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = "No absent days recorded",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 300.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        items(absentDays.size) { index ->
                            val record = absentDays[index]
                            Card(
                                modifier = Modifier.fillMaxWidth(),
                                colors = CardDefaults.cardColors(
                                    containerColor = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.3f)
                                )
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Icon(
                                        Icons.Default.DateRange,
                                        contentDescription = null,
                                        tint = Color(0xFFF44336),
                                        modifier = Modifier.size(20.dp)
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(
                                        text = record.date,
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = FontWeight.Medium
                                    )
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showAbsentDaysDialog = false }) {
                    Text("Close")
                }
            }
        )
    }
}

@Composable
fun GreetingCard(greeting: String, userName: String) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .height(140.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.primaryContainer
        ),
        shape = RoundedCornerShape(16.dp)
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(20.dp),
            contentAlignment = Alignment.CenterStart
        ) {
            Column {
                Text(
                    text = "$greeting, $userName",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onPrimaryContainer
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "Welcome back to WorkFlex",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.8f)
                )
            }
        }
    }
}

@Composable
fun QuickActionsCard(
    isCheckedIn: Boolean,
    hoursLateOrEarly: Double?,
    lateEarlyStatusDisplay: String? = null,
    hoursWorked: Double?,
    onCheckIn: () -> Unit,
    onCheckOut: () -> Unit,
    onNavigateToLeaves: () -> Unit,
    isOptionalAttendance: Boolean = false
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
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Quick Actions",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold
                )
                
                // Show optional badge if applicable
                if (isOptionalAttendance) {
                    Surface(
                        color = Color(0xFFE1BEE7),
                        shape = RoundedCornerShape(4.dp)
                    ) {
                        Text(
                            text = "Optional",
                            style = MaterialTheme.typography.labelSmall,
                            color = Color(0xFF7B1FA2),
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(4.dp, 2.dp)
                        )
                    }
                }
            }
            
            Spacer(modifier = Modifier.height(8.dp))
            
            // Show attendance time info if available
            if (isCheckedIn && (hoursLateOrEarly != null || lateEarlyStatusDisplay != null)) {
                val deviationHours = hoursLateOrEarly ?: 0.0
                val isLate = lateEarlyStatusDisplay?.contains("late", ignoreCase = true)
                    ?: (deviationHours > 0)
                val isVeryLate = lateEarlyStatusDisplay?.contains("h", ignoreCase = true)
                    ?: (deviationHours >= 0.5)
                
                val backgroundColor = when {
                    !isLate -> MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.3f)
                    isVeryLate -> MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.3f)
                    else -> Color(0xFFFFE0B2) // Light orange for warning
                }
                
                val textColor = when {
                    !isLate -> MaterialTheme.colorScheme.tertiary
                    isVeryLate -> MaterialTheme.colorScheme.error
                    else -> Color(0xFFF57C00) // Orange for warning
                }
                
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 12.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = backgroundColor
                    )
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = if (isLate) Icons.Default.Info else Icons.Default.Check,
                            contentDescription = null,
                            tint = textColor,
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Column {
                            val statusText = lateEarlyStatusDisplay ?: when {
                                deviationHours > 0 ->
                                    "Late by: ${AttendanceTimeFormatter.formatDurationFromHours(deviationHours)}"
                                deviationHours < 0 ->
                                    "Early by: ${AttendanceTimeFormatter.formatDurationFromHours(deviationHours)}"
                                else -> "On time"
                            }
                            
                            Text(
                                text = statusText,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = textColor
                            )
                            Text(
                                text = "Based on scheduled working hours",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }
            
            // Show hours worked after checkout
            if (!isCheckedIn && hoursWorked != null) {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 12.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.3f)
                    )
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Default.Check,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Column {
                            val hoursInt = hoursWorked.toInt()
                            val minutes = ((hoursWorked - hoursInt) * 60).toInt()
                            
                            Text(
                                text = "Worked: ${hoursInt}h ${minutes}m",
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.primary
                            )
                            Text(
                                text = "Today's total work time",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }
            
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceEvenly
            ) {
                QuickActionButton(
                    icon = Icons.Default.Check,
                    label = "Check In",
                    color = MaterialTheme.colorScheme.primary,
                    onClick = onCheckIn,
                    enabled = !isCheckedIn
                )
                QuickActionButton(
                    icon = Icons.Default.Close,
                    label = "Check Out",
                    color = MaterialTheme.colorScheme.secondary,
                    onClick = onCheckOut,
                    enabled = isCheckedIn
                )
                QuickActionButton(
                    icon = Icons.Default.DateRange,
                    label = "Leave",
                    color = MaterialTheme.colorScheme.tertiary,
                    onClick = onNavigateToLeaves,
                    enabled = true
                )
            }
        }
    }
}

@Composable
fun QuickActionButton(
    icon: ImageVector,
    label: String,
    color: Color,
    onClick: () -> Unit,
    enabled: Boolean = true
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        IconButton(
            onClick = onClick,
            enabled = enabled,
            modifier = Modifier
                .size(56.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(color.copy(alpha = if (enabled) 0.1f else 0.05f))
        ) {
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = if (enabled) color else color.copy(alpha = 0.3f),
                modifier = Modifier.size(28.dp)
            )
        }
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = if (enabled) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.3f)
        )
    }
}

@Composable
fun TodayStatsCard(
    presentDays: Int,
    absentDays: Int,
    annualLeaveTaken: Int,
    annualLeaveLeft: Int,
    sickLeaveTaken: Int,
    sickLeaveLeft: Int,
    onAbsentDaysClick: () -> Unit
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
                text = "This Week's Summary",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(bottom = 16.dp)
            )
            
            // Attendance Section
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceEvenly
            ) {
                StatItem(
                    icon = Icons.Default.Check,
                    value = "$presentDays",
                    label = "Days Present",
                    color = Color(0xFF4CAF50)
                )
                ClickableStatItem(
                    icon = Icons.Default.Close,
                    value = "$absentDays",
                    label = "Days Absent",
                    color = Color(0xFFF44336),
                    onClick = onAbsentDaysClick
                )
            }
            
            Divider(
                modifier = Modifier.padding(vertical = 16.dp),
                color = MaterialTheme.colorScheme.outlineVariant
            )
            
            // Leave Section Title
            Text(
                text = "Leave Balance",
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(bottom = 12.dp)
            )
            
            // Annual Leave
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 8.dp),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                StatItem(
                    icon = Icons.Default.DateRange,
                    value = "$annualLeaveTaken",
                    label = "Annual Taken",
                    color = MaterialTheme.colorScheme.primary
                )
                StatItem(
                    icon = Icons.Default.Star,
                    value = "$annualLeaveLeft",
                    label = "Annual Left",
                    color = MaterialTheme.colorScheme.primary
                )
            }
            
            Spacer(modifier = Modifier.height(8.dp))
            
            // Sick Leave
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                StatItem(
                    icon = Icons.Default.Notifications,
                    value = "$sickLeaveTaken",
                    label = "Sick Taken",
                    color = MaterialTheme.colorScheme.secondary
                )
                StatItem(
                    icon = Icons.Default.Favorite,
                    value = "$sickLeaveLeft",
                    label = "Sick Left",
                    color = MaterialTheme.colorScheme.secondary
                )
            }
        }
    }
}

@Composable
fun StatItem(
    icon: ImageVector,
    value: String,
    label: String,
    color: Color = MaterialTheme.colorScheme.primary
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = color,
            modifier = Modifier.size(24.dp)
        )
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
        )
        Text(
            text = value,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ClickableStatItem(
    icon: ImageVector,
    value: String,
    label: String,
    color: Color = MaterialTheme.colorScheme.primary,
    onClick: () -> Unit
) {
    Surface(
        onClick = onClick,
        color = Color.Transparent,
        modifier = Modifier.clip(RoundedCornerShape(8.dp))
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.padding(8.dp)
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = color,
                modifier = Modifier.size(24.dp)
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
            )
            Text(
                text = value,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold
            )
        }
    }
}


