package com.workflex.app.ui.hr.employees

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.workflex.app.data.model.User
import com.workflex.app.ui.hr.HRViewModel
import com.workflex.app.utils.UrlBuilder
import kotlinx.coroutines.launch
import androidx.compose.material3.contentColorFor
import androidx.compose.ui.layout.ContentScale

@Composable
fun EmployeesScreen(viewModel: HRViewModel) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var showWebOnlyDialog by remember { mutableStateOf(false) }
    var showEmployeeDetail by remember { mutableStateOf(false) }
    var showEditDialog by remember { mutableStateOf(false) }
    var employeeToEdit by remember { mutableStateOf<User?>(null) }
    var searchQuery by remember { mutableStateOf("") }
    var sortField by remember { mutableStateOf(EmployeeSortField.NAME) }
    var sortAscending by remember { mutableStateOf(true) }
    var sortMenuExpanded by remember { mutableStateOf(false) }
    val visibleEmployees = remember(uiState.employees, searchQuery, sortField, sortAscending) {
        filterAndSortEmployees(uiState.employees, searchQuery, sortField, sortAscending)
    }
    
    Box(modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            item {
                StatsCard(
                    totalEmployees = uiState.employees.size,
                    onRefresh = { viewModel.loadEmployees() },
                    onAddEmployee = { showWebOnlyDialog = true }
                )
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = searchQuery,
                        onValueChange = { searchQuery = it },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("Search by name, email, or user ID") },
                        leadingIcon = {
                            Icon(Icons.Default.Search, contentDescription = null)
                        },
                        singleLine = true
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box {
                            OutlinedButton(onClick = { sortMenuExpanded = true }) {
                                Text("Sort: ${sortField.label}")
                            }
                            DropdownMenu(
                                expanded = sortMenuExpanded,
                                onDismissRequest = { sortMenuExpanded = false }
                            ) {
                                EmployeeSortField.values().forEach { field ->
                                    DropdownMenuItem(
                                        text = { Text(field.label) },
                                        onClick = {
                                            sortField = field
                                            sortMenuExpanded = false
                                        }
                                    )
                                }
                            }
                        }
                        OutlinedButton(onClick = { sortAscending = !sortAscending }) {
                            Text(if (sortAscending) "Ascending ↑" else "Descending ↓")
                        }
                    }
                }
            }
            
            if (uiState.isLoading) {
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
            } else if (uiState.employees.isEmpty()) {
                item {
                    EmptyStateCard(onAddEmployee = { showWebOnlyDialog = true })
                }
            } else if (visibleEmployees.isEmpty()) {
                item {
                    Text(
                        text = "No employees match your search.",
                        modifier = Modifier.fillMaxWidth().padding(24.dp),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            } else {
                items(visibleEmployees, key = { employee -> employee.id }) { employee ->
                    EmployeeCard(
                        employee = employee,
                        onClick = {
                            viewModel.loadEmployeeDetails(employee.id)
                            showEmployeeDetail = true
                        }
                    )
                }
            }
        }
        
        // Employee Detail Overlay
        if (showEmployeeDetail) {
            EmployeeDetailScreen(
                employee = uiState.selectedEmployee,
                isLoading = uiState.isLoadingEmployeeDetails,
                errorMessage = uiState.error,
                onBack = {
                    showEmployeeDetail = false
                    viewModel.clearSelectedEmployee()
                },
                onEdit = { updatedEmployee ->
                    // Directly update the employee without showing another dialog
                    viewModel.updateEmployee(
                        employeeId = updatedEmployee.id,
                        name = updatedEmployee.name ?: "",
                        email = updatedEmployee.email,
                        employeeNumber = updatedEmployee.employeeNumber,
                        phone = updatedEmployee.phone,
                        nationalId = updatedEmployee.nationalId,
                        kraPin = updatedEmployee.kraPin,
                        nssfNumber = updatedEmployee.nssfNumber,
                        nhifNumber = updatedEmployee.nhifNumber,
                        bankAccountNumber = updatedEmployee.bankAccountNumber,
                        bankAccountName = updatedEmployee.bankAccountName,
                        bankName = updatedEmployee.bankName,
                        position = updatedEmployee.position,
                        department = updatedEmployee.department,
                        grossSalary = updatedEmployee.grossSalary
                    )
                },
                onDelete = { employee ->
                    viewModel.deleteEmployee(employee.id)
                    showEmployeeDetail = false
                }
            )
        }
    }
    
    if (showWebOnlyDialog) {
        AlertDialog(
            onDismissRequest = { showWebOnlyDialog = false },
            title = { Text("Web Only Feature") },
            text = { Text("Employee creation is only available on the web application. Please use the web app to add new employees.") },
            confirmButton = {
                TextButton(onClick = { showWebOnlyDialog = false }) {
                    Text("OK")
                }
            }
        )
    }
    
    if (showEditDialog && employeeToEdit != null) {
        EditEmployeeDialog(
            employee = employeeToEdit!!,
            onDismiss = { 
                showEditDialog = false
                employeeToEdit = null
            },
            onUpdate = { name, email, employeeNumber, phone, nationalId, kraPin, nssfNumber, nhifNumber, bankAccountNumber, bankAccountName, bankName, position, department, grossSalary ->
                viewModel.updateEmployee(
                    employeeToEdit!!.id,
                    name = name,
                    email = email,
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
                showEditDialog = false
                employeeToEdit = null
            }
        )
    }
}

