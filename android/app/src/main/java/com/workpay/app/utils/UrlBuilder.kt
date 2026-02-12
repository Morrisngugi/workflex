package com.workpay.app.utils

import com.workpay.app.BuildConfig

/**
 * Centralized URL builder to ensure consistent image URLs across the app.
 * 
 * Strategy:
 * - Backend stores relative paths: /uploads/profiles/filename, /uploads/logos/filename
 * - BuildConfig.BASE_URL points to API endpoint: https://workpay.onrender.com/api/
 * - This utility constructs full URLs by replacing /api/ with empty string
 * - Web frontend uses getImageBaseUrl() with the same logic
 * - Result: Consistent URLs accessible from both web and Android
 */
object UrlBuilder {
    
    /**
     * Get the base URL for accessing images/uploads (removes /api suffix)
     * Example: "https://workpay.onrender.com/api/" -> "https://workpay.onrender.com"
     */
    fun getImageBaseUrl(): String {
        return BuildConfig.BASE_URL
            .replace("/api/", "")
            .replace("/api", "")
            .trim('/')
    }
    
    /**
     * Build full URL for profile images
     * @param profileImagePath Absolute Cloudinary URL or relative path from backend
     * @return Full accessible URL (null if path is null)
     */
    fun getProfileImageUrl(profileImagePath: String?): String? {
        if (profileImagePath.isNullOrEmpty()) return null
        
        // If it's already an absolute URL (Cloudinary or http/https)
        if (profileImagePath.startsWith("http://") || profileImagePath.startsWith("https://")) {
            // If it's a Cloudinary URL, add format conversion for better compatibility
            // f_auto tells Cloudinary to choose the best format for the device
            if (profileImagePath.contains("res.cloudinary.com")) {
                return profileImagePath.replace("/image/upload/", "/image/upload/f_auto/")
            }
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
        
        // If it's already an absolute URL (Cloudinary or http/https)
        if (logoPath.startsWith("http://") || logoPath.startsWith("https://")) {
            // If it's a Cloudinary URL, add format conversion for better compatibility
            if (logoPath.contains("res.cloudinary.com")) {
                return logoPath.replace("/image/upload/", "/image/upload/f_auto/")
            }
            return logoPath
        }
        
        // Otherwise, construct from base URL (for relative paths)
        return "${getImageBaseUrl()}${logoPath}"
    }
}
