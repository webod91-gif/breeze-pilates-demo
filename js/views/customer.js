// 고객 화면: 홈 · 시간표(+예약 확인 시트) · 내 예약. 가상 회원 "김하늘"로 고정.

import { addDays, nowStamp, weekdayLabel } from '../core/date.js';
import { DEMO_MEMBER_ID } from '../core/seed.js';
import { bookClass, cancelByMember, classStart, findClass, findMember } from '../core/rules.js';
import { cardState, cancelInfo, classesOn, memberSchedule, nextBooking, passStatus, unseenPromotions } from '../core/select.js';
import {
  confirmBox, dayLabel, deadlineLabel, formatDate, greetName, h, icon, monthDay, timeRange, untilLabel,
} from '../ui.js';

const DAYS_SHOWN = 14;

export function renderCustomer(app) {
  const { page } = app.route;
  const screen = page === 'schedule' ? schedule(app) : page === 'mine' ? mine(app) : home(app);
  const tab = (p, label, name) => h('a', { href: p === 'home' ? '#customer' : `#customer/${p}`, 'aria-current': page === p ? 'page' : null },
    icon(name), label);
  return h('div', { class: 'phone' },
    h('main', { class: 'screen', 'data-scroll': `cust-${page}` }, promotionNotice(app), screen),
    h('nav', { class: 'tabbar', 'aria-label': '고객 메뉴' },
      tab('home', '홈', 'home'), tab('schedule', '시간표', 'cal'), tab('mine', '내 예약', 'mine')),
    app.ui.sheetClass ? sheet(app, app.ui.sheetClass) : null);
}

const instructorName = (state, cls) => state.instructors.find((i) => i.id === cls.instructorId)?.name ?? '';
const longDate = (date) => `${monthDay(date)} ${weekdayLabel(date)}요일`;

/** 대기 → 확정 알림 (고객이 [확인]을 누를 때까지) */
function promotionNotice(app) {
  const list = unseenPromotions(app.state, DEMO_MEMBER_ID, app.seen);
  if (!list.length) return null;
  const first = findClass(app.state, list[0].classId);
  return h('div', { class: 'notice', role: 'status' },
    icon('bell', 'i'),
    h('p', null, h('strong', null, '대기 중이던 수업이 확정됐습니다'),
      first ? `${formatDate(first.date)} ${first.start} ${first.title}` : null,
      list.length > 1 ? ` 외 ${list.length - 1}건` : null,
      ' · 수강권 1회가 차감됐습니다'),
    h('button', { type: 'button', class: 'btn secondary sm', onclick: () => app.markSeen(list.map((b) => b.id)) }, '확인'));
}

// ───────── 홈 ─────────
function home(app) {
  const { state, now, today } = app;
  const me = findMember(state, DEMO_MEMBER_ID);
  const next = nextBooking(state, me.id, now);
  const waits = memberSchedule(state, me.id, now).upcoming.filter((x) => x.booking.status === 'waiting');
  const pass = passStatus(me, now);

  let nextCard;
  if (next) {
    const mins = classStart(next.cls) - nowStamp(now);
    const sameDay = next.cls.date === today;
    const badge = sameDay ? '오늘' : next.cls.date === addDays(today, 1) ? '내일' : `${Math.round(mins / 1440)}일 후`;
    nextCard = h('button', { type: 'button', class: 'card next', onclick: () => app.go('customer', 'mine') },
      h('p', { class: 'card-label' }, '다음 예약', h('span', { class: 'badge sage' }, badge)),
      h('p', { class: 'next-time num' }, next.cls.start, ' ', h('span', null, `– ${timeRange(next.cls).split(' – ')[1]}`)),
      h('p', { class: 'next-title' }, next.cls.title),
      h('p', { class: 'meta num' }, `${instructorName(state, next.cls)} 강사 · ${next.cls.level} · `,
        sameDay ? untilLabel(mins) : formatDate(next.cls.date)),
      icon('chev', 'i chev'));
  } else {
    nextCard = h('div', { class: 'empty' },
      h('p', null, '예정된 예약이 없습니다.'),
      h('button', { type: 'button', class: 'btn primary sm', onclick: () => app.go('customer', 'schedule') }, '수업 예약하기'));
  }

  const passCard = h('section', { class: 'card pass' },
    h('p', { class: 'card-label' }, '내 수강권'),
    h('div', { class: 'pass-row' },
      h('p', { class: 'pass-name' }, me.pass.name),
      h('p', { class: 'pass-left num' }, h('strong', null, String(pass.remaining)), '회 남음')),
    barEl(me.pass.remaining / me.pass.total, `${me.pass.total}회 중 ${me.pass.remaining}회 남음`),
    h('div', { class: 'pass-foot' },
      h('p', { class: 'meta num' }, pass.expired ? `${pass.expires} 만료됨` : `만료 ${pass.expires.replaceAll('-', '.')} · ${pass.daysLeft}일 남음`),
      pass.expired ? h('span', { class: 'badge error' }, '만료')
        : pass.expiringSoon ? h('span', { class: 'badge warn' }, '만료 임박')
          : pass.low ? h('span', { class: 'badge warn' }, '잔여 적음') : null));

  return [
    h('div', { class: 'greet' },
      h('p', { class: 'date-line num' }, longDate(today)),
      h('h1', { class: 'title' }, `${greetName(me.name)} 님, 안녕하세요`)),
    nextCard,
    waits.map((w) => h('button', { type: 'button', class: 'wait-row', onclick: () => app.go('customer', 'mine') },
      h('p', null, h('strong', null, '대기 중인 수업'), h('span', { class: 'num' }, `${formatDate(w.cls.date)} ${w.cls.start} ${w.cls.title}`)),
      h('span', { class: 'badge warn' }, `대기 ${w.position}번`))),
    passCard,
    h('button', { type: 'button', class: 'btn primary lg block', onclick: () => app.go('customer', 'schedule') }, '수업 예약하기'),
  ];
}

