package com.workflex.app.ui.employee.leaves

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.workflex.app.ui.employee.EmployeeViewModel
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

@Composable
fun EmployeeLeavesScreen(viewModel: EmployeeViewModel) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var showDialog by remember { mutableStateOf(false) }
    var selectedStatusFilter by remember { mutableStateOf("Pending") }
    var selectedTypeFilter by remember { mutableStateOf("All") }

    // Auto-refresh leave data when screen is opened
    LaunchedEffect(Unit) {
        viewModel.loadLeaveRequests()
        viewModel.loadLeaveBalance()
        viewModel.loadNotifications()
    }

    // Filter leave requests based on selected filters
    val filteredLeaves = remember(uiState.leaveRequests, selectedStatusFilter, selectedTypeFilter) {
        uiState.leaveRequests.filter { leave ->
            val statusMatches = leave.status == selectedStatusFilter
            val typeMatches = selectedTypeFilter == "All" || leave.leaveType.contains(selectedTypeFilter, ignoreCase = true)
            statusMatches && typeMatches
        }
    }
    
    // Calculate statistics by type
    val leavesByType = remember(uiState.leaveRequests) {
        uiState.leaveRequests.groupBy { it.leaveType }.mapValues { entry ->
            entry.value.sumOf { it.days }
        }
    }
    
    LaunchedEffect(uiState.successMessage, uiState.error) {
        if (uiState.successMessage != null || uiState.error != null) {
            kotlinx.coroutines.delay(3000)
            viewModel.clearMessages()
        }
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
                LeaveBalanceCard(
                    annualAvailable = uiState.annualLeaveAvailable,
                    annualUsed = uiState.annualLeaveUsed,
                    annualPending = uiState.annualLeavePending,
                    annualTotal = uiState.annualLeaveTotal,
                    sickAvailable = uiState.sickLeaveAvailable,
                    sickUsed = uiState.sickLeaveUsed,
                    sickPending = uiState.sickLeavePending,
                    sickTotal = uiState.sickLeaveTotal,
                    leavesByType = leavesByType
                )
            }
            
            item {
                FilterSection(
                    selectedStatus = selectedStatusFilter,
                    selectedType = selectedTypeFilter,
                    onStatusChange = { selectedStatusFilter = it },
                    onTypeChange = { selectedTypeFilter = it }
                )
            }
            
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            text = "Leave Requests",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "${filteredLeaves.size} of ${uiState.leaveRequests.size} requests",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                        )
                    }
                    
                    TextButton(onClick = { showDialog = true }) {
                        Icon(Icons.Default.Add, contentDescription = null)
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Apply")
                    }
                }
            }
            
            if (filteredLeaves.isEmpty()) {
                item {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(32.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Icon(
                                Icons.Default.Search,
                                contentDescription = null,
                                modifier = Modifier.size(48.dp),
                                tint = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.3f)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = if (uiState.leaveRequests.isEmpty()) 
                                    "No leave requests yet" 
                                else 
                                    "No requests match your filters",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                            )
                        }
                    }
                }
            } else {
                items(filteredLeaves) { leave ->
                    LeaveRequestItem(leave)
                }
            }
        }
        
        if (showDialog) {
            ApplyLeaveDialog(
                viewModel = viewModel,
                onDismiss = { showDialog = false }
            )
        }
        
        // Show success/error snackbar
        if (uiState.successMessage != null) {
            Snackbar(
                modifier = Modifier.padding(16.dp)
            ) {
                Text(uiState.successMessage!!)
            }
        }
        if (uiState.error != null) {
            Snackbar(
                modifier = Modifier.padding(16.dp),
                containerColor = MaterialTheme.colorScheme.error
            ) {
                Text(uiState.error!!)
            }
        }
    }
}

