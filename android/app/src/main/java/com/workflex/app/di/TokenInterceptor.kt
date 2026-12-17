package com.workflex.app.di

import android.content.Context
import android.content.Intent
import android.util.Log
import com.google.gson.Gson
import com.workflex.app.BuildConfig
import com.workflex.app.MainActivity
import com.workflex.app.data.local.PreferencesManager
import com.workflex.app.data.model.RefreshTokenRequest
import com.workflex.app.data.model.RefreshTokenResponse
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.runBlocking
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import javax.inject.Inject

private const val TAG = "TokenInterceptor"

/**
 * TokenInterceptor - Handles token authentication and automatic refresh
 * 
 * Responsibilities:
 * 1. Automatically adds Bearer token to all API requests
 * 2. Detects 401 errors (expired/invalid tokens)
 * 3. Attempts to refresh token using refresh token if available
 * 4. Retries original request with new token
 * 5. Only clears credentials if refresh fails
 * 6. Redirects to login only when user must re-authenticate manually
 */
class TokenInterceptor @Inject constructor(
    @ApplicationContext private val context: Context,
    private val preferencesManager: PreferencesManager,
    private val gson: Gson
) : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        val originalRequest = chain.request()
        
        // Get current tokens synchronously using runBlocking
        val (accessToken, refreshToken) = runBlocking {
            try {
                val access = preferencesManager.accessToken.firstOrNull()
                val refresh = preferencesManager.refreshToken.firstOrNull()
                Pair(access ?: "", refresh ?: "")
            } catch (e: Exception) {
                Log.e(TAG, "Error retrieving tokens: ${e.message}")
                Pair("", "")
            }
        }

        // Add access token to request if available
        val requestWithToken = if (accessToken.isNotEmpty()) {
            originalRequest.newBuilder()
                .header("Authorization", "Bearer $accessToken")
                .build()
        } else {
            originalRequest
        }

        var response = chain.proceed(requestWithToken)

        // Handle 401 Unauthorized - try to refresh token
        if (response.code == 401 && refreshToken.isNotEmpty()) {
            Log.d(TAG, "Access token expired, attempting to refresh...")
            
            // Try to refresh the token
            val newAccessToken = attemptTokenRefresh(chain, refreshToken)
            
            if (newAccessToken != null && newAccessToken.isNotEmpty()) {
                Log.d(TAG, "Token refreshed successfully, retrying original request")
                
                // Retry original request with new token
                val retryRequest = originalRequest.newBuilder()
                    .header("Authorization", "Bearer $newAccessToken")
                    .build()
                
                response.close()
                return chain.proceed(retryRequest)
            } else {
                Log.d(TAG, "Token refresh failed, clearing credentials")
                // Refresh failed - clear tokens and redirect to login
                clearAndRedirectToLogin("Your session has expired. Please log in again.")
            }
        } else if (response.code == 401) {
            // 401 without ability to refresh - user must log in again
            Log.w(TAG, "Authentication failed without refresh token available")
            clearAndRedirectToLogin("Authentication failed. Please log in again.")
        } else if (response.code == 403) {
            // 403 Forbidden - user is authenticated but lacks permission, don't clear tokens
            Log.w(TAG, "Access denied. Insufficient permissions.")
        }

        return response
    }

    private fun attemptTokenRefresh(chain: Interceptor.Chain, refreshToken: String): String? {
        return try {
            // Create a manual HTTP request to the refresh endpoint
            val refreshRequest = RefreshTokenRequest(refreshToken)
            val jsonMediaType = "application/json; charset=utf-8".toMediaType()
            val requestBody = gson.toJson(refreshRequest).toRequestBody(jsonMediaType)
            
            val httpRequest = Request.Builder()
                .url("${BuildConfig.BASE_URL}auth/refresh")
                .post(requestBody)
                .build()
            
            val refreshResponse = chain.proceed(httpRequest)
            
            if (refreshResponse.isSuccessful) {
                val responseBody = refreshResponse.body?.string()
                val response = gson.fromJson(responseBody, RefreshTokenResponse::class.java)
                val newAccessToken = response.accessToken
                val newRefreshToken = response.refreshToken
                if (newAccessToken.isNullOrEmpty() || newRefreshToken.isNullOrEmpty()) {
                    return null
                }
                
                runBlocking {
                    preferencesManager.saveTokens(newAccessToken, newRefreshToken)
                }
                
                newAccessToken
            } else {
                null
            }
        } catch (e: Exception) {
            Log.e(TAG, "Token refresh failed: ${e.message}")
            null
        }
    }

    private fun clearAndRedirectToLogin(message: String) {
        // Clear cached credentials
        runBlocking {
            preferencesManager.clearAll()
        }

        // Redirect to login screen
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
            putExtra("redirect_message", message)
            putExtra("force_logout", true)
        }
        context.startActivity(intent)
    }
}

