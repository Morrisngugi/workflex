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

@Composable
fun PayslipsScreen(
    viewModel: EmployeeViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsState()
    val context = androidx.compose.ui.platform.LocalContext.current
    
    LaunchedEffect(Unit) {
        viewModel.loadPayslips()
    }
    
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        // Header
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .background(MaterialTheme.colorScheme.primary)
                .padding(16.dp)
        ) {
            Text(
                text = "My Payslips",
                style = MaterialTheme.typography.headlineSmall,
                color = MaterialTheme.colorScheme.onPrimary,
                fontWeight = FontWeight.Bold
            )
        }
        
        if (uiState.isLoadingPayslips) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(16.dp),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator()
            }
        } else if (uiState.payslips.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(16.dp),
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
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                items(uiState.payslips.sortedByDescending { it.createdAt }) { payslip ->
                    PayslipCard(payslip = payslip, context = context, viewModel = viewModel)
                }
            }
        }
        
        if (uiState.error != null) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(MaterialTheme.colorScheme.errorContainer)
                    .padding(12.dp)
            ) {
                Text(
                    text = uiState.error ?: "",
                    color = MaterialTheme.colorScheme.onErrorContainer,
                    style = MaterialTheme.typography.bodySmall
                )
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
                .padding(16.dp)
        ) {
            // Header with month and year
            Row(
                modifier = Modifier
                    .fillMaxWidth(),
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
                    modifier = Modifier.padding(start = 8.dp),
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
            
            Divider(modifier = Modifier.padding(vertical = 12.dp))
            
            // Salary details grid
            Row(
                modifier = Modifier
                    .fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                SalaryDetailItem(
                    label = "Gross Salary",
                    value = "KES ${String.format("%.2f", payslip.grossSalary)}",
                    modifier = Modifier.weight(1f),
                    isHighlight = true
                )
                SalaryDetailItem(
                    label = "Deductions",
                    value = "KES ${String.format("%.2f", payslip.totalDeductions)}",
                    modifier = Modifier.weight(1f)
                )
            }
            
            Spacer(modifier = Modifier.height(12.dp))
            
            // Deductions breakdown
            if (payslip.deductions.isNotEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(
                            MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.2f),
                            shape = RoundedCornerShape(8.dp)
                        )
                        .padding(12.dp)
                ) {
                    Text(
                        text = "Deductions Breakdown",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(bottom = 8.dp)
                    )
                    payslip.deductions.forEach { deduction ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = deduction.name,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            Text(
                                text = "KES ${String.format("%.2f", deduction.amount)}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.error,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
                Spacer(modifier = Modifier.height(12.dp))
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                SalaryDetailItem(
                    label = "Gross Salary",
                    value = "KES ${String.format("%.2f", payslip.grossSalary)}",
                    modifier = Modifier.weight(1f)
                )
                SalaryDetailItem(
                    label = "Net Salary",
                    value = "KES ${String.format("%.2f", payslip.netSalary)}",
                    modifier = Modifier.weight(1f),
                    isHighlight = true
                )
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

@Composable
fun SalaryDetailItem(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
    isHighlight: Boolean = false
) {
    Column(
        modifier = modifier
            .background(
                if (isHighlight) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.3f)
                else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f),
                shape = RoundedCornerShape(8.dp)
            )
            .padding(12.dp)
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = value,
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.SemiBold,
            color = if (isHighlight) MaterialTheme.colorScheme.primary 
                    else MaterialTheme.colorScheme.onSurface
        )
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
                val body = response.body()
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
                withContext(Dispatchers.Main) {
                    Toast.makeText(context, "Download failed: ${response.code()}", Toast.LENGTH_SHORT).show()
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