function barEl(ratio, label) {
  const fill = h('span');
  fill.style.width = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
  return h('div', { class: 'bar', role: 'img', 'aria-label': label }, fill);
}

// ───────── 시간표 ─────────
function cardBadge(cs) {
  switch (cs.kind) {
    case 'booked': return h('span', { class: 'badge solid' }, icon('check', 'i xs'), '예약됨');
    case 'waiting': return h('span', { class: 'badge warn' }, `대기 ${cs.position}번`);
    case 'past': return h('span', { class: 'badge muted' }, '종료');
    case 'canceled': return h('span', { class: 'badge muted' }, '휴강');
    default:
      if (cs.full) return h('span', { class: 'badge warn num' }, cs.waitingCount ? `마감 · 대기 ${cs.waitingCount}` : '마감');
      return h('span', { class: 'badge sage num' }, `${cs.seatsLeft}자리 남음`);
  }
}

function schedule(app) {
  const { state, now, today } = app;
  const selected = app.ui.custDate ?? today;
  const days = Array.from({ length: DAYS_SHOWN }, (_, i) => addDays(today, i));
  const list = classesOn(state, selected, { includeCanceled: true });

  const strip = h('div', { class: 'date-strip', role: 'group', 'aria-label': '날짜 고르기', 'data-scroll': 'date-strip' },
    days.map((d, i) => h('button', {
      type: 'button', class: 'date', 'aria-pressed': d === selected ? 'true' : 'false',
      'aria-label': `${formatDate(d)}${i === 0 ? ' 오늘' : ''}`,
      onclick: () => app.set({ custDate: d }),
    }, h('span', null, i === 0 ? '오늘' : weekdayLabel(d)), h('b', null, String(Number(d.slice(8)))))));

  const cards = list.map((c) => {
    const cs = cardState(state, c.id, DEMO_MEMBER_ID, now);
    const closed = cs.kind === 'past' || cs.kind === 'canceled';
    return h('li', null, h('button', {
      type: 'button', class: `cc${cs.kind === 'booked' ? ' mine' : ''}`, disabled: closed,
      onclick: () => app.set({ sheetClass: c.id, focus: '.sheet' }),
    },
    h('p', { class: 'cc-time num' }, c.start, h('small', null, `${c.minutes}분`)),
    h('div', null, h('p', { class: 'cc-title' }, c.title), h('p', { class: 'meta' }, `${instructorName(state, c)} · ${c.level}`)),
    cardBadge(cs)));
  });

  return [
    h('h1', { class: 'title' }, '시간표'),
    strip,
    h('p', { class: 'day-title num' }, longDate(selected), list.length ? h('span', null, `수업 ${list.filter((c) => !c.canceled).length}`) : null),
    list.length ? h('ul', { class: 'class-list' }, cards)
      : h('div', { class: 'empty' }, h('p', null, '이날은 수업이 없습니다. 다른 날짜를 골라 보세요.')),
  ];
}

