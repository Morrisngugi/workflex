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
import com.workpay.app.data.model.DayWorkingHours
import com.workpay.app.data.model.WorkingHours
import com.workpay.app.ui.hr.HRViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WorkingHoursScreen(
    viewModel: HRViewModel,
    onBack: () -> Unit
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var isEditMode by remember { mutableStateOf(false) }
    
    // Working hours state
    val daysOfWeek = listOf("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
    var workingHoursState by remember { mutableStateOf<Map<String, DayWorkingHours>>(emptyMap()) }
    
    // Load company info when screen opens
    LaunchedEffect(Unit) {
        viewModel.loadCompanyInfo()
    }
    
    // Update local state when company data loads
    LaunchedEffect(uiState.company) {
        uiState.company?.let {
            // Initialize working hours from company data
            workingHoursState = buildMap {
                it.workingHours?.monday?.let { day -> put("monday", day) }
                it.workingHours?.tuesday?.let { day -> put("tuesday", day) }
                it.workingHours?.wednesday?.let { day -> put("wednesday", day) }
                it.workingHours?.thursday?.let { day -> put("thursday", day) }
                it.workingHours?.friday?.let { day -> put("friday", day) }
                it.workingHours?.saturday?.let { day -> put("saturday", day) }
                it.workingHours?.sunday?.let { day -> put("sunday", day) }
            }.ifEmpty {
                // Default working hours if not set
                mapOf(
                    "monday" to DayWorkingHours("09:00", "17:00", true),
                    "tuesday" to DayWorkingHours("09:00", "17:00", true),
                    "wednesday" to DayWorkingHours("09:00", "17:00", true),
                    "thursday" to DayWorkingHours("09:00", "17:00", true),
                    "friday" to DayWorkingHours("09:00", "17:00", true),
                    "saturday" to DayWorkingHours("09:00", "13:00", false),
                    "sunday" to DayWorkingHours("09:00", "17:00", false)
                )
            }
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
                title = { Text("Working Hours") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Default.ArrowBack, "Back")
                    }
                },
                actions = {
                    if (isEditMode) {
                        TextButton(
                            onClick = {
                                val workingHours = WorkingHours(
                                    monday = workingHoursState["monday"],
                                    tuesday = workingHoursState["tuesday"],
                                    wednesday = workingHoursState["wednesday"],
                                    thursday = workingHoursState["thursday"],
                                    friday = workingHoursState["friday"],
                                    saturday = workingHoursState["saturday"],
                                    sunday = workingHoursState["sunday"]
                                )
                                viewModel.updateCompanyInfo(
                                    name = null,
                                    workingDays = null,
                                    workingHours = workingHours
                                )
                            },
                            enabled = !uiState.isLoading
                        ) {
                            Text("Save")
                        }
                        TextButton(
                            onClick = {
                                isEditMode = false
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
                
                // Working Hours Section
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text(
                            text = "Standard Working Hours",
                            style = MaterialTheme.typography.titleMedium
                        )
                        
                        Text(
                            text = "Configure the working hours for each day of the week. Weekends can be marked as non-working days.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        
                        Spacer(modifier = Modifier.height(8.dp))
                        
                        daysOfWeek.forEach { day ->
                            val dayHours = workingHoursState[day] ?: DayWorkingHours("09:00", "17:00", false)
                            
                            Column(
                                modifier = Modifier.fillMaxWidth(),
                                verticalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = day.replaceFirstChar { it.uppercase() },
                                        style = MaterialTheme.typography.bodyLarge,
                                        modifier = Modifier.weight(1f)
                                    )
                                    
                                    if (isEditMode) {
                                        Switch(
                                            checked = dayHours.enabled,
                                            onCheckedChange = { enabled ->
                                                workingHoursState = workingHoursState.toMutableMap().apply {
                                                    put(day, dayHours.copy(enabled = enabled))
                                                }
                                            }
                                        )
                                    } else {
                                        Text(
                                            text = if (dayHours.enabled) "Working Day" else "Off",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = if (dayHours.enabled) 
                                                MaterialTheme.colorScheme.primary 
                                            else 
                                                MaterialTheme.colorScheme.outline
                                        )
                                    }
                                }
                                
                                if (dayHours.enabled) {
                                    if (isEditMode) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(start = 16.dp),
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            OutlinedTextField(
                                                value = dayHours.start,
                                                onValueChange = { start ->
                                                    workingHoursState = workingHoursState.toMutableMap().apply {
                                                        put(day, dayHours.copy(start = start))
                                                    }
                                                },
                                                label = { Text("Start") },
                                                modifier = Modifier.weight(1f),
                                                singleLine = true,
                                                placeholder = { Text("09:00") }
                                            )
                                            
                                            Text("to", style = MaterialTheme.typography.bodyMedium)
                                            
                                            OutlinedTextField(
                                                value = dayHours.end,
                                                onValueChange = { end ->
                                                    workingHoursState = workingHoursState.toMutableMap().apply {
                                                        put(day, dayHours.copy(end = end))
                                                    }
                                                },
                                                label = { Text("End") },
                                                modifier = Modifier.weight(1f),
                                                singleLine = true,
                                                placeholder = { Text("17:00") }
                                            )
                                        }
                                    } else {
                                        Text(
                                            text = "${dayHours.start} - ${dayHours.end}",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.padding(start = 16.dp, top = 4.dp)
                                        )
                                    }
                                }
                                
                                if (day != "sunday") {
                                    Divider(modifier = Modifier.padding(vertical = 4.dp))
                                }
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
