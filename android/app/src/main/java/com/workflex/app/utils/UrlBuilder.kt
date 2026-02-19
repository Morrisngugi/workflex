package com.workflex.app.utils

import com.workflex.app.BuildConfig
import java.net.URLEncoder

/**
 * Centralized URL builder to ensure consistent image URLs across the app.
 * 
 * Strategy:
 * - Backend stores relative paths: /uploads/profiles/filename, /uploads/logos/filename
 * - BuildConfig.BASE_URL points to API endpoint: https://workflex.onrender.com/api/
 * - Cloudinary URLs are proxied through backend to avoid DNS resolution issues
 * - Result: Consistent URLs accessible from both web and Android
 */
object UrlBuilder {
    
    /**
     * Get the base URL for accessing images/uploads (removes /api suffix)
     * Example: "https://workflex.onrender.com/api/" -> "https://workflex.onrender.com"
     */
    fun getImageBaseUrl(): String {
        return BuildConfig.BASE_URL
            .replace("/api/", "")
            .replace("/api", "")
            .trim('/')
    }
    
    /**
     * Encode URL for use as query parameter
     */
    private fun encodeUrl(url: String): String {
        return URLEncoder.encode(url, "UTF-8")
    }
    
    /**
     * Build full URL for profile images
     * @param profileImagePath Absolute Cloudinary URL or relative path from backend
     * @return Full accessible URL (null if path is null)
     */
    fun getProfileImageUrl(profileImagePath: String?): String? {
        if (profileImagePath.isNullOrEmpty()) return null
        
        // If it's a Cloudinary URL, proxy through backend
        if (profileImagePath.contains("res.cloudinary.com")) {
            return "${getImageBaseUrl()}/api/images/proxy?url=${encodeUrl(profileImagePath)}"
        }
        
        // If it's already an absolute URL (but not Cloudinary)
        if (profileImagePath.startsWith("http://") || profileImagePath.startsWith("https://")) {
            return profileImagePath
        }
        
        // Otherwise, construct from base URL (for relative paths)
        return "${getImageBaseUrl()}${profileImagePath}"
    }
    
    /**
     * Build full URL for company logos
     * @param logoPath Absolute Cloudinary URL or relative path from backend
     * @return Full accessible URL, or empty string if null
     */
    fun getLogoUrl(logoPath: String?): String {
        if (logoPath.isNullOrEmpty()) return ""
        
        // If it's a Cloudinary URL, proxy through backend
        if (logoPath.contains("res.cloudinary.com")) {
            return "${getImageBaseUrl()}/api/images/proxy?url=${encodeUrl(logoPath)}"
        }
        
        // If it's already an absolute URL (but not Cloudinary)
        if (logoPath.startsWith("http://") || logoPath.startsWith("https://")) {
            return logoPath
        }
        
        // Otherwise, construct from base URL (for relative paths)
        return "${getImageBaseUrl()}${logoPath}"
    }
}
