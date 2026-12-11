package com.workflex.app.ui.attendance

import com.workflex.app.data.model.ClockInAllowedResponse
import com.workflex.app.data.model.ActiveAttendanceSession
import com.workflex.app.ui.ceo.CEOUiState
import com.workflex.app.ui.ceo.withClockInAvailability
import com.workflex.app.ui.hr.HRUiState
import com.workflex.app.ui.hr.withClockInAvailability
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AttendanceActionAvailabilityTest {
    private fun availability(hasActiveSession: Boolean) = ClockInAllowedResponse(
        allowed = !hasActiveSession,
        reason = "",
        clockInTime = "08:00",
        clockOutTime = "17:00",
        workingDays = listOf("Monday"),
        hasActiveSession = hasActiveSession
    )

    private fun activeAvailability() = availability(true).copy(
        activeSession = ActiveAttendanceSession(
            timestampIn = "2026-12-11T07:15:00Z",
            shiftCategoryId = 10,
            shiftCategoryName = "Customer Service",
            workShiftId = 42,
            workShiftName = "Day",
            shiftStart = "08:00",
            shiftEnd = "17:00",
            shiftIsFlexible = false,
            shiftGracePeriodMinutes = 10
        )
    )

    @Test
    fun hrActionsFollowExplicitSessionStateWhenConfiguredTimesArePopulated() {
        val inactive = HRUiState().withClockInAvailability(availability(false))
        assertTrue(inactive.canCheckIn)
        assertFalse(inactive.canCheckOut)

        val active = HRUiState().withClockInAvailability(activeAvailability())
        assertFalse(active.canCheckIn)
        assertTrue(active.canCheckOut)
        assertEquals("07:15", active.clockInTime)
        assertEquals("2026-12-11T07:15:00Z", active.activeSessionTimestamp)
        assertEquals(42, active.activeWorkShiftId)
        assertEquals("Customer Service", active.activeShiftCategoryName)
        assertEquals("Day", active.activeShiftName)
        assertEquals("08:00", active.shiftStart)
        assertEquals("17:00", active.shiftEnd)
    }

    @Test
    fun ceoActionsFollowExplicitSessionStateWhenConfiguredTimesArePopulated() {
        val inactive = CEOUiState().withClockInAvailability(availability(false))
        assertTrue(inactive.canCheckIn)
        assertFalse(inactive.canCheckOut)

        val active = CEOUiState().withClockInAvailability(activeAvailability())
        assertFalse(active.canCheckIn)
        assertTrue(active.canCheckOut)
        assertEquals("07:15", active.clockInTime)
        assertEquals("2026-12-11T07:15:00Z", active.activeSessionTimestamp)
        assertEquals(42, active.activeWorkShiftId)
        assertEquals("Customer Service", active.activeShiftCategoryName)
        assertEquals("Day", active.activeShiftName)
        assertEquals("08:00", active.shiftStart)
        assertEquals("17:00", active.shiftEnd)
    }
}
