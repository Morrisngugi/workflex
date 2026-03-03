package com.workflex.app.ui.employee.notifications

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.workflex.app.data.model.Notification
import com.workflex.app.ui.employee.EmployeeViewModel
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EmployeeNotificationsScreen(
    viewModel: EmployeeViewModel,
    onBack: () -> Unit,
    onNavigateToPayslips: () -> Unit = {}
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var selectedNotification by remember { mutableStateOf<Notification?>(null) }
    
    // Reload notifications when screen opens
    LaunchedEffect(Unit) {
        viewModel.loadNotifications()
    }
    
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Notifications") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Default.ArrowBack, "Back")
                    }
                },
                actions = {
                    if (uiState.notifications.any { !it.isRead }) {
                        TextButton(
                            onClick = { viewModel.markAllNotificationsAsRead() }
                        ) {
                            Text("Mark all as read")
                        }
                    }
                }
            )
        }
    ) { padding ->
        if (uiState.notifications.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        Icons.Default.Notifications,
                        contentDescription = null,
                        modifier = Modifier.size(64.dp),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Text(
                        "No notifications",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Text(
                        "You're all caught up!",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                // Sort notifications: unread first (new), then by creation date
                val sortedNotifications = uiState.notifications.sortedWith(
                    compareBy<Notification> { it.isRead }
                        .thenByDescending { it.createdAt }
                )
                
                items(sortedNotifications) { notification ->
                    NotificationCard(
                        notification = notification,
                        onClick = { selectedNotification = notification },
                        onMarkAsRead = { viewModel.markNotificationAsRead(notification.id) }
                    )
                }
            }
        }
    }
    
    // Show detail dialog when notification is selected
    if (selectedNotification != null) {
        NotificationDetailDialog(
            notification = selectedNotification!!,
            onDismiss = { selectedNotification = null },
            onMarkAsRead = { 
                if (!selectedNotification!!.isRead) {
                    viewModel.markNotificationAsRead(selectedNotification!!.id)
                }
            },
            onNavigateToPayslips = {
                selectedNotification = null
                onNavigateToPayslips()
            }
        )
    }
}

@Composable
fun NotificationCard(
    notification: Notification,
    onClick: () -> Unit,
    onMarkAsRead: () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
        colors = CardDefaults.cardColors(
            containerColor = if (notification.isRead) {
                MaterialTheme.colorScheme.surface
            } else {
                // Darker color for unread
                MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.5f)
            }
        ),
        elevation = CardDefaults.cardElevation(
            defaultElevation = if (notification.isRead) 1.dp else 4.dp
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            // Unread indicator dot
            if (!notification.isRead) {
                Surface(
                    color = MaterialTheme.colorScheme.primary,
                    shape = RoundedCornerShape(50.dp),
                    modifier = Modifier.size(8.dp)
                ) {}
            }
            
            // Notification icon based on type
            Surface(
                color = when (notification.type?.lowercase() ?: "info") {
                    "error" -> MaterialTheme.colorScheme.errorContainer
                    "warning" -> MaterialTheme.colorScheme.tertiaryContainer
                    "success" -> MaterialTheme.colorScheme.primaryContainer
                    else -> MaterialTheme.colorScheme.secondaryContainer
                },
                shape = MaterialTheme.shapes.small,
                modifier = Modifier.size(40.dp)
            ) {
                Box(
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = when (notification.type?.lowercase() ?: "info") {
                            "error" -> Icons.Default.Error
                            "warning" -> Icons.Default.Warning
                            "success" -> Icons.Default.CheckCircle
                            else -> Icons.Default.Info
                        },
                        contentDescription = null,
                        tint = when (notification.type?.lowercase() ?: "info") {
                            "error" -> MaterialTheme.colorScheme.onErrorContainer
                            "warning" -> MaterialTheme.colorScheme.onTertiaryContainer
                            "success" -> MaterialTheme.colorScheme.onPrimaryContainer
                            else -> MaterialTheme.colorScheme.onSecondaryContainer
                        },
                        modifier = Modifier.size(24.dp)
                    )
                }
            }
            
            // Notification content
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text(
                    text = notification.title,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = if (notification.isRead) FontWeight.Normal else FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurface
                )
                Text(
                    text = notification.message,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
            
            // Mark as read button
            if (!notification.isRead) {
                IconButton(
                    onClick = onMarkAsRead,
                    modifier = Modifier.size(40.dp)
                ) {
                    Icon(
                        Icons.Default.Done,
                        contentDescription = "Mark as read",
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(20.dp)
                    )
                }
            }
        }
    }
}

