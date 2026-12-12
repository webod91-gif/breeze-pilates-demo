// 핵심 로직 테스트 — 정의서 9장 수용 시나리오 1~8과 그 주변 경계
// 실행: app 폴더에서 `npm test` (또는 `node --test`)

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { addDays, diffDays, formatDate, isDateStr, mondayOf, stamp, toDateStr, weekday } from '../js/core/date.js';
import { createSample, DEMO_MEMBER_ID, DAYS_AFTER, DAYS_BEFORE } from '../js/core/seed.js';
import {
  addClass, bookClass, bookedOf, cancelByAdmin, cancelByMember, cancelClass, classEnd, classStart,
  findBooking, findMember, overlaps, setAttendance, updateClass, updateSettings, waitingOf,
} from '../js/core/rules.js';
import {
  attendanceOf, cardState, classInfo, daySummary, memberSchedule, nextBooking, passStatus, waitPosition,
} from '../js/core/select.js';

// 기준 시각: 2026-12-12 (토) 10:20 (기기 로컬)
const NOW = new Date(2026, 11, 12, 10, 20);
const TODAY = '2026-12-12';
const later = (min) => new Date(NOW.getTime() + min * 60000);

// ───────── 작은 테스트용 상태 ─────────
function makeState({ classes = [], members = [], bookings = [], cancelHours = 4 } = {}) {
  return {
    schemaVersion: 1,
    seededOn: TODAY,
    settings: { cancelHours, defaultCapacity: 6 },
    instructors: [{ id: 'i1', name: '이서연' }],
    classes: classes.map((c) => ({ minutes: 50, title: '기구 필라테스', level: '초급', instructorId: 'i1', capacity: 6, canceled: false, ...c })),
    members: members.map((m) => ({ lastVisit: null, ...m, pass: { name: '10회권', total: 10, remaining: 5, expires: '2027-01-31', ...m.pass } })),
    bookings: bookings.map((b, i) => ({ id: `b${i + 1}`, status: 'booked', attended: null, createdAt: `2026-12-1${i % 2}T0${i % 10}:00:00.000Z`, promotedAt: null, ...b })),
  };
}

/** 정원이 찬 수업 하나 + 회원 여럿 */
function fullClassState(extra = {}) {
  const members = Array.from({ length: 9 }, (_, i) => ({ id: `m${i + 1}`, name: `회원${i + 1}` }));
  const bookings = members.slice(0, 6).map((m) => ({ classId: 'c1', memberId: m.id }));
  return makeState({ classes: [{ id: 'c1', date: TODAY, start: '19:00' }], members, bookings, ...extra });
}

function ok(result) {
  assert.equal(result.ok, true, result.message);
  return result;
}

// ───────── 날짜 ─────────
describe('날짜 계산', () => {
  test('날짜 더하기·차이·요일은 월말·연말을 넘어도 맞다', () => {
    assert.equal(addDays('2026-12-30', 3), '2027-01-02');
    assert.equal(addDays('2028-03-01', -1), '2028-02-29');
    assert.equal(diffDays('2026-12-12', '2027-01-31'), 50);
    assert.equal(weekday('2026-12-12'), 6);
    assert.equal(mondayOf('2026-12-13'), '2026-12-07');
    assert.equal(formatDate('2026-12-12'), '12월 12일 (토)');
  });

  test('없는 날짜는 거른다', () => {
    assert.equal(isDateStr('2026-02-30'), false);
    assert.equal(isDateStr('2026-12-12'), true);
  });

  test('기기 로컬 시각을 그대로 쓴다 (타임존 변환 없음)', () => {
    assert.equal(toDateStr(new Date(2026, 11, 12, 23, 59)), '2026-12-12');
    assert.equal(stamp('2026-12-13', '00:00') - stamp('2026-12-12', '23:00'), 60);
  });
});

