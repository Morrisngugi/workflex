const NAIROBI_TIMEZONE = "Africa/Nairobi";

export const parseLocalDateTime = (date: string, time: string): number => {
  const [year, month, dayNum] = date.split("-").map(Number);
  const [hour, minute, second = "0"] = time.split(":");
  return new Date(`${year}-${String(month).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")}+03:00`).getTime();
};

const parseEATDateTime = (value: string): Date => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/);
  if (!match) {
    return new Date(value);
  }

  const [, year, month, day, hour, minute, second = "00"] = match;
  return new Date(
    `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")}+03:00`
  );
};

export const parseAttendanceTime = (ts: string | null, baseDate?: string): number => {
  if (!ts) return NaN;
  const trimmed = ts.trim();

  // Explicit ISO with timezone offset / Z
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/.test(trimmed)) {
    return parseEATDateTime(trimmed).getTime();
  }

  // ISO datetime without timezone: parse as local date/time.
  const localIsoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})T(\d{1,2}:\d{2}(?::\d{2})?)$/);
  if (localIsoMatch) {
    return parseLocalDateTime(localIsoMatch[1], localIsoMatch[2]);
  }

  // 12-hour format with AM/PM
  const ampmMatch = trimmed.match(/^(\d{1,2}:\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (ampmMatch && baseDate) {
    let [, timePart, seconds, ampm] = ampmMatch;
    let [hour, minute] = timePart.split(":");
    let hourNumber = parseInt(hour, 10);
    if (/^pm$/i.test(ampm) && hourNumber !== 12) hourNumber += 12;
    if (/^am$/i.test(ampm) && hourNumber === 12) hourNumber = 0;
    const normalizedTime = `${String(hourNumber).padStart(2, "0")}:${minute}:${seconds ?? "00"}`;
    return parseLocalDateTime(baseDate, normalizedTime);
  }

  // 24-hour time-only string
  if (baseDate && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(trimmed)) {
    const normalizedTime = trimmed.length === 5 ? `${trimmed}:00` : trimmed;
    return parseLocalDateTime(baseDate, normalizedTime);
  }

  const fallback = new Date(trimmed).getTime();
  return Number.isNaN(fallback) ? NaN : fallback;
};

export const formatAttendanceTime = (ts: string | null, baseDate?: string): string => {
  if (!ts) return "-";
  const ms = parseAttendanceTime(ts, baseDate);
  if (Number.isNaN(ms)) return "-";

  const date = new Date(ms);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: NAIROBI_TIMEZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(date);

  const hour = parts.find((part) => part.type === "hour")?.value ?? "0";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  const dayPeriod = parts.find((part) => part.type === "dayPeriod")?.value ?? "AM";

  return `${hour.padStart(2, "0")}:${minute} ${dayPeriod}`;
};

export const formatAttendanceDate = (ts: string | null): string => {
  if (!ts) return "-";
  const ms = parseAttendanceTime(ts);
  if (Number.isNaN(ms)) return "-";

  return new Intl.DateTimeFormat("en-GB", {
    timeZone: NAIROBI_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(ms));
};

export const calculateDurationMinutes = (
  startTimestamp: string | null,
  endTimestampOrMs: string | number | null,
  baseDate?: string
): number => {
  const startMs = parseAttendanceTime(startTimestamp, baseDate);
  const endMs =
    typeof endTimestampOrMs === "number"
      ? endTimestampOrMs
      : parseAttendanceTime(endTimestampOrMs, baseDate);

  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return NaN;
  }

  return Math.round((endMs - startMs) / 60000);
};

export const formatDuration = (minutes: number | null | undefined): string => {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return "-";
  const hrs = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hrs > 0 && remainder > 0) return `${hrs}hr ${remainder}min`;
  if (hrs > 0) return `${hrs}hr`;
  return `${remainder}min`;
};
