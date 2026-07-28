package com.workflex.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.core.view.WindowCompat
import androidx.lifecycle.lifecycleScope
import com.workflex.app.data.local.PreferencesManager
import com.workflex.app.data.repository.Result
import com.workflex.app.data.repository.WorkFlexRepository
import com.workflex.app.services.UpdateManager
import com.workflex.app.ui.theme.WorkFlexTheme
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.launch
import javax.inject.Inject

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    
    @Inject
    lateinit var repository: WorkFlexRepository
    
    @Inject
    lateinit var preferencesManager: PreferencesManager
    
    @Inject
    lateinit var updateManager: UpdateManager
    
    override fun onCreate(savedInstanceState: Bundle?) {
        // Configure window for edge-to-edge display (Android 15+ compatible)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        // Switch from splash theme to normal theme
        setTheme(R.style.Theme_WorkFlex)
        super.onCreate(savedInstanceState)
        
        // Check for app updates on startup and force a mandatory update if one is available
        updateManager.checkForUpdates(this)
        
        setContent {
            WorkFlexTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    WorkFlexApp()
                }
            }
        }
    }
    
    override fun onResume() {
        super.onResume()
        // Register listener for flexible in-app updates
        updateManager.registerInstallListener()
        // Check company status when app resumes
        lifecycleScope.launch {
            checkCompanyStatus()
        }
    }
    
    override fun onPause() {
        super.onPause()
        // Unregister listener when app is paused
        updateManager.unregisterInstallListener()
    }
    
    private suspend fun checkCompanyStatus() {
        when (val result = repository.checkCompanyStatus()) {
            is Result.Success -> {
                if (!result.data.isActive) {
                    // Company is deactivated, clear session and force restart
                    preferencesManager.clearAll()
                    recreate() // Restart activity to show login screen
                }
            }
            is Result.Error -> {
                // Silently fail - don't disrupt user experience for network errors
                // Only logout on explicit inactive status
            }
            else -> {}
        }
    }
}
