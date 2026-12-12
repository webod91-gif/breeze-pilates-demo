// 관리자 화면: 오늘 · 주간 시간표 · 수업 상세(패널) · 회원 · 설정

import { addDays, mondayOf, nowStamp, stamp, toDateStr, toMinutes, toTimeStr, weekdayLabel } from '../core/date.js';
import { DEMO_MEMBER_ID } from '../core/seed.js';
import {
  addClass, bookedOf, cancelByAdmin, cancelClass, findClass, findMember, LEVELS,
  overlaps, setAttendance, updateClass, updateSettings,
} from '../core/rules.js';
import { attendanceOf, classInfo, classesOn, daySummary, passStatus } from '../core/select.js';
import { choose, confirmBox, formDialog, formatDate, h, icon, monthDay, timeRange } from '../ui.js';

const TITLES = ['기구 필라테스', '매트 필라테스', '바렐 필라테스', '스트레칭 & 코어'];

export function renderAdmin(app) {
  const { page } = app.route;
  const main = page === 'week' ? week(app) : page === 'members' ? members(app) : page === 'settings' ? settings(app) : today(app);
  const showPanel = (page === 'today' || page === 'week') && app.ui.adminClass && findClass(app.state, app.ui.adminClass);
  const nav = (p, label, name) => h('a', { class: 'nav-item', href: p === 'today' ? '#admin' : `#admin/${p}`, 'aria-current': page === p ? 'page' : null },
    icon(name, 'i s'), label);
  const s = app.state.settings;
  return h('div', { class: `admin-body${showPanel ? ' has-panel' : ''}` },
    h('nav', { class: 'side', 'aria-label': '관리자 메뉴' },
      nav('today', '오늘', 'sun'), nav('week', '주간 시간표', 'grid'), nav('members', '회원', 'users'), nav('settings', '설정', 'sliders'),
      h('div', { class: 'side-foot' },
        h('p', null, '운영 규칙'),
        h('p', null, '취소 마감 ', h('b', null, `수업 ${s.cancelHours}시간 전`)),
        h('p', null, '기본 정원 ', h('b', { class: 'num' }, `${s.defaultCapacity}명`)))),
    h('main', { class: 'admin-main' }, main),
    showPanel ? panel(app, app.ui.adminClass) : null);
}

const instructorName = (state, id) => state.instructors.find((i) => i.id === id)?.name ?? '';
const memberName = (state, id) => findMember(state, id)?.name ?? '(알 수 없음)';
const open = (app, classId) => app.set({ adminClass: classId, focus: '.panel' });

function capBar(booked, capacity) {
  const fill = h('span');
  fill.style.width = `${Math.min(1, booked / capacity) * 100}%`;
  return h('span', { class: `cap${booked >= capacity ? ' full' : ''}`, 'aria-hidden': 'true' }, fill);
}

function statusBadge(info) {
  if (info.cls.canceled) return h('span', { class: 'badge muted' }, '휴강');
  if (info.ended) return h('span', { class: 'badge muted' }, '종료');
  if (info.started) return h('span', { class: 'badge sage' }, '진행 중');
  if (info.full) return h('span', { class: 'badge warn' }, '마감');
  return h('span', { class: 'badge sage' }, '예약 가능');
}

