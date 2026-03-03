package com.workflex.app.ui.management

import android.content.Context
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.workflex.app.data.model.ClockInLocation
import com.workflex.app.data.model.Company
import com.workflex.app.utils.UrlBuilder

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CompanyInfoEditDialog(
    company: Company,
    onDismiss: () -> Unit,
    onSave: (logoUri: Uri?, clockInLocation: ClockInLocation?) -> Unit
) {
    var selectedLogoUri by remember { mutableStateOf<Uri?>(null) }
    var latitude by remember { mutableStateOf(company.clockInLocation?.latitude?.toString() ?: "") }
    var longitude by remember { mutableStateOf(company.clockInLocation?.longitude?.toString() ?: "") }
    var radiusMeters by remember { mutableStateOf(company.clockInLocation?.radiusMeters?.toString() ?: "100") }
    
    val context = LocalContext.current
    val imagePickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        selectedLogoUri = uri
    }
    
    AlertDialog(
        onDismissRequest = onDismiss,
        modifier = Modifier.fillMaxWidth()
    ) {
        Surface(
            shape = MaterialTheme.shapes.large,
            tonalElevation = 6.dp
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(24.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                // Header
                Text(
                    text = "Edit Company Information",
                    style = MaterialTheme.typography.headlineSmall
                )
                
                Divider()
                
                // Company Logo Section
                Text(
                    text = "Company Logo",
                    style = MaterialTheme.typography.titleMedium
                )
                
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    // Current/Selected Logo Preview
                    Card(
                        modifier = Modifier.size(80.dp),
                        shape = CircleShape
                    ) {
                        if (selectedLogoUri != null) {
                            AsyncImage(
                                model = selectedLogoUri,
                                contentDescription = "Selected Logo",
                                modifier = Modifier.fillMaxSize(),
                                contentScale = ContentScale.Crop
                            )
                        } else if (company.logo != null) {
                            AsyncImage(
                                model = UrlBuilder.getLogoUrl(company.logo),
                                contentDescription = "Current Logo",
                                modifier = Modifier.fillMaxSize(),
                                contentScale = ContentScale.Crop
                            )
                        } else {
                            Box(
                                modifier = Modifier.fillMaxSize(),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    Icons.Default.Business,
                                    contentDescription = null,
                                    modifier = Modifier.size(40.dp)
                                )
                            }
                        }
                    }
                    
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = { imagePickerLauncher.launch("image/*") },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Icon(Icons.Default.Upload, contentDescription = null)
                            Spacer(Modifier.width(8.dp))
                            Text("Choose Logo")
                        }
                        
                        if (selectedLogoUri != null) {
                            Text(
                                text = "New logo selected",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                    }
                }
                
                Divider()
                
                // Clock-In Location Section
                Text(
                    text = "Clock-In Location",
                    style = MaterialTheme.typography.titleMedium
                )
                
                Text(
                    text = "Set the allowed location and radius for employee clock-in",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                
                OutlinedTextField(
                    value = latitude,
                    onValueChange = { latitude = it },
                    label = { Text("Latitude") },
                    modifier = Modifier.fillMaxWidth(),
                    leadingIcon = {
                        Icon(Icons.Default.LocationOn, contentDescription = null)
                    },
                    placeholder = { Text("e.g., -1.2921") }
                )
                
                OutlinedTextField(
                    value = longitude,
                    onValueChange = { longitude = it },
                    label = { Text("Longitude") },
                    modifier = Modifier.fillMaxWidth(),
                    leadingIcon = {
                        Icon(Icons.Default.LocationOn, contentDescription = null)
                    },
                    placeholder = { Text("e.g., 36.8219") }
                )
                
                OutlinedTextField(
                    value = radiusMeters,
                    onValueChange = { radiusMeters = it },
                    label = { Text("Radius (meters)") },
                    modifier = Modifier.fillMaxWidth(),
                    leadingIcon = {
                        Icon(Icons.Default.MyLocation, contentDescription = null)
                    },
                    placeholder = { Text("e.g., 100") }
                )
                
                // GPS Helper Button
                OutlinedButton(
                    onClick = { /* TODO: Get current GPS location */ },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.GpsFixed, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Use Current Location")
                }
                
                Divider()
                
                // Action Buttons
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = onDismiss,
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Cancel")
                    }
                    
                    Button(
                        onClick = {
                            val location = if (latitude.isNotBlank() && longitude.isNotBlank()) {
                                ClockInLocation(
                                    latitude = latitude.toDoubleOrNull() ?: 0.0,
                                    longitude = longitude.toDoubleOrNull() ?: 0.0,
                                    radiusMeters = radiusMeters.toDoubleOrNull() ?: 100.0
                                )
                            } else null
                            
                            onSave(selectedLogoUri, location)
                        },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.Save, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text("Save")
                    }
                }
            }
        }
    }
}

@Composable
fun CompanyInfoCard(
    company: Company?,
    canEdit: Boolean,
    onEditClick: () -> Unit
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    // Company Logo
                    Card(
                        modifier = Modifier.size(48.dp),
                        shape = CircleShape
                    ) {
                        if (company?.logo != null) {
                            AsyncImage(
                                model = UrlBuilder.getLogoUrl(company.logo),
                                contentDescription = "Company Logo",
                                modifier = Modifier.fillMaxSize(),
                                contentScale = ContentScale.Crop
                            )
                        } else {
                            Box(
                                modifier = Modifier.fillMaxSize(),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    Icons.Default.Business,
                                    contentDescription = null
                                )
                            }
                        }
                    }
                    
                    Column {
                        Text(
                            text = company?.name ?: "Loading...",
                            style = MaterialTheme.typography.titleMedium
                        )
                        Text(
                            text = if (company?.isActive == true) "Active" else "Inactive",
                            style = MaterialTheme.typography.bodySmall,
                            color = if (company?.isActive == true) 
                                MaterialTheme.colorScheme.primary 
                            else 
                                MaterialTheme.colorScheme.error
                        )
                    }
                }
                
                if (canEdit) {
                    IconButton(onClick = onEditClick) {
                        Icon(
                            Icons.Default.Edit,
                            contentDescription = "Edit Company Info",
                            tint = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }
            
            Divider()
            
            // Clock-In Location Info
            if (company?.clockInLocation != null) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        Icons.Default.LocationOn,
                        contentDescription = null,
                        modifier = Modifier.size(20.dp),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Column {
                        Text(
                            text = "Clock-In Location Set",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            text = "Lat: ${company.clockInLocation.latitude}, " +
                                   "Long: ${company.clockInLocation.longitude} " +
                                   "(${company.clockInLocation.radiusMeters}m radius)",
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            } else {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        Icons.Default.Warning,
                        contentDescription = null,
                        modifier = Modifier.size(20.dp),
                        tint = MaterialTheme.colorScheme.error
                    )
                    Text(
                        text = "No clock-in location configured",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error
                    )
                }
            }
            
            if (!canEdit) {
                Text(
                    text = "Contact HR or Admin to update company information",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}
