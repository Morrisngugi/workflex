package com.workpay.app.ui.hr.settings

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
import com.workpay.app.ui.hr.HRViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PayrollSettingsScreen(
    viewModel: HRViewModel,
    onBack: () -> Unit
) {
    val payrollSettings by viewModel.payrollSettings.collectAsState()
    val deductions by viewModel.payrollDeductions.collectAsState()
    val isLoading by viewModel.isLoading.collectAsState()
    val errorMessage by viewModel.errorMessage.collectAsState()
    
    var showSettingsDialog by remember { mutableStateOf(false) }
    var showDeductionDialog by remember { mutableStateOf(false) }
    var showInitializeDialog by remember { mutableStateOf(false) }
    
    LaunchedEffect(Unit) {
        viewModel.loadPayrollSettings()
        viewModel.loadPayrollDeductions()
    }
    
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Payroll Settings") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Default.ArrowBack, "Back")
                    }
                },
                actions = {
                    IconButton(onClick = { viewModel.loadPayrollSettings(); viewModel.loadPayrollDeductions() }) {
                        Icon(Icons.Default.Refresh, "Refresh")
                    }
                }
            )
        }
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            if (isLoading) {
                CircularProgressIndicator(
                    modifier = Modifier.align(Alignment.Center)
                )
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    // Basic Settings Section
                    item {
                        Text(
                            text = "Basic Settings",
                            style = MaterialTheme.typography.titleLarge,
                            modifier = Modifier.padding(bottom = 8.dp)
                        )
                    }
                    
                    item {
                        Card(
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                payrollSettings?.let { settings ->
                                    SettingRow("Pay Period", settings.payPeriod)
                                    SettingRow("Pay Day", "Day ${settings.payDay}")
                                    SettingRow("Currency", settings.currency)
                                    SettingRow("Tax Year Start", settings.taxYearStart)
                                } ?: Text("No payroll settings configured")
                                
                                Button(
                                    onClick = { showSettingsDialog = true },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(top = 8.dp)
                                ) {
                                    Icon(Icons.Default.Edit, null)
                                    Spacer(Modifier.width(8.dp))
                                    Text("Update Settings")
                                }
                            }
                        }
                    }
                    
                    // Deductions Section
                    item {
                        Text(
                            text = "Deductions Configuration",
                            style = MaterialTheme.typography.titleLarge,
                            modifier = Modifier.padding(bottom = 8.dp)
                        )
                    }
                    
                    if (deductions.isEmpty()) {
                        item {
                            Card(
                                modifier = Modifier.fillMaxWidth(),
                                colors = CardDefaults.cardColors(
                                    containerColor = MaterialTheme.colorScheme.surfaceVariant
                                )
                            ) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(24.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Icon(
                                        Icons.Default.Info,
                                        contentDescription = null,
                                        modifier = Modifier.size(48.dp),
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    Text(
                                        "No deductions configured",
                                        style = MaterialTheme.typography.titleMedium
                                    )
                                    Text(
                                        "Initialize default Kenyan deductions (PAYE, NSSF, SHIF, Housing Levy)",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                        
                        item {
                            Button(
                                onClick = { showInitializeDialog = true },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 8.dp)
                            ) {
                                Icon(Icons.Default.Add, null)
                                Spacer(Modifier.width(8.dp))
                                Text("Initialize Default Deductions")
                            }
                        }
                    } else {
                        items(deductions) { deduction ->
                            DeductionCard(
                                deduction = deduction,
                                onToggle = { viewModel.toggleDeduction(deduction.id) }
                            )
                        }
                    }
                }
            }
            
            // Error message
            errorMessage?.let { message ->
                Snackbar(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .padding(16.dp),
                    action = {
                        TextButton(onClick = { viewModel.clearMessages() }) {
                            Text("Dismiss")
                        }
                    }
                ) {
                    Text(message)
                }
            }
        }
    }
    
    // Dialogs
    if (showSettingsDialog) {
        PayrollSettingsDialog(
            currentSettings = payrollSettings,
            onDismiss = { showSettingsDialog = false },
            onSave = { settings ->
                viewModel.updatePayrollSettings(settings)
                showSettingsDialog = false
            }
        )
    }
    
    if (showInitializeDialog) {
        AlertDialog(
            onDismissRequest = { showInitializeDialog = false },
            icon = { Icon(Icons.Default.Info, null) },
            title = { Text("Initialize Default Deductions") },
            text = { 
                Text("This will create default Kenyan statutory deductions:\n\n• PAYE (Tax)\n• NSSF (Pension)\n• SHIF (Health Insurance)\n• Housing Levy\n\nYou can customize these later.")
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.initializeDefaultDeductions()
                        showInitializeDialog = false
                    }
                ) {
                    Text("Initialize")
                }
            },
            dismissButton = {
                TextButton(onClick = { showInitializeDialog = false }) {
                    Text("Cancel")
                }
            }
        )
    }
}