// ───────── 시나리오 1: 오늘 기준 샘플 ─────────
describe('시나리오 1 · 처음 열면 오늘 기준 샘플이 생긴다', () => {
  const sample = createSample(NOW);

  test('지난 7일 ~ 앞으로 14일, 하루 4~6개 수업', () => {
    const dates = [...new Set(sample.classes.map((c) => c.date))].sort();
    assert.equal(dates[0], addDays(TODAY, -DAYS_BEFORE));
    assert.equal(dates.at(-1), addDays(TODAY, DAYS_AFTER));
    assert.equal(dates.length, DAYS_BEFORE + DAYS_AFTER + 1);
    for (const d of dates) {
      const n = sample.classes.filter((c) => c.date === d).length;
      assert.ok(n >= 4 && n <= 6, `${d}: ${n}개`);
    }
    assert.ok(sample.classes.some((c) => c.date > TODAY));
  });

  test('몇 달 뒤 열어도 그날 기준으로 만든다', () => {
    const s = createSample(new Date(2027, 5, 1, 9, 0));
    assert.equal(s.seededOn, '2027-06-01');
    assert.ok(s.classes.some((c) => c.date === '2027-06-15'));
  });

  test('강사 3명, 회원 24명, 김하늘 고정', () => {
    assert.equal(sample.instructors.length, 3);
    assert.equal(sample.members.length, 24);
    assert.equal(findMember(sample, DEMO_MEMBER_ID).name, '김하늘');
  });

  test('같은 날 다시 만들면 같은 샘플', () => {
    assert.deepEqual(createSample(NOW), sample);
  });

  test('인기 시간대는 정원이 차고 대기가 있다', () => {
    const upcomingFull = sample.classes.filter((c) => c.date >= TODAY && c.date <= addDays(TODAY, 7)
      && bookedOf(sample, c.id).length === c.capacity && waitingOf(sample, c.id).length > 0);
    assert.ok(upcomingFull.length >= 5, `대기 있는 수업 ${upcomingFull.length}개`);
  });

  for (const when of [NOW, new Date(2026, 11, 12, 23, 50), new Date(2026, 11, 13, 6, 0), new Date(2027, 1, 28, 14, 5)]) {
    test(`데이터가 규칙에 맞는다 (${when.toLocaleString('ko-KR')})`, () => {
      const s = createSample(when);
      const cls = (id) => s.classes.find((c) => c.id === id);
      for (const c of s.classes) {
        const booked = bookedOf(s, c.id).length;
        assert.ok(booked <= c.capacity);
        if (waitingOf(s, c.id).length) assert.equal(booked, c.capacity, '자리가 남았는데 대기가 있음');
      }
      for (const m of s.members) {
        assert.ok(m.pass.remaining >= 0 && m.pass.remaining <= m.pass.total);
        const mine = s.bookings.filter((b) => b.memberId === m.id && b.status !== 'canceled').map((b) => cls(b.classId));
        for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) {
          assert.ok(!overlaps(mine[i], mine[j]), `${m.name} 같은 시간 중복`);
        }
        for (const c of mine) assert.ok(c.date <= m.pass.expires, `${m.name} 만료 뒤 예약`);
      }
      for (const b of s.bookings) {
        if (b.attended !== null) assert.ok(classEnd(cls(b.classId)) <= stamp(toDateStr(when), `${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`));
      }
      // 김하늘: 앞으로 확정 예약, 대기 1번, 지난 출석 기록
      const sched = memberSchedule(s, DEMO_MEMBER_ID, when);
      assert.ok(nextBooking(s, DEMO_MEMBER_ID, when), '다음 예약 없음');
      assert.ok(sched.upcoming.some((x) => x.position === 1), '대기 1번 없음');
      assert.ok(sched.past.some((x) => x.attendance === 'attended'));
      assert.ok(sched.past.some((x) => x.attendance === 'absent'));
      // 시연용 예약 거리: 오늘~내일 김하늘이 바로 예약할 수 있는 수업이 있다
      const bookable = s.classes.filter((c) => diffDays(toDateStr(when), c.date) <= 1)
        .some((c) => cardState(s, c.id, DEMO_MEMBER_ID, when).kind === 'book');
      assert.ok(bookable, '바로 예약할 수업 없음');
    });
  }

  test('주의 대상 회원: 잔여 0회 · 만료 · 만료 임박 · 잔여 1회', () => {
    const st = sample.members.map((m) => passStatus(m, NOW));
    assert.ok(st.some((p) => p.remaining === 0));
    assert.ok(st.some((p) => p.expired));
    assert.ok(st.some((p) => p.expiringSoon));
    assert.ok(st.some((p) => p.low && p.remaining === 1));
  });
});

