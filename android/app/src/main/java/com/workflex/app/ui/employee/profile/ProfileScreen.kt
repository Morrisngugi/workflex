package com.workflex.app.ui.employee.profile

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import android.net.Uri
import android.content.Context
import android.content.ContentResolver
import coil.compose.AsyncImage
import com.workflex.app.ui.employee.EmployeeViewModel
import com.workflex.app.utils.UrlBuilder
import java.io.File
import java.io.FileOutputStream
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.asRequestBody

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(
    viewModel: EmployeeViewModel,
    onLogout: () -> Unit,
    onNavigateToNotifications: () -> Unit = {}
) {
    // Auto-refresh notifications and leave balances when profile is opened
    LaunchedEffect(Unit) {
        viewModel.loadNotifications()
        viewModel.loadLeaveBalance()
    }
    var showPersonalInfoDialog by remember { mutableStateOf(false) }
    var showEditHeaderDialog by remember { mutableStateOf(false) }
    var showChangePasswordDialog by remember { mutableStateOf(false) }
    var showDocumentsDialog by remember { mutableStateOf(false) }
    val uiState by viewModel.uiState.collectAsState()
    val context = LocalContext.current
    
    // Image picker launcher - uploads immediately when selected
    val imagePickerLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri != null) {
            // Immediately upload the profile photo without requiring save button
            val imageFile = uriToFile(context, uri)
            val imagePart = imageFile?.let { file ->
                val requestBody = file.asRequestBody("image/*".toMediaType())
                MultipartBody.Part.createFormData("profileImage", file.name, requestBody)
            }
            if (imagePart != null) {
                // Upload with current profile data (no changes to other fields)
                viewModel.updateProfileWithImage(
                    uiState.userName,
                    uiState.userEmail,
                    uiState.userPhone,
                    imagePart
                )
            }
        }
    }
    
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
                userEmail = uiState.userEmail,
                userPhone = uiState.userPhone,
                profileImageUrl = uiState.userProfileImageUrl,
                onImageSelect = { imagePickerLauncher.launch("image/*") },
                onEditClick = { showEditHeaderDialog = true }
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
                        icon = Icons.Default.Description,
                        title = "Documents",
                        subtitle = "View your documents",
                        onClick = { showDocumentsDialog = true }
                    )
                    Divider()
                    ProfileMenuItem(
                        icon = Icons.Default.Notifications,
                        title = "Notifications",
                        subtitle = "Manage notifications preferences",
                        onClick = onNavigateToNotifications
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
                    // Name (read-only for employees)
                    OutlinedTextField(
                        value = editableName,
                        onValueChange = {},
                        label = { Text("Full Name") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        readOnly = true,
                        enabled = false,
                        colors = OutlinedTextFieldDefaults.colors(
                            disabledTextColor = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                            disabledBorderColor = MaterialTheme.colorScheme.outline.copy(alpha = 0.5f),
                            disabledLabelColor = MaterialTheme.colorScheme.onSurfaceVariant
                        ),
                        trailingIcon = {
                            Icon(
                                Icons.Default.Lock,
                                contentDescription = "Locked - Contact HR to update",
                                tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f),
                                modifier = Modifier.size(20.dp)
                            )
                        },
                        supportingText = {
                            Text(
                                text = "Contact HR to update your name",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f)
                            )
                        }
                    )
                    
                    // Email (editable)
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
                    
                    // Phone (editable)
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
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        // Annual Leave
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            colors = CardDefaults.cardColors(
                                containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.5f)
                            ),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Text(
                                    text = "Annual Leave",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontWeight = FontWeight.Bold
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column {
                                        Text(
                                            text = "Used",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                        Text(
                                            text = "${uiState.annualLeaveUsed} days",
                                            style = MaterialTheme.typography.titleMedium,
                                            fontWeight = FontWeight.Bold,
                                            color = MaterialTheme.colorScheme.error
                                        )
                                    }
                                    Column {
                                        Text(
                                            text = "Remaining",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                        Text(
                                            text = "${uiState.annualLeaveAvailable} days",
                                            style = MaterialTheme.typography.titleMedium,
                                            fontWeight = FontWeight.Bold,
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                    }
                                    Column {
                                        Text(
                                            text = "Total",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                        Text(
                                            text = "${uiState.annualLeaveTotal} days",
                                            style = MaterialTheme.typography.titleMedium,
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                }
                            }
                        }
                        
                        // Sick Leave
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            colors = CardDefaults.cardColors(
                                containerColor = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.3f)
                            ),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Text(
                                    text = "Sick Leave",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontWeight = FontWeight.Bold
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column {
                                        Text(
                                            text = "Used",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                        Text(
                                            text = "${uiState.sickLeaveUsed} days",
                                            style = MaterialTheme.typography.titleMedium,
                                            fontWeight = FontWeight.Bold,
                                            color = MaterialTheme.colorScheme.error
                                        )
                                    }
                                    Column {
                                        Text(
                                            text = "Remaining",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                        Text(
                                            text = "${uiState.sickLeaveAvailable} days",
                                            style = MaterialTheme.typography.titleMedium,
                                            fontWeight = FontWeight.Bold,
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                    }
                                    Column {
                                        Text(
                                            text = "Total",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                        Text(
                                            text = "${uiState.sickLeaveTotal} days",
                                            style = MaterialTheme.typography.titleMedium,
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                }
                            }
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
                        // Use original name since it's read-only, only update email and phone
                        viewModel.updateProfile(uiState.userName, editableEmail, editablePhone)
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
    
    if (showEditHeaderDialog) {
        var editableEmail by remember { mutableStateOf(uiState.userEmail) }
        var editablePhone by remember { mutableStateOf(uiState.userPhone) }
        var isEditingEmail by remember { mutableStateOf(false) }
        var isEditingPhone by remember { mutableStateOf(false) }
        
        AlertDialog(
            onDismissRequest = { showEditHeaderDialog = false },
            icon = {
                Icon(
                    Icons.Default.Edit,
                    contentDescription = null
                )
            },
            title = {
                Text("Edit Contact Information")
            },
            text = {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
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
                        viewModel.updateProfile(uiState.userName, editableEmail, editablePhone)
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
                    showEditHeaderDialog = false
                    viewModel.clearError()
                }) {
                    Text("Cancel")
                }
            }
        )
        
        LaunchedEffect(uiState.successMessage) {
            if (uiState.successMessage == "Profile updated successfully") {
                showEditHeaderDialog = false
                viewModel.clearMessages()
            }
        }
    }
    
    if (showChangePasswordDialog) {
        var oldPassword by remember { mutableStateOf("") }
        var newPassword by remember { mutableStateOf("") }
        var confirmPassword by remember { mutableStateOf("") }
        var localError by remember { mutableStateOf<String?>(null) }
        var showOldPassword by remember { mutableStateOf(false) }
        var showNewPassword by remember { mutableStateOf(false) }
        var showConfirmPassword by remember { mutableStateOf(false) }
        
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
                        visualTransformation = if (showOldPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            IconButton(onClick = { showOldPassword = !showOldPassword }) {
                                Icon(
                                    imageVector = if (showOldPassword) Icons.Default.Visibility else Icons.Default.VisibilityOff,
                                    contentDescription = if (showOldPassword) "Hide password" else "Show password"
                                )
                            }
                        }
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
                        visualTransformation = if (showNewPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            IconButton(onClick = { showNewPassword = !showNewPassword }) {
                                Icon(
                                    imageVector = if (showNewPassword) Icons.Default.Visibility else Icons.Default.VisibilityOff,
                                    contentDescription = if (showNewPassword) "Hide password" else "Show password"
                                )
                            }
                        },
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
                        visualTransformation = if (showConfirmPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            IconButton(onClick = { showConfirmPassword = !showConfirmPassword }) {
                                Icon(
                                    imageVector = if (showConfirmPassword) Icons.Default.Visibility else Icons.Default.VisibilityOff,
                                    contentDescription = if (showConfirmPassword) "Hide password" else "Show password"
                                )
                            }
                        }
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
    userEmail: String,
    userPhone: String,
    profileImageUrl: String? = null,
    onImageSelect: () -> Unit = {},
    onEditClick: () -> Unit = {}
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
            // Profile photo with clickable camera icon overlay
            Box(
                modifier = Modifier
                    .size(120.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.primary)
                    .clickable { onImageSelect() },
                contentAlignment = Alignment.Center
            ) {
                if (profileImageUrl != null) {
                    // Show uploaded image from server
                    AsyncImage(
                        model = UrlBuilder.getProfileImageUrl(profileImageUrl),
                        contentDescription = "Profile Photo",
                        modifier = Modifier
                            .size(120.dp)
                            .clip(CircleShape),
                        contentScale = ContentScale.Crop
                    )
                } else {
                    // Show initials
                    Text(
                        text = initials,
                        style = MaterialTheme.typography.displayMedium,
                        color = MaterialTheme.colorScheme.onPrimary,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
            
            Spacer(modifier = Modifier.height(16.dp))
            
            Text(
                text = userName.ifEmpty { "Employee" },
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onPrimaryContainer
            )
            
            Spacer(modifier = Modifier.height(4.dp))
            
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.weight(1f)
                ) {
                    Text(
                        text = userEmail,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.7f),
                        maxLines = 1
                    )
                    Text(
                        text = userPhone.ifEmpty { "No phone" },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.7f),
                        maxLines = 1
                    )
                }
                IconButton(
                    onClick = onEditClick,
                    modifier = Modifier.size(32.dp)
                ) {
                    Icon(
                        Icons.Default.Edit,
                        contentDescription = "Edit",
                        tint = MaterialTheme.colorScheme.onPrimaryContainer,
                        modifier = Modifier.size(20.dp)
                    )
                }
            }
            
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

/**
 * Convert a Uri to a File by reading from ContentResolver and writing to a temporary file
 */
fun uriToFile(context: Context, uri: Uri): File? {
    return try {
        val contentResolver: ContentResolver = context.contentResolver
        val fileName = "profile-image-${System.currentTimeMillis()}.jpg"
        val tempFile = File(context.cacheDir, fileName)
        
        contentResolver.openInputStream(uri)?.use { inputStream ->
            FileOutputStream(tempFile).use { outputStream ->
                inputStream.copyTo(outputStream)
            }
        }
        
        tempFile
    } catch (e: Exception) {
        e.printStackTrace()
        null
    }
}