@Composable
fun NotificationDetailDialog(
    notification: Notification,
    onDismiss: () -> Unit,
    onMarkAsRead: () -> Unit,
    onNavigateToPayslips: () -> Unit = {}
) {
    // Auto-mark as read when dialog opens
    LaunchedEffect(notification.id) {
        onMarkAsRead()
    }
    
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(
            usePlatformDefaultWidth = false
        )
    ) {
        Card(
            modifier = Modifier
                .fillMaxWidth(0.9f)
                .padding(16.dp),
            shape = RoundedCornerShape(12.dp)
        ) {
            Column(
                modifier = Modifier.fillMaxWidth()
            ) {
                // Colored header based on notification type
                Surface(
                    color = when (notification.type?.lowercase() ?: "info") {
                        "error" -> MaterialTheme.colorScheme.errorContainer
                        "warning" -> MaterialTheme.colorScheme.tertiaryContainer
                        "success" -> MaterialTheme.colorScheme.primaryContainer
                        else -> MaterialTheme.colorScheme.secondaryContainer
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(
                                imageVector = when (notification.type?.lowercase() ?: "info") {
                                    "error" -> Icons.Default.Error
                                    "warning" -> Icons.Default.Warning
                                    "success" -> Icons.Default.CheckCircle
                                    else -> Icons.Default.Info
                                },
                                contentDescription = null,
                                tint = when (notification.type?.lowercase() ?: "info") {
                                    "error" -> MaterialTheme.colorScheme.onErrorContainer
                                    "warning" -> MaterialTheme.colorScheme.onTertiaryContainer
                                    "success" -> MaterialTheme.colorScheme.onPrimaryContainer
                                    else -> MaterialTheme.colorScheme.onSecondaryContainer
                                },
                                modifier = Modifier.size(32.dp)
                            )
                            Column {
                                Text(
                                    text = notification.title ?: "Notification",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = when (notification.type?.lowercase() ?: "info") {
                                        "error" -> MaterialTheme.colorScheme.onErrorContainer
                                        "warning" -> MaterialTheme.colorScheme.onTertiaryContainer
                                        "success" -> MaterialTheme.colorScheme.onPrimaryContainer
                                        else -> MaterialTheme.colorScheme.onSecondaryContainer
                                    }
                                )
                                Text(
                                    text = formatNotificationDate(notification.createdAt ?: ""),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = when (notification.type?.lowercase() ?: "info") {
                                        "error" -> MaterialTheme.colorScheme.onErrorContainer.copy(alpha = 0.7f)
                                        "warning" -> MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = 0.7f)
                                        "success" -> MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.7f)
                                        else -> MaterialTheme.colorScheme.onSecondaryContainer.copy(alpha = 0.7f)
                                    }
                                )
                            }
                        }
                        IconButton(onClick = onDismiss) {
                            Icon(Icons.Default.Close, contentDescription = "Close")
                        }
                    }
                }
                
                // Metadata section
                Surface(
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        horizontalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        Column {
                            Text(
                                text = "Status",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Surface(
                                color = Color(0xFF4CAF50),
                                shape = RoundedCornerShape(4.dp)
                            ) {
                                Text(
                                    text = "Read",
                                    modifier = Modifier.padding(4.dp),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color.White
                                )
                            }
                        }
                        Column {
                            Text(
                                text = "Type",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Text(
                                text = (notification.type ?: "info").replaceFirstChar { it.uppercaseChar() },
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
                
                // Message content
                Surface(
                    color = MaterialTheme.colorScheme.background,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState())
                            .padding(16.dp)
                    ) {
                        Text(
                            text = notification.message ?: "No message",
                            style = MaterialTheme.typography.bodyMedium.copy(
                                lineHeight = MaterialTheme.typography.bodyMedium.lineHeight * 1.2f
                            ),
                            color = MaterialTheme.colorScheme.onSurface
                        )
                    }
                }
                
                // Action buttons
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.End)
                ) {
                    // Show "View Payslip" button if notification is payslip-related
                    if (notification.relatedType?.lowercase() == "payslip") {
                        Button(
                            onClick = onNavigateToPayslips,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = MaterialTheme.colorScheme.primary
                            )
                        ) {
                            Icon(
                                Icons.Default.Receipt,
                                contentDescription = "View Payslip",
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("View Payslip")
                        }
                    }
                    
                    // Close button
                    OutlinedButton(
                        onClick = onDismiss
                    ) {
                        Icon(
                            Icons.Default.Close,
                            contentDescription = "Close",
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Close")
                    }
                }
            }
        }
    }
}

private fun formatNotificationDate(dateString: String): String {
    return try {
        // Try to parse ISO format
        val zdt = ZonedDateTime.parse(dateString)
        val formatter = DateTimeFormatter.ofPattern("MMM dd, yyyy 'at' HH:mm")
        zdt.format(formatter)
    } catch (e: Exception) {
        try {
            // Fallback for simple format
            val parts = dateString.split("T")
            if (parts.isNotEmpty()) {
                parts[0]
            } else {
                dateString
            }
        } catch (e: Exception) {
            dateString
        }
    }
}