// ───────── 오늘 ─────────
function today(app) {
  const { state, now } = app;
  const date = app.today;
  const list = classesOn(state, date, { includeCanceled: true });
  const sum = daySummary(state, date);
  const rows = list.map((c) => {
    const info = classInfo(state, c.id, now);
    const booked = info.booked.length;
    const attended = info.booked.filter((b) => b.attended === true).length;
    const inst = instructorName(state, c.instructorId);
    const sub = [c.level, info.ended && !c.canceled ? `출석 ${attended}/${booked}` : null].filter(Boolean).join(' · ');
    return h('button', {
      type: 'button',
      class: `trow${info.ended || c.canceled ? ' past' : ''}${app.ui.adminClass === c.id ? ' selected' : ''}`,
      'aria-label': `${c.start} ${c.title} 상세 보기`, onclick: () => open(app, c.id),
    },
    h('span', { class: 'c-time num' }, c.start),
    h('span', { class: 'c-title' }, h('b', null, c.title), h('small', null, sub, h('span', { class: 'narrow-only' }, ` · ${inst}`))),
    h('span', { class: 'c-inst' }, inst),
    h('span', { class: 'c-book num' }, c.canceled ? '–' : [capBar(booked, c.capacity), `${booked}/${c.capacity}`]),
    info.waiting.length
      ? h('span', { class: 'c-wait num' }, h('span', { class: 'narrow-only' }, '대기 '), String(info.waiting.length))
      : h('span', { class: 'c-wait none num' }, '–'),
    h('span', { class: 'c-status' }, statusBadge(info)));
  });

  return [
    h('div', { class: 'page-head' },
      h('h1', null, '오늘'),
      h('p', { class: 'summary num' }, `${formatDate(date)} · 수업 ${sum.classes} · 예약 ${sum.booked} · 빈자리 ${sum.seatsLeft} · 대기 ${sum.waiting}`),
      h('div', { class: 'page-tools' }, h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'btn primary sm', onclick: () => classForm(app, { date }) }, icon('plus', 'i s'), '수업 추가'))),
    list.length
      ? h('div', { class: 'tlist', role: 'list' },
        h('div', { class: 'thead', 'aria-hidden': 'true' },
          h('span', { class: 'c-time' }, '시간'), h('span', { class: 'c-title' }, '수업'), h('span', { class: 'c-inst' }, '강사'),
          h('span', { class: 'c-book' }, '예약'), h('span', { class: 'c-wait' }, '대기'), h('span', { class: 'c-status' }, '상태')),
        rows)
      : h('div', { class: 'empty' }, h('p', null, '오늘은 수업이 없습니다.'),
        h('button', { type: 'button', class: 'btn primary sm', onclick: () => classForm(app, { date }) }, '수업 추가')),
  ];
}

