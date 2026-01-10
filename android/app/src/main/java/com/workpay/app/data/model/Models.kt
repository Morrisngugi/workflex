package com.workpay.app.data.model

data class User(
    val id: Int,
    val email: String,
    val name: String?,
    val role: String,
    val companyId: Int?,
    val requirePasswordChange: Boolean,
    val isTemporaryPassword: Boolean
)

data class LoginRequest(
    val email: String,
    val password: String
)

data class LoginResponse(
    val token: String,
    val user: User
)

data class ChangePasswordRequest(
    val oldPassword: String,
    val newPassword: String
)

data class CreateCompanyRequest(
    val companyName: String,
    val hrName: String,
    val hrEmail: String,
    val hrPassword: String
)

data class Company(
    val id: Int,
    val name: String,
    val logo: String?,
    val isActive: Boolean
)

data class CreateCompanyResponse(
    val message: String,
    val company: Company,
    val hrManager: User
)

data class CreateEmployeeRequest(
    val name: String,
    val email: String,
    val password: String
)

data class CreateEmployeeResponse(
    val message: String,
    val employee: User
)

data class ApiResponse(
    val message: String
)

data class CompaniesResponse(
    val companies: List<CompanyWithUsers>
)

data class CompanyWithUsers(
    val id: Int,
    val name: String,
    val logo: String?,
    val isActive: Boolean,
    val users: List<User>
)

data class EmployeesResponse(
    val employees: List<User>
)
