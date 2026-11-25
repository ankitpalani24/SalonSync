/**
 * Business-date and time validation utilities for SalonSync scheduling.
 * Uses local calendar YYYY-MM-DD comparison so date strings never shift across UTC offsets.
 */

export const formatLocalDateStr = (d) => {
  if (!d) return '';
  if (typeof d === 'string') {
    const trimmed = d.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    if (/^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z?$/i.test(trimmed)) return trimmed.slice(0, 10);
  }
  const dateObj = new Date(d);
  if (isNaN(dateObj.getTime())) return '';
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getTodayDateStr = (now = new Date()) => formatLocalDateStr(now);

export const getCurrentMinutes = (now = new Date()) => now.getHours() * 60 + now.getMinutes();

export const parseTimeStrToMinutes = (timeStr) => {
  if (!timeStr) return null;
  const match = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const period = match[3] ? match[3].toUpperCase() : null;
  if (minutes < 0 || minutes > 59) return null;
  if (period) {
    if (hours < 1 || hours > 12) return null;
    if (period === 'PM' && hours < 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
  } else if (hours < 0 || hours > 23) {
    return null;
  }
  return hours * 60 + minutes;
};

export const isPastDateStr = (dateStr, now = new Date()) => {
  const normalized = formatLocalDateStr(dateStr);
  if (!normalized) return true;
  return normalized < getTodayDateStr(now);
};

export const isPastDateTime = (dateStr, timeStr, now = new Date()) => {
  const normalized = formatLocalDateStr(dateStr);
  const todayStr = getTodayDateStr(now);
  if (!normalized || normalized < todayStr) return true;
  if (normalized > todayStr) return false;
  const mins = parseTimeStrToMinutes(timeStr);
  if (mins === null) return true;
  return mins <= getCurrentMinutes(now);
};
