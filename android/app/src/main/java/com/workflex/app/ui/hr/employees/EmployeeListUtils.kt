package com.workflex.app.ui.hr.employees

import com.workflex.app.data.model.User

enum class EmployeeSortField(val label: String) {
    NAME("Name"),
    USER_ID("User ID"),
    ROLE("Role"),
    DEPARTMENT("Department"),
    DATE_ADDED("Date added")
}

fun filterAndSortEmployees(
    employees: List<User>,
    searchQuery: String,
    sortField: EmployeeSortField,
    ascending: Boolean
): List<User> {
    val query = searchQuery.trim()
    val matchingEmployees = employees.filter { employee ->
        query.isEmpty() ||
            employee.name?.contains(query, ignoreCase = true) == true ||
            employee.email.contains(query, ignoreCase = true) ||
            employee.id.toString().contains(query)
    }

    val comparator = Comparator<User> { left, right ->
        val comparison = when (sortField) {
            EmployeeSortField.NAME ->
                left.name.orEmpty().compareTo(right.name.orEmpty(), ignoreCase = true)
            EmployeeSortField.USER_ID -> left.id.compareTo(right.id)
            EmployeeSortField.ROLE ->
                left.role.compareTo(right.role, ignoreCase = true)
            EmployeeSortField.DEPARTMENT ->
                left.department.orEmpty().compareTo(right.department.orEmpty(), ignoreCase = true)
            EmployeeSortField.DATE_ADDED -> when {
                left.createdAt.isNullOrBlank() && right.createdAt.isNullOrBlank() -> 0
                left.createdAt.isNullOrBlank() -> 1
                right.createdAt.isNullOrBlank() -> -1
                else -> left.createdAt.compareTo(right.createdAt, ignoreCase = true)
            }
        }

        if (sortField == EmployeeSortField.DATE_ADDED &&
            (left.createdAt.isNullOrBlank() || right.createdAt.isNullOrBlank())
        ) {
            comparison
        } else if (ascending) {
            comparison
        } else {
            -comparison
        }
    }

    return matchingEmployees.sortedWith(comparator)
}
