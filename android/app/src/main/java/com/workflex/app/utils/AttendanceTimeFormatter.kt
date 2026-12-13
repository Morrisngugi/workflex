package com.workflex.app.utils

import kotlin.math.abs
import kotlin.math.roundToInt

object AttendanceTimeFormatter {
    fun formatDurationFromHours(hours: Double): String {
        val totalMinutes = (abs(hours) * 60).roundToInt()
        val wholeHours = totalMinutes / 60
        val remainingMinutes = totalMinutes % 60
        return if (wholeHours > 0) {
            "${wholeHours}h ${remainingMinutes}m"
        } else {
            "${remainingMinutes}m"
        }
    }
}