@Composable
fun StatsCard(
    totalEmployees: Int,
    onRefresh: () -> Unit,
    onAddEmployee: () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(elevation = 4.dp, shape = RoundedCornerShape(16.dp)),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.primaryContainer
        ),
        shape = RoundedCornerShape(16.dp),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(20.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column {
                Text(
                    text = "Team Members",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.7f),
                    fontWeight = FontWeight.Medium
                )
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = totalEmployees.toString(),
                    style = MaterialTheme.typography.displaySmall,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onPrimaryContainer
                )
                Text(
                    text = "Total employees",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.6f)
                )
            }
            
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                FilledTonalIconButton(
                    onClick = onRefresh,
                    modifier = Modifier.size(48.dp),
                    colors = IconButtonDefaults.filledTonalIconButtonColors(
                        containerColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.2f)
                    )
                ) {
                    Icon(
                        Icons.Default.Refresh,
                        contentDescription = "Refresh",
                        modifier = Modifier.size(24.dp)
                    )
                }
                
                FloatingActionButton(
                    onClick = onAddEmployee,
                    modifier = Modifier.size(48.dp),
                    containerColor = MaterialTheme.colorScheme.primary,
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(
                        Icons.Default.Add,
                        contentDescription = "Add Employee",
                        modifier = Modifier.size(24.dp)
                    )
                }
            }
        }
    }
}