// ───────── 예약 확인 시트 ─────────
function sheet(app, classId) {
  const { state, now, today } = app;
  const cls = findClass(state, classId);
  if (!cls) return null;
  const me = findMember(state, DEMO_MEMBER_ID);
  const cs = cardState(state, classId, me.id, now);
  const close = () => app.set({ sheetClass: null });
  const hours = state.settings.cancelHours;

  const info = h('dl', { class: 'info' },
    row('일시', `${formatDate(cls.date)} ${timeRange(cls)}`),
    row('강사', instructorName(state, cls)),
    row('난이도', cls.level),
    row('남은 자리', `${cs.seatsLeft} / ${cls.capacity}`));

  const deadline = cancelInfo(state, { id: '_', classId, status: 'booked' }, now).deadline;
  const deadlineText = `${deadlineLabel(deadline, today)}까지 직접 취소할 수 있습니다 (수업 ${hours}시간 전까지)`;
  const pastDeadline = nowStamp(now) > classStart(cls) - hours * 60;

  let label = '예약 확인';
  let body = [];
  let actions = [];
  switch (cs.kind) {
    case 'book':
      body = [
        h('div', { class: 'pass-box' },
          h('div', null, h('p', { class: 'card-label' }, '차감될 수강권'), h('strong', null, me.pass.name)),
          h('p', { class: 'change num' }, `${me.pass.remaining}회 → ${me.pass.remaining - 1}회`)),
        hint(pastDeadline ? `취소 마감(수업 ${hours}시간 전)이 지나 예약 후에는 직접 취소할 수 없습니다` : deadlineText),
      ];
      actions = [h('button', { type: 'button', class: 'btn primary lg block', onclick: () => book(app, cls) }, '예약하기')];
      break;
    case 'wait':
      label = '대기 신청';
      body = [
        h('div', { class: 'pass-box' },
          h('div', null, h('p', { class: 'card-label' }, '정원이 찼습니다'), h('strong', { class: 'num' }, `지금 신청하면 대기 ${cs.waitingCount + 1}번`))),
        hint('자리가 나면 신청 순서대로 자동 확정되고, 그때 수강권 1회가 차감됩니다. 대기만 하는 동안은 차감되지 않습니다.'),
      ];
      actions = [h('button', { type: 'button', class: 'btn primary lg block', onclick: () => book(app, cls) }, '대기 신청')];
      break;
    case 'booked': {
      label = '예약한 수업';
      const ci = cancelInfo(state, cs.booking, now);
      body = [hint(ci.canCancel ? deadlineText : ci.message)];
      actions = [ci.canCancel
        ? h('button', { type: 'button', class: 'btn secondary lg block', onclick: () => cancelFlow(app, cs.booking.id, 'booked') }, '예약 취소')
        : h('button', { type: 'button', class: 'btn lg block', disabled: true }, ci.message)];
      break;
    }
    case 'waiting':
      label = `대기 ${cs.position}번`;
      body = [hint('자리가 나면 자동 확정되고, 그때 수강권 1회가 차감됩니다.')];
      actions = [h('button', { type: 'button', class: 'btn secondary lg block', onclick: () => cancelFlow(app, cs.booking.id, 'waiting') }, '대기 취소')];
      break;
    case 'blocked':
      body = [h('p', { class: 'alert', role: 'alert' }, icon('alert', 'i s'), h('span', null, cs.message))];
      actions = [h('button', { type: 'button', class: 'btn lg block', disabled: true }, '예약할 수 없습니다')];
      break;
    default:
      body = [hint('이미 시작했거나 지난 수업입니다.')];
  }

  return [
    h('button', { type: 'button', class: 'scrim', 'aria-label': '닫기', tabindex: '-1', onclick: close }),
    h('section', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sheet-title', tabindex: '-1' },
      h('div', { class: 'grab' }),
      h('div', null, h('p', { class: 'card-label' }, label), h('h2', { class: 'sheet-title', id: 'sheet-title' }, cls.title)),
      info, body,
      h('div', { class: 'sheet-actions' }, actions, h('button', { type: 'button', class: 'btn ghost block', onclick: close }, '닫기'))),
  ];
}

const row = (k, v) => h('div', null, h('dt', null, k), h('dd', { class: 'num' }, v));
const hint = (text) => h('p', { class: 'hint num' }, icon('clock', 'i s'), h('span', null, text));

