interface AttendanceReportRow {
  firstCheckIn?: string | null;
  lateMinutes?: number | null;
}

interface AttendanceReportResponse {
  date?: string;
  attendance?: AttendanceReportRow[];
  summary?: {
    present?: number;
  };
}

export const formatAttendanceDeviation = (hours: number | null, status: string): string => {
  if (status.toLowerCase() === 'absent') return 'Absent';
  if (hours === null) return '-';

  const totalMinutes = Math.round(Math.abs(hours) * 60);
  if (totalMinutes === 0) return 'On Time';

  const wholeHours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;
  const duration = wholeHours > 0
    ? `${wholeHours}h ${remainingMinutes}m`
    : `${remainingMinutes}m`;
  return `${duration} ${hours > 0 ? 'late' : 'early'}`;
};

export const summarizeAttendanceForBusinessDate = (
  response: AttendanceReportResponse | null | undefined,
  businessDate: string
): { present: number; late: number } => {
  if (!response || response.date !== businessDate) {
    return { present: 0, late: 0 };
  }

  const attendance = Array.isArray(response.attendance) ? response.attendance : [];
  const present = attendance.filter(row => Boolean(row.firstCheckIn));
  const reportedPresent = response.summary?.present;

  return {
    present: typeof reportedPresent === 'number' && Number.isFinite(reportedPresent)
      ? reportedPresent
      : present.length,
    late: present.filter(row =>
      typeof row.lateMinutes === 'number' &&
      Number.isFinite(row.lateMinutes) &&
      row.lateMinutes > 0
    ).length
  };
};