@Composable
private fun SettingRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = androidx.compose.ui.text.font.FontWeight.Medium
        )
    }
}

@Composable
private fun DeductionCard(
    deduction: PayrollDeduction,
    onToggle: () -> Unit
) {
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
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = deduction.name,
                    style = MaterialTheme.typography.titleMedium
                )
                Text(
                    text = deduction.deductionType,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                deduction.description?.let {
                    Text(
                        text = it,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 4.dp)
                    )
                }
                
                Spacer(Modifier.height(8.dp))
                
                Row(
                    horizontalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    Text(
                        text = "Type: ${deduction.calculationType}",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Text(
                        text = "Applied to: ${deduction.appliedTo}",
                        style = MaterialTheme.typography.bodySmall
                    )
                }
                
                if (deduction.calculationType == "PERCENTAGE" && deduction.rate != null) {
                    Text(
                        text = "Rate: ${deduction.rate}%",
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(top = 4.dp)
                    )
                }
            }
            
            Switch(
                checked = deduction.isActive,
                onCheckedChange = { onToggle() }
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PayrollSettingsDialog(
    currentSettings: PayrollSettings?,
    onDismiss: () -> Unit,
    onSave: (PayrollSettings) -> Unit
) {
    var payPeriod by remember { mutableStateOf(currentSettings?.payPeriod ?: "MONTHLY") }
    var payDay by remember { mutableStateOf(currentSettings?.payDay?.toString() ?: "25") }
    var currency by remember { mutableStateOf(currentSettings?.currency ?: "KES") }
    var taxYearStart by remember { mutableStateOf(currentSettings?.taxYearStart ?: "01-01") }
    
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Payroll Settings") },
        text = {
            Column(
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                OutlinedTextField(
                    value = payPeriod,
                    onValueChange = { payPeriod = it },
                    label = { Text("Pay Period (MONTHLY/BI_WEEKLY/WEEKLY)") },
                    modifier = Modifier.fillMaxWidth()
                )
                
                OutlinedTextField(
                    value = payDay,
                    onValueChange = { payDay = it },
                    label = { Text("Pay Day (1-31)") },
                    modifier = Modifier.fillMaxWidth()
                )
                
                OutlinedTextField(
                    value = currency,
                    onValueChange = { currency = it },
                    label = { Text("Currency") },
                    modifier = Modifier.fillMaxWidth()
                )
                
                OutlinedTextField(
                    value = taxYearStart,
                    onValueChange = { taxYearStart = it },
                    label = { Text("Tax Year Start (MM-DD)") },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onSave(
                        PayrollSettings(
                            id = currentSettings?.id ?: 0,
                            companyId = currentSettings?.companyId ?: 0,
                            payPeriod = payPeriod,
                            payDay = payDay.toIntOrNull() ?: 25,
                            currency = currency,
                            taxYearStart = taxYearStart
                        )
                    )
                }
            ) {
                Text("Save")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel")
            }
        }
    )
}

// Data classes
data class PayrollSettings(
    val id: Int,
    val companyId: Int,
    val payPeriod: String,
    val payDay: Int,
    val currency: String,
    val taxYearStart: String
)

data class PayrollDeduction(
    val id: Int,
    val deductionType: String,
    val name: String,
    val description: String?,
    val calculationType: String,
    val appliedTo: String,
    val rate: Double?,
    val fixedAmount: Double?,
    val maximumDeduction: Double?,
    val isActive: Boolean
)