function book(app, cls) {
  const r = bookClass(app.state, { classId: cls.id, memberId: DEMO_MEMBER_ID }, new Date());
  if (r.ok) app.ui.sheetClass = null;
  app.apply(r, (res) => {
    if (res.action === 'book') return `예약했습니다 · 수강권 ${findMember(res.state, DEMO_MEMBER_ID).pass.remaining}회 남음`;
    const pos = res.state.bookings.filter((b) => b.classId === cls.id && b.status === 'waiting').length;
    return `대기 ${pos}번으로 신청했습니다`;
  });
}

async function cancelFlow(app, bookingId, status) {
  const ok = await confirmBox(status === 'waiting'
    ? { title: '대기를 취소할까요?', body: [h('p', null, '대기 순번이 없어집니다. 수강권은 차감된 적이 없어 그대로입니다.')], ok: '대기 취소', danger: true }
    : { title: '예약을 취소할까요?', body: [h('p', null, '수강권 1회가 복원됩니다.')], ok: '예약 취소', danger: true });
  if (!ok) return;
  const r = cancelByMember(app.state, bookingId, new Date());
  if (r.ok) app.ui.sheetClass = null;
  app.apply(r, status === 'waiting' ? '대기를 취소했습니다' : '예약을 취소했습니다 · 수강권 1회 복원');
}

// ───────── 내 예약 ─────────
function mine(app) {
  const { state, now, today } = app;
  const { upcoming, past } = memberSchedule(state, DEMO_MEMBER_ID, now);
  const tab = app.ui.mineTab;

  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': '예약 구분' },
    h('button', { type: 'button', 'aria-pressed': tab === 'upcoming' ? 'true' : 'false', onclick: () => app.set({ mineTab: 'upcoming' }) },
      '예정 ', h('span', { class: 'num' }, String(upcoming.length))),
    h('button', { type: 'button', 'aria-pressed': tab === 'past' ? 'true' : 'false', onclick: () => app.set({ mineTab: 'past' }) }, '지난'));

  let list;
  if (tab === 'upcoming') {
    list = upcoming.length ? h('ul', { class: 'booking-list' }, upcoming.map((x) => {
      const waiting = x.booking.status === 'waiting';
      let foot;
      if (waiting) {
        foot = [h('p', { class: 'meta' }, '자리가 나면 자동 확정되고', h('br'), '그때 수강권이 차감됩니다'),
          h('button', { type: 'button', class: 'btn secondary sm', onclick: () => cancelFlow(app, x.booking.id, 'waiting') }, '대기 취소')];
      } else if (x.canCancel) {
        foot = [h('p', { class: 'meta num' }, `${deadlineLabel(x.deadline, today)}까지 취소 가능`),
          h('button', { type: 'button', class: 'btn secondary sm', onclick: () => cancelFlow(app, x.booking.id, 'booked') }, '예약 취소')];
      } else {
        foot = [h('p', { class: 'locked' }, x.message)];
      }
      return h('li', { class: 'card bk' },
        h('div', { class: 'bk-top' }, h('span', { class: 'meta num' }, dayLabel(x.cls.date, today)),
          waiting ? h('span', { class: 'badge warn' }, `대기 ${x.position}번`) : h('span', { class: 'badge solid' }, '확정')),
        h('div', { class: 'bk-main' }, h('p', { class: 'bk-time num' }, x.cls.start), h('p', { class: 'bk-title' }, x.cls.title)),
        h('p', { class: 'meta' }, `${instructorName(state, x.cls)} · ${x.cls.level}`),
        h('div', { class: 'bk-foot' }, foot));
    })) : h('div', { class: 'empty' },
      h('p', null, '예정된 예약이 없습니다.'),
      h('button', { type: 'button', class: 'btn primary sm', onclick: () => app.go('customer', 'schedule') }, '수업 예약하기'));
  } else {
    list = past.length ? h('ul', { class: 'booking-list' }, past.map((x) => h('li', { class: 'card bk' },
      h('div', { class: 'bk-top' }, h('span', { class: 'meta num' }, formatDate(x.cls.date)),
        x.attendance === 'attended' ? h('span', { class: 'badge sage' }, '출석') : h('span', { class: 'badge error' }, '결석')),
      h('div', { class: 'bk-main' }, h('p', { class: 'bk-time num' }, x.cls.start), h('p', { class: 'bk-title' }, x.cls.title)),
      h('p', { class: 'meta' }, `${instructorName(state, x.cls)} · ${x.cls.level}`))))
      : h('div', { class: 'empty' }, h('p', null, '지난 예약이 없습니다.'));
  }

  return [h('h1', { class: 'title' }, '내 예약'), tabs, list];
}
