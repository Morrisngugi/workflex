package com.workpay.app.ui.employee.payslips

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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import android.content.Context
import androidx.core.content.FileProvider
import android.content.Intent
import android.widget.Toast
import com.workpay.app.data.model.Payslip
import com.workpay.app.data.repository.WorkPayRepository
import com.workpay.app.ui.employee.EmployeeViewModel
import java.text.SimpleDateFormat
import java.util.*
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import java.time.YearMonth

@Composable
fun PayslipsScreen(
    viewModel: EmployeeViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsState()
    val context = androidx.compose.ui.platform.LocalContext.current
    
    var selectedPayslip by remember { mutableStateOf<Payslip?>(null) }
    var selectedMonth by remember { mutableStateOf<YearMonth?>(null) }
    
    LaunchedEffect(Unit) {
        viewModel.loadPayslips()
    }
    
    // Organize payslips by month
    val payslipsByMonth = remember(uiState.payslips) {
        uiState.payslips
            .sortedByDescending { it.createdAt }
            .groupBy { payslip ->
                try {
                    val parts = payslip.payPeriodStart.split("-")
                    YearMonth.of(parts[0].toInt(), parts[1].toInt())
                } catch (e: Exception) {
                    YearMonth.now()
                }
            }
            .toSortedMap(compareBy<YearMonth> { it }.reversed())
    }
    
    // Filter by selected month
    val filteredPayslips = remember(payslipsByMonth, selectedMonth) {
        if (selectedMonth != null) {
            payslipsByMonth[selectedMonth]?.sortedByDescending { it.createdAt } ?: emptyList()
        } else {
            payslipsByMonth.values.flatten().sortedByDescending { it.createdAt }
        }
    }
    
    // If a payslip is selected, show detailed view
    if (selectedPayslip != null) {
        DetailedPayslipView(
            payslip = selectedPayslip!!,
            context = context,
            viewModel = viewModel,
            onBack = { selectedPayslip = null }
        )
    } else {
        // Show list view
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Month Filter
            item {
                PayslipMonthFilter(
                    months = payslipsByMonth.keys.toList(),
                    selectedMonth = selectedMonth,
                    onMonthSelected = { selectedMonth = it }
                )
            }
            
            if (uiState.isLoadingPayslips) {
                item {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(200.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator()
                    }
                }
            } else if (filteredPayslips.isEmpty()) {
                item {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(200.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Icon(
                                Icons.Default.FilePresent,
                                contentDescription = "No Payslips",
                                modifier = Modifier
                                    .size(64.dp)
                                    .padding(bottom = 16.dp),
                                tint = MaterialTheme.colorScheme.outline
                            )
                            Text(
                                text = "No payslips available",
                                style = MaterialTheme.typography.bodyLarge,
                                color = MaterialTheme.colorScheme.outline
                            )
                        }
                    }
                }
            } else {
                items(filteredPayslips) { payslip ->
                    PayslipListItem(
                        payslip = payslip,
                        onView = { selectedPayslip = payslip }
                    )
                }
            }
            
            if (uiState.error != null) {
                item {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.errorContainer
                        ),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Text(
                            text = uiState.error ?: "",
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.padding(12.dp)
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PayslipMonthFilter(
    months: List<YearMonth>,
    selectedMonth: YearMonth?,
    onMonthSelected: (YearMonth?) -> Unit
) {
    val monthNames = listOf(
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December"
    )
    
    var expanded by remember { mutableStateOf(false) }
    
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text(
            text = "Filter by Month",
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurface
        )
        
        Box(
            modifier = Modifier.fillMaxWidth()
        ) {
            OutlinedButton(
                onClick = { expanded = !expanded },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(8.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = if (selectedMonth != null) {
                            "${monthNames[selectedMonth.monthValue - 1]} ${selectedMonth.year}"
                        } else {
                            "All Months"
                        },
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Icon(
                        if (expanded) Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                        contentDescription = "Expand",
                        tint = MaterialTheme.colorScheme.primary
                    )
                }
            }
            
            DropdownMenu(
                expanded = expanded,
                onDismissRequest = { expanded = false },
                modifier = Modifier.fillMaxWidth(0.9f)
            ) {
                DropdownMenuItem(
                    text = { Text("All Months") },
                    onClick = {
                        onMonthSelected(null)
                        expanded = false
                    },
                    leadingIcon = if (selectedMonth == null) {
                        { Icon(Icons.Default.Check, "Selected") }
                    } else null
                )
                
                Divider()
                
                months.forEach { month ->
                    DropdownMenuItem(
                        text = { Text("${monthNames[month.monthValue - 1]} ${month.year}") },
                        onClick = {
                            onMonthSelected(month)
                            expanded = false
                        },
                        leadingIcon = if (selectedMonth == month) {
                            { Icon(Icons.Default.Check, "Selected") }
                        } else null
                    )
                }
            }
        }
    }
}

@Composable
fun PayslipListItem(
    payslip: Payslip,
    onView: () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = false) { },
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
        ),
        shape = RoundedCornerShape(12.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = getPayPeriodDisplay(payslip.payPeriodStart, payslip.payPeriodEnd),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.primary
                )
                Text(
                    text = getFormattedDate(payslip.createdAt),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.outline,
                    modifier = Modifier.padding(top = 4.dp)
                )
                
                Row(
                    modifier = Modifier.padding(top = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    // Status badge
                    Surface(
                        color = when {
                            payslip.status.lowercase() == "processed" -> Color(0xFF4CAF50)
                            payslip.status.lowercase() == "pending" -> Color(0xFFFFC107)
                            else -> MaterialTheme.colorScheme.surfaceVariant
                        },
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Text(
                            text = payslip.status,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 3.dp),
                            style = MaterialTheme.typography.labelSmall,
                            color = if (payslip.status.lowercase() == "processed") Color.White else Color.Black,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    
                    // Net salary
                    Text(
                        text = "KES ${String.format("%.2f", payslip.netSalary)}",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            }
            
            Button(
                onClick = onView,
                modifier = Modifier
                    .padding(start = 8.dp)
                    .height(40.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary
                ),
                shape = RoundedCornerShape(8.dp),
                contentPadding = PaddingValues(horizontal = 16.dp)
            ) {
                Icon(
                    Icons.Default.Visibility,
                    contentDescription = "View",
                    modifier = Modifier.size(18.dp),
                    tint = Color.White
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    "View",
                    color = Color.White,
                    style = MaterialTheme.typography.labelSmall
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DetailedPayslipView(
    payslip: Payslip,
    context: Context,
    viewModel: EmployeeViewModel,
    onBack: () -> Unit
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Payslip Details") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Default.ArrowBack, "Back")
                    }
                }
            )
        }
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .background(MaterialTheme.colorScheme.background),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            item {
                PayslipCard(payslip = payslip, context = context, viewModel = viewModel)
            }
        }
    }
}

