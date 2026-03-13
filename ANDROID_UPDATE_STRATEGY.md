# Android App Update Strategies

## 3 Ways to Force App Updates After Play Store Release

### **Strategy 1: Google Play In-App Update API (RECOMMENDED)**
**Best for:** Most apps - automatic, built-in, works on all Play Store versions

**Pros:**
- Official Google solution, fully integrated with Play Store
- Flexible updates (download in background) and Immediate updates (force)
- No server-side work needed
- Works seamlessly on all devices with Play Store

**Cons:**
- Only works on devices with Google Play Services
- Requires Play Store enrollment

**How it works:**
1. Device checks Play Store periodically for new versions
2. You call `AppUpdateManager.startUpdateFlow()` to trigger update UI
3. User sees "Update available" dialog
4. For flexible updates: downloads in background, user approves restart
5. For immediate updates: blocks app usage until update is installed

**Implementation:**
```kotlin
// Add to build.gradle.kts
implementation("com.google.android.play:core:1.10.3")

// In MainActivity.kt or any Activity
private fun checkForUpdates() {
    val appUpdateManager = AppUpdateManagerFactory.create(this)
    val appUpdateInfoTask = appUpdateManager.appUpdateInfo
    
    appUpdateInfoTask.addOnCompleteListener { task ->
        if (task.isSuccessful) {
            val appUpdateInfo = task.result
            
            // For FLEXIBLE (background) updates:
            if (appUpdateInfo.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE &&
                appUpdateInfo.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE)) {
                appUpdateManager.startUpdateFlow(appUpdateInfo, this, AppUpdateType.FLEXIBLE, 2024)
            }
            
            // For IMMEDIATE (forced) updates:
            if (appUpdateInfo.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE &&
                appUpdateInfo.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)) {
                appUpdateManager.startUpdateFlow(appUpdateInfo, this, AppUpdateType.IMMEDIATE, 2024)
            }
        }
    }
}

// Call in onCreate() or onResume()
override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    checkForUpdates()
}
```

---

### **Strategy 2: Backend Version Check API (MOST CONTROL)**
**Best for:** Critical security updates, fine-grained control, non-Play-Store distributions

**Pros:**
- Complete control over update enforcement
- Works on any distribution (not just Play Store)
- Can enforce minimum version, optional updates, maintenance windows
- Can redirect users to different app stores
- Works even on devices without Play Store

**Cons:**
- Requires backend endpoint
- Need to maintain version database
- Must handle gracefully if app is too old to talk to backend

**How it works:**
1. App calls your backend API on startup: `GET /api/app/version-check`
2. Backend returns: `{ minVersionCode: 7, latestVersionCode: 8, forceUpdate: true, message: "..." }`
3. App compares local `BuildConfig.VERSION_CODE` with server response
4. If local < min, force user to update immediately
5. If local < latest and forceUpdate=true, show urgent update prompt
6. Otherwise, show optional update prompt

**Implementation (Backend):**

```typescript
// backend/src/routes/app.ts (Node.js example)
router.get('/version-check', async (req, res) => {
  try {
    const clientVersion = req.query.version ? parseInt(req.query.version as string) : 0;
    
    const versionInfo = {
      minVersionCode: 6,        // Version 2.4 - oldest supported
      latestVersionCode: 8,     // Version 2.6 - latest available
      latestVersionName: "2.6",
      releaseDate: "2026-03-12",
      forceUpdate: clientVersion < 7, // Force update only if < v2.5
      optional: clientVersion < 8,     // Suggest v2.6 if < v2.6
      message: clientVersion < 7 
        ? "Critical security update required" 
        : "New features available",
      updateUrl: "https://play.google.com/store/apps/details?id=com.workflex.employee.com",
      buildNumbersAffected: [1, 2, 3, 4, 5, 6] // Which versionCodes to force update
    };
    
    res.json(versionInfo);
  } catch (error) {
    res.status(500).json({ error: 'Version check failed' });
  }
});
```

**Implementation (Android):**

