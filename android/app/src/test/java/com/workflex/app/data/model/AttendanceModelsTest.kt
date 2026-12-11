package com.workflex.app.data.model

import com.google.gson.Gson
import com.google.gson.JsonParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AttendanceModelsTest {
    @Test
    fun checkInRequestSerializesSelectedShiftId() {
        val request = CheckInRequest(
            latitude = 0.0,
            longitude = 0.0,
            shiftStart = "09:00",
            shiftEnd = "17:00",
            shiftId = 42
        )

        val json = JsonParser().parse(Gson().toJson(request)).asJsonObject

        assertEquals(42, json.get("shiftId").asInt)
    }

    @Test
    fun clockInAvailabilityDeserializesActiveSessionIndependentlyOfShiftTimes() {
        val json = """
            {
              "allowed": false,
              "reason": "Already checked in. Please check out first.",
              "clockInTime": "08:00",
              "clockOutTime": "17:00",
              "workingDays": ["Monday"],
              "hasActiveSession": true,
              "activeSession": {
                "timestampIn": "2026-12-11T07:15:00Z",
                "shiftCategoryId": 10,
                "shiftCategoryName": "Customer Service",
                "workShiftId": 42,
                "workShiftName": "Day",
                "shiftStart": "08:00",
                "shiftEnd": "17:00",
                "shiftIsFlexible": false,
                "shiftGracePeriodMinutes": 10
              }
            }
        """.trimIndent()

        val response = Gson().fromJson(json, ClockInAllowedResponse::class.java)

        assertEquals(true, response.hasActiveSession)
        assertTrue(response.hasActiveAttendanceSession())
        assertEquals("08:00", response.clockInTime)
        assertEquals("17:00", response.clockOutTime)
        assertEquals("2026-12-11T07:15:00Z", response.activeSession?.timestampIn)
        assertEquals(42, response.activeSession?.workShiftId)
        assertEquals("Day", response.activeSession?.workShiftName)
        assertEquals("08:00", response.activeSession?.shiftStart)
        assertEquals("17:00", response.activeSession?.shiftEnd)
    }

    @Test
    fun explicitInactiveFlagOverridesLegacyActiveShape() {
        val response = Gson().fromJson(
            """
                {
                  "allowed": true,
                  "reason": "",
                  "clockInTime": "07:15",
                  "clockOutTime": null,
                  "workingDays": ["Monday"],
                  "hasActiveSession": false
                }
            """.trimIndent(),
            ClockInAllowedResponse::class.java
        )

        assertFalse(response.hasActiveAttendanceSession())
    }

    @Test
    fun absentActiveFlagUsesLegacyClockOutSemantics() {
        val activeLegacyResponse = Gson().fromJson(
            """
                {
                  "allowed": false,
                  "reason": "Already checked in.",
                  "clockInTime": "07:15",
                  "clockOutTime": null,
                  "workingDays": ["Monday"]
                }
            """.trimIndent(),
            ClockInAllowedResponse::class.java
        )
        val completedLegacyResponse = Gson().fromJson(
            """
                {
                  "allowed": true,
                  "reason": "",
                  "clockInTime": null,
                  "clockOutTime": "17:00",
                  "workingDays": ["Monday"]
                }
            """.trimIndent(),
            ClockInAllowedResponse::class.java
        )

        assertNull(activeLegacyResponse.hasActiveSession)
        assertTrue(activeLegacyResponse.hasActiveAttendanceSession())
        assertFalse(completedLegacyResponse.hasActiveAttendanceSession())
    }

    @Test
    fun attendanceHistoryKeepsCompletedAndActiveSessionsDistinct() {
        val json = """
            {
              "attendanceRecords": [{
                "id": 1,
                "date": "2026-12-10",
                "checkIn": "2026-12-10T08:00:00Z",
                "checkOut": "2026-12-10T14:30:00Z",
                "currentCheckIn": "2026-12-10T15:00:00Z",
                "isCurrentlyCheckedIn": true,
                "status": "present",
                "sessions": [
                  {"checkIn": "2026-12-10T08:00:00Z", "checkOut": "2026-12-10T10:00:00Z"},
                  {"checkIn": "2026-12-10T11:00:00Z", "checkOut": "2026-12-10T14:30:00Z"},
                  {"checkIn": "2026-12-10T15:00:00Z", "checkOut": null}
                ]
              }]
            }
        """.trimIndent()

        val history = Gson().fromJson(json, AttendanceHistoryResponse::class.java)
        val record = history.attendanceRecords.single()

        assertNotNull(record.currentCheckIn)
        assertEquals("2026-12-10T15:00:00Z", record.currentCheckIn)
        assertEquals(true, record.isCurrentlyCheckedIn)
        assertEquals(3, record.sessions?.size)
        assertNull(record.sessions?.last()?.checkOut)
    }
}
