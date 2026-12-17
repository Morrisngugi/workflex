package com.workflex.app.data.local

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.google.gson.Gson
import com.workflex.app.data.model.User
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import javax.inject.Inject
import javax.inject.Singleton

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "workflex_prefs")

@Singleton
class PreferencesManager @Inject constructor(
    @ApplicationContext private val context: Context
) {
    
    private val gson = Gson()
    
    companion object {
        val ACCESS_TOKEN_KEY = stringPreferencesKey("access_token")
        val REFRESH_TOKEN_KEY = stringPreferencesKey("refresh_token")
        val TOKEN_KEY = stringPreferencesKey("auth_token") // Deprecated, kept for backward compatibility
        val USER_KEY = stringPreferencesKey("user_data")
    }

    init {
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            context.dataStore.edit { preferences ->
                listOf(ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY, TOKEN_KEY).forEach { key ->
                    val token = preferences[key]
                    if (!token.isNullOrEmpty() && !token.startsWith("enc:")) {
                        preferences[key] = TokenCipher.encrypt(token)
                    }
                }
            }
        }
    }
    
    val accessToken: Flow<String?> = context.dataStore.data.map { preferences ->
        (preferences[ACCESS_TOKEN_KEY] ?: preferences[TOKEN_KEY])?.let(TokenCipher::decrypt)
    }
    
    val refreshToken: Flow<String?> = context.dataStore.data.map { preferences ->
        preferences[REFRESH_TOKEN_KEY]?.let(TokenCipher::decrypt)
    }
    
    val token: Flow<String?> = context.dataStore.data.map { preferences ->
        (preferences[ACCESS_TOKEN_KEY] ?: preferences[TOKEN_KEY])?.let(TokenCipher::decrypt)
    }
    
    val user: Flow<User?> = context.dataStore.data.map { preferences ->
        val userJson = preferences[USER_KEY]
        userJson?.let { gson.fromJson(it, User::class.java) }
    }
    
    suspend fun saveTokens(accessToken: String, refreshToken: String) {
        context.dataStore.edit { preferences ->
            preferences[ACCESS_TOKEN_KEY] = TokenCipher.encrypt(accessToken)
            preferences[REFRESH_TOKEN_KEY] = TokenCipher.encrypt(refreshToken)
            preferences[TOKEN_KEY] = TokenCipher.encrypt(accessToken)
        }
    }
    
    suspend fun saveToken(token: String) {
        context.dataStore.edit { preferences ->
            preferences[ACCESS_TOKEN_KEY] = TokenCipher.encrypt(token)
            preferences[TOKEN_KEY] = TokenCipher.encrypt(token)
        }
    }
    
    suspend fun saveUser(user: User) {
        context.dataStore.edit { preferences ->
            preferences[USER_KEY] = gson.toJson(user)
        }
    }
    
    suspend fun updateAccessToken(accessToken: String) {
        context.dataStore.edit { preferences ->
            preferences[ACCESS_TOKEN_KEY] = TokenCipher.encrypt(accessToken)
            preferences[TOKEN_KEY] = TokenCipher.encrypt(accessToken)
        }
    }
    
    suspend fun clearAll() {
        context.dataStore.edit { preferences ->
            preferences.clear()
        }
    }
}

