package com.workflex.app.ui.attendance

import com.workflex.app.data.model.ClockInAllowedResponse
import com.workflex.app.ui.ceo.CEOUiState
import com.workflex.app.ui.ceo.withClockInAvailability
import com.workflex.app.ui.hr.HRUiState
import com.workflex.app.ui.hr.withClockInAvailability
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

    @Test
    fun hrActionsFollowExplicitSessionStateWhenConfiguredTimesArePopulated() {
        val inactive = HRUiState().withClockInAvailability(availability(false))
        assertTrue(inactive.canCheckIn)
        assertFalse(inactive.canCheckOut)

        val active = HRUiState().withClockInAvailability(availability(true))
        assertFalse(active.canCheckIn)
        assertTrue(active.canCheckOut)
    }

    @Test
    fun ceoActionsFollowExplicitSessionStateWhenConfiguredTimesArePopulated() {
        val inactive = CEOUiState().withClockInAvailability(availability(false))
        assertTrue(inactive.canCheckIn)
        assertFalse(inactive.canCheckOut)

        val active = CEOUiState().withClockInAvailability(availability(true))
        assertFalse(active.canCheckIn)
        assertTrue(active.canCheckOut)
    }
}