```kotlin
// In VersionManager.kt
fun checkVersionOnStartup(repository: WorkFlexRepository) {
    lifecycleScope.launch {
        try {
            val response = repository.checkAppVersion(BuildConfig.VERSION_CODE)
            
            if (response.forceUpdate) {
                showForcedUpdateDialog(response.message, response.updateUrl)
            } else if (response.optional) {
                showOptionalUpdateSnackbar(response.latestVersionName)
            }
        } catch (e: Exception) {
            // Silently fail - network error or backend issue
            Log.d("VersionCheck", "Version check failed: ${e.message}")
        }
    }
}

private fun showForcedUpdateDialog(message: String, updateUrl: String) {
    AlertDialog.Builder(this)
        .setTitle("Update Required")
        .setMessage(message)
        .setCancelable(false)
        .setPositiveButton("Update Now") { _, _ ->
            openPlayStore(updateUrl)
        }
        .show()
}

private fun showOptionalUpdateSnackbar(version: String) {
    Snackbar.make(binding.root, "Version $version available", Snackbar.LENGTH_LONG)
        .setAction("Update") { openPlayStore() }
        .show()
}

private fun openPlayStore(url: String = "https://play.google.com/store/apps/details?id=com.workflex.employee.com") {
    try {
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
    } catch (e: Exception) {
        Toast.makeText(this, "Cannot open Play Store", Toast.LENGTH_SHORT).show()
    }
}
```

---

### **Strategy 3: Background Work with WorkManager (AUTO UPDATES)**
**Best for:** Seamless updates with no user interaction

**Pros:**
- Updates happen silently in background
- No user interruption
- Works even when app is closed
- Battery and network aware

**Cons:**
- Cannot force update on older versions
- Cannot control exact timing
- Requires WorkManager library
- Device must have Google Play Services for automatic updates

**How it works:**
1. Schedule background work using `WorkManager`
2. Periodic task (daily/weekly) checks for updates
3. Triggers flexible update if available
4. Prompts user when ready (minimal interruption)

**Implementation:**

```kotlin
// Add to build.gradle.kts
implementation("androidx.work:work-runtime-ktx:2.8.1")

// Create worker class
class AppUpdateWorker(appContext: Context, params: WorkerParameters) : Worker(appContext, params) {
    override fun doWork(): Result {
        return try {
            val appUpdateManager = AppUpdateManagerFactory.create(applicationContext)
            var updateAvailable = false
            
            val task = appUpdateManager.appUpdateInfo
            task.addOnCompleteListener { result ->
                if (result.isSuccessful) {
                    val appUpdateInfo = result.result
                    if (appUpdateInfo.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE) {
                        updateAvailable = true
                    }
                }
            }
            
            Result.success()
        } catch (e: Exception) {
            Result.retry()
        }
    }
}

// Schedule in Application class
class WorkPayApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        
        // Schedule update check daily
        val updateCheckRequest = PeriodicWorkRequestBuilder<AppUpdateWorker>(
            1, TimeUnit.DAYS
        ).build()
        
        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
            "app_update_check",
            ExistingPeriodicWorkPolicy.KEEP,
            updateCheckRequest
        )
    }
}
```

---

## **Comparison Table**

| Strategy | Force Update | Background | Server Work | Play Store Only |
|----------|-------------|------------|------------|-----------------|
| In-App Update API | ✅ For immediate | ✅ Flexible | ❌ None | ✅ Yes |
| Backend API | ✅ Full control | ❌ Manual | ✅ Required | ❌ No |
| WorkManager Auto | ❌ Limited | ✅ Full | ❌ None | ✅ Yes |

---

## **Recommendation for WorkPay**

**Use Strategy 2 (Backend API) + Strategy 1 (In-App Update API)**

1. **On App Startup:** Call your backend `/api/app/version-check` endpoint
2. **If forced update needed:** Block app with alert → direct to Play Store
3. **If optional update:** Show gentle reminder with "Later" option
4. **On Play Store update:** Use In-App Update API for seamless experience

This gives you maximum control while leveraging Google's official APIs.

---

## **Version Code Strategy**

Increment version code for EVERY release:
- 1-5: Current production (v2.0-2.4)
- 6: Next release (v2.5)
- 7: Release after (v2.6)

Then in backend:
```
minVersionCode = 5  // All v2.0+ supported
minVersionCode = 6  // Force v2.5+ for security fix
minVersionCode = 7  // Force v2.6+ for critical bug
```