// ───────── 시나리오 2 ─────────
test('시나리오 2 · 자리 있는 수업을 예약하면 확정되고 잔여가 1 줄어든다', () => {
  const s = makeState({ classes: [{ id: 'c1', date: TODAY, start: '20:00' }], members: [{ id: 'm1', name: '김하늘' }] });
  const r = ok(bookClass(s, { classId: 'c1', memberId: 'm1' }, NOW));
  assert.equal(r.action, 'book');
  assert.equal(r.booking.status, 'booked');
  assert.equal(findMember(r.state, 'm1').pass.remaining, 4);
  assert.equal(findMember(s, 'm1').pass.remaining, 5, '원래 state는 그대로');
  assert.equal(cardState(r.state, 'c1', 'm1', NOW).kind, 'booked');
});

// ───────── 시나리오 3 ─────────
test('시나리오 3 · 정원이 찬 수업은 대기 신청이 되고, 대기 1번, 수강권은 그대로', () => {
  const s = fullClassState();
  assert.equal(cardState(s, 'c1', 'm7', NOW).kind, 'wait');
  const r = ok(bookClass(s, { classId: 'c1', memberId: 'm7' }, NOW));
  assert.equal(r.action, 'wait');
  assert.equal(r.booking.status, 'waiting');
  assert.equal(waitPosition(r.state, r.booking.id), 1);
  assert.equal(findMember(r.state, 'm7').pass.remaining, 5);
  const r2 = ok(bookClass(r.state, { classId: 'c1', memberId: 'm8' }, later(1)));
  assert.equal(waitPosition(r2.state, r2.booking.id), 2);
  assert.deepEqual(cardState(r2.state, 'c1', 'm8', NOW).position, 2);
});

// ───────── 시나리오 4 ─────────
describe('시나리오 4 · 확정 예약자가 취소하면 대기 1번이 확정된다', () => {
  test('대기 1번 확정 + 그 회원 잔여 1 감소 + 취소한 회원 복원', () => {
    let s = fullClassState();
    s = ok(bookClass(s, { classId: 'c1', memberId: 'm7' }, NOW)).state;
    s = ok(bookClass(s, { classId: 'c1', memberId: 'm8' }, later(1))).state;
    const target = s.bookings.find((b) => b.memberId === 'm1');
    const r = ok(cancelByMember(s, target.id, later(2)));
    assert.equal(findBooking(r.state, target.id).status, 'canceled');
    assert.equal(findMember(r.state, 'm1').pass.remaining, 6);
    const m7 = r.state.bookings.find((b) => b.memberId === 'm7');
    assert.equal(m7.status, 'booked');
    assert.ok(m7.promotedAt, '알림용 확정 시각');
    assert.deepEqual(r.promoted, [m7.id]);
    assert.equal(findMember(r.state, 'm7').pass.remaining, 4);
    const m8 = r.state.bookings.find((b) => b.memberId === 'm8');
    assert.equal(waitPosition(r.state, m8.id), 1, '2번이 1번으로');
    assert.equal(findMember(r.state, 'm8').pass.remaining, 5);
  });

  test('대기 1번이 수강권이 없으면 건너뛰고 다음 사람을 확정한다', () => {
    let s = fullClassState();
    s = ok(bookClass(s, { classId: 'c1', memberId: 'm7' }, NOW)).state;
    s = ok(bookClass(s, { classId: 'c1', memberId: 'm8' }, later(1))).state;
    findMember(s, 'm7').pass.remaining = 0; // 그사이 다 씀
    const r = ok(cancelByMember(s, s.bookings.find((b) => b.memberId === 'm1').id, later(2)));
    assert.equal(r.state.bookings.find((b) => b.memberId === 'm7').status, 'waiting');
    assert.equal(r.state.bookings.find((b) => b.memberId === 'm8').status, 'booked');
  });

  test('대기 취소는 수강권과 상관없고 순번만 당겨진다', () => {
    let s = fullClassState();
    s = ok(bookClass(s, { classId: 'c1', memberId: 'm7' }, NOW)).state;
    s = ok(bookClass(s, { classId: 'c1', memberId: 'm8' }, later(1))).state;
    const w1 = s.bookings.find((b) => b.memberId === 'm7');
    const r = ok(cancelByMember(s, w1.id, later(500)));  // 마감 지나도 대기는 시작 전까지 취소 가능
    assert.equal(findMember(r.state, 'm7').pass.remaining, 5);
    assert.equal(waitPosition(r.state, r.state.bookings.find((b) => b.memberId === 'm8').id), 1);
    assert.equal(bookedOf(r.state, 'c1').length, 6);
  });

  test('정원을 늘리면 대기자가 확정된다', () => {
    let s = fullClassState();
    s = ok(bookClass(s, { classId: 'c1', memberId: 'm7' }, NOW)).state;
    const r = ok(updateClass(s, 'c1', { capacity: 7 }, later(1)));
    assert.equal(r.state.bookings.find((b) => b.memberId === 'm7').status, 'booked');
    assert.equal(updateClass(s, 'c1', { capacity: 5 }, NOW).code, 'CAPACITY_TOO_SMALL');
  });
});

