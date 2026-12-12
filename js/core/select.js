// 화면이 읽어 가는 계산 (state를 바꾸지 않는다)

import { diffDays, fromStamp, nowStamp, toDateStr } from './date.js';
import {
  bookedOf, cancelDeadline, checkBooking, checkMemberCancel, classStart, findClass,
  hasEnded, hasStarted, waitingOf,
} from './rules.js';

export const EXPIRING_DAYS = 7;

const byStart = (a, b) => classStart(a) - classStart(b);

/** 그날 수업 (시작 순). 취소된 수업은 includeCanceled일 때만. */
export function classesOn(state, date, { includeCanceled = false } = {}) {
  return state.classes.filter((c) => c.date === date && (includeCanceled || !c.canceled)).sort(byStart);
}

/** 수업 한 개의 현황 */
export function classInfo(state, classId, now) {
  const cls = findClass(state, classId);
  if (!cls) return null;
  const booked = bookedOf(state, classId);
  const waiting = waitingOf(state, classId);
  return {
    cls,
    instructor: state.instructors.find((i) => i.id === cls.instructorId) ?? null,
    booked,
    waiting,
    seatsLeft: Math.max(0, cls.capacity - booked.length),
    full: booked.length >= cls.capacity,
    started: hasStarted(cls, now),
    ended: hasEnded(cls, now),
  };
}

/** 관리자 "오늘" 요약: 수업 5 · 예약 32 · 빈자리 8 · 대기 3 */
export function daySummary(state, date) {
  const list = classesOn(state, date);
  let booked = 0;
  let seatsLeft = 0;
  let waiting = 0;
  for (const c of list) {
    const n = bookedOf(state, c.id).length;
    booked += n;
    seatsLeft += Math.max(0, c.capacity - n);
    waiting += waitingOf(state, c.id).length;
  }
  return { classes: list.length, booked, seatsLeft, waiting };
}

/** 대기 순번 (1부터). 대기가 아니면 null */
export function waitPosition(state, bookingId) {
  const b = state.bookings.find((x) => x.id === bookingId);
  if (!b || b.status !== 'waiting') return null;
  return waitingOf(state, b.classId).findIndex((x) => x.id === bookingId) + 1;
}

/** 출석 표시: 'attended' 출석 · 'absent' 결석(끝난 수업에서 체크 안 함 포함) · 'pending' 아직 */
export function attendanceOf(booking, cls, now) {
  if (booking.attended === true) return 'attended';
  if (booking.attended === false) return 'absent';
  return hasEnded(cls, now) ? 'absent' : 'pending';
}

/** 수강권 상태: 만료·만료 임박(7일 이내)·잔여 1회 이하 */
export function passStatus(member, now) {
  const p = member.pass;
  if (!p) return { remaining: 0, expires: null, daysLeft: null, expired: true, expiringSoon: false, low: true, usable: false };
  const daysLeft = diffDays(toDateStr(now), p.expires);
  const expired = daysLeft < 0;
  return {
    remaining: p.remaining,
    expires: p.expires,
    daysLeft,
    expired,
    expiringSoon: !expired && daysLeft <= EXPIRING_DAYS,
    low: p.remaining <= 1,
    usable: !expired && p.remaining > 0,
  };
}

/**
 * 고객 시간표 카드의 상태.
 * kind: 'booked'(예약됨) · 'waiting'(대기 N번) · 'book'(예약하기) · 'wait'(대기 신청)
 *       · 'past'(지난 수업, 버튼 없음) · 'canceled'(취소된 수업) · 'blocked'(예약 불가, message 있음)
 */
export function cardState(state, classId, memberId, now) {
  const info = classInfo(state, classId, now);
  if (!info) return null;
  const base = { seatsLeft: info.seatsLeft, waitingCount: info.waiting.length, full: info.full };
  if (info.cls.canceled) return { ...base, kind: 'canceled' };
  const mine = state.bookings.find((b) => b.classId === classId && b.memberId === memberId && b.status !== 'canceled');
  if (mine?.status === 'booked') return { ...base, kind: 'booked', booking: mine };
  if (info.started) return { ...base, kind: 'past' };
  if (mine?.status === 'waiting') return { ...base, kind: 'waiting', booking: mine, position: waitPosition(state, mine.id) };
  const check = checkBooking(state, classId, memberId, now);
  if (!check.ok) return { ...base, kind: 'blocked', code: check.code, message: check.message };
  return { ...base, kind: check.action };
}

/** 고객이 취소할 수 있는지와 마감 시각 */
export function cancelInfo(state, booking, now) {
  const cls = findClass(state, booking.classId);
  const deadline = fromStamp(cancelDeadline(state, cls));
  const check = checkMemberCancel(state, booking.id, now);
  return { canCancel: check.ok, deadline, message: check.ok ? null : check.message };
}

/**
 * 고객 "내 예약": 예정(끝나지 않은 확정·대기, 가까운 순) / 지난(끝난 확정, 최근 순)
 */
export function memberSchedule(state, memberId, now) {
  const upcoming = [];
  const past = [];
  for (const b of state.bookings) {
    if (b.memberId !== memberId || b.status === 'canceled') continue;
    const cls = findClass(state, b.classId);
    if (!cls || cls.canceled) continue;
    if (!hasEnded(cls, now)) {
      upcoming.push({
        booking: b, cls,
        position: b.status === 'waiting' ? waitPosition(state, b.id) : null,
        ...cancelInfo(state, b, now),
      });
    } else if (b.status === 'booked') {
      past.push({ booking: b, cls, attendance: attendanceOf(b, cls, now) });
    }
  }
  upcoming.sort((a, b) => byStart(a.cls, b.cls));
  past.sort((a, b) => byStart(b.cls, a.cls));
  return { upcoming, past };
}

/** 홈 "다음 예약": 아직 시작 전인 확정 예약 중 가장 가까운 것 */
export function nextBooking(state, memberId, now) {
  const nowS = nowStamp(now);
  return memberSchedule(state, memberId, now).upcoming
    .find((x) => x.booking.status === 'booked' && classStart(x.cls) > nowS) ?? null;
}

/** 확정됐지만 고객이 아직 알림을 못 본 예약 (seen: 이미 본 bookingId 모음) */
export function unseenPromotions(state, memberId, seen = []) {
  return state.bookings.filter((b) => b.memberId === memberId && b.status === 'booked' && b.promotedAt && !seen.includes(b.id));
}
