package com.workflex.app.data.model

import com.google.gson.Gson
import org.junit.Assert.assertEquals
import org.junit.Test

class EmployeeResponseTest {
    @Test
    fun employeeDepartmentDeserializesNestedObject() {
        val response = Gson().fromJson(
            """
                {
                  "employee": {
                    "id": 35,
                    "email": "employee@example.com",
                    "name": "Test Employee",
                    "role": "employee",
                    "companyId": 6,
                    "requirePasswordChange": false,
                    "isTemporaryPassword": false,
                    "department": {
                      "id": 109,
                      "name": "Administration"
                    }
                  }
                }
            """.trimIndent(),
            EmployeeResponse::class.java
        )

        assertEquals("Administration", response.employee.department)
    }

    @Test
    fun employeeDepartmentDeserializesLegacyString() {
        val response = Gson().fromJson(
            """
                {
                  "employee": {
                    "id": 35,
                    "email": "employee@example.com",
                    "name": "Test Employee",
                    "role": "employee",
                    "companyId": 6,
                    "requirePasswordChange": false,
                    "isTemporaryPassword": false,
                    "department": "Administration"
                  }
                }
            """.trimIndent(),
            EmployeeResponse::class.java
        )

        assertEquals("Administration", response.employee.department)
    }
}
