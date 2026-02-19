package com.workflex.app.ui.hr.leaves

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.border
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.workflex.app.data.model.LeaveRequest
import com.workflex.app.ui.hr.HRViewModel
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

@Composable
fun LeavesScreen(
    viewModel: HRViewModel,
    selectedLeaveRequestId: Int? = null,
    onLeaveRequestSelected: () -> Unit = {}
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    
    // Use real leave requests from the ViewModel
    val leaveRequests = uiState.leaveRequests
    
    var selectedTab by remember { mutableStateOf("Pending") }
    var expandedLeaveId by remember { mutableStateOf(selectedLeaveRequestId) }
    
    // Load leave requests when screen opens
    LaunchedEffect(Unit) {
        viewModel.loadLeaveRequests()
    }
    
    // Update expanded leave when selectedLeaveRequestId changes
    LaunchedEffect(selectedLeaveRequestId) {
        if (selectedLeaveRequestId != null) {
            expandedLeaveId = selectedLeaveRequestId
            // Switch to the tab containing this leave request
            val leave = leaveRequests.find { it.id == selectedLeaveRequestId }
            if (leave != null) {
                selectedTab = leave.status
                onLeaveRequestSelected()
            } else {
                // If not found yet, reload and try again
                viewModel.loadLeaveRequests()
            }
        }
    }
    
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
    ) {
        // Summary cards
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            LeaveSummaryCard(
                title = "Pending",
                count = leaveRequests.count { it.status == "Pending" },
                color = MaterialTheme.colorScheme.tertiary,
                modifier = Modifier.weight(1f)
            )
            LeaveSummaryCard(
                title = "Approved",
                count = leaveRequests.count { it.status == "Approved" },
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.weight(1f)
            )
            LeaveSummaryCard(
                title = "Rejected",
                count = leaveRequests.count { it.status == "Rejected" },
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.weight(1f)
            )
        }
        
        Spacer(modifier = Modifier.height(16.dp))
        
        // Tabs
        TabRow(selectedTabIndex = when (selectedTab) {
            "Pending" -> 0
            "Approved" -> 1
            else -> 2
        }) {
            Tab(
                selected = selectedTab == "Pending",
                onClick = { selectedTab = "Pending" },
                text = { Text("Pending") }
            )
            Tab(
                selected = selectedTab == "Approved",
                onClick = { selectedTab = "Approved" },
                text = { Text("Approved") }
            )
            Tab(
                selected = selectedTab == "Rejected",
                onClick = { selectedTab = "Rejected" },
                text = { Text("Rejected") }
            )
        }
        
        Spacer(modifier = Modifier.height(16.dp))
        
        // Leave requests list
        val filteredRequests = leaveRequests.filter { it.status == selectedTab }
        
        if (filteredRequests.isEmpty()) {
            Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                Text("No $selectedTab leave requests")
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(filteredRequests) { leave ->
                    LeaveRequestCard(
                        leave = leave,
                        isSelected = expandedLeaveId == leave.id,
                        onApprove = { leaveId ->
                            viewModel.approveLeaveRequest(leaveId)
                        },
                        onReject = { leaveId ->
                            // Rejection reason will be passed from the dialog
                            // This is handled in the RejectLeaveDialog
                        },
                        onRejectWithReason = { leaveId, reason ->
                            viewModel.rejectLeaveRequest(leaveId, reason)
                        }
                    )
                }
            }
        }
    }
}

@Composable
fun LeaveSummaryCard(
    title: String,
    count: Int,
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
                .padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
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
fun LeaveRequestCard(
    leave: LeaveRequest,
    isSelected: Boolean = false,
    onApprove: (Int) -> Unit = {},
    onReject: (Int) -> Unit = {},
    onRejectWithReason: (Int, String) -> Unit = { _, _ -> }
) {
    var showRejectDialog by remember { mutableStateOf(false) }
    
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .then(
                if (isSelected) Modifier.border(
                    2.dp,
                    MaterialTheme.colorScheme.primary,
                    shape = MaterialTheme.shapes.medium
                ) else Modifier
            ),
        colors = if (isSelected) CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.3f)
        ) else CardDefaults.cardColors()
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
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = leave.employeeName ?: "Employee",
                        style = MaterialTheme.typography.titleMedium
                    )
                    Text(
                        text = leave.leaveType,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
                Surface(
                    color = when (leave.status) {
                        "Pending" -> MaterialTheme.colorScheme.tertiaryContainer
                        "Approved" -> MaterialTheme.colorScheme.primaryContainer
                        else -> MaterialTheme.colorScheme.errorContainer
                    },
                    shape = MaterialTheme.shapes.small
                ) {
                    Text(
                        text = leave.status,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        style = MaterialTheme.typography.labelMedium
                    )
                }
            }
            
            Spacer(modifier = Modifier.height(2.dp))
            
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Column {
                    Text(
                        text = "From",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Text(text = formatDateWithOrdinal(leave.startDate), style = MaterialTheme.typography.bodyMedium)
                }
                Column {
                    Text(
                        text = "To",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Text(text = formatDateWithOrdinal(leave.endDate), style = MaterialTheme.typography.bodyMedium)
                }
                Column {
                    Text(
                        text = "Days",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Text(text = "${leave.days}", style = MaterialTheme.typography.bodyMedium)
                }
            }
            
            Spacer(modifier = Modifier.height(1.dp))
            
            Text(
                text = "Reason: ${leave.reason}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            
            if (leave.status == "Pending") {
                Spacer(modifier = Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = { showRejectDialog = true },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = MaterialTheme.colorScheme.error
                        )
                    ) {
                        Icon(Icons.Default.Close, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Reject")
                    }
                    Button(
                        onClick = { onApprove(leave.id) },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = androidx.compose.ui.graphics.Color(0xFF4CAF50) // Success green
                        )
                    ) {
                        Icon(Icons.Default.Check, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Approve")
                    }
                }
            }
        }
    }
    
    if (showRejectDialog) {
        RejectLeaveDialog(
            leaveName = leave.employeeName ?: "Employee",
            onDismiss = { showRejectDialog = false },
            onConfirm = { reason ->
                onRejectWithReason(leave.id, reason)
                showRejectDialog = false
            }
        )
    }

}

@Composable
fun RejectLeaveDialog(
    leaveName: String,
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit
) {
    var rejectionReason by remember { mutableStateOf("") }
    
    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = "Reject Leave Request",
                style = MaterialTheme.typography.titleLarge
            )
        },
        text = {
            Column {
                Text(
                    text = "Provide a reason for rejecting $leaveName's leave request:",
                    style = MaterialTheme.typography.bodyMedium
                )
                Spacer(modifier = Modifier.height(16.dp))
                OutlinedTextField(
                    value = rejectionReason,
                    onValueChange = { rejectionReason = it },
                    label = { Text("Rejection Reason") },
                    placeholder = { Text("Enter reason...") },
                    modifier = Modifier.fillMaxWidth(),
                    minLines = 3,
                    maxLines = 5
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { 
                    if (rejectionReason.isNotBlank()) {
                        onConfirm(rejectionReason)
                    }
                },
                enabled = rejectionReason.isNotBlank(),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.error
                )
            ) {
                Text("Confirm Rejection")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel")
            }
        }
    )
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
