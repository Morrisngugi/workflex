package com.workflex.app.ui.auth

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.workflex.app.R

@Composable
fun LoginScreen(
    onLoginSuccess: (String) -> Unit,
    onChangePasswordRequired: () -> Unit,
    viewModel: LoginViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var showPassword by remember { mutableStateOf(false) }
    var showForgotDialog by remember { mutableStateOf(false) }
    var forgotEmail by remember { mutableStateOf("") }
    
    LaunchedEffect(uiState.isSuccess) {
        if (uiState.isSuccess && uiState.user != null && !uiState.showCompanySelector) {
            if (uiState.requiresPasswordChange) {
                // Redirect to password change screen
                onChangePasswordRequired()
            } else {
                // Normal login flow
                onLoginSuccess(uiState.user!!.role)
            }
        }
    }
    
    // Show organization selection if needed
    if (uiState.showCompanySelector && uiState.companies.isNotEmpty()) {
        OrganizationSelectionScreen(
            companies = uiState.companies,
            isLoading = uiState.isLoading,
            errorMessage = uiState.error,
            selectingCompanyId = uiState.selectingCompanyId,
            onSelectCompany = { companyId ->
                viewModel.loginWithCompany(
                    uiState.selectedEmail ?: "",
                    uiState.selectedPassword ?: "",
                    companyId
                )
            },
            onBack = {
                viewModel.dismissCompanySelector()
            }
        )
    } else {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(16.dp),
            contentAlignment = Alignment.Center
        ) {
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    // // Logo Image
                    // Image(
                    //     painter = painterResource(id = R.drawable.splash_screen),
                    //     contentDescription = "WorkFlex Logo",
                    //     modifier = Modifier
                    //         .size(120.dp)
                    //         .padding(bottom = 8.dp)
                    // )
                    
                    Text(
                        text = "WorkFlex",
                        style = MaterialTheme.typography.headlineLarge
                    )
                    
                    Text(
                        text = "Sign in to continue",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    
                    Spacer(modifier = Modifier.height(8.dp))
                    
                    OutlinedTextField(
                        value = email,
                        onValueChange = { email = it },
                        label = { Text("Email") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        enabled = !uiState.isLoading
                    )
                    
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text("Password") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            IconButton(onClick = { showPassword = !showPassword }) {
                                Icon(
                                    imageVector = if (showPassword) Icons.Default.Visibility else Icons.Default.VisibilityOff,
                                    contentDescription = if (showPassword) "Hide password" else "Show password"
                                )
                            }
                        },
                        enabled = !uiState.isLoading
                    )
                    
                    if (uiState.error != null) {
                        Text(
                            text = uiState.error!!,
                            color = MaterialTheme.colorScheme.error,
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                    
                    Button(
                        onClick = { viewModel.login(email, password) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp),
                        enabled = !uiState.isLoading && email.isNotBlank() && password.isNotBlank()
                    ) {
                        if (uiState.isLoading) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(24.dp),
                                color = MaterialTheme.colorScheme.onPrimary
                            )
                        } else {
                            Text("Sign In")
                        }
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    TextButton(
                        onClick = { showForgotDialog = true },
                        enabled = !uiState.isLoading
                    ) {
                        Text("Forgot Password?", color = MaterialTheme.colorScheme.primary)
                    }
                }
            }
        }
    }

    if (showForgotDialog) {
        AlertDialog(
            onDismissRequest = { showForgotDialog = false },
            confirmButton = {
                TextButton(onClick = {
                    // Use either typed email or current field
                    val emailToUse = if (forgotEmail.isNotBlank()) forgotEmail else email
                    viewModel.requestForgotPassword(emailToUse)
                }) {
                    if (uiState.forgotLoading) Text("Sending...") else Text("Send")
                }
            },
            dismissButton = {
                TextButton(onClick = { showForgotDialog = false }) { Text("Cancel") }
            },
            title = { Text("Reset Password") },
            text = {
                Column {
                    OutlinedTextField(
                        value = forgotEmail,
                        onValueChange = { forgotEmail = it },
                        label = { Text("Email") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    uiState.forgotError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                    uiState.forgotMessage?.let { Text(it, color = MaterialTheme.colorScheme.primary) }
                }
            }
        )
    }
}