@Composable
fun PayslipCard(
    payslip: Payslip,
    context: Context,
    viewModel: EmployeeViewModel
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { },
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
        ),
        shape = RoundedCornerShape(12.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // Header with month, year, and status
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(
                        text = getPayPeriodDisplay(payslip.payPeriodStart, payslip.payPeriodEnd),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = getFormattedDate(payslip.createdAt),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.outline
                    )
                }
                
                // Status badge
                Surface(
                    color = when {
                        payslip.status.lowercase() == "processed" -> Color(0xFF4CAF50)
                        payslip.status.lowercase() == "pending" -> Color(0xFFFFC107)
                        else -> MaterialTheme.colorScheme.surfaceVariant
                    },
                    shape = RoundedCornerShape(20.dp)
                ) {
                    Text(
                        text = payslip.status,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
                        style = MaterialTheme.typography.labelSmall,
                        color = if (payslip.status.lowercase() == "processed") Color.White else Color.Black,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
            
            Divider()
            
            // Salary Calculation Breakdown
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.15f)
                ),
                shape = RoundedCornerShape(8.dp)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    // Gross Salary
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Gross Salary",
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            text = "KES ${String.format("%.2f", payslip.grossSalary)}",
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                    
                    // Deductions header
                    if (payslip.deductions.isNotEmpty()) {
                        Divider(modifier = Modifier.padding(vertical = 4.dp))
                        
                        Text(
                            text = "Deductions",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.error.copy(alpha = 0.8f),
                            modifier = Modifier.padding(top = 4.dp, bottom = 2.dp)
                        )
                        
                        // Individual deductions list
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(
                                    MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.2f),
                                    shape = RoundedCornerShape(6.dp)
                                )
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            payslip.deductions.forEach { deduction ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = deduction.name,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurface,
                                            fontWeight = FontWeight.Medium
                                        )
                                        Text(
                                            text = deduction.type,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)
                                        )
                                    }
                                    Text(
                                        text = "- KES ${String.format("%.2f", deduction.amount)}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.error,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }
                        
                        // Total deductions
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "Total Deductions",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.error
                            )
                            Text(
                                text = "KES ${String.format("%.2f", payslip.totalDeductions)}",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.error
                            )
                        }
                    } else {
                        Divider(modifier = Modifier.padding(vertical = 4.dp))
                        Text(
                            text = "No deductions",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.outline,
                            modifier = Modifier.padding(4.dp)
                        )
                    }
                    
                    Divider(modifier = Modifier.padding(vertical = 4.dp))
                    
                    // Net Salary (highlighted)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Net Salary",
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Text(
                            text = "KES ${String.format("%.2f", payslip.netSalary)}",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }
            
            // Download button
            var isDownloading by remember { mutableStateOf(false) }
            val scope = rememberCoroutineScope()
            
            Button(
                onClick = {
                    isDownloading = true
                    scope.launch {
                        downloadPayslip(
                            context = context,
                            payslipId = payslip.id,
                            repository = viewModel.getRepository(),
                            onDownloadComplete = { isDownloading = false }
                        )
                    }
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(40.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary
                ),
                shape = RoundedCornerShape(8.dp),
                enabled = !isDownloading
            ) {
                if (isDownloading) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        color = Color.White,
                        strokeWidth = 2.dp
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        "Downloading...",
                        color = Color.White,
                        style = MaterialTheme.typography.labelMedium
                    )
                } else {
                    Icon(
                        Icons.Default.Download,
                        contentDescription = "Download",
                        modifier = Modifier.size(18.dp),
                        tint = Color.White
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        "Download PDF",
                        color = Color.White,
                        style = MaterialTheme.typography.labelMedium
                    )
                }
            }
        }
    }
}

