package com.workflex.app.ui.employee.leaves

import androidx.compose.animation.*
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.workflex.app.data.model.LeaveRequest
import com.workflex.app.ui.employee.EmployeeViewModel
import java.time.LocalDate
import java.time.format.DateTimeFormatter

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LeaveApprovalsScreen(viewModel: EmployeeViewModel) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val pendingLeaves = uiState.pendingApprovalsLeaves
    var expandedLeaveId by remember { mutableStateOf<Int?>(null) }
    var showRejectDialog by remember { mutableStateOf(false) }
    var showApprovalDialog by remember { mutableStateOf(false) }
    var rejectLeaveId by remember { mutableStateOf<Int?>(null) }
    var approveLeaveId by remember { mutableStateOf<Int?>(null) }
    var rejectionReason by remember { mutableStateOf("") }
    var approvedDays by remember { mutableStateOf("") }
    var approvalReason by remember { mutableStateOf("") }
    var selectedLeave by remember { mutableStateOf<LeaveRequest?>(null) }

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
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            text = "Leave Approvals",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "${pendingLeaves.size} pending requests",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                        )
                    }
                    
                    if (pendingLeaves.isNotEmpty()) {
                        Badge {
                            Text("${pendingLeaves.size}")
                        }
                    }
                }
            }

            if (pendingLeaves.isEmpty()) {
                item {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(32.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Icon(
                                Icons.Default.CheckCircle,
                                contentDescription = null,
                                modifier = Modifier.size(48.dp),
                                tint = MaterialTheme.colorScheme.primary
                            )
                            Spacer(modifier = Modifier.height(16.dp))
                            Text(
                                text = "All leave requests approved!",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                            )
                        }
                    }
                }
            } else {
                items(pendingLeaves) { leave ->
                    LeaveApprovalCard(
                        leave = leave,
                        isExpanded = expandedLeaveId == leave.id,
                        onExpandChange = { 
                            expandedLeaveId = if (expandedLeaveId == leave.id) null else leave.id 
                        },
                        onApprove = { 
                            selectedLeave = leave
                            approvedDays = leave.days.toString()
                            approveLeaveId = leave.id
                            approvalReason = ""
                            showApprovalDialog = true
                        },
                        onReject = { 
                            rejectLeaveId = leave.id
                            showRejectDialog = true
                        }
                    )
                }
            }
        }

        // Rejection Dialog
        if (showRejectDialog && rejectLeaveId != null) {
            AlertDialog(
                onDismissRequest = { showRejectDialog = false },
                title = { Text("Reject Leave Request") },
                text = {
                    TextField(
                        value = rejectionReason,
                        onValueChange = { rejectionReason = it },
                        placeholder = { Text("Enter reason for rejection") },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 80.dp),
                        maxLines = 3
                    )
                },
                confirmButton = {
                    Button(
                        onClick = {
                            viewModel.rejectLeave(rejectLeaveId!!, rejectionReason)
                            showRejectDialog = false
                            rejectionReason = ""
                            rejectLeaveId = null
                        }
                    ) {
                        Text("Reject")
                    }
                },
                dismissButton = {
                    TextButton(onClick = { 
                        showRejectDialog = false
                        rejectionReason = ""
                        rejectLeaveId = null
                    }) {
                        Text("Cancel")
                    }
                }
            )
        }

        // Approval Dialog - Allow reducing leave days
        if (showApprovalDialog && approveLeaveId != null && selectedLeave != null) {
            AlertDialog(
                onDismissRequest = { 
                    showApprovalDialog = false
                    approveLeaveId = null
                    selectedLeave = null
                    approvedDays = ""
                    approvalReason = ""
                },
                title = { Text("Approve Leave Request") },
                text = {
                    Column(modifier = Modifier.fillMaxWidth()) {
                        Text(
                            text = "Requested Days: ${selectedLeave!!.days}",
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.padding(bottom = 16.dp)
                        )
                        
                        OutlinedTextField(
                            value = approvedDays,
                            onValueChange = { 
                                if (it.isEmpty() || it.toIntOrNull() != null) {
                                    approvedDays = it
                                }
                            },
                            label = { Text("Approved Days") },
                            modifier = Modifier.fillMaxWidth(),
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            placeholder = { Text("Leave blank to approve all") }
                        )
                        
                        Spacer(modifier = Modifier.height(12.dp))
                        Text(
                            text = "Leave blank or enter same as requested to approve all days",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                        )

                        val approvedDaysInt = approvedDays.toIntOrNull() ?: selectedLeave!!.days
                        if (approvedDaysInt < selectedLeave!!.days) {
                            Spacer(modifier = Modifier.height(12.dp))
                            OutlinedTextField(
                                value = approvalReason,
                                onValueChange = { approvalReason = it },
                                label = { Text("Reason for Reducing Days") },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 80.dp),
                                placeholder = { Text("E.g., Employee requested partial approval") },
                                maxLines = 3
                            )
                        }
                    }
                },
                confirmButton = {
                    Button(
                        onClick = {
                            val approvedDaysInt = approvedDays.toIntOrNull() ?: selectedLeave!!.days
                            if (approvedDaysInt > 0 && approvedDaysInt <= selectedLeave!!.days) {
                                viewModel.approveLeaveWithDays(
                                    approveLeaveId!!,
                                    approvedDaysInt,
                                    if (approvalReason.isNotEmpty()) approvalReason else null
                                )
                                showApprovalDialog = false
                                approveLeaveId = null
                                selectedLeave = null
                                approvedDays = ""
                                approvalReason = ""
                            }
                        }
                    ) {
                        Text("Approve")
                    }
                },
                dismissButton = {
                    TextButton(onClick = { 
                        showApprovalDialog = false
                        approveLeaveId = null
                        selectedLeave = null
                        approvedDays = ""
                        approvalReason = ""
                    }) {
                        Text("Cancel")
                    }
                }
            )
        }

        // Success/Error Messages
        if (uiState.successMessage != null) {
            Snackbar(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(16.dp)
            ) {
                Text(uiState.successMessage!!)
            }
        }
        if (uiState.error != null) {
            Snackbar(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(16.dp),
                containerColor = MaterialTheme.colorScheme.error
            ) {
                Text(uiState.error!!)
            }
        }
    }
}