@Composable
fun LeaveBalanceCard(
    annualAvailable: Int = 21,
    annualUsed: Int = 0,
    annualPending: Int = 0,
    annualTotal: Int = 21,
    sickAvailable: Int = 7,
    sickUsed: Int = 0,
    sickPending: Int = 0,
    sickTotal: Int = 7,
    leavesByType: Map<String, Int> = emptyMap()
) {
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
                .padding(20.dp)
        ) {
            Text(
                text = "Leave Balance",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onPrimaryContainer,
                fontWeight = FontWeight.Bold
            )
            
            Spacer(modifier = Modifier.height(16.dp))
            
            // Annual Leave Section
            Text(
                text = "Annual Leave (Total: $annualTotal days)",
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onPrimaryContainer,
                fontWeight = FontWeight.Medium
            )
            
            Spacer(modifier = Modifier.height(8.dp))
            
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceEvenly
            ) {
                LeaveBalanceItem("$annualAvailable", "Available", Color(0xFF4CAF50))
                LeaveBalanceItem("$annualPending", "Pending", Color(0xFFFF9800))
                LeaveBalanceItem("$annualUsed", "Used", Color(0xFF9C27B0))
            }
            
            Spacer(modifier = Modifier.height(16.dp))
            Divider(
                color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.2f)
            )
            Spacer(modifier = Modifier.height(16.dp))
            
            // Sick Leave Section
            Text(
                text = "Sick Leave (Total: $sickTotal days)",
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onPrimaryContainer,
                fontWeight = FontWeight.Medium
            )
            
            Spacer(modifier = Modifier.height(8.dp))
            
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceEvenly
            ) {
                LeaveBalanceItem("$sickAvailable", "Available", Color(0xFF4CAF50))
                LeaveBalanceItem("$sickPending", "Pending", Color(0xFFFF9800))
                LeaveBalanceItem("$sickUsed", "Used", Color(0xFF9C27B0))
            }
            
            if (leavesByType.isNotEmpty()) {
                Spacer(modifier = Modifier.height(16.dp))
                Divider(
                    color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.2f)
                )
                Spacer(modifier = Modifier.height(12.dp))
                
                Text(
                    text = "Breakdown by Type",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.8f),
                    fontWeight = FontWeight.Medium
                )
                Spacer(modifier = Modifier.height(8.dp))
                
                leavesByType.entries.take(3).forEach { (type, days) ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                getLeaveTypeIcon(type),
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                                tint = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.6f)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = type,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.7f)
                            )
                        }
                        Text(
                            text = "$days days",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onPrimaryContainer,
                            fontWeight = FontWeight.Medium
                        )
                    }
                    Spacer(modifier = Modifier.height(4.dp))
                }
            }
        }
    }
}

@Composable
fun LeaveBalanceItem(count: String, label: String, color: Color) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            text = count,
            style = MaterialTheme.typography.displaySmall,
            fontWeight = FontWeight.Bold,
            color = color
        )
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.7f)
        )
    }
}

