package com.workflex.app.ui.ceo

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.filled.MonetizationOn
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import java.text.NumberFormat
import java.util.*

@Composable
fun CEODashboardScreen(
    viewModel: CEOViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsState()
    
    LaunchedEffect(Unit) {
        viewModel.loadDashboardData()
    }
    
    if (uiState.isLoading) {
        Box(
            modifier = Modifier.fillMaxSize(),
            contentAlignment = Alignment.Center
        ) {
            CircularProgressIndicator()
        }
    } else {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            item {
                Text(
                    "Welcome, ${uiState.userName}",
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold
                )
            }
            
            // Workforce Analytics Card
            item {
                uiState.workforceAnalytics?.let { analytics ->
                    DashboardMetricCard(
                        title = "Workforce Overview",
                        icon = Icons.Filled.People,
                        content = {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(8.dp)
                            ) {
                                DashboardMetricRow("Total Employees", analytics.totalHeadcount.toString())
                                DashboardMetricRow("Active", analytics.activeEmployees.toString())
                                DashboardMetricRow("Inactive", analytics.inactiveEmployees.toString())
                                Divider(modifier = Modifier.padding(vertical = 8.dp))
                                DashboardMetricRow("Turnover Rate", "${analytics.turnoverRate}%")
                            }
                        }
                    )
                }
            }
            
            // Payroll Overview Card
            item {
                uiState.payrollOverview?.let { payroll ->
                    DashboardMetricCard(
                        title = "Payroll Status",
                        icon = Icons.Filled.MonetizationOn,
                        content = {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(8.dp)
                            ) {
                                DashboardMetricRow("Current Month", formatCurrency(payroll.currentMonthCost))
                                DashboardMetricRow("Previous Month", formatCurrency(payroll.lastMonthCost))
                                DashboardMetricRow("Variance", "${payroll.monthOverMonthVariance}%")
                                Divider(modifier = Modifier.padding(vertical = 8.dp))
                                DashboardMetricRow("Budget", formatCurrency(payroll.budgetedAmount))
                                
                                Text(
                                    "Compliance:",
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 12.sp,
                                    modifier = Modifier.padding(top = 8.dp)
                                )
                                Text("  KRA: ${if (payroll.statutory.kraCompliant) "✓" else "✗"}", fontSize = 11.sp)
                                Text("  SHIFR: ${if (payroll.statutory.shifrCompliant) "✓" else "✗"}", fontSize = 11.sp)
                                Text("  NSSF: ${if (payroll.statutory.nssfCompliant) "✓" else "✗"}", fontSize = 11.sp)
                            }
                        }
                    )
                }
            }
            
            item {
                Spacer(modifier = Modifier.height(32.dp))
            }
        }
    }
    
    uiState.error?.let { error ->
        Box(
            modifier = Modifier.fillMaxSize(),
            contentAlignment = Alignment.Center
        ) {
            Text(
                error,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.padding(16.dp)
            )
        }
    }
}

@Composable
fun DashboardMetricCard(
    title: String,
    icon: ImageVector,
    content: @Composable () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(
                elevation = 4.dp,
                shape = RoundedCornerShape(12.dp)
            ),
        shape = RoundedCornerShape(12.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
        )
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    icon,
                    contentDescription = null,
                    modifier = Modifier.size(24.dp),
                    tint = MaterialTheme.colorScheme.primary
                )
                Spacer(modifier = Modifier.width(12.dp))
                Text(
                    title,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
            content()
        }
    }
}

@Composable
fun DashboardMetricRow(label: String, value: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(
            value,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurface
        )
    }
}

fun formatCurrency(amount: Number): String {
    val format = NumberFormat.getCurrencyInstance(Locale("en", "KE"))
    return format.format(amount)
}
