package com.workflex.app.utils

/**
 * Centralized utility for role display names
 * Ensures consistent role naming across the entire app
 */
object RoleUtils {
    /**
     * Get user-friendly display name for a role
     * @param role The role string from the database (e.g., "department_head", "hr_manager")
     * @return The formatted display name (e.g., "Department Head", "HR Manager")
     */
    fun getRoleDisplayName(role: String?): String {
        if (role.isNullOrBlank()) return "Unknown"
        
        return when (role) {
            "system_admin" -> "System Administrator"
            "ceo" -> "Chief Executive Officer"
            "managing_director" -> "Managing Director"
            "cfo" -> "Chief Financial Officer"
            "finance_manager" -> "Finance Manager"
            "hr_manager" -> "HR Manager"
            "hr_officer" -> "HR Officer"
            "accountant" -> "Accountant"
            "payroll_officer" -> "Payroll Officer"
            "department_head" -> "Department Head"
            "employee" -> "Employee"
            else -> role.replace("_", " ").replaceFirstChar { if (it.isLowerCase()) it.titlecase() else it.toString() }
        }
    }
    
    /**
     * Get short role display name
     * @param role The role string from the database
     * @return The short formatted display name (e.g., "Dept. Head", "HR Manager")
     */
    fun getRoleDisplayNameShort(role: String?): String {
        if (role.isNullOrBlank()) return "Unknown"
        
        return when (role) {
            "system_admin" -> "Sys. Admin"
            "ceo" -> "CEO"
            "managing_director" -> "MD"
            "cfo" -> "CFO"
            "finance_manager" -> "Finance Manager"
            "hr_manager" -> "HR Manager"
            "hr_officer" -> "HR Officer"
            "accountant" -> "Accountant"
            "payroll_officer" -> "Payroll Officer"
            "department_head" -> "Dept. Head"
            "employee" -> "Employee"
            else -> role.replace("_", " ").replaceFirstChar { if (it.isLowerCase()) it.titlecase() else it.toString() }
        }
    }
}
