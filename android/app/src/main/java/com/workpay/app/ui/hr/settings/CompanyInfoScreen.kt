package com.workpay.app.ui.hr.settings

import android.Manifest
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.google.android.gms.location.LocationServices
import com.workpay.app.BuildConfig
import com.workpay.app.ui.hr.HRViewModel
import kotlin.math.*

data class ClockInLocation(
    val latitude: Double = 0.0,
    val longitude: Double = 0.0,
    val radiusMeters: Double = 100.0
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CompanyInfoScreen(
    viewModel: HRViewModel,
    onBack: () -> Unit
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    
    var isEditMode by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var isSaving by remember { mutableStateOf(false) }
    var latitude by remember { mutableStateOf("") }
    var longitude by remember { mutableStateOf("") }
    var radiusMeters by remember { mutableStateOf("") }
    
    // Location permission launcher
    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { isGranted ->
        if (isGranted) {
            getCurrentLocation(context) { lat, lng ->
                latitude = lat.toString()
                longitude = lng.toString()
                if (radiusMeters.isEmpty()) {
                    radiusMeters = "100"
                }
            }
        }
    }
    
    // Load company info when screen opens
    LaunchedEffect(Unit) {
        viewModel.loadCompanyInfo()
    }
    
    // Update form fields when company data loads
    LaunchedEffect(uiState.company) {
        uiState.company?.let {
            name = it.name
            it.clockInLocation?.let { location ->
                latitude = location.latitude.toString()
                longitude = location.longitude.toString()
                radiusMeters = location.radiusMeters.toString()
            }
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
                    if (!isEditMode) {
                        IconButton(onClick = { isEditMode = true }) {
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
                if (isEditMode) {
                    EditModeCard(
                        name = name,
                        onNameChange = { name = it }
                    )
                    
                    // Location section in edit mode
                    LocationCard(
                        latitude = latitude,
                        onLatitudeChange = { latitude = it },
                        longitude = longitude,
                        onLongitudeChange = { longitude = it },
                        radiusMeters = radiusMeters,
                        onRadiusChange = { radiusMeters = it },
                        onUseCurrentLocation = {
                            permissionLauncher.launch(Manifest.permission.ACCESS_FINE_LOCATION)
                        }
                    )
                } else {
                    ViewModeCard(uiState = uiState)
                    
                    // Display clock in location in view mode
                    uiState.company?.clockInLocation?.let { location ->
                        LocationInfoCard(location = location)
                    }
                }
                
                // Company Logo
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = "Company Logo",
                            style = MaterialTheme.typography.titleMedium
                        )
                        
                        val companyLogo = uiState.company?.logo
                        if (companyLogo != null) {
                            Card(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(120.dp)
                            ) {
                                AsyncImage(
                                    model = "${BuildConfig.BASE_URL.replace("/api/", "")}$companyLogo",
                                    contentDescription = "Company Logo",
                                    modifier = Modifier.fillMaxSize(),
                                    contentScale = ContentScale.Fit
                                )
                            }
                        } else {
                            Text(
                                text = "No logo uploaded",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(vertical = 8.dp)
                            )
                        }
                    }
                }
                
                if (isEditMode) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 16.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Button(
                            onClick = {
                                isEditMode = false
                                name = uiState.company?.name ?: ""
                                uiState.company?.clockInLocation?.let { location ->
                                    latitude = location.latitude.toString()
                                    longitude = location.longitude.toString()
                                    radiusMeters = location.radiusMeters.toString()
                                }
                            },
                            modifier = Modifier.weight(1f),
                            colors = ButtonDefaults.outlinedButtonColors()
                        ) {
                            Text("Cancel")
                        }
                        Button(
                            onClick = {
                                isSaving = true
                                val clockInLocation = if (latitude.isNotEmpty() && longitude.isNotEmpty() && radiusMeters.isNotEmpty()) {
                                    try {
                                        ClockInLocation(
                                            latitude = latitude.toDouble(),
                                            longitude = longitude.toDouble(),
                                            radiusMeters = radiusMeters.toDouble()
                                        )
                                    } catch (e: Exception) {
                                        null
                                    }
                                } else {
                                    null
                                }
                                viewModel.updateCompanyInfoWithLocation(name, emptyList(), clockInLocation)
                                isEditMode = false
                                isSaving = false
                            },
                            modifier = Modifier.weight(1f),
                            enabled = !isSaving
                        ) {
                            if (isSaving) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(16.dp),
                                    color = MaterialTheme.colorScheme.onPrimary,
                                    strokeWidth = 2.dp
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                            }
                            Text("Save")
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

@Composable
fun ViewModeCard(uiState: com.workpay.app.ui.hr.HRUiState) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            InfoField("Company Name", uiState.company?.name ?: "N/A")
            
            // Status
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
}

@Composable
fun EditModeCard(
    name: String,
    onNameChange: (String) -> Unit
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            OutlinedTextField(
                value = name,
                onValueChange = onNameChange,
                label = { Text("Company Name") },
                modifier = Modifier.fillMaxWidth()
            )
        }
    }
}

@Composable
fun InfoField(label: String, value: String) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface
        )
    }
}

@Composable
fun LocationCard(
    latitude: String,
    onLatitudeChange: (String) -> Unit,
    longitude: String,
    onLongitudeChange: (String) -> Unit,
    radiusMeters: String,
    onRadiusChange: (String) -> Unit,
    onUseCurrentLocation: () -> Unit
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = "Clock In/Out Location",
                style = MaterialTheme.typography.titleMedium
            )
            
            OutlinedTextField(
                value = latitude,
                onValueChange = onLatitudeChange,
                label = { Text("Latitude") },
                modifier = Modifier.fillMaxWidth(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number)
            )
            
            OutlinedTextField(
                value = longitude,
                onValueChange = onLongitudeChange,
                label = { Text("Longitude") },
                modifier = Modifier.fillMaxWidth(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number)
            )
            
            OutlinedTextField(
                value = radiusMeters,
                onValueChange = onRadiusChange,
                label = { Text("Radius (meters)") },
                modifier = Modifier.fillMaxWidth(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number)
            )
            
            Button(
                onClick = onUseCurrentLocation,
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(Icons.Default.LocationOn, "Current Location", modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text("Use Current Location")
            }
        }
    }
}

@Composable
fun LocationInfoCard(location: com.workpay.app.data.model.ClockInLocation) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(
                text = "Clock In/Out Location",
                style = MaterialTheme.typography.titleMedium
            )
            
            InfoField("Latitude", String.format("%.6f", location.latitude))
            InfoField("Longitude", String.format("%.6f", location.longitude))
            InfoField("Radius", "${location.radiusMeters.toInt()} meters")
        }
    }
}

fun getCurrentLocation(context: android.content.Context, onLocationReceived: (Double, Double) -> Unit) {
    try {
        val fusedLocationClient = LocationServices.getFusedLocationProviderClient(context)
        fusedLocationClient.lastLocation.addOnSuccessListener { location ->
            if (location != null) {
                onLocationReceived(location.latitude, location.longitude)
            }
        }
    } catch (e: SecurityException) {
        e.printStackTrace()
    }
}