// ───────── 주간 시간표 ─────────
function week(app) {
  const { state, now } = app;
  const monday = addDays(mondayOf(app.today), app.ui.weekOffset * 7);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const weekClasses = days.flatMap((d) => classesOn(state, d, { includeCanceled: true }));
  const live = weekClasses.filter((c) => !c.canceled);
  const booked = live.reduce((n, c) => n + bookedOf(state, c.id).length, 0);
  const capacity = live.reduce((n, c) => n + c.capacity, 0);

  // 격자 시간 범위: 기본 08~22시, 수업이 그 밖에 있으면 넓힌다
  let startH = 8;
  let endH = 22;
  for (const c of weekClasses) {
    startH = Math.min(startH, Math.floor(toMinutes(c.start) / 60));
    endH = Math.max(endH, Math.min(24, Math.ceil((toMinutes(c.start) + c.minutes) / 60)));
  }
  const rowOf = (time) => Math.floor((toMinutes(time) - startH * 60) / 30) + 1;
  const nowS = nowStamp(now);

  const timeCol = h('div', { class: 'time-col', 'aria-hidden': 'true' }, h('span'),
    Array.from({ length: endH - startH }, (_, i) => h('span', null, `${String(startH + i).padStart(2, '0')}:00`)));

  const dayCols = days.map((d) => {
    const list = classesOn(state, d, { includeCanceled: true });
    const isToday = d === app.today;
    const slots = h('div', { class: 'day-slots' });
    slots.style.gridTemplateRows = `repeat(${(endH - startH) * 2}, calc(var(--hour) / 2))`;
    // 빈칸 → 수업 추가 (넓은 화면, 한 시간 단위)
    for (let hr = startH; hr < endH; hr++) {
      const t = `${String(hr).padStart(2, '0')}:00`;
      const cell = h('button', { type: 'button', class: 'cell-add', 'aria-label': `${formatDate(d)} ${t} 수업 추가`,
        onclick: () => classForm(app, { date: d, start: t }) });
      cell.style.gridRow = `${rowOf(t)} / span 2`;
      slots.append(cell);
    }
    list.forEach((c, i) => {
      const info = classInfo(state, c.id, now);
      const n = info.booked.length;
      const cls = ['slot'];
      if (c.canceled) cls.push('canceled');
      else if (info.started) cls.push('past');
      else if (info.full) cls.push('full');
      if (app.ui.adminClass === c.id) cls.push('selected');
      // 같은 날 시간이 겹치는 수업은 반씩 나눠 보여 준다
      const clash = list.some((o, j) => j !== i && overlaps(o, c));
      if (clash) cls.push('half', list.findIndex((o) => overlaps(o, c)) < i ? 'right' : 'left');
      const count = c.canceled ? '휴강' : `${n}/${c.capacity}${info.waiting.length ? ` · 대기 ${info.waiting.length}` : ''}`;
      const el = h('button', { type: 'button', class: cls.join(' '), onclick: () => open(app, c.id),
        'aria-label': `${formatDate(d)} ${c.start} ${c.title} ${count}` },
      h('b', { class: 's-title' }, c.title),
      h('span', { class: 's-meta num' }, `${c.start} · ${instructorName(state, c.instructorId)}`),
      h('span', { class: 's-count num' }, count));
      el.style.gridRow = `${rowOf(c.start)} / span ${Math.max(1, Math.ceil(c.minutes / 30))}`;
      slots.append(el);
    });
    if (isToday && nowS >= stamp(d, `${String(startH).padStart(2, '0')}:00`) && nowS < stamp(d, '00:00') + endH * 60) {
      const line = h('span', { class: 'now', 'aria-hidden': 'true' });
      line.style.top = `calc(var(--hour) * ${(toMinutes(toTimeStr(now)) - startH * 60) / 60})`;
      slots.append(line);
    }
    return h('section', { class: `day${isToday ? ' today' : ''}`, 'aria-label': formatDate(d) },
      h('p', { class: 'day-head num' }, h('b', null, String(Number(d.slice(8))), h('i', null, '일')),
        h('span', null, weekdayLabel(d), h('i', null, '요일')), isToday ? h('small', null, '오늘') : null),
      slots,
      h('button', { type: 'button', class: 'day-add', onclick: () => classForm(app, { date: d }) }, icon('plus', 'i xs'), '수업 추가'));
  });

  const end = days[6];
  return [
    h('div', { class: 'page-head' },
      h('h1', null, '주간 시간표'),
      h('p', { class: 'summary num' }, `${monthDay(monday)} – ${monday.slice(5, 7) === end.slice(5, 7) ? `${Number(end.slice(8))}일` : monthDay(end)} · 수업 ${live.length} · 예약 ${booked} / 정원 ${capacity}`),
      h('div', { class: 'page-tools' },
        h('button', { type: 'button', class: 'btn secondary sm icon-only', 'aria-label': '이전 주', onclick: () => app.set({ weekOffset: app.ui.weekOffset - 1 }) }, icon('left', 'i s')),
        h('button', { type: 'button', class: 'btn secondary sm', disabled: app.ui.weekOffset === 0, onclick: () => app.set({ weekOffset: 0 }) }, '이번 주'),
        h('button', { type: 'button', class: 'btn secondary sm icon-only', 'aria-label': '다음 주', onclick: () => app.set({ weekOffset: app.ui.weekOffset + 1 }) }, icon('chev', 'i s')),
        h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'btn primary sm', onclick: () => classForm(app, { date: days.includes(app.today) ? app.today : monday }) }, icon('plus', 'i s'), '수업 추가'))),
    h('div', { class: 'week' }, timeCol, dayCols),
    h('p', { class: 'legend' },
      h('span', null, h('i', { class: 'lg-open' }), '예약 가능'),
      h('span', null, h('i', { class: 'lg-full' }), '마감'),
      h('span', null, h('i', { class: 'lg-past' }), '지난 수업'),
      h('span', null, '빈칸을 누르면 수업을 추가합니다')),
  ];
}

