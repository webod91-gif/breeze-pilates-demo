// 예약·대기·취소·출석 규칙 (정의서 4장).
// 모든 명령 함수는 state를 바꾸지 않고 새 state를 돌려준다.
//   성공: { ok: true, state, ... }
//   실패: { ok: false, code, message }   message는 화면에 그대로 보여 줄 한국어 문구

import { isDateStr, isTimeStr, nowStamp, stamp, toDateStr } from './date.js';

export const LEVELS = ['초급', '중급', '고급'];

const MESSAGES = {
  CLASS_NOT_FOUND: () => '수업을 찾을 수 없습니다.',
  MEMBER_NOT_FOUND: () => '회원을 찾을 수 없습니다.',
  BOOKING_NOT_FOUND: () => '예약을 찾을 수 없습니다.',
  CLASS_CANCELED: () => '취소된 수업입니다.',
  CLASS_STARTED: () => '이미 시작했거나 지난 수업입니다.',
  ALREADY_BOOKED: () => '이미 예약한 수업입니다.',
  TIME_CONFLICT: () => '같은 시간에 예약한 수업이 있습니다',
  NO_PASS: () => '수강권이 없습니다. 스튜디오에 문의해 주세요',
  CANCEL_CLOSED: ({ hours }) => `취소 마감 (수업 ${hours}시간 전까지)`,
  NOT_ACTIVE: () => '이미 취소된 예약입니다.',
  NOT_BOOKED: () => '확정된 예약에만 출석을 체크할 수 있습니다.',
  ATTENDANCE_TOO_EARLY: () => '출석 체크는 수업 당일부터 할 수 있습니다.',
  CAPACITY_TOO_SMALL: ({ booked }) => `정원을 예약 인원(${booked}명)보다 적게 줄일 수 없습니다.`,
  INVALID: ({ field }) => `${field} 값을 확인해 주세요.`,
};

export function fail(code, extra = {}) {
  return { ok: false, code, message: MESSAGES[code](extra) };
}

const clone = (s) => structuredClone(s);

// ───────── 작은 도우미 ─────────

export const classStart = (cls) => stamp(cls.date, cls.start);
export const classEnd = (cls) => classStart(cls) + cls.minutes;
export const hasStarted = (cls, now) => nowStamp(now) >= classStart(cls);
export const hasEnded = (cls, now) => nowStamp(now) >= classEnd(cls);

/** 두 수업 시간이 겹치는가 */
export function overlaps(a, b) {
  return classStart(a) < classEnd(b) && classStart(b) < classEnd(a);
}

/** 고객이 직접 취소할 수 있는 마지막 시각(스탬프) */
export function cancelDeadline(state, cls) {
  return classStart(cls) - state.settings.cancelHours * 60;
}

export const findClass = (state, id) => state.classes.find((c) => c.id === id);
export const findMember = (state, id) => state.members.find((m) => m.id === id);
export const findBooking = (state, id) => state.bookings.find((b) => b.id === id);

const idNum = (id) => Number(String(id).replace(/\D/g, '')) || 0;

function nextId(list, prefix) {
  return prefix + (list.reduce((max, x) => Math.max(max, idNum(x.id)), 0) + 1);
}

/** 대기 순서: 먼저 신청한 순, 같으면 먼저 만든 순 */
export function byCreated(a, b) {
  return a.createdAt === b.createdAt ? idNum(a.id) - idNum(b.id) : a.createdAt < b.createdAt ? -1 : 1;
}

export function bookedOf(state, classId) {
  return state.bookings.filter((b) => b.classId === classId && b.status === 'booked');
}

export function waitingOf(state, classId) {
  return state.bookings.filter((b) => b.classId === classId && b.status === 'waiting').sort(byCreated);
}

/** 이 수업에 쓸 수 있는 수강권이 있는가: 잔여 1회 이상, 수업 날짜가 만료일 이전(당일 포함) */
export function hasUsablePass(member, cls) {
  const p = member.pass;
  return Boolean(p) && p.remaining > 0 && cls.date <= p.expires;
}

/** 회원이 이 수업과 같은 시간에 확정·대기 중인 다른 수업이 있는가 */
function hasConflict(state, memberId, cls, { bookedOnly = false } = {}) {
  return state.bookings.some((b) => {
    if (b.memberId !== memberId || b.classId === cls.id) return false;
    if (b.status === 'canceled' || (bookedOnly && b.status !== 'booked')) return false;
    const other = findClass(state, b.classId);
    return other && !other.canceled && overlaps(other, cls);
  });
}

function restorePass(member) {
  if (!member?.pass) return;
  member.pass.remaining = Math.min(member.pass.total, member.pass.remaining + 1);
}

