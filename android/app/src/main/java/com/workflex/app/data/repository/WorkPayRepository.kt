package com.workflex.app.data.repository

import com.workflex.app.data.local.PreferencesManager
import com.workflex.app.data.model.*
import com.workflex.app.data.remote.ApiService
import kotlinx.coroutines.flow.first
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaType
import javax.inject.Inject
import javax.inject.Singleton
import android.util.Log
import com.google.gson.Gson
import com.google.gson.JsonParseException
import com.google.gson.JsonObject

private const val TAG = "WorkFlexCheckout"

sealed class Result<out T> {
    data class Success<T>(val data: T) : Result<T>()
    data class Error(val message: String) : Result<Nothing>()
    object Loading : Result<Nothing>()
}

@Singleton
class WorkFlexRepository @Inject constructor(
    private val apiService: ApiService,
    private val preferencesManager: PreferencesManager
) {
    
    suspend fun fetchAndSaveCurrentUserProfile(): Result<User> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            val response = apiService.getProfile("Bearer $token")
            if (response.isSuccessful && response.body() != null) {
                val user = response.body()!!.user
                preferencesManager.saveUser(user)
                Result.Success(user)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    private fun parseErrorMessage(errorBody: String?): String {
        if (errorBody.isNullOrBlank()) return "Unknown error"

        return try {
            Gson().fromJson(errorBody, JsonObject::class.java)
                ?.get("message")
                ?.takeIf { it.isJsonPrimitive && it.asString.isNotBlank() }
                ?.asString
                ?: errorBody
        } catch (e: JsonParseException) {
            errorBody
        }
    }
    
    suspend fun login(email: String, password: String, companyId: Int? = null): Result<LoginResponse> {
        return try {
            Log.d(TAG, "Starting login request")
            val response = apiService.login(LoginRequest(email, password, companyId))
            Log.d(TAG, "Login response received. Success: ${response.isSuccessful}, Code: ${response.code()}")
            
            // Handle successful login responses (200-299)
            if (response.isSuccessful && response.body() != null) {
                val loginResponse = response.body()!!
                Log.d(TAG, "Login successful. Response code: ${response.code()}")
                Log.d(TAG, "Login response received. Companies: ${loginResponse.companies?.size}")
                
                // Save tokens (handle both old and new response formats)
                val accessToken = loginResponse.accessToken ?: loginResponse.token
                val refreshToken = loginResponse.refreshToken
                
                if (loginResponse.needsCompanySelection()) {
                    Log.d(TAG, "Login response includes companies without auth token")
                } else if (!refreshToken.isNullOrEmpty()) {
                    Log.d(TAG, "Login successful. Saving tokens (new format)")
                    preferencesManager.saveTokens(accessToken, refreshToken)
                    preferencesManager.saveUser(loginResponse.user)
                } else if (accessToken.isNotEmpty()) {
                    Log.d(TAG, "Login successful. Saving token (old format)")
                    preferencesManager.saveToken(accessToken)
                    preferencesManager.saveUser(loginResponse.user)
                } else {
                    Log.d(TAG, "Login response successful but no token found. Checking for companies.")
                }
                
                Result.Success(loginResponse)
            } else {
                val errorBody = response.errorBody()?.string()
                Log.d(TAG, "Login failed with code ${response.code()}")
                
                // Try to parse as multi-company response regardless of error code (400, 401, etc.)
                try {
                    if (errorBody.isNullOrEmpty()) {
                        Log.w(TAG, "Error body is null or empty")
                    } else {
                        val gson = Gson()
                        val jsonObject = gson.fromJson(errorBody, JsonObject::class.java)
                        Log.d(TAG, "Parsed login error response")
                        
                        if (jsonObject != null && jsonObject.has("companies")) {
                            val companiesArray = jsonObject.getAsJsonArray("companies")
                            Log.d(TAG, "Companies array found: size = ${companiesArray?.size()}")
                            
                            if (companiesArray != null && companiesArray.size() > 0) {
                                Log.d(TAG, "Multiple companies found in error response, returning company selector")
                                val companyList = mutableListOf<CompanySelectionOption>()
                                for (i in 0 until companiesArray.size()) {
                                    val companyElement = companiesArray[i]
                                    val companyObj = companyElement.asJsonObject
                                    companyList.add(
                                        CompanySelectionOption(
                                            id = companyObj.get("id").asInt,
                                            name = companyObj.get("name").asString,
                                            email = companyObj.get("email").asString,
                                            role = companyObj.get("role").asString
                                        )
                                    )
                                }
                                
                                // Return a response with companies to trigger selector in ViewModel
                                val multiCompanyResponse = LoginResponse(
                                    token = "",
                                    user = User(0, email, null, role = "", companyId = null, requirePasswordChange = false, isTemporaryPassword = false),
                                    companies = companyList,
                                    message = "Please select your company"
                                )
                                Log.d(TAG, "Returning multi-company response with ${companyList.size} companies")
                                return Result.Success(multiCompanyResponse)
                            } else {
                                Log.w(TAG, "Companies array is null or empty")
                            }
                        } else {
                            Log.d(TAG, "Response does not contain 'companies' field")
                        }
                    }
                } catch (e: Exception) {
                    Log.e(TAG, "Error parsing multi-company response: ${e.javaClass.simpleName} - ${e.message}", e)
                    e.printStackTrace()
                }
                
                val errorMsg = parseErrorMessage(errorBody)
                Log.e(TAG, "Login failed: $errorMsg")
                Result.Error(errorMsg)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Login exception: ${e.javaClass.simpleName} - ${e.message}", e)
            e.printStackTrace()
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun changePassword(email: String, oldPassword: String, newPassword: String): Result<ApiResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.changePassword(
                "Bearer $token",
                ChangePasswordRequest(email, oldPassword, newPassword)
            )
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }

    suspend fun forgotPassword(email: String): Result<ApiResponse> {
        return try {
            val response = apiService.forgotPassword(ForgotPasswordRequest(email))
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun checkCompanyStatus(): Result<CompanyStatusResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getCompanyStatus("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Log.e(TAG, "Company status check error: ${e.message}", e)
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun createCompany(
        companyName: String,
        hrName: String,
        hrEmail: String
    ): Result<CreateCompanyResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.createCompany(
                "Bearer $token",
                CreateCompanyRequest(companyName, hrName, hrEmail)
            )
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun getCompanies(): Result<List<CompanyWithUsers>> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getCompanies("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!.companies)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun createEmployee(
        name: String,
        email: String,
        employeeNumber: String? = null,
        phone: String? = null,
        nationalId: String? = null,
        kraPin: String? = null,
        nssfNumber: String? = null,
        nhifNumber: String? = null,
        bankAccountNumber: String? = null,
        bankAccountName: String? = null,
        bankName: String? = null,
        position: String? = null,
        department: String? = null,
        grossSalary: Double? = null
    ): Result<CreateEmployeeResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }

            val response = apiService.createEmployee(
                "Bearer $token",
                CreateEmployeeRequest(
                    name, email, employeeNumber, phone,
                    nationalId, kraPin,
                    nssfNumber, nhifNumber,
                    bankAccountNumber, bankAccountName, bankName,
                    position, department, grossSalary
                )
            )

            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun getEmployees(): Result<List<User>> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getEmployees("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!.employees)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun getEmployeeById(employeeId: Int): Result<User> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getEmployeeById("Bearer $token", employeeId)
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!.employee)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun updateEmployee(
        employeeId: Int,
        name: String,
        email: String,
        employeeNumber: String? = null,
        phone: String?,
        nationalId: String? = null,
        kraPin: String? = null,
        nssfNumber: String? = null,
        nhifNumber: String? = null,
        bankAccountNumber: String? = null,
        bankAccountName: String? = null,
        bankName: String? = null,
        position: String? = null,
        department: String? = null,
        grossSalary: Double? = null
    ): Result<CreateEmployeeResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.updateEmployee(
                "Bearer $token",
                employeeId,
                UpdateEmployeeRequest(
                    name, email, employeeNumber, phone,
                    nationalId, kraPin,
                    nssfNumber, nhifNumber,
                    bankAccountNumber, bankAccountName, bankName,
                    position, department,
                    grossSalary
                )
            )
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun deleteEmployee(employeeId: Int): Result<ApiResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.deleteEmployee("Bearer $token", employeeId)
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun getHRAttendance(date: String? = null): Result<HRAttendanceResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getHRAttendance("Bearer $token", date)
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun getCompanyInfo(): Result<Company> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getCompanyInfo("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!.company)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun updateCompanyInfo(name: String?, workingDays: List<String>?, workingHours: WorkingHours?): Result<UpdateCompanyResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.updateCompanyInfo(
                "Bearer $token",
                UpdateCompanyRequest(name, workingDays, workingHours, null)
            )
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun updateCompanyInfoWithLocation(
        name: String?,
        workingDays: List<String>?,
        clockInLocation: com.workflex.app.ui.hr.settings.ClockInLocation?
    ): Result<UpdateCompanyResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val modelClockInLocation = clockInLocation?.let {
                ClockInLocation(
                    latitude = it.latitude,
                    longitude = it.longitude,
                    radiusMeters = it.radiusMeters.toDouble()
                )
            }
            
            val response = apiService.updateCompanyInfo(
                "Bearer $token",
                UpdateCompanyRequest(name, workingDays, null, modelClockInLocation)
            )
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun uploadCompanyLogo(logoPart: MultipartBody.Part): Result<ApiResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.uploadCompanyLogo("Bearer $token", logoPart)
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    // Holiday methods
    suspend fun getHolidays(): Result<List<Holiday>> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getHolidays("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!.holidays)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun createHoliday(name: String, date: String, isRecurring: Boolean): Result<CreateHolidayResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.createHoliday(
                "Bearer $token",
                CreateHolidayRequest(name, date, isRecurring)
            )
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun deleteHoliday(holidayId: Int): Result<ApiResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.deleteHoliday("Bearer $token", holidayId)
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }

    // Department methods
    suspend fun getDepartments(): Result<List<com.workflex.app.data.model.Department>> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getDepartments("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    // HR Notification methods
    suspend fun getHRNotifications(): Result<List<Notification>> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getHRNotifications("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!.notifications)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun markHRNotificationAsRead(notificationId: Int): Result<ApiResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.markHRNotificationAsRead("Bearer $token", notificationId)
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun markAllHRNotificationsAsRead(): Result<ApiResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.markAllHRNotificationsAsRead("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    // Leave Request methods
    suspend fun createLeaveRequest(
        type: String,
        startDate: String,
        endDate: String,
        reason: String
    ): Result<CreateLeaveResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.createLeaveRequest(
                "Bearer $token",
                CreateLeaveRequest(type, startDate, endDate, reason)
            )
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun getEmployeeLeaveRequests(): Result<List<LeaveRequest>> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getEmployeeLeaveRequests("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!.leaveRequests)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun getEmployeeLeaveBalance(): Result<LeaveBalanceResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getEmployeeLeaveBalance("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun getHRLeaveRequests(): Result<List<LeaveRequest>> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getHRLeaveRequests("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!.leaveRequests)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun updateLeaveStatus(
        leaveId: Int,
        status: String,
        rejectionReason: String? = null
    ): Result<UpdateLeaveStatusResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.updateLeaveStatus(
                "Bearer $token",
                leaveId,
                UpdateLeaveStatusRequest(status, rejectionReason)
            )
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun updateLeaveStatusWithDays(
        leaveId: Int,
        status: String,
        approvedDays: Int? = null,
        approvalReason: String? = null
    ): Result<UpdateLeaveStatusResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.updateLeaveStatus(
                "Bearer $token",
                leaveId,
                UpdateLeaveStatusRequest(status, null, approvedDays, approvalReason)
            )
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }

    suspend fun editLeaveApproval(
        leaveId: Int,
        action: String,
        newApprovedDays: Int? = null,
        editReason: String? = null
    ): Result<UpdateLeaveStatusResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }

            val requestBody = mapOf(
                "action" to action,
                "newApprovedDays" to newApprovedDays,
                "editReason" to editReason
            )

            @Suppress("UNCHECKED_CAST")
            val response = apiService.editLeaveApproval(
                "Bearer $token",
                leaveId,
                requestBody as Map<String, Any?>
            )

            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun checkIn(latitude: Double, longitude: Double, shiftStart: String? = null, shiftEnd: String? = null, shiftId: Int? = null): Result<ApiResponse> {
        Log.d(TAG, "Repository.checkIn called with lat=$latitude, lng=$longitude, shiftId=$shiftId")
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val request = CheckInRequest(latitude, longitude, shiftStart, shiftEnd, shiftId)
            Log.d(TAG, "Sending checkIn request: $request")
            val response = apiService.checkIn("Bearer $token", request)
            Log.d(TAG, "CheckIn response code: ${response.code()}")
            
            if (response.isSuccessful && response.body() != null) {
                Log.d(TAG, "CheckIn API success: ${response.body()?.message}")
                Result.Success(response.body()!!)
            } else {
                val errorMsg = parseErrorMessage(response.errorBody()?.string())
                Log.e(TAG, "CheckIn API error: $errorMsg")
                Result.Error(errorMsg)
            }
        } catch (e: Exception) {
            Log.e(TAG, "CheckIn exception: ${e.message}", e)
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun checkOut(latitude: Double, longitude: Double): Result<ApiResponse> {
        Log.d(TAG, "Repository.checkOut called with lat=$latitude, lng=$longitude")
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val request = CheckOutRequest(latitude, longitude)
            Log.d(TAG, "Sending checkOut request: $request")
            val response = apiService.checkOut("Bearer $token", request)
            Log.d(TAG, "CheckOut response code: ${response.code()}")
            
            if (response.isSuccessful && response.body() != null) {
                Log.d(TAG, "CheckOut API success: ${response.body()?.message}")
                Result.Success(response.body()!!)
            } else {
                val errorMsg = parseErrorMessage(response.errorBody()?.string())
                Log.e(TAG, "CheckOut API error: $errorMsg")
                Result.Error(errorMsg)
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun getWeeklyAttendance(): Result<WeeklyAttendanceResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getWeeklyAttendance("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun checkIfClockInAllowed(): Result<ClockInAllowedResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.checkIfClockInAllowed("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun getAttendanceHistory(limit: Int = 30): Result<List<AttendanceRecord>> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getAttendanceHistory("Bearer $token", limit)
            
            if (response.isSuccessful && response.body() != null) {
                val records = response.body()!!.attendanceRecords
                Log.d(TAG, "Attendance history records: ${records.size}")
                records.forEach { record ->
                    Log.d(TAG, "Record: date=${record.date}, checkIn=${record.checkIn}, lateEarlyStatusDisplay=${record.lateEarlyStatusDisplay}, hoursLateOrEarly=${record.hoursLateOrEarly}")
                }
                Result.Success(records)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error fetching attendance history", e)
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun getNotifications(): Result<NotificationsResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getNotifications("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun markNotificationAsRead(notificationId: Int): Result<Unit> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.markNotificationAsRead("Bearer $token", notificationId)
            
            if (response.isSuccessful) {
                Result.Success(Unit)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun markAllNotificationsAsRead(): Result<Unit> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.markAllNotificationsAsRead("Bearer $token")
            
            if (response.isSuccessful) {
                Result.Success(Unit)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun updateProfile(name: String?, email: String?, phone: String?): Result<User> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val request = UpdateProfileRequest(name, email, phone)
            val response = apiService.updateProfile("Bearer $token", request)
            
            if (response.isSuccessful && response.body() != null) {
                val updatedUser = response.body()!!.user
                preferencesManager.saveUser(updatedUser)
                Result.Success(updatedUser)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }

    suspend fun updateProfileWithImage(
        name: String?,
        email: String?,
        phone: String?,
        profileImagePart: MultipartBody.Part? = null
    ): Result<User> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }

            val nameBody = name?.let { it.toRequestBody("text/plain".toMediaType()) }
            val emailBody = email?.let { it.toRequestBody("text/plain".toMediaType()) }
            val phoneBody = phone?.let { it.toRequestBody("text/plain".toMediaType()) }

            val response = apiService.updateProfileWithImage(
                "Bearer $token",
                nameBody,
                emailBody,
                phoneBody,
                profileImagePart
            )

            if (response.isSuccessful && response.body() != null) {
                val updatedUser = response.body()!!.user
                preferencesManager.saveUser(updatedUser)
                Result.Success(updatedUser)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun logout() {
        try {
            val token = preferencesManager.accessToken.first()
            if (!token.isNullOrEmpty()) {
                val response = apiService.logout("Bearer $token")
                if (!response.isSuccessful) {
                    throw IllegalStateException("Server logout failed with status ${response.code()}")
                }
            }
        } finally {
            preferencesManager.clearAll()
        }
    }
    
    fun getCurrentUser() = preferencesManager.user
    fun getToken() = preferencesManager.token
    
    // Payroll methods
    suspend fun getPayrollSettings(): Result<com.workflex.app.ui.hr.settings.PayrollSettings> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val user = preferencesManager.user.first()
            val companyId = user?.companyId ?: return Result.Error("Company ID not found")
            
            val response = apiService.getPayrollSettings("Bearer $token", companyId)
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!.payrollSetting)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun updatePayrollSettings(settings: com.workflex.app.ui.hr.settings.PayrollSettings): Result<com.workflex.app.ui.hr.settings.PayrollSettings> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val user = preferencesManager.user.first()
            val companyId = user?.companyId ?: return Result.Error("Company ID not found")
            
            val request = UpdatePayrollSettingsRequest(
                payPeriod = settings.payPeriod,
                payDay = settings.payDay,
                currency = settings.currency,
                taxYearStart = settings.taxYearStart
            )
            
            val response = apiService.updatePayrollSettings("Bearer $token", companyId, request)
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!.payrollSetting)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun getPayrollDeductions(): Result<List<com.workflex.app.ui.hr.settings.PayrollDeduction>> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val user = preferencesManager.user.first()
            val companyId = user?.companyId ?: return Result.Error("Company ID not found")
            
            val response = apiService.getPayrollDeductions("Bearer $token", companyId)
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!.deductions)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun toggleDeduction(deductionId: Int): Result<ApiResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val user = preferencesManager.user.first()
            val companyId = user?.companyId ?: return Result.Error("Company ID not found")
            
            val response = apiService.toggleDeduction("Bearer $token", companyId, deductionId)
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun initializeDefaultDeductions(): Result<ApiResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val user = preferencesManager.user.first()
            val companyId = user?.companyId ?: return Result.Error("Company ID not found")
            
            val response = apiService.initializeDefaultDeductions("Bearer $token", companyId)
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun getMyPayslips(): Result<PayslipsResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getMyPayslips("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
    
    suspend fun downloadMyPayslip(payslipId: Int): okhttp3.ResponseBody? {
        val token = preferencesManager.token.first()
        return apiService.downloadMyPayslip("Bearer $token", payslipId)
    }
    
    suspend fun getPayslips(): Result<PayslipsResponse> {
        return try {
            val token = preferencesManager.token.first()
            if (token.isNullOrEmpty()) {
                return Result.Error("Not authenticated")
            }
            
            val response = apiService.getPayslips("Bearer $token")
            
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error(parseErrorMessage(response.errorBody()?.string()))
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
}