@Composable
fun LeaveApprovalCard(
    leave: LeaveRequest,
    isExpanded: Boolean,
    onExpandChange: (Boolean) -> Unit,
    onApprove: () -> Unit,
    onReject: () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .animateContentSize(),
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
            // Header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onExpandChange(!isExpanded) },
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            Icons.Default.PersonOutline,
                            contentDescription = null,
                            modifier = Modifier.size(20.dp)
                        )
                        Text(
                            text = leave.employeeName ?: "Unknown",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "${leave.leaveType} Leave",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
                    )
                }
                Icon(
                    if (isExpanded) Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                    contentDescription = null,
                    modifier = Modifier.size(24.dp)
                )
            }

            if (isExpanded) {
                Spacer(modifier = Modifier.height(12.dp))
                Divider(modifier = Modifier.fillMaxWidth())
                Spacer(modifier = Modifier.height(12.dp))

                // Details
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    InfoField("From", leave.startDate)
                    InfoField("To", leave.endDate)
                    InfoField("Days", "${leave.days}")
                }

                if (!leave.reason.isNullOrEmpty()) {
                    Spacer(modifier = Modifier.height(12.dp))
                    Text(
                        text = "Reason:",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        text = leave.reason,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(top = 4.dp)
                    )
                }

                // Action Buttons
                Spacer(modifier = Modifier.height(16.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Button(
                        onClick = onApprove,
                        modifier = Modifier
                            .weight(1f)
                            .height(40.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MaterialTheme.colorScheme.primary
                        )
                    ) {
                        Icon(
                            Icons.Default.CheckCircle,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Approve")
                    }

                    OutlinedButton(
                        onClick = onReject,
                        modifier = Modifier
                            .weight(1f)
                            .height(40.dp),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.error),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = MaterialTheme.colorScheme.error
                        )
                    ) {
                        Icon(
                            Icons.Default.Close,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Reject")
                    }
                }
            }
        }
    }
}

@Composable
fun InfoField(label: String, value: String) {
    Column(
        horizontalAlignment = Alignment.Start
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.Medium
        )
    }
}