// ───────── 수업 상세 패널 ─────────
function panel(app, classId) {
  const { state, now } = app;
  const info = classInfo(state, classId, now);
  const c = info.cls;
  const close = () => app.set({ adminClass: null });
  const canCheck = app.today >= c.date;
  const attendedN = info.booked.filter((b) => b.attended === true).length;

  const roster = info.booked.length
    ? h('ul', { class: 'roster' }, info.booked.map((b) => {
      const m = findMember(state, b.memberId);
      const att = attendanceOf(b, c, now);
      const box = h('input', { type: 'checkbox', class: 'chk', checked: b.attended === true, disabled: !canCheck,
        'aria-label': `${m.name} 출석`,
        onchange: (e) => app.apply(setAttendance(app.state, b.id, e.target.checked ? true : null, new Date())) });
      return h('li', null,
        h('label', { class: 'who' }, box, h('span', { class: 'who-name' }, m.name,
          m.id === DEMO_MEMBER_ID ? h('span', { class: 'tag' }, '시연 회원') : null,
          b.promotedAt ? h('span', { class: 'tag warn' }, '대기→확정') : null,
          info.ended && att === 'absent' ? h('span', { class: 'tag error' }, '결석') : null)),
        h('span', { class: `r-pass num${m.pass.remaining <= 1 ? ' low' : ''}` }, `잔여 ${m.pass.remaining}회`),
        h('button', { type: 'button', class: 'text-btn', onclick: () => adminCancel(app, b) }, '취소'));
    }))
    : h('p', { class: 'hint-s' }, '아직 예약한 회원이 없습니다.');

  const waitList = info.waiting.length
    ? h('ul', { class: 'roster' }, info.waiting.map((b, i) => {
      const m = findMember(state, b.memberId);
      const at = new Date(b.createdAt);
      return h('li', null,
        h('span', { class: 'who' }, h('span', { class: 'wait-no num' }, String(i + 1)),
          h('span', { class: 'who-name' }, m.name, m.id === DEMO_MEMBER_ID ? h('span', { class: 'tag' }, '시연 회원') : null,
            h('span', { class: 'meta num' }, `${monthDay(toDateStr(at))} ${toTimeStr(at)} 신청`))),
        h('span', { class: `r-pass num${m.pass.remaining <= 1 ? ' low' : ''}` }, `잔여 ${m.pass.remaining}회`),
        h('button', { type: 'button', class: 'text-btn', onclick: () => adminCancel(app, b) }, '취소'));
    }))
    : h('p', { class: 'hint-s' }, '대기자가 없습니다.');

  const body = c.canceled
    ? [h('p', { class: 'canceled-note' }, '취소된 수업입니다. 예약자 수강권은 모두 복원됐습니다.')]
    : [
      h('div', { class: 'panel-stats num' },
        h('p', { class: 'stat' }, h('b', null, `${info.booked.length}/${c.capacity}`), '예약'),
        h('p', { class: 'stat' }, h('b', null, String(info.waiting.length)), '대기'),
        h('p', { class: 'stat' }, h('b', null, `${attendedN}/${info.booked.length}`), '출석')),
      h('h3', { class: 'sub-h' }, '예약자 명단', h('span', null, canCheck ? '출석하면 체크' : '출석 체크는 수업 당일부터')),
      roster,
      info.booked.length ? h('p', { class: 'hint-s' }, '수업이 끝난 뒤 체크하지 않은 예약은 "결석"으로 표시됩니다.') : null,
      h('h3', { class: 'sub-h' }, '대기 명단', h('span', null, '먼저 신청한 순서')),
      waitList,
      h('div', { class: 'panel-actions' },
        h('button', { type: 'button', class: 'btn secondary', onclick: () => classForm(app, { edit: c }) }, '수업 정보 수정'),
        h('button', { type: 'button', class: 'btn danger', onclick: () => cancelWholeClass(app, c.id) }, '수업 취소')),
      h('p', { class: 'hint-s num' }, `수업을 취소하면 확정 예약 ${info.booked.length}명의 수강권이 모두 복원됩니다.`),
    ];

  return [
    h('button', { type: 'button', class: 'panel-scrim', 'aria-label': '닫기', tabindex: '-1', onclick: close }),
    h('aside', { class: 'panel', 'aria-labelledby': 'panel-title', tabindex: '-1' },
      h('div', { class: 'panel-head' },
        h('div', null,
          h('p', { class: 'card-label' }, '수업 상세', c.canceled ? h('span', { class: 'badge muted' }, '휴강') : null),
          h('h2', { class: 'panel-title', id: 'panel-title' }, c.title),
          h('p', { class: 'meta num' }, `${formatDate(c.date)} ${timeRange(c)} · ${instructorName(state, c.instructorId)} · ${c.level}`)),
        h('button', { type: 'button', class: 'btn secondary icon-only', 'aria-label': '닫기', onclick: close }, icon('x', 'i s'))),
      body),
  ];
}