// ───────── 시나리오 5 ─────────
describe('시나리오 5 · 취소 마감', () => {
  // 13:20 수업 = 지금(10:20)부터 3시간 뒤
  const base = () => makeState({
    classes: [{ id: 'c1', date: TODAY, start: '13:20' }],
    members: [{ id: 'm1', name: '김하늘' }],
    bookings: [{ classId: 'c1', memberId: 'm1' }],
  });

  test('4시간 전 마감이면 3시간 남은 수업은 취소할 수 없고 "취소 마감" 문구가 나온다', () => {
    const r = cancelByMember(base(), 'b1', NOW);
    assert.equal(r.ok, false);
    assert.equal(r.code, 'CANCEL_CLOSED');
    assert.equal(r.message, '취소 마감 (수업 4시간 전까지)');
    const up = memberSchedule(base(), 'm1', NOW).upcoming[0];
    assert.equal(up.canCancel, false);
    assert.deepEqual(up.deadline, { date: TODAY, time: '09:20' });
  });

  test('설정을 2시간으로 바꾸면 취소할 수 있고 수강권이 복원된다', () => {
    const s = ok(updateSettings(base(), { cancelHours: 2 })).state;
    assert.equal(memberSchedule(s, 'm1', NOW).upcoming[0].canCancel, true);
    const r = ok(cancelByMember(s, 'b1', NOW));
    assert.equal(findMember(r.state, 'm1').pass.remaining, 6);
  });

  test('마감 시각 정각까지는 취소할 수 있다', () => {
    const s = ok(updateSettings(base(), { cancelHours: 3 })).state; // 마감 10:20 = 지금
    assert.equal(cancelByMember(s, 'b1', NOW).ok, true);
    assert.equal(cancelByMember(s, 'b1', later(1)).code, 'CANCEL_CLOSED');
  });

  test('관리자는 마감 뒤에도 취소할 수 있고 복원 여부를 고른다', () => {
    const keep = ok(cancelByAdmin(base(), 'b1', { restore: false }, NOW));
    assert.equal(findMember(keep.state, 'm1').pass.remaining, 5);
    const back = ok(cancelByAdmin(base(), 'b1', { restore: true }, NOW));
    assert.equal(findMember(back.state, 'm1').pass.remaining, 6);
  });

  test('설정값은 범위를 벗어나면 거절한다', () => {
    assert.equal(updateSettings(base(), { cancelHours: -1 }).ok, false);
    assert.equal(updateSettings(base(), { defaultCapacity: 0 }).ok, false);
    assert.equal(updateSettings(base(), { cancelHours: 2.5 }).ok, false);
  });
});

