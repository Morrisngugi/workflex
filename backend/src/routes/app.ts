import { Router } from 'express';

const router = Router();

/**
 * App version checking endpoint
 * Android app calls this to determine if an update is required
 * 
 * GET /api/app/version-check?version=6
 * 
 * Response:
 * {
 *   minVersionCode: 6,
 *   latestVersionCode: 8,
 *   forceUpdate: false,
 *   optional: false,
 *   message: "Update available",
 *   updateUrl: "https://play.google.com/store/apps/details?id=com.workflex.employee.com"
 * }
 */
router.get('/version-check', async (req, res) => {
  try {
    const clientVersionCode = req.query.version ? parseInt(req.query.version as string) : 0;
    
    // Current version info
    // Update these values when releasing new versions
    const minVersionCode = 6;        // v2.4 - oldest supported version
    const latestVersionCode = 6;     // v2.4 - current/latest version
    const currentVersionName = "2.4";
    
    // Determine if update is forced or optional
    // forceUpdate = true means app will not work, user MUST update
    // optional = true means app works but an update is available
    const forceUpdate = clientVersionCode < minVersionCode;
    const optional = clientVersionCode < latestVersionCode && !forceUpdate;
    
    // Build message based on version
    let message = "App is up to date";
    if (forceUpdate) {
      message = "Critical security update required. Please update to continue.";
    } else if (optional) {
      message = `New version ${currentVersionName} available with bug fixes and improvements.`;
    }
    
    const versionInfo = {
      minVersionCode,
      latestVersionCode,
      latestVersionName: currentVersionName,
      forceUpdate,
      optional,
      message,
      updateUrl: "https://play.google.com/store/apps/details?id=com.workflex.employee.com",
      releaseDate: "2026-03-12",
      // Optional: Include changelog
      changelog: "- Bug fixes and improvements"
    };
    
    res.json(versionInfo);
  } catch (error) {
    console.error('Error checking app version:', error);
    res.status(500).json({ 
      message: 'Version check failed',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

export default router;
