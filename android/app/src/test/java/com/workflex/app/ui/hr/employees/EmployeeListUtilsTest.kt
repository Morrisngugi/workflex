package com.workflex.app.ui.hr.employees

import com.workflex.app.data.model.User
import org.junit.Assert.assertEquals
import org.junit.Test

class EmployeeListUtilsTest {
    private val employees = listOf(
        User(
            id = 27,
            email = "peter@example.com",
            name = "Peter Maina",
            role = "hr_manager",
            companyId = 1,
            requirePasswordChange = false,
            isTemporaryPassword = false,
            department = "HR",
            createdAt = "2026-03-01T00:00:00Z"
        ),
        User(
            id = 12,
            email = "amina@example.com",
            name = "Amina Ali",
            role = "employee",
            companyId = 1,
            requirePasswordChange = false,
            isTemporaryPassword = false,
            department = "Finance",
            createdAt = "2025-03-01T00:00:00Z"
        )
    )

    @Test
    fun searchesByNameEmailAndUserIdWithoutCaseSensitivity() {
        assertEquals(
            listOf(12),
            filterAndSortEmployees(employees, "AMINA", EmployeeSortField.NAME, true).map { it.id }
        )
        assertEquals(
            listOf(27),
            filterAndSortEmployees(employees, "PETER@EXAMPLE", EmployeeSortField.NAME, true).map { it.id }
        )
        assertEquals(
            listOf(27),
            filterAndSortEmployees(employees, "27", EmployeeSortField.NAME, true).map { it.id }
        )
    }

    @Test
    fun sortsBySelectedFieldsAndDirection() {
        assertEquals(
            listOf(12, 27),
            filterAndSortEmployees(employees, "", EmployeeSortField.NAME, true).map { it.id }
        )
        assertEquals(
            listOf(12, 27),
            filterAndSortEmployees(employees, "", EmployeeSortField.USER_ID, true).map { it.id }
        )
        assertEquals(
            listOf(27, 12),
            filterAndSortEmployees(employees, "", EmployeeSortField.ROLE, false).map { it.id }
        )
        assertEquals(
            listOf(12, 27),
            filterAndSortEmployees(employees, "", EmployeeSortField.DEPARTMENT, true).map { it.id }
        )
        assertEquals(
            listOf(12, 27),
            filterAndSortEmployees(employees, "", EmployeeSortField.DATE_ADDED, true).map { it.id }
        )
        assertEquals(
            listOf(27, 12),
            filterAndSortEmployees(employees, "", EmployeeSortField.DATE_ADDED, false).map { it.id }
        )
    }
}
