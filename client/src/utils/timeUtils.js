/**
 * Time parsing and formatting utilities for CareConnect AI TimePicker.
 * Preserves the backend's expected "HH:MM AM/PM" format (e.g., "10:30 AM").
 */

export const HOURS_12 = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
export const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
export const PERIODS = ['AM', 'PM'];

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
    let h = parseInt(match12[1], 10);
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
    let h = parseInt(match24[1], 10);
    const m = parseInt(match24[2], 10);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      const period = h >= 12 ? 'PM' : 'AM';
      h = h % 12;
      if (h === 0) h = 12;
      return {
        hour: String(h).padStart(2, '0'),
        minute: String(m).padStart(2, '0'),
        period
      };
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
