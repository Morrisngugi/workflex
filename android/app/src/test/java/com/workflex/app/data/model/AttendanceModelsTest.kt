package com.workflex.app.data.model

import com.google.gson.Gson
import com.google.gson.JsonParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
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
              "hasActiveSession": true
            }
        """.trimIndent()

        val response = Gson().fromJson(json, ClockInAllowedResponse::class.java)

        assertEquals(true, response.hasActiveSession)
        assertEquals("08:00", response.clockInTime)
        assertEquals("17:00", response.clockOutTime)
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
