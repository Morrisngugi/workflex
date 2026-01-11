package com.workpay.app.ui.hr.attendance

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.workpay.app.ui.hr.HRViewModel
import java.text.SimpleDateFormat
import java.util.*

@Composable
fun AttendanceScreen(viewModel: HRViewModel) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var selectedDate by remember { mutableStateOf(Date()) }
    val dateFormat = remember { SimpleDateFormat("EEEE, MMM dd, yyyy", Locale.getDefault()) }
    val apiDateFormat = remember { SimpleDateFormat("yyyy-MM-dd", Locale.getDefault()) }
    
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
        
        // Summary cards
        val summary = uiState.attendanceData?.summary
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            AttendanceSummaryCard(
                title = "Present",
                count = summary?.present ?: 0,
                icon = Icons.Default.Check,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.weight(1f)
            )
            AttendanceSummaryCard(
                title = "Absent",
                count = summary?.absent ?: 0,
                icon = Icons.Default.Close,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.weight(1f)
            )
            AttendanceSummaryCard(
                title = "Total",
                count = summary?.total ?: 0,
                icon = Icons.Default.DateRange,
                color = MaterialTheme.colorScheme.tertiary,
                modifier = Modifier.weight(1f)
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
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(attendanceData.attendance) { attendance ->
                        AttendanceEmployeeCard(
                            employeeName = attendance.employeeName,
                            employeeEmail = attendance.employeeEmail,
                            status = attendance.status,
                            checkIn = attendance.firstCheckIn?.let {
                                formatTime(it)
                            } ?: "N/A",
                            checkOut = attendance.lastCheckOut?.let {
                                formatTime(it)
                            } ?: "N/A",
                            totalHours = attendance.totalHours
                        )
                    }
                }
            }
        }
    }
}

// Helper function to format time
private fun formatTime(timestamp: String): String {
    return try {
        val inputFormat = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.getDefault())
        inputFormat.timeZone = TimeZone.getTimeZone("UTC")
        val date = inputFormat.parse(timestamp)
        val outputFormat = SimpleDateFormat("hh:mm a", Locale.getDefault())
        date?.let { outputFormat.format(it) } ?: "N/A"
    } catch (e: Exception) {
        "N/A"
    }
}

@Composable
fun AttendanceSummaryCard(
    title: String,
    count: Int,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    color: androidx.compose.ui.graphics.Color,
    modifier: Modifier = Modifier
) {
    Card(
        modifier = modifier,
        colors = CardDefaults.cardColors(containerColor = color.copy(alpha = 0.1f))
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
    employeeEmail: String,
    status: String,
    checkIn: String,
    checkOut: String,
    totalHours: String = "0h 0m"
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
                    style = MaterialTheme.typography.titleSmall
                )
                Text(
                    text = employeeEmail,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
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
                    if (status != "Absent") {
                        Text(
                            text = "Total: $totalHours",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.tertiary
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
