package com.workflex.app.ui.admin

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AdminDashboardScreen(
    onLogout: () -> Unit,
    viewModel: AdminViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var showCreateDialog by remember { mutableStateOf(false) }
    
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("System Admin Dashboard") },
                actions = {
                    IconButton(onClick = { viewModel.loadCompanies() }) {
                        Icon(Icons.Default.Refresh, "Refresh")
                    }
                    IconButton(onClick = onLogout) {
                        Icon(Icons.Default.Logout, "Logout")
                    }
                }
            )
        },
        floatingActionButton = {
            FloatingActionButton(onClick = { showCreateDialog = true }) {
                Icon(Icons.Default.Add, "Create Company")
            }
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            if (uiState.isLoading) {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center
                ) {
                    CircularProgressIndicator()
                }
            } else if (uiState.companies.isEmpty()) {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center
                ) {
                    Text("No companies yet. Create one!")
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(uiState.companies) { company ->
                        CompanyCard(company)
                    }
                }
            }
        }
    }
    
    if (showCreateDialog) {
        CreateCompanyDialog(
            onDismiss = { showCreateDialog = false },
            onCreate = { name, hrName, hrEmail, hrPass ->
                viewModel.createCompany(name, hrName, hrEmail, hrPass)
                showCreateDialog = false
            }
        )
    }
}

@Composable
fun CompanyCard(company: com.workflex.app.data.model.CompanyWithUsers) {
    Card(
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    Icons.Default.Business,
                    contentDescription = null,
                    modifier = Modifier.size(40.dp)
                )
                Spacer(modifier = Modifier.width(12.dp))
                Column {
                    Text(
                        text = company.name,
                        style = MaterialTheme.typography.titleMedium
                    )
                    Text(
                        text = "${company.users.size} users",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }
    }
}

@Composable
fun CreateCompanyDialog(
    onDismiss: () -> Unit,
    onCreate: (String, String, String, String) -> Unit
) {
    var companyName by remember { mutableStateOf("") }
    var hrName by remember { mutableStateOf("") }
    var hrEmail by remember { mutableStateOf("") }
    var hrPassword by remember { mutableStateOf("") }
    
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Create Company") },
        text = {
            Column(
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = companyName,
                    onValueChange = { companyName = it },
                    label = { Text("Company Name") },
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = hrName,
                    onValueChange = { hrName = it },
                    label = { Text("HR Manager Name") },
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = hrEmail,
                    onValueChange = { hrEmail = it },
                    label = { Text("HR Email") },
                    modifier = Modifier.fillMaxWidth()
                )
                var showHRPassword by remember { mutableStateOf(false) }
                OutlinedTextField(
                    value = hrPassword,
                    onValueChange = { hrPassword = it },
                    label = { Text("HR Password") },
                    modifier = Modifier.fillMaxWidth(),
                    visualTransformation = if (showHRPassword) VisualTransformation.None else PasswordVisualTransformation(),
                    trailingIcon = {
                        IconButton(onClick = { showHRPassword = !showHRPassword }) {
                            Icon(
                                imageVector = if (showHRPassword) Icons.Default.Visibility else Icons.Default.VisibilityOff,
                                contentDescription = if (showHRPassword) "Hide password" else "Show password"
                            )
                        }
                    }
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onCreate(companyName, hrName, hrEmail, hrPassword) },
                enabled = companyName.isNotBlank() && hrName.isNotBlank() && 
                         hrEmail.isNotBlank() && hrPassword.isNotBlank()
            ) {
                Text("Create")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel")
            }
        }
    )
}
