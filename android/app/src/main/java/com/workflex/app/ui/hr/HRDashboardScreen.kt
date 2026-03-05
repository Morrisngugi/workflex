package com.workflex.app.ui.hr

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.workflex.app.BuildConfig
import com.workflex.app.ui.hr.employees.CreateEmployeeDialog
import com.workflex.app.utils.UrlBuilder

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HRDashboardScreen(
    onLogout: () -> Unit,
    onNavigateBack: (() -> Unit)? = null,
    viewModel: HRViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var showCreateDialog by remember { mutableStateOf(false) }
    
    // Load company info for logo
    LaunchedEffect(Unit) {
        viewModel.loadCompanyInfo()
    }
    
    Scaffold(
        topBar = {
            TopAppBar(
                navigationIcon = {
                    if (onNavigateBack != null) {
                        IconButton(onClick = onNavigateBack) {
                            Icon(
                                Icons.Default.ArrowBack,
                                contentDescription = "Back",
                                tint = MaterialTheme.colorScheme.onSurface
                            )
                        }
                    } else {
                        val companyLogo = uiState.company?.logo
                        if (companyLogo != null) {
                            AsyncImage(
                                model = UrlBuilder.getLogoUrl(companyLogo),
                                contentDescription = "Company Logo",
                                modifier = Modifier
                                    .size(40.dp)
                                    .padding(8.dp)
                                    .clip(CircleShape),
                                contentScale = ContentScale.Crop
                            )
                        }
                    }
                },
                title = {
                    Text("HR Manager Dashboard")
                },
                actions = {
                    IconButton(onClick = { viewModel.loadEmployees() }) {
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
                Icon(Icons.Default.Add, "Add Employee")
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
            } else if (uiState.employees.isEmpty()) {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center
                ) {
                    Text("No employees yet. Add one!")
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(uiState.employees) { employee ->
                        EmployeeCard(employee)
                    }
                }
            }
        }
    }
    
    if (showCreateDialog) {
        CreateEmployeeDialog(
            viewModel = viewModel,
            onDismiss = { showCreateDialog = false },
            onCreate = { name, email, password, employeeNumber, phone, nationalId, kraPin, nssfNumber, nhifNumber, bankAccountNumber, bankAccountName, bankName, position, department, grossSalary ->
                viewModel.createEmployee(
                    name = name,
                    email = email,
                    password = password,
                    employeeNumber = employeeNumber,
                    phone = phone,
                    nationalId = nationalId,
                    kraPin = kraPin,
                    nssfNumber = nssfNumber,
                    nhifNumber = nhifNumber,
                    bankAccountNumber = bankAccountNumber,
                    bankAccountName = bankAccountName,
                    bankName = bankName,
                    position = position,
                    department = department,
                    grossSalary = grossSalary
                )
                showCreateDialog = false
            }
        )
    }
}

@Composable
fun EmployeeCard(employee: com.workflex.app.data.model.User) {
    Card(
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                Icons.Default.Person,
                contentDescription = null,
                modifier = Modifier.size(40.dp)
            )
            Spacer(modifier = Modifier.width(12.dp))
            Column {
                Text(
                    text = employee.name ?: "No Name",
                    style = MaterialTheme.typography.titleMedium
                )
                Text(
                    text = employee.email,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}
