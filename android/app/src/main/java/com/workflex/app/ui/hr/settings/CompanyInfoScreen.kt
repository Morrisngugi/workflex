package com.workflex.app.ui.hr.settings

import android.Manifest
import android.net.Uri
import android.util.Log
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.workflex.app.BuildConfig
import com.workflex.app.ui.hr.HRViewModel
import com.workflex.app.utils.UrlBuilder
import kotlinx.coroutines.delay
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
        Log.d("LocationDebug", "Permission launcher callback - isGranted: $isGranted")
        if (isGranted) {
            Log.d("LocationDebug", "Permission granted, calling getCurrentLocation...")
            getCurrentLocation(context) { lat, lng ->
                Log.d("LocationDebug", "Location callback received: $lat, $lng")
                latitude = lat.toString()
                longitude = lng.toString()
                if (radiusMeters.isEmpty()) {
                    radiusMeters = "100"
                }
            }
        } else {
            Log.e("LocationDebug", "Permission denied by user")
        }
    }
    
    // Image picker launcher for logo
    val imagePicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia()
    ) { imageUri ->
        if (imageUri != null) {
            viewModel.uploadCompanyLogo(context, imageUri)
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
                                    model = UrlBuilder.getLogoUrl(companyLogo),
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
                        
                        // Upload button only in edit mode
                        if (isEditMode) {
                            Button(
                                onClick = {
                                    imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                                },
                                modifier = Modifier.fillMaxWidth(),
                                enabled = !uiState.isLoading
                            ) {
                                if (uiState.isLoading) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(18.dp),
                                        color = MaterialTheme.colorScheme.onPrimary,
                                        strokeWidth = 2.dp
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text("Uploading...")
                                } else {
                                    Icon(Icons.Default.PhotoCamera, "Select Logo", modifier = Modifier.size(18.dp))
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text("Select Logo")
                                }
                            }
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
fun ViewModeCard(uiState: com.workflex.app.ui.hr.HRUiState) {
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
    var isFetchingLocation by remember { mutableStateOf(false) }
    
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = "Clock In/Out Location",
                style = MaterialTheme.typography.titleMedium
            )
            
            // Location status
            if (latitude.isNotEmpty() && longitude.isNotEmpty()) {
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = MaterialTheme.colorScheme.primaryContainer
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            Icons.Default.LocationOn,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(20.dp)
                        )
                        Text(
                            text = "Lat: ${String.format("%.4f", latitude.toDoubleOrNull() ?: 0.0)}, Lng: ${String.format("%.4f", longitude.toDoubleOrNull() ?: 0.0)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onPrimaryContainer
                        )
                    }
                }
            }
            
            OutlinedTextField(
                value = latitude,
                onValueChange = onLatitudeChange,
                label = { Text("Latitude") },
                modifier = Modifier.fillMaxWidth(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                readOnly = false
            )
            
            OutlinedTextField(
                value = longitude,
                onValueChange = onLongitudeChange,
                label = { Text("Longitude") },
                modifier = Modifier.fillMaxWidth(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                readOnly = false
            )
            
            OutlinedTextField(
                value = radiusMeters,
                onValueChange = onRadiusChange,
                label = { Text("Radius (meters)") },
                modifier = Modifier.fillMaxWidth(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number)
            )
            
            Button(
                onClick = {
                    Log.d("LocationDebug", "Use Current Location button clicked")
                    isFetchingLocation = true
                    onUseCurrentLocation()
                },
                modifier = Modifier.fillMaxWidth(),
                enabled = !isFetchingLocation
            ) {
                if (isFetchingLocation) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        color = MaterialTheme.colorScheme.onPrimary,
                        strokeWidth = 2.dp
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Fetching Location...")
                } else {
                    Icon(Icons.Default.LocationOn, "Current Location", modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Use Current Location")
                }
            }
            
            // Reset fetching state when coordinates are updated
            LaunchedEffect(latitude, longitude) {
                if (latitude.isNotEmpty() && longitude.isNotEmpty() && isFetchingLocation) {
                    delay(500)
                    isFetchingLocation = false
                }
            }
        }
    }
}

@Composable
fun LocationInfoCard(location: com.workflex.app.data.model.ClockInLocation) {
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
    val TAG = "LocationDebug"
    
    // Check if permissions are granted
    val fineLocationPermission = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.ACCESS_FINE_LOCATION
    )
    val coarseLocationPermission = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.ACCESS_COARSE_LOCATION
    )
    
    Log.d(TAG, "Fine Location Permission: ${fineLocationPermission == android.content.pm.PackageManager.PERMISSION_GRANTED}")
    Log.d(TAG, "Coarse Location Permission: ${coarseLocationPermission == android.content.pm.PackageManager.PERMISSION_GRANTED}")
    
    if (fineLocationPermission != android.content.pm.PackageManager.PERMISSION_GRANTED &&
        coarseLocationPermission != android.content.pm.PackageManager.PERMISSION_GRANTED) {
        Log.e(TAG, "Location permissions not granted")
        return
    }
    
    try {
        val fusedLocationClient = LocationServices.getFusedLocationProviderClient(context)
        
        Log.d(TAG, "Requesting last location...")
        // First try to get last known location
        fusedLocationClient.lastLocation.addOnSuccessListener { location ->
            if (location != null) {
                Log.d(TAG, "Got last location: ${location.latitude}, ${location.longitude}")
                onLocationReceived(location.latitude, location.longitude)
            } else {
                Log.d(TAG, "Last location is null, requesting fresh location updates...")
                // If lastLocation is null, request location updates
                @Suppress("DEPRECATION")
                val locationRequest = com.google.android.gms.location.LocationRequest.create().apply {
                    priority = com.google.android.gms.location.LocationRequest.PRIORITY_HIGH_ACCURACY
                    numUpdates = 1
                    interval = 1000
                    fastestInterval = 500
                }
                
                val locationCallback = object : com.google.android.gms.location.LocationCallback() {
                    override fun onLocationResult(locationResult: com.google.android.gms.location.LocationResult) {
                        val gpsLocation = locationResult.lastLocation
                        if (gpsLocation != null) {
                            Log.d(TAG, "Got new location from callback: ${gpsLocation.latitude}, ${gpsLocation.longitude}")
                            onLocationReceived(gpsLocation.latitude, gpsLocation.longitude)
                            // Remove updates to stop listening
                            try {
                                fusedLocationClient.removeLocationUpdates(this)
                            } catch (e: Exception) {
                                Log.e(TAG, "Error removing location updates", e)
                            }
                        }
                    }
                }
                
                try {
                    Log.d(TAG, "Starting location updates...")
                    fusedLocationClient.requestLocationUpdates(
                        locationRequest,
                        locationCallback,
                        null
                    )
                } catch (e: SecurityException) {
                    Log.e(TAG, "SecurityException requesting location updates", e)
                }
            }
        }.addOnFailureListener { e ->
            Log.e(TAG, "Failed to get last location", e)
        }
    } catch (e: Exception) {
        Log.e(TAG, "Exception in getCurrentLocation", e)
    }
}
