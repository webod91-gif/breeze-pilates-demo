// 날짜·시각 계산. 날짜는 'YYYY-MM-DD', 시각은 'HH:MM' 로컬 문자열이고 타임존 변환을 하지 않는다.
// 비교·계산은 "스탬프"(1970-01-01부터 센 분)로 한다. 달력 계산만 UTC로 해서 서머타임 영향을 받지 않는다.

const DAY_MS = 86400000;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const pad = (n) => String(n).padStart(2, '0');

/** 기기 로컬 시각 Date → 'YYYY-MM-DD' */
export function toDateStr(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 기기 로컬 시각 Date → 'HH:MM' */
export function toTimeStr(d) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function isDateStr(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return fromDayNumber(dayNumber(s)) === s; // 2월 30일 같은 날짜를 거른다
}

export function isTimeStr(s) {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

function dayNumber(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

function fromDayNumber(n) {
  const d = new Date(n * DAY_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function addDays(dateStr, n) {
  return fromDayNumber(dayNumber(dateStr) + n);
}

/** from에서 to까지 며칠인지 (to가 뒤면 양수) */
export function diffDays(from, to) {
  return dayNumber(to) - dayNumber(from);
}

/** 0=일요일 … 6=토요일 */
export function weekday(dateStr) {
  return new Date(dayNumber(dateStr) * DAY_MS).getUTCDay();
}

export function weekdayLabel(dateStr) {
  return WEEKDAYS[weekday(dateStr)];
}

/** 그 주 월요일 */
export function mondayOf(dateStr) {
  return addDays(dateStr, -((weekday(dateStr) + 6) % 7));
}

export function toMinutes(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

export function fromMinutes(min) {
  const m = ((min % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** 날짜+시각 → 스탬프(분) */
export function stamp(dateStr, timeStr = '00:00') {
  return dayNumber(dateStr) * 1440 + toMinutes(timeStr);
}

/** 스탬프 → { date, time } */
export function fromStamp(s) {
  return { date: fromDayNumber(Math.floor(s / 1440)), time: fromMinutes(s) };
}

/** 지금(Date) → 스탬프 */
export function nowStamp(now) {
  return stamp(toDateStr(now), toTimeStr(now));
}

/** 스탬프 → 그 로컬 시각의 ISO 문자열 (createdAt 같은 기록용) */
export function stampToIso(s) {
  const { date, time } = fromStamp(s);
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return new Date(y, mo - 1, d, h, mi).toISOString();
}

/** '2026-12-12' → '12월 12일 (토)' */
export function formatDate(dateStr) {
  const [, m, d] = dateStr.split('-').map(Number);
  return `${m}월 ${d}일 (${weekdayLabel(dateStr)})`;
}