private fun getPayPeriodDisplay(startDate: String, endDate: String): String {
    return try {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.getDefault())
        val start = sdf.parse(startDate)
        val end = sdf.parse(endDate)
        
        if (start != null && end != null) {
            val monthFormat = SimpleDateFormat("MMMM", Locale.getDefault())
            val yearFormat = SimpleDateFormat("yyyy", Locale.getDefault())
            
            val startMonth = monthFormat.format(start)
            val startYear = yearFormat.format(start)
            
            "$startMonth $startYear"
        } else {
            "Payslip"
        }
    } catch (e: Exception) {
        "Payslip"
    }
}

private fun getMonthName(month: Int): String {
    return when (month) {
        1 -> "January"
        2 -> "February"
        3 -> "March"
        4 -> "April"
        5 -> "May"
        6 -> "June"
        7 -> "July"
        8 -> "August"
        9 -> "September"
        10 -> "October"
        11 -> "November"
        12 -> "December"
        else -> "Unknown"
    }
}

private fun getFormattedDate(dateString: String): String {
    return try {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.getDefault())
        val date = sdf.parse(dateString)
        val outSdf = SimpleDateFormat("MMM dd, yyyy", Locale.getDefault())
        outSdf.format(date ?: Date())
    } catch (e: Exception) {
        dateString
    }
}

suspend fun downloadPayslip(
    context: Context,
    payslipId: Int,
    repository: WorkPayRepository,
    onDownloadComplete: () -> Unit
) {
    try {
        withContext(Dispatchers.IO) {
            val response = repository.downloadMyPayslip(payslipId)
            
            if (response.isSuccessful) {
                val inputStream = response.raw().body?.byteStream()
                
                if (inputStream != null) {
                    // Save to app's private cache directory (no permissions needed)
                    val cacheDir = context.cacheDir
                    val fileName = "payslip_${payslipId}_${System.currentTimeMillis()}.pdf"
                    val pdfFile = File(cacheDir, fileName)
                    
                    // Write the file
                    pdfFile.outputStream().use { fileOut ->
                        inputStream.copyTo(fileOut)
                    }
                    
                    withContext(Dispatchers.Main) {
                        Toast.makeText(context, "Payslip downloaded successfully", Toast.LENGTH_SHORT).show()
                        openPdfFile(context, pdfFile)
                    }
                } else {
                    withContext(Dispatchers.Main) {
                        Toast.makeText(context, "Failed to download payslip", Toast.LENGTH_SHORT).show()
                    }
                }
            } else {
                val errorBody = response.errorBody()?.string() ?: "Unknown error"
                withContext(Dispatchers.Main) {
                    Toast.makeText(context, "Download failed: ${response.code()} - $errorBody", Toast.LENGTH_SHORT).show()
                }
            }
        }
    } catch (e: Exception) {
        withContext(Dispatchers.Main) {
            Toast.makeText(context, "Error downloading payslip: ${e.message}", Toast.LENGTH_SHORT).show()
        }
    } finally {
        onDownloadComplete()
    }
}

private fun openPdfFile(context: Context, file: File) {
    try {
        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            file
        )
        
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/pdf")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        
        context.startActivity(intent)
    } catch (e: Exception) {
        Toast.makeText(context, "Could not open PDF: ${e.message}", Toast.LENGTH_SHORT).show()
    }
}

