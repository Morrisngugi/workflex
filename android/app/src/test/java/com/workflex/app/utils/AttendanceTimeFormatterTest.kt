package com.workflex.app.utils

import org.junit.Assert.assertEquals
import org.junit.Test

class AttendanceTimeFormatterTest {
    @Test
    fun formatsMinuteValuesAsHoursAndRemainder() {
        assertEquals("2h 8m", AttendanceTimeFormatter.formatDurationFromHours(128.0 / 60))
        assertEquals("59m", AttendanceTimeFormatter.formatDurationFromHours(59.0 / 60))
    }

    @Test
    fun roundsMinuteRemaindersWithoutDisplayingSixtyMinutes() {
        assertEquals("2h 0m", AttendanceTimeFormatter.formatDurationFromHours(119.99 / 60))
    }
}
