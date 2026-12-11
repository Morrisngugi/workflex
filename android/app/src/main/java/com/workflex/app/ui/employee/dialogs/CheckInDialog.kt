package com.workflex.app.ui.employee.dialogs

import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.layout.*
import androidx.compose.ui.unit.dp
import com.workflex.app.data.model.ShiftWindow

const val TAG = "CheckInDialog"

@Composable
fun CheckInDialog(
    onDismissRequest: () -> Unit,
    availableShifts: List<ShiftWindow>,
    openShifts: List<ShiftWindow>,
    requiresShiftSelection: Boolean,
    categoryName: String? = null,
    onCheckInConfirmed: (shiftId: Int?, shiftStart: String?, shiftEnd: String?) -> Unit
) {
    var selectedShift by remember { mutableStateOf<ShiftWindow?>(null) }

    // Set default selected shift when dialog is shown
    LaunchedEffect(availableShifts, openShifts) {
        // Default to first open shift if available, otherwise first available shift
        selectedShift = if (openShifts.isNotEmpty()) openShifts[0] else availableShifts.getOrNull(0)
    }

    AlertDialog(
        onDismissRequest = {
            onDismissRequest()
            selectedShift = null
        },
        title = { Text(categoryName?.let { "Check-In · $it" } ?: "Confirm Check-In") },
        text = {
            Column {
                Text(
                    text = if (requiresShiftSelection || availableShifts.size > 1)
                        "Select a shift to check in for:"
                    else
                        "Are you sure you want to check in now?",
                    modifier = Modifier.padding(bottom = 16.dp)
                )

                // Always show all available shifts
                if (availableShifts.isNotEmpty()) {
                    Column(Modifier.selectableGroup()) {
                        availableShifts.forEach { shift ->
                            val isOpen = openShifts.any {
                                if (shift.id != null) it.id == shift.id
                                else it.start == shift.start && it.end == shift.end
                            }
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .height(56.dp)
                                    .selectable(
                                        selected = (shift == selectedShift),
                                        enabled = isOpen,
                                        onClick = { selectedShift = shift },
                                        role = Role.RadioButton
                                    )
                                    .padding(horizontal = 8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                RadioButton(
                                    selected = (shift == selectedShift),
                                    onClick = null
                                )
                                Column(
                                    modifier = Modifier.padding(start = 16.dp)
                                ) {
                                    Text(
                                        text = shift.name ?: if (shift.isFlexible == true) {
                                            "Flexible shift"
                                        } else {
                                            "${formatTimeOnly(shift.start)} - ${formatTimeOnly(shift.end)}"
                                        },
                                        style = MaterialTheme.typography.bodyLarge
                                    )
                                    Text(
                                        text = if (isOpen) "Currently open" else "Not open right now",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (isOpen) MaterialTheme.colorScheme.primary
                                        else MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = selectedShift != null && openShifts.any {
                    if (selectedShift?.id != null) it.id == selectedShift?.id
                    else it.start == selectedShift?.start && it.end == selectedShift?.end
                },
                onClick = {
                    onCheckInConfirmed(selectedShift?.id, selectedShift?.start, selectedShift?.end)
                }
            ) {
                Text("Confirm")
            }
        },
        dismissButton = {
            TextButton(onClick = {
                onDismissRequest()
                selectedShift = null
            }) {
                Text("Cancel")
            }
        }
    )
}

fun formatTimeOnly(time: String?): String {
    if (time.isNullOrBlank()) return "—"
    return try {
        val parts = time.split(":")
        if (parts.size >= 2) {
            val hour = parts[0].toInt()
            val minute = parts[1].toInt()
            val period = if (hour >= 12) "PM" else "AM"
            val displayHour = if (hour > 12) hour - 12 else if (hour == 0) 12 else hour
            String.format("%02d:%02d %s", displayHour, minute, period)
        } else {
            time
        }
    } catch (e: Exception) {
        time
    }
}
