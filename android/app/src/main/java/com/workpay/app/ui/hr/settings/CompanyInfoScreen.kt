package com.workpay.app.ui.hr.settings

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.workpay.app.ui.hr.HRViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CompanyInfoScreen(
    viewModel: HRViewModel,
    onBack: () -> Unit
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var companyName by remember { mutableStateOf("") }
    var isEditMode by remember { mutableStateOf(false) }
    
    // Load company info when screen opens
    LaunchedEffect(Unit) {
        viewModel.loadCompanyInfo()
    }
    
    // Update local state when company data loads
    LaunchedEffect(uiState.company) {
        uiState.company?.let {
            companyName = it.name
        }
    }
    
    // Show success message
    LaunchedEffect(uiState.successMessage) {
        if (uiState.successMessage != null) {
            isEditMode = false
        }
    }
    
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Company Information") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Default.ArrowBack, "Back")
                    }
                },
                actions = {
                    if (isEditMode) {
                        TextButton(
                            onClick = {
                                viewModel.updateCompanyInfo(
                                    name = companyName.takeIf { it.isNotBlank() },
                                    workingDays = null
                                )
                            },
                            enabled = companyName.isNotBlank() && !uiState.isLoading
                        ) {
                            Text("Save")
                        }
                        TextButton(
                            onClick = {
                                isEditMode = false
                                companyName = uiState.company?.name ?: ""
                            }
                        ) {
                            Text("Cancel")
                        }
                    } else {
                        IconButton(
                            onClick = { isEditMode = true },
                            enabled = !uiState.isLoadingCompany
                        ) {
                            Icon(Icons.Default.Edit, "Edit")
                        }
                    }
                }
            )
        }
    ) { padding ->
        if (uiState.isLoadingCompany) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator()
            }
        } else {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                // Error message
                uiState.error?.let { error ->
                    Card(
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.errorContainer
                        )
                    ) {
                        Text(
                            text = error,
                            modifier = Modifier.padding(16.dp),
                            color = MaterialTheme.colorScheme.onErrorContainer
                        )
                    }
                }
                
                // Success message
                uiState.successMessage?.let { message ->
                    Card(
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.primaryContainer
                        )
                    ) {
                        Text(
                            text = message,
                            modifier = Modifier.padding(16.dp),
                            color = MaterialTheme.colorScheme.onPrimaryContainer
                        )
                    }
                }
                
                // Company Name
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = "Company Name",
                            style = MaterialTheme.typography.titleMedium
                        )
                        
                        if (isEditMode) {
                            OutlinedTextField(
                                value = companyName,
                                onValueChange = { companyName = it },
                                modifier = Modifier.fillMaxWidth(),
                                label = { Text("Company Name") },
                                singleLine = true,
                                enabled = !uiState.isLoading
                            )
                        } else {
                            Text(
                                text = uiState.company?.name ?: "N/A",
                                style = MaterialTheme.typography.bodyLarge,
                                modifier = Modifier.padding(vertical = 8.dp)
                            )
                        }
                    }
                }
                
                // Company Status
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = "Status",
                            style = MaterialTheme.typography.titleMedium
                        )
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(
                                if (uiState.company?.isActive == true) Icons.Default.Check else Icons.Default.Close,
                                contentDescription = null,
                                tint = if (uiState.company?.isActive == true) 
                                    MaterialTheme.colorScheme.primary 
                                else 
                                    MaterialTheme.colorScheme.error
                            )
                            Text(
                                text = if (uiState.company?.isActive == true) "Active" else "Inactive",
                                style = MaterialTheme.typography.bodyLarge
                            )
                        }
                    }
                }
                
                // Company Logo
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "Company Logo",
                                style = MaterialTheme.typography.titleMedium
                            )
                            if (uiState.company?.logo != null) {
                                FilledTonalButton(
                                    onClick = { /* TODO: Upload new logo */ }
                                ) {
                                    Icon(Icons.Default.Edit, null, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Change")
                                }
                            }
                        }
                        
                        if (uiState.company?.logo != null) {
                            Text(
                                text = "Logo uploaded",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.primary
                            )
                        } else {
                            Button(
                                onClick = { /* TODO: Upload logo */ },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Icon(Icons.Default.Add, null)
                                Spacer(Modifier.width(8.dp))
                                Text("Upload Logo")
                            }
                        }
                    }
                }
                
                if (uiState.isLoading) {
                    LinearProgressIndicator(
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
        }
    }
}
