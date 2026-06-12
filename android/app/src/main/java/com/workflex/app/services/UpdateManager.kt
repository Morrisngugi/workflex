package com.workflex.app.services

import android.app.Activity
import android.os.Build
import android.util.Log
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability
import com.google.android.play.core.tasks.Task
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Manages in-app updates for WorkFlex app.
 * Implements IMMEDIATE update flow for critical updates.
 * Non-critical updates use FLEXIBLE flow allowing background downloads.
 */
@Singleton
class UpdateManager @Inject constructor(
    private val appUpdateManager: AppUpdateManager
) {
    companion object {
        private const val TAG = "UpdateManager"
        const val UPDATE_REQUEST_CODE = 9001
    }

    private var installStateUpdatedListener: InstallStateUpdatedListener? = null

    fun checkForUpdates(activity: Activity, immediate: Boolean = false) {
        appUpdateManager.appUpdateInfo.addOnSuccessListener { appUpdateInfo ->
            when (appUpdateInfo.updateAvailability()) {
                // Check if update is available
                UpdateAvailability.UPDATE_AVAILABLE -> {
                    val updateType = if (immediate) AppUpdateType.IMMEDIATE else AppUpdateType.FLEXIBLE
                    
                    // For IMMEDIATE updates, install as soon as possible
                    // For FLEXIBLE updates, allow background download
                    val options = AppUpdateOptions.newBuilder(updateType)
                        .setAllowAssetPackDeletion(true)
                        .build()
                    
                    appUpdateManager.startUpdateFlow(appUpdateInfo, activity, options)
                    
                    Log.d(TAG, "Update available - Type: ${if (immediate) "IMMEDIATE" else "FLEXIBLE"}")
                }
                else -> {
                    Log.d(TAG, "No update available")
                }
            }
            
            // Check if update is already downloaded and ready to install
            if (appUpdateInfo.installStatus() == InstallStatus.DOWNLOADED) {
                Log.d(TAG, "Update downloaded, ready to complete installation")
                completeUpdateIfDownloaded()
            }
        }.addOnFailureListener { exception ->
            Log.e(TAG, "Failed to check for updates", exception)
        }
    }

    fun registerInstallListener() {
        try {
            installStateUpdatedListener = InstallStateUpdatedListener { state ->
                if (state.installStatus() == InstallStatus.DOWNLOADED) {
                    Log.d(TAG, "Update downloaded successfully")
                    completeUpdateIfDownloaded()
                }
            }
            // Android 12+ requires proper broadcast receiver flags
            // Google Play Core library handles this internally
            appUpdateManager.registerListener(installStateUpdatedListener!!)
            Log.d(TAG, "Install listener registered successfully")
        } catch (e: SecurityException) {
            // Android 12+ may throw SecurityException if broadcast receiver flags aren't properly set
            // This is a known issue with some versions of Google Play Core library
            Log.w(TAG, "Failed to register install listener (Android 12+ compatibility): ${e.message}")
            installStateUpdatedListener = null
        } catch (e: Exception) {
            Log.e(TAG, "Failed to register install listener", e)
            installStateUpdatedListener = null
        }
    }

    /**
     * Unregister install listener
     */
    fun unregisterInstallListener() {
        installStateUpdatedListener?.let {
            appUpdateManager.unregisterListener(it)
        }
    }

    /**
     * Complete update if it's already downloaded (for FLEXIBLE updates)
     */
    fun completeUpdateIfDownloaded() {
        try {
            appUpdateManager.completeUpdate()
        } catch (exception: Exception) {
            Log.e(TAG, "Failed to complete update", exception)
        }
    }

    /**
     * Force immediate update for critical releases
     * Call this for emergency security or critical bug fixes
     */
    fun forceImmediateUpdate(activity: Activity) {
        checkForUpdates(activity, immediate = true)
    }
}