async function adminCancel(app, booking) {
  const name = memberName(app.state, booking.memberId);
  if (booking.status === 'waiting') {
    const ok = await confirmBox({ title: `${name} 님의 대기를 취소할까요?`, body: [h('p', null, '대기는 수강권을 차감하지 않으므로 복원할 것이 없습니다.')], ok: '대기 취소', danger: true });
    if (ok) app.apply(cancelByAdmin(app.state, booking.id, { restore: false }, new Date()), `${name} 님의 대기를 취소했습니다`);
    return;
  }
  const choice = await choose({
    title: `${name} 님의 예약을 취소할까요?`,
    body: [h('p', null, '관리자는 마감과 상관없이 취소할 수 있습니다. 수강권을 돌려줄지 골라 주세요.')],
    actions: [
      { label: '수강권 복원하고 취소', value: 'restore', kind: 'primary' },
      { label: '복원 없이 취소', value: 'keep', kind: 'secondary' },
      { label: '닫기', value: null, kind: 'ghost' },
    ],
  });
  if (!choice) return;
  const r = cancelByAdmin(app.state, booking.id, { restore: choice === 'restore' }, new Date());
  app.apply(r, (res) => {
    const base = `${name} 님의 예약을 취소했습니다${choice === 'restore' ? ' · 수강권 복원' : ''}`;
    if (!res.promoted?.length) return base;
    return `${base} · 대기 ${res.promoted.map((id) => memberName(res.state, res.state.bookings.find((b) => b.id === id).memberId)).join(', ')} 님 확정`;
  });
}

async function cancelWholeClass(app, classId) {
  const info = classInfo(app.state, classId, new Date());
  const ok = await confirmBox({
    title: '이 수업을 취소할까요?',
    body: [
      h('p', null, `${formatDate(info.cls.date)} ${info.cls.start} ${info.cls.title}`),
      h('p', null, `확정 예약 ${info.booked.length}명의 수강권이 모두 복원되고, 대기 ${info.waiting.length}명도 함께 취소됩니다. 되돌릴 수 없습니다.`),
    ],
    ok: '수업 취소',
    danger: true,
  });
  if (ok) app.apply(cancelClass(app.state, classId), '수업을 취소했습니다 · 예약자 수강권 복원');
}

/** 수업 추가/수정 창 */
function classForm(app, { date, start, edit }) {
  const s = app.state;
  const c = edit ?? { date, start: start ?? '10:00', minutes: 50, title: TITLES[0], level: LEVELS[0], instructorId: s.instructors[0].id, capacity: s.settings.defaultCapacity };
  formDialog({
    title: edit ? '수업 정보 수정' : '수업 추가',
    submitLabel: edit ? '저장' : '추가',
    fields: [
      { name: 'title', label: '수업명', value: c.title, list: 'titles', datalist: TITLES },
      { name: 'date', label: '날짜', type: 'date', value: c.date },
      { name: 'start', label: '시작 시각', type: 'time', value: c.start, step: 300 },
      { name: 'minutes', label: '수업 시간(분)', type: 'number', value: c.minutes, min: 10, max: 180 },
      { name: 'level', label: '난이도', type: 'select', value: c.level, options: LEVELS.map((l) => ({ value: l, label: l })) },
      { name: 'instructorId', label: '강사', type: 'select', value: c.instructorId, options: s.instructors.map((i) => ({ value: i.id, label: i.name })) },
      { name: 'capacity', label: '정원', type: 'number', value: c.capacity, min: 1, max: 30,
        hint: edit ? `지금 예약 ${bookedOf(s, c.id).length}명. 늘리면 대기자가 순서대로 확정됩니다.` : null },
    ],
    onSubmit: (v) => {
      const r = edit ? updateClass(app.state, edit.id, v, new Date()) : addClass(app.state, v);
      if (!r.ok) return r;
      if (!edit) app.ui.adminClass = r.cls.id;
      app.apply(r, (res) => {
        if (!edit) return '수업을 추가했습니다';
        return res.promoted?.length ? `저장했습니다 · 대기 ${res.promoted.length}명 확정` : '저장했습니다';
      });
      return r;
    },
  });
}