@Composable
fun LeaveRequestItem(leave: com.workflex.app.data.model.LeaveRequest) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
        ),
        shape = RoundedCornerShape(12.dp),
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
                    text = leave.leaveType,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold
                )
            }
            
            Spacer(modifier = Modifier.height(12.dp))
            
            Spacer(modifier = Modifier.height(12.dp))
            
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(
                        text = "From: ${formatDateWithOrdinal(leave.startDate)}",
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                }
                Row(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Surface(
                        shape = MaterialTheme.shapes.extraSmall,
                        color = when (leave.status) {
                            "Pending" -> MaterialTheme.colorScheme.tertiaryContainer
                            "Approved" -> MaterialTheme.colorScheme.primaryContainer
                            else -> MaterialTheme.colorScheme.errorContainer
                        }
                    ) {
                        Text(
                            text = leave.status,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Medium
                        )
                    }
                    Text(
                        text = "Days",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontWeight = FontWeight.Medium
                    )
                }
            }
            
            Spacer(modifier = Modifier.height(8.dp))
            
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "To: ${formatDateWithOrdinal(leave.endDate)}",
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "${leave.approvedDays ?: leave.days}",
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    // Show indicator if approved days exist
                    if (leave.approvedDays != null) {
                        Surface(
                            shape = RoundedCornerShape(50),
                            color = if (leave.approvedDays!! < leave.days) Color(0xFFFFF3CD) else Color(0xFFD4EDDA),
                            modifier = Modifier.size(20.dp)
                        ) {
                            Text(
                                text = "✓",
                                modifier = Modifier
                                    .fillMaxSize()
                                    .wrapContentSize(Alignment.Center),
                                style = MaterialTheme.typography.labelSmall,
                                color = if (leave.approvedDays!! < leave.days) Color(0xFFF57F17) else Color(0xFF155724),
                                textAlign = TextAlign.Center
                            )
                        }
                    }
                }
            }
            
            // Show approval details if approved days exist
            if (leave.approvedDays != null) {
                Spacer(modifier = Modifier.height(8.dp))
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(8.dp),
                    color = if (leave.approvedDays!! < leave.days) Color(0xFFFFF3CD) else Color(0xFFD4EDDA)
                ) {
                    Column(
                        modifier = Modifier.padding(8.dp)
                    ) {
                        Text(
                            text = "Requested: ${leave.days} days → Approved: ${leave.approvedDays} days",
                            style = MaterialTheme.typography.labelSmall,
                            color = if (leave.approvedDays!! < leave.days) Color(0xFFF57F17) else Color(0xFF155724)
                        )
                        if (!leave.approvalReason.isNullOrEmpty()) {
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "Reason: ${leave.approvalReason}",
                                style = MaterialTheme.typography.labelSmall,
                                color = if (leave.approvedDays!! < leave.days) Color(0xFFF57F17).copy(alpha = 0.7f) else Color(0xFF155724).copy(alpha = 0.7f)
                            )
                        }
                    }
                }
            }
            
            Text(
                text = "Reason: ${leave.reason}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurface
            )
            
            leave.createdAt?.let { createdAt ->
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = "Applied on ${formatDateTime(createdAt)}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ApplyLeaveDialog(
    viewModel: EmployeeViewModel,
    onDismiss: () -> Unit
) {
    var leaveType by remember { mutableStateOf("") }
    var startDate by remember { mutableStateOf("") }
    var endDate by remember { mutableStateOf("") }
    var reason by remember { mutableStateOf("") }
    var showStartDatePicker by remember { mutableStateOf(false) }
    var showEndDatePicker by remember { mutableStateOf(false) }
    var expandedLeaveType by remember { mutableStateOf(false) }
    
    val leaveTypes = listOf(
        "Sick Leave",
        "Vacation Leave",
        "Personal Leave",
        "Emergency Leave",
        "Maternity Leave",
        "Paternity Leave",
        "Bereavement Leave",
        "Study Leave"
    )
    
    val isValid = leaveType.isNotBlank() && startDate.isNotBlank() && 
                  endDate.isNotBlank() && reason.isNotBlank()
    
    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = "Apply for Leave",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold
            )
        },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                ExposedDropdownMenuBox(
                    expanded = expandedLeaveType,
                    onExpandedChange = { expandedLeaveType = it }
                ) {
                    OutlinedTextField(
                        value = leaveType,
                        onValueChange = {},
                        readOnly = true,
                        label = { Text("Leave Type") },
                        placeholder = { Text("Select leave type") },
                        trailingIcon = {
                            ExposedDropdownMenuDefaults.TrailingIcon(expanded = expandedLeaveType)
                        },
                        colors = ExposedDropdownMenuDefaults.outlinedTextFieldColors(),
                        modifier = Modifier
                            .fillMaxWidth()
                            .menuAnchor()
                    )
                    
                    ExposedDropdownMenu(
                        expanded = expandedLeaveType,
                        onDismissRequest = { expandedLeaveType = false }
                    ) {
                        leaveTypes.forEach { type ->
                            DropdownMenuItem(
                                text = { Text(type) },
                                onClick = {
                                    leaveType = type
                                    expandedLeaveType = false
                                },
                                contentPadding = ExposedDropdownMenuDefaults.ItemContentPadding
                            )
                        }
                    }
                }
                
                OutlinedTextField(
                    value = startDate,
                    onValueChange = { },
                    label = { Text("Start Date") },
                    placeholder = { Text("YYYY-MM-DD") },
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { showStartDatePicker = true },
                    enabled = false,
                    readOnly = true,
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        disabledTextColor = MaterialTheme.colorScheme.onSurface,
                        disabledBorderColor = MaterialTheme.colorScheme.outline,
                        disabledLabelColor = MaterialTheme.colorScheme.onSurfaceVariant,
                        disabledTrailingIconColor = MaterialTheme.colorScheme.onSurfaceVariant
                    ),
                    trailingIcon = {
                        IconButton(onClick = { showStartDatePicker = true }) {
                            Icon(Icons.Default.DateRange, contentDescription = "Select start date")
                        }
                    }
                )
                
                OutlinedTextField(
                    value = endDate,
                    onValueChange = { },
                    label = { Text("End Date") },
                    placeholder = { Text("YYYY-MM-DD") },
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { showEndDatePicker = true },
                    enabled = false,
                    readOnly = true,
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        disabledTextColor = MaterialTheme.colorScheme.onSurface,
                        disabledBorderColor = MaterialTheme.colorScheme.outline,
                        disabledLabelColor = MaterialTheme.colorScheme.onSurfaceVariant,
                        disabledTrailingIconColor = MaterialTheme.colorScheme.onSurfaceVariant
                    ),
                    trailingIcon = {
                        IconButton(onClick = { showEndDatePicker = true }) {
                            Icon(Icons.Default.DateRange, contentDescription = "Select end date")
                        }
                    }
                )
                
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    label = { Text("Reason") },
                    placeholder = { Text("Describe your reason for leave") },
                    modifier = Modifier.fillMaxWidth(),
                    minLines = 3,
                    maxLines = 5
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    viewModel.applyLeave(leaveType, startDate, endDate, reason)
                    onDismiss()
                },
                enabled = isValid
            ) {
                Text("Submit")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel")
            }
        }
    )
    
    if (showStartDatePicker) {
        DatePickerModal(
            onDateSelected = { selectedDate ->
                startDate = selectedDate
                showStartDatePicker = false
            },
            onDismiss = { showStartDatePicker = false }
        )
    }
    
    if (showEndDatePicker) {
        DatePickerModal(
            onDateSelected = { selectedDate ->
                endDate = selectedDate
                showEndDatePicker = false
            },
            onDismiss = { showEndDatePicker = false },
            initialDate = startDate
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FilterSection(
    selectedStatus: String,
    selectedType: String,
    onStatusChange: (String) -> Unit,
    onTypeChange: (String) -> Unit
) {
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = "Status",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
            fontWeight = FontWeight.Medium
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            listOf("Pending", "Approved", "Rejected").forEach { status ->
                FilterChip(
                    selected = selectedStatus == status,
                    onClick = { onStatusChange(status) },
                    label = {
                        Text(
                            text = status,
                            style = MaterialTheme.typography.labelSmall
                        )
                    },
                    modifier = Modifier.weight(1f)
                )
            }
        }
        
        Spacer(modifier = Modifier.height(8.dp))
        
        Text(
            text = "Type",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
            fontWeight = FontWeight.Medium
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            listOf("All", "Annual", "Sick").forEach { type ->
                FilterChip(
                    selected = selectedType == type,
                    onClick = { onTypeChange(type) },
                    label = {
                        Text(
                            text = type,
                            style = MaterialTheme.typography.labelSmall
                        )
                    },
                    modifier = Modifier.weight(1f)
                )
            }
        }
    }
}

