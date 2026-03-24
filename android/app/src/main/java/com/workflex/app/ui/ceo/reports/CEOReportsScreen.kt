package com.workflex.app.ui.ceo.reports

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AssignmentTurnedIn
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.workflex.app.ui.ceo.CEOViewModel
import java.text.NumberFormat
import java.util.*

@Composable
fun CEOReportsScreen(
    viewModel: CEOViewModel
) {
    val uiState by viewModel.uiState.collectAsState()
    
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Text(
                "Approvals & Reports",
                fontSize = 24.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(bottom = 8.dp)
            )
        }
        
        // Approval Queue
        item {
            uiState.approvalQueue?.let { queue ->
                ApprovalQueueCard(queue)
            }
        }
        
        item {
            Spacer(modifier = Modifier.height(32.dp))
        }
    }
}

@Composable
fun ApprovalQueueCard(queue: com.workflex.app.data.model.ApprovalQueue) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        elevation = CardDefaults.cardElevation(defaultElevation = 4.dp)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Filled.CheckCircle, contentDescription = null, modifier = Modifier.size(24.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text("Pending Approvals", fontSize = 16.sp, fontWeight = FontWeight.Bold)
            }
            
            Text(
                "Total Pending: ${queue.pendingCount}",
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(bottom = 12.dp)
            )
            
            if (queue.payrollApprovals.isNotEmpty()) {
                Divider(modifier = Modifier.padding(vertical = 8.dp))
                Text(
                    "Payroll Approvals (${queue.payrollApprovals.size})",
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 12.sp
                )
                queue.payrollApprovals.forEach { payroll ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            payroll.title,
                            fontSize = 11.sp,
                            modifier = Modifier.weight(1f)
                        )
                        Text(
                            formatCurrency(payroll.amount ?: 0.0),
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
            
            if (queue.leaveApprovals.isNotEmpty()) {
                Divider(modifier = Modifier.padding(vertical = 8.dp))
                Text(
                    "Leave Approvals (${queue.leaveApprovals.size})",
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 12.sp
                )
                queue.leaveApprovals.forEach { leave ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            leave.employee ?: "Unknown",
                            fontSize = 11.sp,
                            modifier = Modifier.weight(1f)
                        )
                        Text(
                            leave.title,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
            
            if (queue.pendingCount == 0) {
                Divider(modifier = Modifier.padding(vertical = 8.dp))
                Text(
                    "No pending approvals",
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.padding(top = 8.dp)
                )
            }
        }
    }
}

fun formatCurrency(amount: Number): String {
    val format = NumberFormat.getCurrencyInstance(Locale("en", "KE"))
    return format.format(amount)
}
