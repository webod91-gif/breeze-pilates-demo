// 시연용 샘플 데이터. 저장된 날짜가 아니라 "지금" 기준으로 지난 7일 ~ 앞으로 14일을 만든다.
// 같은 날 만들면 늘 같은 결과가 나오도록 날짜에서 뽑은 고정 난수를 쓴다.
// 강사·회원 이름은 모두 가상이다.

import { addDays, diffDays, nowStamp, stamp, stampToIso, toDateStr, weekday } from './date.js';

export const SCHEMA_VERSION = 1;
export const DEMO_MEMBER_ID = 'm1'; // 고객 화면에 고정된 가상 회원 "김하늘"
export const DAYS_BEFORE = 7;
export const DAYS_AFTER = 14;

const INSTRUCTORS = [
  { id: 'i1', name: '이서연' },
  { id: 'i2', name: '박지우' },
  { id: 'i3', name: '최유하' },
];

const MEMBER_NAMES = [
  '김하늘', '이건우', '정다솜', '송가은', '백준서', '문하린', '윤서아', '강민재',
  '조유나', '한서준', '임소이', '오세린', '신다인', '장하율', '권나은', '황시우',
  '안소율', '류하준', '전예나', '홍태윤', '고은채', '배지안', '남다온', '서연우',
];

// 회원별로 꼭 보여 줄 수강권 상태 (나머지는 무작위)
//   rem: 지금 남은 횟수, exp: 오늘부터 며칠 뒤 만료(음수면 이미 만료), noFuture: 앞으로의 예약 없음
const MEMBER_PROFILES = {
  m1: { rem: 6, exp: 50, total: 10 },    // 김하늘
  m4: { rem: 1, exp: 35 },               // 잔여 1회 (주의)
  m9: { rem: 1, exp: 80 },
  m7: { rem: 4, exp: 4 },                // 만료 임박
  m15: { rem: 2, exp: 6 },
  m12: { rem: 0, exp: 20, noFuture: true },  // 잔여 0회 → 예약 불가
  m13: { rem: 3, exp: -3, noFuture: true },  // 만료 → 예약 불가
};

// 요일별 편성: [시작, 수업명, 난이도, 강사, 인기 시간대]
const C = (start, title, level, instructorId, popular = false) => ({ start, title, level, instructorId, popular });
const PLAN_A = [
  C('09:00', '기구 필라테스', '초급', 'i1'),
  C('11:00', '매트 필라테스', '중급', 'i2'),
  C('14:00', '바렐 필라테스', '중급', 'i3'),
  C('19:00', '기구 필라테스', '중급', 'i1', true),
  C('20:30', '스트레칭 & 코어', '초급', 'i2'),
];
const PLAN_B = [
  C('10:00', '기구 필라테스', '초급', 'i1'),
  C('12:00', '매트 필라테스', '초급', 'i3'),
  C('18:30', '바렐 필라테스', '고급', 'i3', true),
  C('20:00', '기구 필라테스', '중급', 'i2'),
];
const PLAN_WED = [...PLAN_A.slice(0, 3), C('16:00', '스트레칭 & 코어', '초급', 'i3'), ...PLAN_A.slice(3)];
const PLAN_SAT = [
  C('09:00', '기구 필라테스', '초급', 'i1'),
  C('11:00', '매트 필라테스', '중급', 'i2'),
  C('13:00', '바렐 필라테스', '중급', 'i3', true),
  C('18:30', '기구 필라테스', '초급', 'i1', true),
  C('20:00', '스트레칭 & 코어', '초급', 'i2'),
];
const PLAN_SUN = [
  C('10:00', '매트 필라테스', '초급', 'i2'),
  C('11:30', '기구 필라테스', '초급', 'i1', true),
  C('14:00', '바렐 필라테스', '중급', 'i3'),
  C('16:00', '스트레칭 & 코어', '초급', 'i2'),
];
const PLANS = [PLAN_SUN, PLAN_A, PLAN_B, PLAN_WED, PLAN_B, PLAN_A, PLAN_SAT];

// 고정 난수 (mulberry32)
function makeRandom(seedText) {
  let h = 1779033703;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 3432918353);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 샘플 상태를 만든다.
 * @param {Date} now 기기의 지금 시각
 */
