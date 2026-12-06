/**
 * Time parsing, formatting, and timezone-aware future-slot utilities for CareConnect AI.
 * Preserves the backend's expected "HH:MM AM/PM" format (e.g., "10:30 AM").
 */

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const HOURS_12 = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
export const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
export const PERIODS = ['AM', 'PM'];

/**
 * Returns the user's local IANA timezone, defaulting to 'Asia/Kolkata' (IST).
 */
export const getUserTimeZone = () => {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz || DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
};

/**
 * Computes { dateStr: 'YYYY-MM-DD', minutes: 0..1439 } for a given Date in the target timezone.
 */
export const getNowInTimeZone = (timeZone = DEFAULT_TIMEZONE, now = new Date()) => {
  let safeTz = DEFAULT_TIMEZONE;
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    safeTz = timeZone;
  } catch {
    safeTz = DEFAULT_TIMEZONE;
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(now);

  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const minutes = parseInt(map.hour, 10) * 60 + parseInt(map.minute, 10);
  return { dateStr, minutes, timeZone: safeTz };
};

/**
 * Converts { hour, minute, period } (12-hour) to minutes since midnight (0..1439).
 */
export const toMinutesSinceMidnight = ({ hour, minute, period }) => {
  let h = parseInt(hour, 10);
  const m = parseInt(minute, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  if (period === 'PM' && h !== 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  return h * 60 + m;
};

/**
 * Converts minutes since midnight (0..1439) to { hour, minute, period } (12-hour).
 */
export const minutesToTimeParts = (totalMinutes) => {
  const clamped = Math.max(0, Math.min(1439, totalMinutes));
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  let h12 = h24 % 12;
  if (h12 === 0) h12 = 12;
  return {
    hour: String(h12).padStart(2, '0'),
    minute: String(m).padStart(2, '0'),
    period
  };
};

/**
 * Parses a time string ("10:30 AM", "9:05 pm", or "14:30") into { hour, minute, period }.
 * Returns null if the input is empty or unparseable.
 */
export const parseTimeString = (timeStr) => {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const trimmed = timeStr.trim();
  if (!trimmed) return null;

  // Match 12-hour format: "H:MM AM/PM" or "HH:MM AM/PM"
  const match12 = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (match12) {
    const h = parseInt(match12[1], 10);
    const m = parseInt(match12[2], 10);
    const p = match12[3].toUpperCase();
    if (h >= 1 && h <= 12 && m >= 0 && m <= 59) {
      return {
        hour: String(h).padStart(2, '0'),
        minute: String(m).padStart(2, '0'),
        period: p
      };
    }
  }

  // Fallback: match 24-hour format "HH:MM"
  const match24 = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    const h = parseInt(match24[1], 10);
    const m = parseInt(match24[2], 10);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return minutesToTimeParts(h * 60 + m);
    }
  }

  return null;
};

/**
 * Formats { hour, minute, period } into "HH:MM AM/PM".
 */
export const formatTimeParts = ({ hour, minute, period }) => {
  const h = String(hour || '09').padStart(2, '0');
  const m = String(minute || '00').padStart(2, '0');
  const p = period === 'PM' ? 'PM' : 'AM';
  return `${h}:${m} ${p}`;
};

/**
 * Checks whether a given date ('YYYY-MM-DD') and time ('HH:MM AM/PM') is strictly in the future
 * relative to `now` in the specified timezone.
 */
export const isFutureDateTime = (dateStr, timeStr, timeZone = getUserTimeZone(), now = new Date()) => {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsedTime = parseTimeString(timeStr);
  if (!parsedTime) return false;

  const { dateStr: todayStr, minutes: currentMinutes } = getNowInTimeZone(timeZone, now);
  if (dateStr < todayStr) return false;
  if (dateStr > todayStr) return true;

  const slotMinutes = toMinutesSinceMidnight(parsedTime);
  return slotMinutes !== null && slotMinutes > currentMinutes;
};