// ───────── 회원 ─────────
function members(app) {
  const { state, now } = app;
  const warnCount = state.members.filter((m) => {
    const p = passStatus(m, now);
    return p.expired || p.expiringSoon || p.low;
  }).length;
  const listWrap = h('div');
  const draw = () => listWrap.replaceChildren(memberList(app, app.ui.memberQuery));
  draw();
  const input = h('input', { type: 'search', value: app.ui.memberQuery, placeholder: '이름 검색', 'aria-label': '회원 이름 검색', autocomplete: 'off',
    oninput: (e) => { app.ui.memberQuery = e.target.value; draw(); } });
  return [
    h('div', { class: 'page-head' },
      h('h1', null, '회원'),
      h('p', { class: 'summary num' }, `${state.members.length}명 · 수강권 주의 ${warnCount}명`)),
    h('div', { class: 'search' }, icon('search', 'i s'), input),
    listWrap,
  ];
}

function memberList(app, query) {
  const { state, now } = app;
  const q = query.trim().replace(/\s/g, '');
  const list = state.members.filter((m) => !q || m.name.replace(/\s/g, '').includes(q));
  if (!list.length) return h('div', { class: 'empty' }, h('p', null, `"${query.trim()}"에 맞는 회원이 없습니다.`));
  return h('div', { class: 'tlist mlist', role: 'list' },
    h('div', { class: 'mhead', 'aria-hidden': 'true' },
      h('span', { class: 'm-name' }, '이름'), h('span', { class: 'm-pass' }, '수강권'), h('span', { class: 'm-rem' }, '잔여'),
      h('span', { class: 'm-exp' }, '만료일'), h('span', { class: 'm-visit' }, '최근 방문')),
    list.map((m) => {
      const p = passStatus(m, now);
      const rem = p.remaining === 0 ? h('span', { class: 'badge error num' }, '0회')
        : p.low ? h('span', { class: 'badge warn num' }, `${p.remaining}회`)
          : h('span', { class: 'plain num' }, `${p.remaining}회`);
      return h('div', { class: 'mrow', role: 'listitem' },
        h('span', { class: 'm-name' }, m.name, m.id === DEMO_MEMBER_ID ? h('span', { class: 'tag' }, '시연 회원') : null),
        h('span', { class: 'm-pass num' }, `${m.pass.name} · 총 ${m.pass.total}회`),
        h('span', { class: 'm-rem' }, h('span', { class: 'm-label meta' }, '잔여 '), rem),
        h('span', { class: 'm-exp num' }, h('span', { class: 'm-label' }, '만료 '), p.expires,
          p.expired ? h('span', { class: 'badge error' }, '만료') : p.expiringSoon ? h('span', { class: 'badge warn num' }, `D-${p.daysLeft}`) : null),
        h('span', { class: 'm-visit num' }, h('span', { class: 'm-label' }, '최근 방문 '), m.lastVisit ? formatDate(m.lastVisit) : '–'));
    }));
}

// ───────── 설정 ─────────
function settings(app) {
  const s = app.state.settings;
  const err = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const hours = h('input', { id: 'set-hours', type: 'number', inputmode: 'numeric', min: 0, max: 72, value: s.cancelHours });
  const cap = h('input', { id: 'set-cap', type: 'number', inputmode: 'numeric', min: 1, max: 30, value: s.defaultCapacity });
  const form = h('form', { class: 'form', novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    const r = updateSettings(app.state, { cancelHours: hours.value === '' ? NaN : Number(hours.value), defaultCapacity: cap.value === '' ? NaN : Number(cap.value) });
    if (!r.ok) {
      err.textContent = r.message;
      err.hidden = false;
      return;
    }
    hours.blur();
    cap.blur();
    app.apply(r, '설정을 저장했습니다');
  } },
  h('label', { class: 'field', for: 'set-hours' }, h('span', null, '취소 마감 (수업 시작 몇 시간 전까지)'), hours,
    h('small', null, '고객은 이 시각까지 직접 취소할 수 있고, 그 뒤에는 "취소 마감"으로 보입니다. 0~72시간.')),
  h('label', { class: 'field', for: 'set-cap' }, h('span', null, '수업 기본 정원 (명)'), cap,
    h('small', null, '새로 추가하는 수업의 정원입니다. 이미 있는 수업은 수업 상세에서 바꿉니다. 1~30명.')),
  err,
  h('div', { class: 'dlg-actions' }, h('button', { type: 'submit', class: 'btn primary' }, '저장')));
  return [
    h('div', { class: 'page-head' }, h('h1', null, '설정'), h('p', { class: 'summary' }, '운영 규칙')),
    h('section', { class: 'card settings' }, form),
  ];
}