@Composable
fun EmptyStateCard(onAddEmployee: () -> Unit) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(elevation = 4.dp, shape = RoundedCornerShape(16.dp)),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
        ),
        shape = RoundedCornerShape(16.dp),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(40.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Surface(
                modifier = Modifier
                    .size(80.dp)
                    .clip(RoundedCornerShape(16.dp)),
                color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.3f)
            ) {
                Icon(
                    Icons.Default.Person,
                    contentDescription = null,
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(16.dp),
                    tint = MaterialTheme.colorScheme.primary
                )
            }
            
            Text(
                text = "No Employees Yet",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onSurface
            )
            
            Text(
                text = "Start building your team by adding employees",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
            )
            
            Spacer(modifier = Modifier.height(12.dp))
            
            Button(
                onClick = onAddEmployee,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(44.dp),
                shape = RoundedCornerShape(8.dp)
            ) {
                Icon(Icons.Default.Add, contentDescription = null)
                Spacer(modifier = Modifier.width(8.dp))
                Text("Add First Employee")
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EmployeeCard(employee: User, onClick: () -> Unit) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(elevation = 4.dp, shape = RoundedCornerShape(12.dp)),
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
            // Avatar and Basic Info
            Row(
                modifier = Modifier.weight(1f),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                // Profile Avatar with fallback
                Box(
                    modifier = Modifier
                        .size(56.dp)
                        .clip(CircleShape)
                        .background(
                            if (employee.profileImageUrl.isNullOrEmpty()) 
                                MaterialTheme.colorScheme.primary.copy(alpha = 0.15f)
                            else
                                Color.Transparent
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    if (!employee.profileImageUrl.isNullOrEmpty()) {
                        AsyncImage(
                            model = UrlBuilder.getProfileImageUrl(employee.profileImageUrl),
                            contentDescription = employee.name,
                            modifier = Modifier
                                .size(56.dp)
                                .clip(CircleShape),
                            contentScale = ContentScale.Crop
                        )
                    } else {
                        Text(
                            text = (employee.name?.take(2) ?: "??").uppercase(),
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                }
                
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = employee.name ?: "No Name",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    
                    Text(
                        text = employee.email,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                        modifier = Modifier.padding(top = 4.dp)
                    )
                    
                    Row(
                        modifier = Modifier.padding(top = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        // Role Badge
                        if (!employee.role.isNullOrBlank()) {
                            Surface(
                                color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.5f),
                                shape = RoundedCornerShape(6.dp)
                            ) {
                                Text(
                                    text = employee.role,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f),
                                    fontWeight = FontWeight.Medium
                                )
                            }
                        }
                        
                        // Temp Password Badge
                        if (employee.requirePasswordChange) {
                            Surface(
                                shape = RoundedCornerShape(6.dp),
                                color = MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.7f)
                            ) {
                                Text(
                                    text = "Temp Pass",
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onTertiaryContainer,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        }
                    }
                }
            }
            
            // View Button
            Button(
                onClick = onClick,
                modifier = Modifier
                    .height(40.dp)
                    .padding(start = 8.dp),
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
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateEmployeeDialog(
    viewModel: HRViewModel,
    onDismiss: () -> Unit,
    onCreate: (
        name: String,
        email: String,
        password: String,
        employeeNumber: String?,
        phone: String?,
        nationalId: String?,
        kraPin: String?,
        nssfNumber: String?,
        nhifNumber: String?,
        bankAccountNumber: String?,
        bankAccountName: String?,
        bankName: String?,
        position: String?,
        department: com.workflex.app.data.model.Department?,
        grossSalary: Double?
    ) -> Unit
) {
    var fullName by remember { mutableStateOf("") }
    var employeeNumber by remember { mutableStateOf("") }
    var suggestedEmployeeNumber by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var department by remember { mutableStateOf<com.workflex.app.data.model.Department?>(null) }
    var position by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    var confirmPasswordVisible by remember { mutableStateOf(false) }
    var departments by remember { mutableStateOf<List<com.workflex.app.data.model.Department>>(emptyList()) }
    var departmentExpanded by remember { mutableStateOf(false) }
    
    // Identification Documents
    var nationalId by remember { mutableStateOf("") }
    var kraPin by remember { mutableStateOf("") }
    
    // Financial & Statutory Documents
    var nssfNumber by remember { mutableStateOf("") }
    var nhifNumber by remember { mutableStateOf("") }
    var bankAccountNumber by remember { mutableStateOf("") }
    var bankAccountName by remember { mutableStateOf("") }
    var bankName by remember { mutableStateOf("") }
    var grossSalary by remember { mutableStateOf("") }
    
    // Custom fields that HR can add dynamically
    var customFields by remember { mutableStateOf<List<Pair<String, String>>>(emptyList()) }
    
    var nameError by remember { mutableStateOf("") }
    var employeeNumberError by remember { mutableStateOf("") }
    var emailError by remember { mutableStateOf("") }
    var passwordError by remember { mutableStateOf("") }
    
    val scrollState = rememberScrollState()
    val scope = rememberCoroutineScope()
    val employees by viewModel.uiState.collectAsState()
    
    // Auto-generate employee number on dialog open and load departments
    LaunchedEffect(Unit) {
        scope.launch {
            try {
                // Load departments
                viewModel.loadDepartments { depts, error ->
                    if (error == null) {
                        departments = depts
                    }
                }
                
                // Get company info from view model
                val result = viewModel.getCompanyInfo()
                if (result is com.workflex.app.data.repository.Result.Success) {
                    val company = result.data
                    val companyName = company.name
                    
                    // Generate company initials
                    val initials = companyName
                        .split(" ")
                        .filter { it.isNotEmpty() }
                        .joinToString("") { it.first().uppercaseChar().toString() }
                    
                    // Get employees from UI state
                    val employeesWithPrefix = employees.employees.filter { 
                        it.employeeNumber?.startsWith(initials) == true 
                    }
                    
                    val nextNumber = if (employeesWithPrefix.isNotEmpty()) {
                        val numbers = employeesWithPrefix.mapNotNull { emp ->
                            emp.employeeNumber?.removePrefix(initials)?.toIntOrNull()
                        }
                        if (numbers.isNotEmpty()) {
                            (numbers.maxOrNull() ?: 0) + 1
                        } else 1
                    } else 1
                    
                    val generated = "$initials${nextNumber.toString().padStart(3, '0')}"
                    suggestedEmployeeNumber = generated
                    employeeNumber = generated
                }
            } catch (e: Exception) {
                android.util.Log.e("CreateEmployee", "Failed to generate employee number", e)
            }
        }
    }
    
    fun validateForm(): Boolean {
        var isValid = true
        
        if (fullName.isBlank()) {
            nameError = "Full name is required"
            isValid = false
        } else {
            nameError = ""
        }
        
        if (employeeNumber.isBlank()) {
            employeeNumberError = "Employee number is required"
            isValid = false
        } else {
            employeeNumberError = ""
        }
        
        if (email.isBlank()) {
            emailError = "Email is required"
            isValid = false
        } else if (!email.contains("@")) {
            emailError = "Invalid email format"
            isValid = false
        } else {
            emailError = ""
        }
        
        if (password.isBlank()) {
            passwordError = "Password is required"
            isValid = false
        } else if (password.length < 6) {
            passwordError = "Password must be at least 6 characters"
            isValid = false
        } else if (password != confirmPassword) {
            passwordError = "Passwords do not match"
            isValid = false
        } else {
            passwordError = ""
        }
        
        return isValid
    }
    
    AlertDialog(
        onDismissRequest = onDismiss,
        modifier = Modifier.fillMaxWidth()
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(28.dp),
            color = MaterialTheme.colorScheme.surface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(24.dp)
            ) {
                // Header
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            text = "Create New Employee",
                            style = MaterialTheme.typography.headlineSmall,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Fill in employee details",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                        )
                    }
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Default.Close, contentDescription = "Close")
                    }
                }
                
                Spacer(modifier = Modifier.height(24.dp))
                
                // Form Content
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 400.dp)
                        .verticalScroll(scrollState),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    // Personal Information Section
                    Text(
                        text = "Personal Information",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    
                    OutlinedTextField(
                        value = fullName,
                        onValueChange = {
                            fullName = it
                            nameError = ""
                        },
                        label = { Text("Full Name *") },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Default.Person, null) },
                        isError = nameError.isNotEmpty(),
                        supportingText = if (nameError.isNotEmpty()) {
                            { Text(nameError) }
                        } else null,
                        singleLine = true
                    )
                    
                    OutlinedTextField(
                        value = employeeNumber,
                        onValueChange = {
                            employeeNumber = it.filter { char -> char.isDigit() || char.isLetter() }
                            employeeNumberError = ""
                        },
                        label = { Text("Employee Number *") },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Default.Info, null) },
                        placeholder = { Text(suggestedEmployeeNumber.ifEmpty { "e.g., CYKL001" }) },
                        isError = employeeNumberError.isNotEmpty(),
                        supportingText = if (employeeNumberError.isNotEmpty()) {
                            { Text(employeeNumberError) }
                        } else {
                            { Text("Suggested: $suggestedEmployeeNumber (editable)") }
                        },
                        singleLine = true
                    )
                    
                    OutlinedTextField(
                        value = email,
                        onValueChange = {
                            email = it
                            emailError = ""
                        },
                        label = { Text("Email Address *") },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Default.Email, null) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                        isError = emailError.isNotEmpty(),
                        supportingText = if (emailError.isNotEmpty()) {
                            { Text(emailError) }
                        } else null,
                        singleLine = true
                    )
                    
                    OutlinedTextField(
                        value = phone,
                        onValueChange = { phone = it },
                        label = { Text("Phone Number") },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Default.Phone, null) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                        singleLine = true
                    )
                    
                    Spacer(modifier = Modifier.height(8.dp))
                    
                    // Job Information Section
                    Text(
                        text = "Job Information",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    
                    OutlinedTextField(
                        value = position,
                        onValueChange = { position = it },
                        label = { Text("Position/Job Title") },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Default.Build, null) },
                        singleLine = true
                    )
                    
                    
                    ExposedDropdownMenuBox(
                        expanded = departmentExpanded,
                        onExpandedChange = { departmentExpanded = !departmentExpanded },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        OutlinedTextField(
                            value = department?.name ?: "",
                            onValueChange = {},
                            readOnly = true,
                            label = { Text("Department") },
                            modifier = Modifier
                                .fillMaxWidth()
                                .menuAnchor(),
                            leadingIcon = { Icon(Icons.Default.Star, null) },
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = departmentExpanded) },
                            colors = ExposedDropdownMenuDefaults.outlinedTextFieldColors()
                        )
                        ExposedDropdownMenu(
                            expanded = departmentExpanded,
                            onDismissRequest = { departmentExpanded = false }
                        ) {
                            if (departments.isEmpty()) {
                                DropdownMenuItem(
                                    text = { Text("No departments available") },
                                    onClick = {},
                                    enabled = false
                                )
                            } else {
                                departments.forEach { dept ->
                                    DropdownMenuItem(
                                        text = { Text(dept.name) },
                                        onClick = {
                                            department = dept
                                            departmentExpanded = false
                                        }
                                    )
                                }
                            }
                        }
                    }
                    
                    Spacer(modifier = Modifier.height(8.dp))
                    
                    // Identification Documents Section
                    Text(
                        text = "Identification Documents",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
                        )
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            OutlinedTextField(
                                value = nationalId,
                                onValueChange = { nationalId = it },
                                label = { Text("National ID Number") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.AccountBox, null) },
                                placeholder = { Text("12345678") },
                                singleLine = true
                            )
                            
                            OutlinedTextField(
                                value = kraPin,
                                onValueChange = { kraPin = it.uppercase() },
                                label = { Text("KRA PIN Number") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.AccountBox, null) },
                                placeholder = { Text("A001234567Z") },
                                singleLine = true
                            )
                        }
                    }
                    
                    Spacer(modifier = Modifier.height(8.dp))
                    
                    // Financial & Statutory Documents Section
                    Text(
                        text = "Financial & Statutory Documents",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
                        )
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            OutlinedTextField(
                                value = nssfNumber,
                                onValueChange = { nssfNumber = it },
                                label = { Text("NSSF Number") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.AccountBalance, null) },
                                placeholder = { Text("NSSF registration number") },
                                singleLine = true
                            )
                            
                            OutlinedTextField(
                                value = nhifNumber,
                                onValueChange = { nhifNumber = it },
                                label = { Text("NHIF/SHA Number") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.LocalHospital, null) },
                                placeholder = { Text("NHIF/SHA number") },
                                singleLine = true
                            )
                            
                            Text(
                                text = "Bank Account Details",
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(top = 4.dp)
                            )
                            
                            OutlinedTextField(
                                value = bankAccountNumber,
                                onValueChange = { bankAccountNumber = it },
                                label = { Text("Account Number") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.AccountBalance, null) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true
                            )
                            
                            OutlinedTextField(
                                value = bankAccountName,
                                onValueChange = { bankAccountName = it },
                                label = { Text("Account Name") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.Person, null) },
                                singleLine = true
                            )
                            
                            OutlinedTextField(
                                value = bankName,
                                onValueChange = { bankName = it },
                                label = { Text("Bank Name") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.AccountBalance, null) },
                                placeholder = { Text("e.g., KCB, Equity Bank") },
                                singleLine = true
                            )
                        }
                    }
                    
                    Spacer(modifier = Modifier.height(8.dp))
                    
                    // Compensation Section
                    Text(
                        text = "Compensation",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    
                    OutlinedTextField(
                        value = grossSalary,
                        onValueChange = { grossSalary = it },
                        label = { Text("Gross Salary (KES)") },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Default.MonetizationOn, null) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        placeholder = { Text("e.g., 50000.00") },
                        singleLine = true
                    )
                    
                    Spacer(modifier = Modifier.height(8.dp))
                    
                    // Login Credentials Section
                    Text(
                        text = "Login Credentials",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    
                    Text(
                        text = "Employee will use their email address to login",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                    )
                    
                    OutlinedTextField(
                        value = password,
                        onValueChange = {
                            password = it
                            passwordError = ""
                        },
                        label = { Text("Password *") },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Default.Lock, null) },
                        trailingIcon = {
                            IconButton(onClick = { passwordVisible = !passwordVisible }) {
                                Icon(
                                    if (passwordVisible) Icons.Default.Info else Icons.Default.Lock,
                                    contentDescription = if (passwordVisible) "Hide password" else "Show password"
                                )
                            }
                        },
                        visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                        isError = passwordError.isNotEmpty(),
                        supportingText = if (passwordError.isNotEmpty()) {
                            { Text(passwordError) }
                        } else {
                            { Text("Minimum 6 characters") }
                        },
                        singleLine = true
                    )
                    
                    OutlinedTextField(
                        value = confirmPassword,
                        onValueChange = {
                            confirmPassword = it
                            passwordError = ""
                        },
                        label = { Text("Confirm Password *") },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Default.Lock, null) },
                        trailingIcon = {
                            IconButton(onClick = { confirmPasswordVisible = !confirmPasswordVisible }) {
                                Icon(
                                    if (confirmPasswordVisible) Icons.Default.Info else Icons.Default.Lock,
                                    contentDescription = if (confirmPasswordVisible) "Hide password" else "Show password"
                                )
                            }
                        },
                        visualTransformation = if (confirmPasswordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                        isError = passwordError.isNotEmpty() && confirmPassword.isNotEmpty(),
                        singleLine = true
                    )
                    
                    Spacer(modifier = Modifier.height(8.dp))
                    
                    // Custom Fields Section
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Additional Fields (Optional)",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary
                        )
                        
                        FilledTonalButton(
                            onClick = {
                                customFields = customFields + Pair("", "")
                            },
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp)
                        ) {
                            Icon(
                                Icons.Default.Add,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Add Field", style = MaterialTheme.typography.labelMedium)
                        }
                    }
                    
                    // Display custom fields
                    customFields.forEachIndexed { index, field ->
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            colors = CardDefaults.cardColors(
                                containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f)
                            )
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = "Field ${index + 1}",
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.Bold
                                    )
                                    IconButton(
                                        onClick = {
                                            customFields = customFields.filterIndexed { i, _ -> i != index }
                                        },
                                        modifier = Modifier.size(32.dp)
                                    ) {
                                        Icon(
                                            Icons.Default.Close,
                                            contentDescription = "Remove field",
                                            modifier = Modifier.size(18.dp),
                                            tint = MaterialTheme.colorScheme.error
                                        )
                                    }
                                }
                                
                                OutlinedTextField(
                                    value = field.first,
                                    onValueChange = { newValue ->
                                        customFields = customFields.toMutableList().also {
                                            it[index] = newValue to field.second
                                        }
                                    },
                                    label = { Text("Field Name") },
                                    placeholder = { Text("e.g., Emergency Contact, Blood Type") },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )
                                
                                OutlinedTextField(
                                    value = field.second,
                                    onValueChange = { newValue ->
                                        customFields = customFields.toMutableList().also {
                                            it[index] = field.first to newValue
                                        }
                                    },
                                    label = { Text("Field Value") },
                                    placeholder = { Text("Enter value") },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )
                            }
                        }
                    }
                    
                    // Info Card
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.3f)
                        )
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                Icons.Default.Info,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Share username and password with the employee after creation",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
                            )
                        }
                    }
                }
                
                Spacer(modifier = Modifier.height(24.dp))
                
                // Action Buttons
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Button(
                        onClick = {
                            if (validateForm()) {
                                onCreate(
                                    fullName,
                                    email,
                                    password,
                                    employeeNumber.ifBlank { null },
                                    phone.ifBlank { null },
                                    nationalId.ifBlank { null },
                                    kraPin.ifBlank { null },
                                    nssfNumber.ifBlank { null },
                                    nhifNumber.ifBlank { null },
                                    bankAccountNumber.ifBlank { null },
                                    bankAccountName.ifBlank { null },
                                    bankName.ifBlank { null },
                                    position.ifBlank { null },
                                    department,
                                    grossSalary.toDoubleOrNull()
                                )
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(56.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MaterialTheme.colorScheme.primary
                        ),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Icon(Icons.Default.Check, contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Create Employee",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    
                    OutlinedButton(
                        onClick = onDismiss,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(56.dp),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Icon(Icons.Default.Close, contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Cancel",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EditEmployeeDialog(
    employee: User,
    onDismiss: () -> Unit,
    onUpdate: (String, String, String?, String?, String?, String?, String?, String?, String?, String?, String?, String?, String?, Double?) -> Unit
) {
    var fullName by remember { mutableStateOf(employee.name ?: "") }
    var employeeNumber by remember { mutableStateOf(employee.employeeNumber ?: "") }
    var email by remember { mutableStateOf(employee.email) }
    var phone by remember { mutableStateOf(employee.phone ?: "") }
    
    // Identification Documents
    var nationalId by remember { mutableStateOf(employee.nationalId ?: "") }
    var kraPin by remember { mutableStateOf(employee.kraPin ?: "") }
    
    // Financial & Statutory Documents
    var nssfNumber by remember { mutableStateOf(employee.nssfNumber ?: "") }
    var nhifNumber by remember { mutableStateOf(employee.nhifNumber ?: "") }
    var bankAccountNumber by remember { mutableStateOf(employee.bankAccountNumber ?: "") }
    var bankAccountName by remember { mutableStateOf(employee.bankAccountName ?: "") }
    var bankName by remember { mutableStateOf(employee.bankName ?: "") }
    
    // Position and Department
    var position by remember { mutableStateOf(employee.position ?: "") }
    var department by remember { mutableStateOf(employee.department ?: "") }
    
    // Salary
    var grossSalary by remember { mutableStateOf(employee.grossSalary?.toString() ?: "") }
    
    var nameError by remember { mutableStateOf("") }
    var emailError by remember { mutableStateOf("") }
    
    val scrollState = rememberScrollState()
    
    fun validateForm(): Boolean {
        var isValid = true
        
        if (fullName.isBlank()) {
            nameError = "Full name is required"
            isValid = false
        } else {
            nameError = ""
        }
        
        if (email.isBlank()) {
            emailError = "Email is required"
            isValid = false
        } else if (!email.contains("@")) {
            emailError = "Invalid email format"
            isValid = false
        } else {
            emailError = ""
        }
        
        return isValid
    }
    
    AlertDialog(
        onDismissRequest = onDismiss,
        modifier = Modifier.fillMaxWidth()
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(28.dp),
            color = MaterialTheme.colorScheme.surface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(24.dp)
            ) {
                // Header
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            text = "Edit Employee",
                            style = MaterialTheme.typography.headlineSmall,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Update employee details",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                        )
                    }
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Default.Close, contentDescription = "Close")
                    }
                }
                
                Spacer(modifier = Modifier.height(24.dp))
                
                // Form Content
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 400.dp)
                        .verticalScroll(scrollState),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    // Personal Information
                    Text(
                        text = "Personal Information",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    
                    OutlinedTextField(
                        value = fullName,
                        onValueChange = {
                            fullName = it
                            nameError = ""
                        },
                        label = { Text("Full Name *") },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Default.Person, null) },
                        isError = nameError.isNotEmpty(),
                        supportingText = if (nameError.isNotEmpty()) {
                            { Text(nameError) }
                        } else null,
                        singleLine = true
                    )
                    
                    OutlinedTextField(
                        value = employeeNumber,
                        onValueChange = { employeeNumber = it },
                        label = { Text("Employee Number") },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Default.Info, null) },
                        placeholder = { Text("e.g., EMP001") },
                        singleLine = true
                    )
                    
                    OutlinedTextField(
                        value = email,
                        onValueChange = {
                            email = it
                            emailError = ""
                        },
                        label = { Text("Email Address *") },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Default.Email, null) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                        isError = emailError.isNotEmpty(),
                        supportingText = if (emailError.isNotEmpty()) {
                            { Text(emailError) }
                        } else null,
                        singleLine = true
                    )
                    
                    OutlinedTextField(
                        value = phone,
                        onValueChange = { phone = it },
                        label = { Text("Phone Number") },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Default.Phone, null) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                        singleLine = true
                    )
                    
                    Spacer(modifier = Modifier.height(8.dp))
                    
                    // Identification Documents
                    Text(
                        text = "Identification Documents",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
                        )
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            OutlinedTextField(
                                value = nationalId,
                                onValueChange = { nationalId = it },
                                label = { Text("National ID Number") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.AccountBox, null) },
                                singleLine = true
                            )
                            
                            OutlinedTextField(
                                value = kraPin,
                                onValueChange = { kraPin = it.uppercase() },
                                label = { Text("KRA PIN Number") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.AccountBox, null) },
                                singleLine = true
                            )
                        }
                    }
                    
                    Spacer(modifier = Modifier.height(8.dp))
                    
                    // Financial & Statutory Documents
                    Text(
                        text = "Financial & Statutory Documents",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
                        )
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            OutlinedTextField(
                                value = nssfNumber,
                                onValueChange = { nssfNumber = it },
                                label = { Text("NSSF Number") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.AccountBalance, null) },
                                singleLine = true
                            )
                            
                            OutlinedTextField(
                                value = nhifNumber,
                                onValueChange = { nhifNumber = it },
                                label = { Text("NHIF/SHA Number") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.LocalHospital, null) },
                                singleLine = true
                            )
                            
                            Text(
                                text = "Bank Account Details",
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(top = 4.dp)
                            )
                            
                            OutlinedTextField(
                                value = bankAccountNumber,
                                onValueChange = { bankAccountNumber = it },
                                label = { Text("Account Number") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.AccountBalance, null) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true
                            )
                            
                            OutlinedTextField(
                                value = bankAccountName,
                                onValueChange = { bankAccountName = it },
                                label = { Text("Account Name") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.Person, null) },
                                singleLine = true
                            )
                            
                            OutlinedTextField(
                                value = bankName,
                                onValueChange = { bankName = it },
                                label = { Text("Bank Name") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.AccountBalance, null) },
                                placeholder = { Text("e.g., KCB, Equity Bank") },
                                singleLine = true
                            )
                        }
                    }
                    
                    Spacer(modifier = Modifier.height(8.dp))
                    
                    // Position and Department
                    Text(
                        text = "Position & Department",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.2f)
                        )
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            OutlinedTextField(
                                value = position,
                                onValueChange = { position = it },
                                label = { Text("Position") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.Work, null) },
                                placeholder = { Text("e.g., Software Engineer") },
                                singleLine = true
                            )
                            
                            OutlinedTextField(
                                value = department,
                                onValueChange = { department = it },
                                label = { Text("Department") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.Domain, null) },
                                placeholder = { Text("e.g., Engineering") },
                                singleLine = true
                            )
                        }
                    }
                    
                    Spacer(modifier = Modifier.height(8.dp))
                    
                    // Salary Information
                    Text(
                        text = "Salary Information",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.3f)
                        )
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp)
                        ) {
                            OutlinedTextField(
                                value = grossSalary,
                                onValueChange = { value ->
                                    // Only allow numbers and decimal point
                                    if (value.isEmpty() || value.matches(Regex("^\\d*\\.?\\d*$"))) {
                                        grossSalary = value
                                    }
                                },
                                label = { Text("Gross Salary (Monthly)") },
                                placeholder = { Text("e.g., 50000.00") },
                                modifier = Modifier.fillMaxWidth(),
                                leadingIcon = { Icon(Icons.Default.AccountBalance, null) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                supportingText = { Text("Used for PAYE and payroll calculations") },
                                singleLine = true
                            )
                        }
                    }
                }
                
                Spacer(modifier = Modifier.height(24.dp))
                
                // Action Buttons
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Button(
                        onClick = {
                            if (validateForm()) {
                                onUpdate(
                                    fullName,
                                    email,
                                    employeeNumber.ifBlank { null },
                                    phone.ifBlank { null },
                                    nationalId.ifBlank { null },
                                    kraPin.ifBlank { null },
                                    nssfNumber.ifBlank { null },
                                    nhifNumber.ifBlank { null },
                                    bankAccountNumber.ifBlank { null },
                                    bankAccountName.ifBlank { null },
                                    bankName.ifBlank { null },
                                    position.ifBlank { null },
                                    department.ifBlank { null },
                                    grossSalary.toDoubleOrNull()
                                )
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(56.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MaterialTheme.colorScheme.primary
                        ),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Icon(Icons.Default.Check, contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Update Employee",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    
                    OutlinedButton(
                        onClick = onDismiss,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(56.dp),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Icon(Icons.Default.Close, contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Cancel",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Medium
                        )
                    }
                }
            }
        }
    }
}