fun getLeaveTypeIcon(leaveType: String): ImageVector {
    return when {
        leaveType.contains("Sick", ignoreCase = true) -> Icons.Default.MedicalServices
        leaveType.contains("Annual", ignoreCase = true) -> Icons.Default.BeachAccess
        leaveType.contains("Emergency", ignoreCase = true) -> Icons.Default.Warning
        leaveType.contains("Maternity", ignoreCase = true) || 
        leaveType.contains("Paternity", ignoreCase = true) -> Icons.Default.ChildCare
        else -> Icons.Default.Event
    }
}

fun formatDateTime(dateTimeStr: String): String {
    return try {
        // Parse ISO datetime with UTC timezone and convert to EAT
        val instant = java.time.Instant.parse(dateTimeStr)
        val eatZone = java.time.ZoneId.of("Africa/Nairobi")
        val eatDateTime = java.time.ZonedDateTime.ofInstant(instant, eatZone)
        eatDateTime.format(DateTimeFormatter.ofPattern("MMM dd, yyyy 'at' hh:mm a"))
    } catch (e: Exception) {
        dateTimeStr
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DatePickerModal(
    onDateSelected: (String) -> Unit,
    onDismiss: () -> Unit,
    initialDate: String? = null
) {
    val datePickerState = rememberDatePickerState(
        initialSelectedDateMillis = initialDate?.let { dateStr ->
            try {
                val date = LocalDate.parse(dateStr, DateTimeFormatter.ISO_DATE)
                date.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
            } catch (e: Exception) {
                System.currentTimeMillis()
            }
        } ?: System.currentTimeMillis()
    )

    DatePickerDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton(
                onClick = {
                    datePickerState.selectedDateMillis?.let { millis ->
                        val date = Instant.ofEpochMilli(millis)
                            .atZone(ZoneId.systemDefault())
                            .toLocalDate()
                        onDateSelected(date.format(DateTimeFormatter.ISO_DATE))
                    }
                }
            ) {
                Text("OK")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel")
            }
        }
    ) {
        DatePicker(
            state = datePickerState,
            showModeToggle = true
        )
    }
}

fun formatDateOnly(dateStr: String): String {
    return try {
        // Try parsing as ISO datetime first (from backend)
        val date = try {
            LocalDateTime.parse(dateStr, DateTimeFormatter.ISO_DATE_TIME).toLocalDate()
        } catch (e: Exception) {
            LocalDate.parse(dateStr, DateTimeFormatter.ISO_DATE)
        }
        date.format(DateTimeFormatter.ofPattern("EEE, MMM dd, yyyy"))
    } catch (e: Exception) {
        dateStr
    }
}

fun formatDateWithOrdinal(dateStr: String): String {
    return try {
        // Try parsing as ISO datetime first (from backend with time), then fall back to date only
        val date = try {
            LocalDateTime.parse(dateStr, DateTimeFormatter.ISO_DATE_TIME).toLocalDate()
        } catch (e: Exception) {
            LocalDate.parse(dateStr, DateTimeFormatter.ISO_DATE)
        }
        val dayOfWeek = date.format(DateTimeFormatter.ofPattern("EEEE"))
        val day = date.dayOfMonth
        val ordinalSuffix = when {
            day in 11..13 -> "th"
            day % 10 == 1 -> "st"
            day % 10 == 2 -> "nd"
            day % 10 == 3 -> "rd"
            else -> "th"
        }
        val month = date.format(DateTimeFormatter.ofPattern("MMM"))
        val year = date.year
        "$dayOfWeek ${day}${ordinalSuffix} $month $year"
    } catch (e: Exception) {
        dateStr
    }
}
