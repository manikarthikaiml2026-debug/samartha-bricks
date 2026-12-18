/**
 * Date utilities using YYYY-MM-DD calendar strings so timezone offsets
 * never shift business dates across day boundaries.
 */

export function getTodayIso(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeDateIso(input, defaultToday = true) {
  if (!input && defaultToday) return getTodayIso();
  if (!input) throw new Error('Date is required');
  const str = String(input).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    throw new Error('Date must be in YYYY-MM-DD format');
  }
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new Error('Invalid calendar date');
  }
  return str;
}

export function addDaysIso(isoDate, days) {
  const [y, m, d] = normalizeDateIso(isoDate, false).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function diffDaysIso(fromIso, toIso) {
  const [y1, m1, d1] = normalizeDateIso(fromIso, false).split('-').map(Number);
  const [y2, m2, d2] = normalizeDateIso(toIso, false).split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.floor((t2 - t1) / 86400000);
}

/**
 * Returns Monday..Sunday date range containing `refIso`.
 * Locked rule: Reporting week runs Monday through Sunday.
 */
export function getWeekRangeIso(refIso = getTodayIso()) {
  const norm = normalizeDateIso(refIso, false);
  const [y, m, d] = norm.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon, ... 6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const start = addDaysIso(norm, diffToMon);
  const end = addDaysIso(start, 6);
  return { start, end };
}

export function getMonthRangeIso(yearMonthOrIso = getTodayIso()) {
  const str = String(yearMonthOrIso).trim();
  let y, m;
  if (/^\d{4}-\d{2}$/.test(str)) {
    [y, m] = str.split('-').map(Number);
  } else {
    const norm = normalizeDateIso(str, false);
    [y, m] = norm.split('-').map(Number);
  }
  const start = `${y}-${String(m).padStart(2, '0')}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const end = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return { start, end };
}

export function getYearRangeIso(yearOrIso = getTodayIso()) {
  const str = String(yearOrIso).trim();
  const y = /^\d{4}$/.test(str) ? Number(str) : Number(normalizeDateIso(str, false).slice(0, 4));
  return { start: `${y}-01-01`, end: `${y}-12-31` };
}

export function resolvePeriodRange({ period = 'today', date, startDate, endDate, month, year } = {}) {
  const today = getTodayIso();
  switch (period) {
    case 'daily':
    case 'today': {
      const target = date ? normalizeDateIso(date, false) : today;
      return { start: target, end: target };
    }
    case 'weekly':
    case 'week':
      return getWeekRangeIso(date || today);
    case 'monthly':
    case 'month':
      return getMonthRangeIso(month || date || today);
    case 'yearly':
    case 'year':
      return getYearRangeIso(year || date || today);
    case 'custom':
      return {
        start: normalizeDateIso(startDate || today, false),
        end: normalizeDateIso(endDate || today, false),
      };
    default:
      return { start: today, end: today };
  }
}