export function createSample(now) {
  const today = toDateStr(now);
  const nowS = nowStamp(now);
  const rand = makeRandom(`breeze:${today}`);
  const int = (min, max) => min + Math.floor(rand() * (max - min + 1));
  const shuffle = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  // 수업
  const classes = [];
  const popular = new Set();
  for (let off = -DAYS_BEFORE; off <= DAYS_AFTER; off++) {
    const date = addDays(today, off);
    for (const p of PLANS[weekday(date)]) {
      const id = `c${classes.length + 1}`;
      classes.push({ id, date, start: p.start, minutes: 50, title: p.title, level: p.level, instructorId: p.instructorId, capacity: 6, canceled: false });
      if (p.popular) popular.add(id);
    }
  }
  const startOf = (c) => stamp(c.date, c.start);
  const started = (c) => startOf(c) <= nowS;
  const ended = (c) => startOf(c) + c.minutes <= nowS;

  // 회원 (수강권은 예약을 다 만든 뒤 맞춘다)
  const members = MEMBER_NAMES.map((name, i) => {
    const id = `m${i + 1}`;
    const prof = MEMBER_PROFILES[id] ?? { rem: int(2, 14), exp: int(20, 120) };
    return { id, name, prof };
  });
  const canBookFuture = (m) => !m.prof.noFuture && m.id !== DEMO_MEMBER_ID;

  // 예약 초안: 수업별 [확정 회원], [대기 회원]
  const plan = new Map(classes.map((c) => [c.id, { booked: [], waiting: [], attended: new Map() }]));

  // 김하늘: 지난 출석 3번 + 결석 1번, 앞으로 확정 2건, 대기 1번 1건
  const pastDone = classes.filter((c) => ended(c) && !popular.has(c.id));
  const demoPast = [...new Set([pastDone[2], pastDone[8], pastDone[15], pastDone[pastDone.length - 3]])].filter(Boolean);
  demoPast.forEach((c, i) => {
    plan.get(c.id).booked.push(DEMO_MEMBER_ID);
    plan.get(c.id).attended.set(DEMO_MEMBER_ID, i === 1 ? null : true); // 하나는 미체크 = 결석
  });
  const upcoming = classes.filter((c) => !started(c));
  const demoNext = upcoming.find((c) => !popular.has(c.id) && startOf(c) - nowS >= 60);
  const demoLater = upcoming.find((c) => !popular.has(c.id) && diffDays(today, c.date) >= 2 && c !== demoNext);
  const demoWait = upcoming.find((c) => popular.has(c.id) && diffDays(today, c.date) >= 3 && diffDays(today, c.date) <= 6);
  for (const c of [demoNext, demoLater]) if (c) plan.get(c.id).booked.push(DEMO_MEMBER_ID);
  if (demoWait) plan.get(demoWait.id).waiting.push(DEMO_MEMBER_ID);

  // 나머지 수업 채우기
  for (const c of classes) {
    const p = plan.get(c.id);
    const ahead = diffDays(today, c.date);
    let target;
    let waitCount = 0;
    if (started(c)) target = popular.has(c.id) ? 6 : int(3, 6);
    else if (popular.has(c.id) && ahead <= 7) {
      target = 6;
      waitCount = int(1, 2);
    } else if (popular.has(c.id)) target = int(3, 5);
    else target = Math.max(0, Math.min(5, int(2, 5) - Math.floor(ahead / 4)));

    const passValid = (m) => c.date <= addDays(today, m.prof.exp);
    const pool = shuffle(members.filter((m) => passValid(m) && (started(c) ? m.id !== DEMO_MEMBER_ID : canBookFuture(m))))
      .map((m) => m.id)
      .filter((id) => !p.booked.includes(id) && !p.waiting.includes(id));
    while (p.booked.length < target && pool.length) p.booked.push(pool.shift());
    if (p.booked.length >= c.capacity) {
      while (p.waiting.length < waitCount && pool.length) p.waiting.push(pool.shift());
    }
    if (ended(c)) {
      for (const id of p.booked) if (!p.attended.has(id)) p.attended.set(id, rand() < 0.88 ? true : null);
    }
  }

  // 예약 레코드
  const bookings = [];
  for (const c of classes) {
    const p = plan.get(c.id);
    const cs = startOf(c);
    for (const memberId of p.booked) {
      let s = cs - int(1, 6) * 1440 - int(0, 600);
      if (s > nowS - 120) s = nowS - int(120, 900); // 대기 신청보다 앞서게
      bookings.push({
        id: `b${bookings.length + 1}`, classId: c.id, memberId, status: 'booked',
        attended: ended(c) ? (p.attended.get(memberId) ?? null) : null,
        createdAt: stampToIso(s), promotedAt: null,
      });
    }
    // 대기는 확정보다 늦게, 앞 순번이 먼저 신청한 것으로
    p.waiting.forEach((memberId, i) => {
      const s = nowS - (p.waiting.length - i) * 30;
      bookings.push({
        id: `b${bookings.length + 1}`, classId: c.id, memberId, status: 'waiting',
        attended: null, createdAt: stampToIso(s), promotedAt: null,
      });
    });
  }

  // 수강권·최근 방문 맞추기: 남은 횟수 + 앞으로 확정된 횟수가 들어가는 가장 작은 수강권
  const classById = new Map(classes.map((c) => [c.id, c]));
  const finalMembers = members.map(({ id, name, prof }) => {
    const mine = bookings.filter((b) => b.memberId === id && b.status === 'booked');
    const futureBooked = mine.filter((b) => !started(classById.get(b.classId))).length;
    const total = prof.total ?? [10, 20, 30].find((t) => t >= prof.rem + futureBooked + 1) ?? 30;
    const visits = mine.filter((b) => b.attended === true).map((b) => classById.get(b.classId).date).sort();
    return {
      id, name,
      pass: { name: `${total}회권`, total, remaining: prof.rem, expires: addDays(today, prof.exp) },
      lastVisit: visits.at(-1) ?? null,
    };
  });

  return {
    schemaVersion: SCHEMA_VERSION,
    seededOn: today,
    settings: { cancelHours: 4, defaultCapacity: 6 },
    instructors: INSTRUCTORS.map((i) => ({ ...i })),
    classes,
    members: finalMembers,
    bookings,
  };
}
