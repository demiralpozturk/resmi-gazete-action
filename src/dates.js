const TIME_ZONE = 'Europe/Istanbul';
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Today's date (YYYY-MM-DD) in Europe/Istanbul. */
export function todayInIstanbul(now = new Date()) {
  try {
    const value = new Intl.DateTimeFormat('en-CA', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    if (ISO_DATE.test(value)) return value;
  } catch {
    // Fall through: runtime without time zone data.
  }
  // Türkiye has used UTC+3 all year round since 2016.
  return new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function isValidIsoDate(value) {
  const m = ISO_DATE.exec(String(value));
  if (!m) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function shiftDate(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** [endDate, endDate-1, ..., endDate-lookbackDays], newest first. */
export function dateRange(endDate, lookbackDays = 0) {
  const out = [];
  for (let i = 0; i <= lookbackDays; i += 1) out.push(shiftDate(endDate, -i));
  return out;
}

/** 2026-11-30 -> 30.11.2026 */
export function formatDisplayDate(isoDate) {
  const m = ISO_DATE.exec(String(isoDate ?? ''));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(isoDate ?? '');
}
