/**
 * Server-side Timezone-Aware Appointment Date & Time Validation
 *
 * Uses Asia/Kolkata (IST) as the default timezone when a client timezone is
 * omitted or invalid, ensuring consistent future-slot enforcement across environments.
 */

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

/**
 * Validates an IANA timezone string; returns DEFAULT_TIMEZONE if invalid.
 */
export const resolveTimeZone = (timeZone) => {
  if (!timeZone || typeof timeZone !== 'string') return DEFAULT_TIMEZONE;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timeZone.trim() });
    return timeZone.trim();
  } catch {
    return DEFAULT_TIMEZONE;
  }
};

/**
 * Returns { dateStr: 'YYYY-MM-DD', minutes: 0..1439, timeZone } for `now` in the given timezone.
 */
export const getNowInTimeZone = (timeZone = DEFAULT_TIMEZONE, now = new Date()) => {
  const safeTz = resolveTimeZone(timeZone);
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

  return {
    dateStr: `${map.year}-${map.month}-${map.day}`,
    minutes: parseInt(map.hour, 10) * 60 + parseInt(map.minute, 10),
    timeZone: safeTz
  };
};

/**
 * Parses "HH:MM AM/PM" or "HH:MM" into minutes since midnight (0..1439).
 */
export const parseTimeToMinutes = (timeStr) => {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const trimmed = timeStr.trim();

  const match12 = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (match12) {
    let h = parseInt(match12[1], 10);
    const m = parseInt(match12[2], 10);
    const period = match12[3].toUpperCase();
    if (h < 1 || h > 12 || m < 0 || m > 59) return null;
    if (period === 'PM' && h !== 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;
    return h * 60 + m;
  }

  const match24 = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    const h = parseInt(match24[1], 10);
    const m = parseInt(match24[2], 10);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
  }

  return null;
};

/**
 * Validates that an appointment date ('YYYY-MM-DD') and time ('HH:MM AM/PM')
 * are strictly in the future relative to `now` in the resolved timezone.
 */
export const validateFutureAppointment = (dateStr, timeStr, timeZone = DEFAULT_TIMEZONE, now = new Date()) => {
  if (!dateStr || typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
    return { valid: false, message: 'Please provide a valid appointment date (YYYY-MM-DD).' };
  }

  const slotMinutes = parseTimeToMinutes(timeStr);
  if (slotMinutes === null) {
    return { valid: false, message: 'Please select a valid appointment time.' };
  }

  const { dateStr: todayStr, minutes: currentMinutes } = getNowInTimeZone(timeZone, now);
  const cleanDate = dateStr.trim();

  if (cleanDate < todayStr) {
    return { valid: false, message: 'Please select a future appointment date and time.' };
  }

  if (cleanDate === todayStr && slotMinutes <= currentMinutes) {
    return { valid: false, message: 'Please select a future appointment date and time.' };
  }

  return { valid: true };
};