function recomputeLastVisit(state, memberId) {
  const member = findMember(state, memberId);
  if (!member) return;
  let last = null;
  for (const b of state.bookings) {
    if (b.memberId !== memberId || b.status !== 'booked' || b.attended !== true) continue;
    const cls = findClass(state, b.classId);
    if (cls && (!last || cls.date > last)) last = cls.date;
  }
  member.lastVisit = last;
}

/**
 * 빈자리가 있으면 대기자를 순서대로 확정한다. (s를 직접 바꾼다)
 * 수강권이 없거나 같은 시간에 확정 예약이 있는 대기자는 건너뛰고 대기로 남긴다.
 */
function promoteWaiters(s, classId, now) {
  const cls = findClass(s, classId);
  const promoted = [];
  if (!cls || cls.canceled || hasStarted(cls, now)) return promoted;
  let free = cls.capacity - bookedOf(s, classId).length;
  for (const w of waitingOf(s, classId)) {
    if (free <= 0) break;
    const member = findMember(s, w.memberId);
    if (!member || !hasUsablePass(member, cls) || hasConflict(s, w.memberId, cls, { bookedOnly: true })) continue;
    w.status = 'booked';
    w.attended = null;
    w.promotedAt = now.toISOString();
    member.pass.remaining -= 1;
    promoted.push(w.id);
    free -= 1;
  }
  return promoted;
}

// ───────── 고객: 예약 ─────────

/**
 * 예약할 수 있는지만 본다. ok이면 action은 'book'(자리 있음) 또는 'wait'(정원 참 → 대기 신청).
 */
export function checkBooking(state, classId, memberId, now) {
  const cls = findClass(state, classId);
  if (!cls) return fail('CLASS_NOT_FOUND');
  const member = findMember(state, memberId);
  if (!member) return fail('MEMBER_NOT_FOUND');
  if (cls.canceled) return fail('CLASS_CANCELED');
  if (hasStarted(cls, now)) return fail('CLASS_STARTED');
  const mine = state.bookings.find((b) => b.classId === classId && b.memberId === memberId && b.status !== 'canceled');
  if (mine) return fail('ALREADY_BOOKED');
  if (hasConflict(state, memberId, cls)) return fail('TIME_CONFLICT');
  if (!hasUsablePass(member, cls)) return fail('NO_PASS');
  const full = bookedOf(state, classId).length >= cls.capacity;
  return { ok: true, action: full ? 'wait' : 'book' };
}

/** 예약(자리 있으면 확정·수강권 1회 차감) 또는 대기 신청(차감 없음) */
export function bookClass(state, { classId, memberId }, now) {
  const check = checkBooking(state, classId, memberId, now);
  if (!check.ok) return check;
  const s = clone(state);
  const booking = {
    id: nextId(s.bookings, 'b'),
    classId,
    memberId,
    status: check.action === 'book' ? 'booked' : 'waiting',
    attended: null,
    createdAt: now.toISOString(),
    promotedAt: null,
  };
  s.bookings.push(booking);
  if (booking.status === 'booked') findMember(s, memberId).pass.remaining -= 1;
  return { ok: true, state: s, booking, action: check.action };
}

// ───────── 취소 ─────────

/** 고객이 직접 취소할 수 있는가. 대기는 수업 시작 전까지, 확정은 취소 마감까지. */
export function checkMemberCancel(state, bookingId, now) {
  const b = findBooking(state, bookingId);
  if (!b) return fail('BOOKING_NOT_FOUND');
  if (b.status === 'canceled') return fail('NOT_ACTIVE');
  const cls = findClass(state, b.classId);
  if (!cls) return fail('CLASS_NOT_FOUND');
  if (b.status === 'waiting') {
    return hasStarted(cls, now) ? fail('CLASS_STARTED') : { ok: true };
  }
  if (nowStamp(now) > cancelDeadline(state, cls)) {
    return fail('CANCEL_CLOSED', { hours: state.settings.cancelHours });
  }
  return { ok: true };
}

/** 고객 취소: 확정이면 수강권 복원 후 대기 1번 자동 확정 */
export function cancelByMember(state, bookingId, now) {
  const check = checkMemberCancel(state, bookingId, now);
  if (!check.ok) return check;
  return cancelBooking(state, bookingId, { restore: true }, now);
}

/** 관리자 취소: 언제든 가능, 수강권 복원 여부를 고른다 */
export function cancelByAdmin(state, bookingId, { restore = true } = {}, now) {
  const b = findBooking(state, bookingId);
  if (!b) return fail('BOOKING_NOT_FOUND');
  if (b.status === 'canceled') return fail('NOT_ACTIVE');
  return cancelBooking(state, bookingId, { restore }, now);
}

function cancelBooking(state, bookingId, { restore }, now) {
  const s = clone(state);
  const b = findBooking(s, bookingId);
  const wasBooked = b.status === 'booked';
  b.status = 'canceled';
  b.attended = null;
  let promoted = [];
  if (wasBooked) {
    if (restore) restorePass(findMember(s, b.memberId));
    recomputeLastVisit(s, b.memberId);
    promoted = promoteWaiters(s, b.classId, now);
  }
  return { ok: true, state: s, promoted };
}

