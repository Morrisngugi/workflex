package com.workpay.app.ui.hr.leaves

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

data class LeaveRequest(
    val id: Int,
    val employeeName: String,
    val leaveType: String,
    val startDate: String,
    val endDate: String,
    val days: Int,
    val reason: String,
    val status: String
)

@Composable
fun LeavesScreen(viewModel: HRViewModel) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    
    // Mock leave requests data
    val leaveRequests = remember {
        listOf(
            LeaveRequest(1, "John Doe", "Sick Leave", "Jan 15, 2026", "Jan 16, 2026", 2, "Fever and flu", "Pending"),
            LeaveRequest(2, "Jane Smith", "Vacation", "Jan 20, 2026", "Jan 25, 2026", 5, "Family trip", "Pending"),
            LeaveRequest(3, "Mike Johnson", "Personal", "Jan 12, 2026", "Jan 12, 2026", 1, "Personal matter", "Approved")
        )
    }
    
    var selectedTab by remember { mutableStateOf("Pending") }
    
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
                count = 2,
                color = MaterialTheme.colorScheme.tertiary,
                modifier = Modifier.weight(1f)
            )
            LeaveSummaryCard(
                title = "Approved",
                count = 1,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.weight(1f)
            )
            LeaveSummaryCard(
                title = "Rejected",
                count = 0,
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
                    LeaveRequestCard(leave)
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
fun LeaveRequestCard(leave: LeaveRequest) {
    Card(modifier = Modifier.fillMaxWidth()) {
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
                        text = leave.employeeName,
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
            
            Spacer(modifier = Modifier.height(8.dp))
            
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
                    Text(text = leave.startDate, style = MaterialTheme.typography.bodyMedium)
                }
                Column {
                    Text(
                        text = "To",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Text(text = leave.endDate, style = MaterialTheme.typography.bodyMedium)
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
            
            Spacer(modifier = Modifier.height(8.dp))
            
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
                        onClick = { /* Reject */ },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.Close, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Reject")
                    }
                    Button(
                        onClick = { /* Approve */ },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.Check, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Approve")
                    }
                }
            }
        }
    }
}