// ───────── 시나리오 6 ─────────
test('시나리오 6 · 같은 시간 다른 수업은 예약할 수 없다', () => {
  const s = makeState({
    classes: [
      { id: 'c1', date: TODAY, start: '19:00' },
      { id: 'c2', date: TODAY, start: '19:00', title: '매트 필라테스' },
      { id: 'c3', date: TODAY, start: '19:30', title: '바렐 필라테스' }, // 50분 수업과 겹침
      { id: 'c4', date: TODAY, start: '19:50' },                        // 끝나는 시각에 시작 → 가능
    ],
    members: [{ id: 'm1', name: '김하늘' }],
  });
  const s1 = ok(bookClass(s, { classId: 'c1', memberId: 'm1' }, NOW)).state;
  for (const id of ['c2', 'c3']) {
    const r = bookClass(s1, { classId: id, memberId: 'm1' }, NOW);
    assert.equal(r.code, 'TIME_CONFLICT');
    assert.equal(r.message, '같은 시간에 예약한 수업이 있습니다');
  }
  assert.equal(bookClass(s1, { classId: 'c4', memberId: 'm1' }, NOW).ok, true);
  assert.equal(bookClass(s1, { classId: 'c1', memberId: 'm1' }, NOW).code, 'ALREADY_BOOKED');
});

// ───────── 시나리오 7 ─────────
describe('시나리오 7 · 수강권 잔여 0회나 만료된 회원은 예약할 수 없다', () => {
  const classes = [{ id: 'c1', date: TODAY, start: '19:00' }, { id: 'c2', date: '2027-02-05', start: '19:00' }];

  test('잔여 0회', () => {
    const s = makeState({ classes, members: [{ id: 'm1', name: 'A', pass: { remaining: 0 } }] });
    const r = bookClass(s, { classId: 'c1', memberId: 'm1' }, NOW);
    assert.equal(r.code, 'NO_PASS');
    assert.equal(r.message, '수강권이 없습니다. 스튜디오에 문의해 주세요');
    assert.equal(cardState(s, 'c1', 'm1', NOW).kind, 'blocked');
  });

  test('이미 만료', () => {
    const s = makeState({ classes, members: [{ id: 'm1', name: 'A', pass: { expires: '2026-12-11' } }] });
    assert.equal(bookClass(s, { classId: 'c1', memberId: 'm1' }, NOW).code, 'NO_PASS');
  });

  test('수업 날짜가 만료일 뒤면 불가, 만료일 당일 수업은 가능', () => {
    const s = makeState({ classes, members: [{ id: 'm1', name: 'A', pass: { expires: '2026-12-12' } }] });
    assert.equal(bookClass(s, { classId: 'c1', memberId: 'm1' }, NOW).ok, true);
    assert.equal(bookClass(s, { classId: 'c2', memberId: 'm1' }, NOW).code, 'NO_PASS');
  });

  test('대기 신청도 같은 조건', () => {
    const s = fullClassState();
    findMember(s, 'm7').pass.remaining = 0;
    assert.equal(bookClass(s, { classId: 'c1', memberId: 'm7' }, NOW).code, 'NO_PASS');
  });
});

// ───────── 시나리오 8 ─────────
test('시나리오 8 · 관리자가 수업을 취소하면 확정 예약의 수강권이 모두 복원된다', () => {
  let s = fullClassState();
  s = ok(bookClass(s, { classId: 'c1', memberId: 'm7' }, NOW)).state; // 대기
  const before = Object.fromEntries(s.members.map((m) => [m.id, m.pass.remaining]));
  const r = ok(cancelClass(s, 'c1'));
  assert.equal(r.state.classes[0].canceled, true);
  assert.equal(r.restored.length, 6);
  for (const id of ['m1', 'm2', 'm3', 'm4', 'm5', 'm6']) {
    assert.equal(findMember(r.state, id).pass.remaining, before[id] + 1, id);
  }
  assert.equal(findMember(r.state, 'm7').pass.remaining, before.m7, '대기자는 차감된 적 없으니 그대로');
  assert.ok(r.state.bookings.every((b) => b.status === 'canceled'));
  assert.equal(bookClass(r.state, { classId: 'c1', memberId: 'm8' }, NOW).code, 'CLASS_CANCELED');
  assert.equal(cancelClass(r.state, 'c1').ok, false);
});