/** 관리자 수업 취소: 확정·대기 예약 모두 취소, 확정 예약의 수강권 복원 */
export function cancelClass(state, classId) {
  const cls = findClass(state, classId);
  if (!cls) return fail('CLASS_NOT_FOUND');
  if (cls.canceled) return fail('CLASS_CANCELED');
  const s = clone(state);
  findClass(s, classId).canceled = true;
  const restored = [];
  for (const b of s.bookings) {
    if (b.classId !== classId || b.status === 'canceled') continue;
    if (b.status === 'booked') {
      restorePass(findMember(s, b.memberId));
      restored.push(b.memberId);
    }
    b.status = 'canceled';
    b.attended = null;
  }
  restored.forEach((id) => recomputeLastVisit(s, id));
  return { ok: true, state: s, restored };
}

// ───────── 출석 ─────────

/** attended: true(출석) · false(결석) · null(미체크). 수업 당일부터 체크할 수 있다. */
export function setAttendance(state, bookingId, attended, now) {
  const b = findBooking(state, bookingId);
  if (!b) return fail('BOOKING_NOT_FOUND');
  if (b.status !== 'booked') return fail('NOT_BOOKED');
  const cls = findClass(state, b.classId);
  if (toDateStr(now) < cls.date) return fail('ATTENDANCE_TOO_EARLY');
  if (![true, false, null].includes(attended)) return fail('INVALID', { field: '출석' });
  const s = clone(state);
  findBooking(s, bookingId).attended = attended;
  recomputeLastVisit(s, b.memberId);
  return { ok: true, state: s };
}

// ───────── 관리자: 수업 편성·설정 ─────────

function validateClassFields(state, c) {
  if (!isDateStr(c.date)) return fail('INVALID', { field: '날짜' });
  if (!isTimeStr(c.start)) return fail('INVALID', { field: '시작 시각' });
  if (!Number.isInteger(c.minutes) || c.minutes < 10 || c.minutes > 180) return fail('INVALID', { field: '수업 시간' });
  if (typeof c.title !== 'string' || !c.title.trim() || c.title.trim().length > 30) return fail('INVALID', { field: '수업명' });
  if (!LEVELS.includes(c.level)) return fail('INVALID', { field: '난이도' });
  if (!state.instructors.some((i) => i.id === c.instructorId)) return fail('INVALID', { field: '강사' });
  if (!Number.isInteger(c.capacity) || c.capacity < 1 || c.capacity > 30) return fail('INVALID', { field: '정원' });
  return null;
}

export function addClass(state, input) {
  const cls = {
    id: nextId(state.classes, 'c'),
    date: input.date,
    start: input.start,
    minutes: input.minutes ?? 50,
    title: typeof input.title === 'string' ? input.title.trim() : input.title,
    level: input.level ?? '초급',
    instructorId: input.instructorId,
    capacity: input.capacity ?? state.settings.defaultCapacity,
    canceled: false,
  };
  const err = validateClassFields(state, cls);
  if (err) return err;
  const s = clone(state);
  s.classes.push(cls);
  return { ok: true, state: s, cls };
}

/** 수업 정보 수정. 정원을 늘리면 대기자가 자동 확정된다. */
export function updateClass(state, classId, patch, now) {
  const cls = findClass(state, classId);
  if (!cls) return fail('CLASS_NOT_FOUND');
  if (cls.canceled) return fail('CLASS_CANCELED');
  const allowed = ['date', 'start', 'minutes', 'title', 'level', 'instructorId', 'capacity'];
  const next = { ...cls };
  for (const k of allowed) if (k in patch) next[k] = k === 'title' ? String(patch[k]).trim() : patch[k];
  const err = validateClassFields(state, next);
  if (err) return err;
  const booked = bookedOf(state, classId).length;
  if (next.capacity < booked) return fail('CAPACITY_TOO_SMALL', { booked });
  const s = clone(state);
  Object.assign(findClass(s, classId), next);
  const promoted = promoteWaiters(s, classId, now);
  return { ok: true, state: s, promoted };
}

export function updateSettings(state, patch) {
  const next = { ...state.settings, ...patch };
  if (!Number.isInteger(next.cancelHours) || next.cancelHours < 0 || next.cancelHours > 72) return fail('INVALID', { field: '취소 마감' });
  if (!Number.isInteger(next.defaultCapacity) || next.defaultCapacity < 1 || next.defaultCapacity > 30) return fail('INVALID', { field: '기본 정원' });
  const s = clone(state);
  s.settings = { cancelHours: next.cancelHours, defaultCapacity: next.defaultCapacity };
  return { ok: true, state: s };
}
