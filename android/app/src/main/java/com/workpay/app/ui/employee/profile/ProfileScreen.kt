package com.workpay.app.ui.employee.profile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.workpay.app.ui.employee.EmployeeViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(viewModel: EmployeeViewModel, onLogout: () -> Unit) {
    // Auto-refresh notifications and leave balances when profile is opened
    LaunchedEffect(Unit) {
        viewModel.loadNotifications()
        viewModel.loadLeaveBalance()
    }
    var showNotificationsDialog by remember { mutableStateOf(false) }
    var showPersonalInfoDialog by remember { mutableStateOf(false) }
    var showPhoneDialog by remember { mutableStateOf(false) }
    var showChangePasswordDialog by remember { mutableStateOf(false) }
    var showDocumentsDialog by remember { mutableStateOf(false) }
    val uiState by viewModel.uiState.collectAsState()
    
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            ProfileHeaderCard(
                userName = uiState.userName,
                userEmail = uiState.userEmail
            )
        }
        
        item {
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surface
                ),
                shape = RoundedCornerShape(16.dp),
                elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    ProfileMenuItem(
                        icon = Icons.Default.Person,
                        title = "Personal Information",
                        subtitle = "View and edit your profile",
                        onClick = { showPersonalInfoDialog = true }
                    )
                    Divider()
                    ProfileMenuItem(
                        icon = Icons.Default.Phone,
                        title = "Phone",
                        subtitle = uiState.userPhone.ifEmpty { "Not provided" },
                        onClick = { showPhoneDialog = true }
                    )
                }
            }
        }
        
        item {
            Text(
                text = "Settings",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(vertical = 8.dp)
            )
        }
        
        item {
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surface
                ),
                shape = RoundedCornerShape(16.dp),
                elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    ProfileMenuItem(
                        icon = Icons.Default.Lock,
                        title = "Change Password",
                        subtitle = "Update your password",
                        onClick = { showChangePasswordDialog = true }
                    )
                    Divider()
                    ProfileMenuItem(
                        icon = Icons.Default.Add,
                        title = "Documents",
                        subtitle = "View your documents",
                        onClick = { showDocumentsDialog = true }
                    )
                    Divider()
                    ProfileMenuItem(
                        icon = Icons.Default.Notifications,
                        title = "Notifications",
                        subtitle = "Manage notifications preferences",
                        onClick = { showNotificationsDialog = true }
                    )
                    Divider()
                    ProfileMenuItem(
                        icon = Icons.Default.Info,
                        title = "About",
                        subtitle = "Version 1.0.0",
                        showArrow = false
                    )
                }
            }
        }
        
        item {
            Button(
                onClick = onLogout,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(56.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color(0xFFF44336)
                ),
                shape = RoundedCornerShape(16.dp)
            ) {
                Icon(Icons.Default.Logout, contentDescription = null)
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "Logout",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold
                )
            }
        }
    }
    
    if (showPersonalInfoDialog) {
        var editableName by remember { mutableStateOf(uiState.userName) }
        var editableEmail by remember { mutableStateOf(uiState.userEmail) }
        var editablePhone by remember { mutableStateOf(uiState.userPhone) }
        var isEditingName by remember { mutableStateOf(false) }
        var isEditingEmail by remember { mutableStateOf(false) }
        var isEditingPhone by remember { mutableStateOf(false) }
        
        AlertDialog(
            onDismissRequest = { showPersonalInfoDialog = false },
            icon = {
                Icon(
                    Icons.Default.Person,
                    contentDescription = null
                )
            },
            title = {
                Text("Personal Information")
            },
            text = {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    // Name
                    OutlinedTextField(
                        value = editableName,
                        onValueChange = { editableName = it },
                        label = { Text("Full Name") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        readOnly = !isEditingName,
                        trailingIcon = {
                            IconButton(onClick = { isEditingName = !isEditingName }) {
                                Icon(
                                    if (isEditingName) Icons.Default.Check else Icons.Default.Edit,
                                    contentDescription = if (isEditingName) "Done" else "Edit"
                                )
                            }
                        }
                    )
                    
                    // Email
                    OutlinedTextField(
                        value = editableEmail,
                        onValueChange = { editableEmail = it },
                        label = { Text("Email Address") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        readOnly = !isEditingEmail,
                        trailingIcon = {
                            IconButton(onClick = { isEditingEmail = !isEditingEmail }) {
                                Icon(
                                    if (isEditingEmail) Icons.Default.Check else Icons.Default.Edit,
                                    contentDescription = if (isEditingEmail) "Done" else "Edit"
                                )
                            }
                        }
                    )
                    
                    // Phone
                    OutlinedTextField(
                        value = editablePhone,
                        onValueChange = { editablePhone = it },
                        label = { Text("Phone Number") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        readOnly = !isEditingPhone,
                        trailingIcon = {
                            IconButton(onClick = { isEditingPhone = !isEditingPhone }) {
                                Icon(
                                    if (isEditingPhone) Icons.Default.Check else Icons.Default.Edit,
                                    contentDescription = if (isEditingPhone) "Done" else "Edit"
                                )
                            }
                        }
                    )
                    
                    Divider()
                    
                    // Role (read-only)
                    Column {
                        Text(
                            text = "Role",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            text = uiState.userRole.replaceFirstChar { it.uppercase() },
                            style = MaterialTheme.typography.bodyLarge,
                            fontWeight = FontWeight.Medium
                        )
                    }
                    
                    // Leave Balances (read-only)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Annual Leave",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Text(
                                text = "${uiState.annualLeaveTotal} days",
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.Medium
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Sick Leave",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Text(
                                text = "${uiState.sickLeaveTotal} days",
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.Medium
                            )
                        }
                    }
                    
                    uiState.error?.let { error ->
                        Text(
                            text = error,
                            color = MaterialTheme.colorScheme.error,
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.updateProfile(editableName, editableEmail, editablePhone)
                    },
                    enabled = !uiState.isLoading
                ) {
                    if (uiState.isLoading) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(16.dp),
                            strokeWidth = 2.dp
                        )
                    } else {
                        Text("Save")
                    }
                }
            },
            dismissButton = {
                TextButton(onClick = { 
                    showPersonalInfoDialog = false
                    viewModel.clearError()
                }) {
                    Text("Cancel")
                }
            }
        )
        
        LaunchedEffect(uiState.successMessage) {
            if (uiState.successMessage == "Profile updated successfully") {
                showPersonalInfoDialog = false
                viewModel.clearMessages()
            }
        }
    }
    
    if (showNotificationsDialog) {
        AlertDialog(
            onDismissRequest = { showNotificationsDialog = false },
            icon = {
                Icon(
                    Icons.Default.Notifications,
                    contentDescription = null
                )
            },
            title = {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Notifications")
                    if (uiState.unreadNotificationCount > 0) {
                        TextButton(onClick = { 
                            viewModel.markAllNotificationsAsRead()
                        }) {
                            Text("Mark all read", style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }
            },
            text = {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 500.dp)
                ) {
                    if (uiState.notifications.isEmpty()) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(32.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = "No notifications",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    } else {
                        // Table Header
                        Surface(
                            color = MaterialTheme.colorScheme.primaryContainer,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = "Status",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.weight(0.6f)
                                )
                                Text(
                                    text = "Notification",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.weight(2f)
                                )
                                Text(
                                    text = "Action",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.weight(0.8f)
                                )
                            }
                        }
                        
                        Divider()
                        
                        // Table Rows
                        LazyColumn(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(max = 400.dp)
                        ) {
                            items(uiState.notifications.size) { index ->
                                val notification = uiState.notifications[index]
                                Surface(
                                    color = if (notification.isRead) 
                                        Color.Transparent
                                    else 
                                        MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.1f),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(12.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        // Status Column
                                        Row(
                                            modifier = Modifier.weight(0.6f),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            if (!notification.isRead) {
                                                Surface(
                                                    shape = CircleShape,
                                                    color = MaterialTheme.colorScheme.primary,
                                                    modifier = Modifier.size(8.dp)
                                                ) {}
                                                Spacer(modifier = Modifier.width(4.dp))
                                            }
                                            Text(
                                                text = if (notification.isRead) "Read" else "New",
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = if (!notification.isRead) FontWeight.Bold else FontWeight.Normal,
                                                color = if (notification.isRead) 
                                                    MaterialTheme.colorScheme.onSurfaceVariant 
                                                else 
                                                    MaterialTheme.colorScheme.primary
                                            )
                                        }
                                        
                                        // Notification Content Column
                                        Column(
                                            modifier = Modifier.weight(2f)
                                        ) {
                                            Text(
                                                text = notification.title,
                                                style = MaterialTheme.typography.bodyMedium,
                                                fontWeight = if (!notification.isRead) FontWeight.Bold else FontWeight.Normal
                                            )
                                            Text(
                                                text = notification.message,
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                maxLines = 2
                                            )
                                        }
                                        
                                        // Action Column
                                        Box(
                                            modifier = Modifier.weight(0.8f),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            if (!notification.isRead) {
                                                TextButton(
                                                    onClick = { 
                                                        viewModel.markNotificationAsRead(notification.id)
                                                    }
                                                ) {
                                                    Text(
                                                        text = "Mark Read",
                                                        style = MaterialTheme.typography.labelSmall
                                                    )
                                                }
                                            } else {
                                                Icon(
                                                    Icons.Default.Check,
                                                    contentDescription = "Read",
                                                    tint = MaterialTheme.colorScheme.primary,
                                                    modifier = Modifier.size(20.dp)
                                                )
                                            }
                                        }
                                    }
                                }
                                
                                if (index < uiState.notifications.size - 1) {
                                    Divider()
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showNotificationsDialog = false }) {
                    Text("Close")
                }
            }
        )
    }
    
    if (showPhoneDialog) {
        var editablePhone by remember { mutableStateOf(uiState.userPhone) }
        var isEditing by remember { mutableStateOf(false) }
        
        AlertDialog(
            onDismissRequest = { showPhoneDialog = false },
            icon = {
                Icon(
                    Icons.Default.Phone,
                    contentDescription = null
                )
            },
            title = {
                Text("Phone Number")
            },
            text = {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    OutlinedTextField(
                        value = editablePhone,
                        onValueChange = { editablePhone = it },
                        label = { Text("Phone Number") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        readOnly = !isEditing,
                        trailingIcon = {
                            IconButton(onClick = { isEditing = !isEditing }) {
                                Icon(
                                    if (isEditing) Icons.Default.Check else Icons.Default.Edit,
                                    contentDescription = if (isEditing) "Done" else "Edit"
                                )
                            }
                        }
                    )
                    
                    uiState.error?.let { error ->
                        Text(
                            text = error,
                            color = MaterialTheme.colorScheme.error,
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.updateProfile(uiState.userName, uiState.userEmail, editablePhone)
                    },
                    enabled = !uiState.isLoading
                ) {
                    if (uiState.isLoading) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(16.dp),
                            strokeWidth = 2.dp
                        )
                    } else {
                        Text("Save")
                    }
                }
            },
            dismissButton = {
                TextButton(onClick = { 
                    showPhoneDialog = false
                    viewModel.clearError()
                }) {
                    Text("Cancel")
                }
            }
        )
        
        LaunchedEffect(uiState.successMessage) {
            if (uiState.successMessage == "Profile updated successfully") {
                showPhoneDialog = false
                viewModel.clearMessages()
            }
        }
    }
    
    if (showChangePasswordDialog) {
        var oldPassword by remember { mutableStateOf("") }
        var newPassword by remember { mutableStateOf("") }
        var confirmPassword by remember { mutableStateOf("") }
        var localError by remember { mutableStateOf<String?>(null) }
        
        fun validatePassword(): Boolean {
            return when {
                oldPassword.isEmpty() -> {
                    localError = "Please enter your current password"
                    false
                }
                newPassword.isEmpty() -> {
                    localError = "Please enter a new password"
                    false
                }
                confirmPassword.isEmpty() -> {
                    localError = "Please confirm your new password"
                    false
                }
                newPassword.length < 6 -> {
                    localError = "Password must be at least 6 characters long"
                    false
                }
                !newPassword.any { it.isUpperCase() } -> {
                    localError = "Password must contain at least one uppercase letter"
                    false
                }
                !newPassword.any { it.isDigit() } -> {
                    localError = "Password must contain at least one number"
                    false
                }
                newPassword != confirmPassword -> {
                    localError = "New password and confirm password do not match"
                    false
                }
                oldPassword == newPassword -> {
                    localError = "New password must be different from current password"
                    false
                }
                else -> {
                    localError = null
                    true
                }
            }
        }
        
        AlertDialog(
            onDismissRequest = { 
                showChangePasswordDialog = false
                localError = null
                viewModel.clearError()
            },
            icon = {
                Icon(
                    Icons.Default.Lock,
                    contentDescription = null
                )
            },
            title = {
                Text("Change Password")
            },
            text = {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    OutlinedTextField(
                        value = oldPassword,
                        onValueChange = { 
                            oldPassword = it
                            localError = null
                        },
                        label = { Text("Current Password") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation()
                    )
                    
                    OutlinedTextField(
                        value = newPassword,
                        onValueChange = { 
                            newPassword = it
                            localError = null
                        },
                        label = { Text("New Password") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation(),
                        supportingText = {
                            Text(
                                text = "At least 6 characters, 1 uppercase, 1 number",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    )
                    
                    OutlinedTextField(
                        value = confirmPassword,
                        onValueChange = { 
                            confirmPassword = it
                            localError = null
                        },
                        label = { Text("Confirm New Password") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation()
                    )
                    
                    // Show local validation error first, then backend error
                    val displayError = localError ?: uiState.error
                    displayError?.let { error ->
                        Text(
                            text = error,
                            color = MaterialTheme.colorScheme.error,
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        if (validatePassword()) {
                            viewModel.changePassword(uiState.userEmail, oldPassword, newPassword)
                        }
                    },
                    enabled = !uiState.isLoading && oldPassword.isNotEmpty() && newPassword.isNotEmpty() && confirmPassword.isNotEmpty()
                ) {
                    if (uiState.isLoading) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(16.dp),
                            strokeWidth = 2.dp
                        )
                    } else {
                        Text("Change Password")
                    }
                }
            },
            dismissButton = {
                TextButton(onClick = { 
                    showChangePasswordDialog = false
                    localError = null
                    viewModel.clearError()
                }) {
                    Text("Cancel")
                }
            }
        )
        
        LaunchedEffect(uiState.successMessage) {
            if (uiState.successMessage == "Password changed successfully") {
                showChangePasswordDialog = false
                viewModel.clearMessages()
            }
        }
    }
    
    if (showDocumentsDialog) {
        AlertDialog(
            onDismissRequest = { showDocumentsDialog = false },
            icon = {
                Icon(
                    Icons.Default.Add,
                    contentDescription = null
                )
            },
            title = {
                Text("My Documents")
            },
            text = {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    Text(
                        text = "No documents available",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(16.dp)
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { showDocumentsDialog = false }) {
                    Text("Close")
                }
            }
        )
    }
}

@Composable
fun ProfileHeaderCard(
    userName: String,
    userEmail: String
) {
    val initials = userName.split(" ")
        .mapNotNull { it.firstOrNull()?.toString() }
        .take(2)
        .joinToString("")
        .uppercase()
        .ifEmpty { "E" }
    
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.primaryContainer
        ),
        shape = RoundedCornerShape(16.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Box(
                modifier = Modifier
                    .size(100.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.primary),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = initials,
                    style = MaterialTheme.typography.displayMedium,
                    color = MaterialTheme.colorScheme.onPrimary,
                    fontWeight = FontWeight.Bold
                )
            }
            
            Spacer(modifier = Modifier.height(16.dp))
            
            Text(
                text = userName.ifEmpty { "Employee" },
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onPrimaryContainer
            )
            
            Spacer(modifier = Modifier.height(4.dp))
            
            Text(
                text = userEmail,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.7f)
            )
            
            Spacer(modifier = Modifier.height(8.dp))
            
            Surface(
                shape = RoundedCornerShape(8.dp),
                color = MaterialTheme.colorScheme.primary.copy(alpha = 0.2f)
            ) {
                Text(
                    text = "Software Engineer",
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onPrimaryContainer
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileMenuItem(
    icon: ImageVector,
    title: String,
    subtitle: String,
    onClick: () -> Unit = {},
    showArrow: Boolean = true
) {
    Surface(
        onClick = onClick,
        color = Color.Transparent
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(MaterialTheme.colorScheme.primaryContainer),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onPrimaryContainer,
                    modifier = Modifier.size(24.dp)
                )
            }
            
            Spacer(modifier = Modifier.width(16.dp))
            
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.Medium
                )
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                )
            }
            
            if (showArrow) {
                Icon(
                    Icons.Default.KeyboardArrowRight,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.4f)
                )
            }
        }
    }
}