// ───────── 지난 수업·출석 ─────────
describe('지난 수업과 출석', () => {
  const s = makeState({
    classes: [{ id: 'c1', date: TODAY, start: '09:00' }, { id: 'c2', date: '2026-12-14', start: '10:00' }],
    members: [{ id: 'm1', name: '김하늘' }, { id: 'm2', name: '이도현' }],
    bookings: [{ classId: 'c1', memberId: 'm1' }, { classId: 'c1', memberId: 'm2' }, { classId: 'c2', memberId: 'm1' }],
  });

  test('시작한 수업은 예약할 수 없고 시간표에서 "지난 수업"이다', () => {
    const t = makeState({ classes: [{ id: 'c1', date: TODAY, start: '10:00' }], members: [{ id: 'm1', name: 'A' }] });
    assert.equal(bookClass(t, { classId: 'c1', memberId: 'm1' }, NOW).code, 'CLASS_STARTED');
    assert.equal(cardState(t, 'c1', 'm1', NOW).kind, 'past');
  });

  test('체크한 예약은 출석, 끝난 수업에서 체크 안 한 예약은 결석', () => {
    const r = ok(setAttendance(s, 'b1', true, NOW));
    const sched = memberSchedule(r.state, 'm1', NOW);
    assert.equal(sched.past[0].attendance, 'attended');
    assert.equal(findMember(r.state, 'm1').lastVisit, TODAY);
    assert.equal(memberSchedule(r.state, 'm2', NOW).past[0].attendance, 'absent');
    assert.equal(attendanceOf({ attended: null }, s.classes[1], NOW), 'pending');
  });

  test('출석 체크는 수업 당일부터', () => {
    assert.equal(setAttendance(s, 'b3', true, NOW).code, 'ATTENDANCE_TOO_EARLY');
  });

  test('출석을 풀면 최근 방문도 되돌아간다', () => {
    const a = ok(setAttendance(s, 'b1', true, NOW)).state;
    const b = ok(setAttendance(a, 'b1', null, NOW)).state;
    assert.equal(findMember(b, 'm1').lastVisit, null);
  });
});

// ───────── 관리자 조회·편성 ─────────
describe('관리자 화면 계산', () => {
  test('오늘 요약: 수업 · 예약 · 빈자리 · 대기', () => {
    let s = fullClassState();
    s.classes.push({ ...s.classes[0], id: 'c2', start: '20:00' });
    s = ok(bookClass(s, { classId: 'c1', memberId: 'm7' }, NOW)).state;
    s = ok(bookClass(s, { classId: 'c2', memberId: 'm8' }, NOW)).state;
    assert.deepEqual(daySummary(s, TODAY), { classes: 2, booked: 7, seatsLeft: 5, waiting: 1 });
    const info = classInfo(s, 'c1', NOW);
    assert.equal(info.full, true);
    assert.equal(info.waiting.length, 1);
  });

  test('수업 추가는 기본 정원을 쓰고 잘못된 값은 거절한다', () => {
    const s = makeState();
    const r = ok(addClass(s, { date: '2026-12-20', start: '18:00', title: '  매트 필라테스 ', level: '중급', instructorId: 'i1' }));
    assert.equal(r.cls.capacity, 6);
    assert.equal(r.cls.title, '매트 필라테스');
    assert.equal(addClass(s, { date: '2026-12-20', start: '25:00', title: 'x', level: '중급', instructorId: 'i1' }).ok, false);
    assert.equal(addClass(s, { date: '2026-12-20', start: '18:00', title: '', level: '중급', instructorId: 'i1' }).ok, false);
    assert.equal(addClass(s, { date: '2026-12-20', start: '18:00', title: 'x', level: '최고급', instructorId: 'i1' }).ok, false);
  });

  test('수강권 배지: 7일 이내 만료 임박, 잔여 1회 이하', () => {
    assert.equal(passStatus({ pass: { remaining: 3, expires: '2026-12-19' } }, NOW).expiringSoon, true);
    assert.equal(passStatus({ pass: { remaining: 3, expires: '2026-12-20' } }, NOW).expiringSoon, false);
    assert.equal(passStatus({ pass: { remaining: 1, expires: '2027-12-20' } }, NOW).low, true);
    assert.equal(passStatus({ pass: { remaining: 3, expires: '2026-12-11' } }, NOW).usable, false);
  });

  test('수업 시간 겹침 판단', () => {
    const a = { date: TODAY, start: '23:30', minutes: 50 };
    const b = { date: '2026-12-13', start: '00:10', minutes: 50 };
    assert.equal(overlaps(a, b), true, '자정을 넘는 수업');
    assert.equal(classStart(b) - classStart(a), 40);
  });
});
