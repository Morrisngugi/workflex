package com.workflex.app.ui.ceo.analytics

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.TrendingUp
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.workflex.app.ui.ceo.CEOViewModel
import com.workflex.app.data.model.WorkforceAnalytics
import java.text.NumberFormat
import java.util.*

@Composable
fun CEOAnalyticsScreen(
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
                "Analytics & Metrics",
                fontSize = 24.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(bottom = 8.dp)
            )
        }
        
        // Workforce Metrics
        item {
            uiState.workforceAnalytics?.let { analytics ->
                AnalyticsCard(
                    title = "Workforce Metrics",
                    icon = Icons.Filled.TrendingUp,
                    content = {
                        WorkforceMetricsContent(analytics)
                    }
                )
            }
        }
        
        // Payroll Metrics
        item {
            uiState.payrollOverview?.let { payroll ->
                AnalyticsCard(
                    title = "Payroll Metrics",
                    icon = Icons.Filled.BarChart,
                    content = {
                        PayrollMetricsContent(payroll)
                    }
                )
            }
        }
        
        item {
            Spacer(modifier = Modifier.height(32.dp))
        }
    }
}

@Composable
fun WorkforceMetricsContent(analytics: WorkforceAnalytics) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(8.dp)
    ) {
        MetricRowItem("Total Employees", analytics.totalHeadcount.toString())
        Divider(modifier = Modifier.padding(vertical = 8.dp))
        MetricRowItem("Active", analytics.activeEmployees.toString())
        MetricRowItem("Inactive", analytics.inactiveEmployees.toString())
        Divider(modifier = Modifier.padding(vertical = 8.dp))
        MetricRowItem("Turnover Rate", "${analytics.turnoverRate}%")
        
        if (analytics.departmentBreakdown.isNotEmpty()) {
            Divider(modifier = Modifier.padding(vertical = 12.dp))
            Text("By Department:", fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
            analytics.departmentBreakdown.forEach { (dept, count) ->
                Text("  • $dept: $count", fontSize = 11.sp, modifier = Modifier.padding(top = 4.dp))
            }
        }
    }
}

@Composable
fun PayrollMetricsContent(payroll: com.workflex.app.data.model.PayrollOverview) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(8.dp)
    ) {
        MetricRowItem("Current Month", formatCurrency(payroll.currentMonthCost))
        MetricRowItem("Previous Month", formatCurrency(payroll.lastMonthCost))
        MetricRowItem("Variance", "${payroll.monthOverMonthVariance}%")
        Divider(modifier = Modifier.padding(vertical = 8.dp))
        MetricRowItem("Budgeted", formatCurrency(payroll.budgetedAmount))
        MetricRowItem("Budget ±", "${payroll.budgetVariance}%")
    }
}

@Composable
fun AnalyticsCard(
    title: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    content: @Composable () -> Unit
) {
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
                Icon(icon, contentDescription = null, modifier = Modifier.size(24.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text(title, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            }
            content()
        }
    }
}

@Composable
fun MetricRowItem(label: String, value: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(label, fontSize = 12.sp)
        Text(value, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
    }
}

fun formatCurrency(amount: Number): String {
    val format = NumberFormat.getCurrencyInstance(Locale("en", "KE"))
    return format.format(amount)
}
