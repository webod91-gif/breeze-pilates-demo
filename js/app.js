// 앱 시작점: 상태 보관, 화면 전환(#customer / #admin), 시연 초기화, 시각 갱신

import { toDateStr, toTimeStr } from './core/date.js';
import { loadSeen, loadState, resetState, saveSeen, saveState, storageAvailable } from './store.js';
import { confirmBox, h, icon, isDialogOpen, toast } from './ui.js';
import { renderCustomer } from './views/customer.js';
import { renderAdmin } from './views/admin.js';

const PAGES = {
  customer: ['home', 'schedule', 'mine'],
  admin: ['today', 'week', 'members', 'settings'],
};
const MOBILE_MAX = 1024;

const root = document.getElementById('app');

const freshUi = () => ({
  custDate: null,        // 시간표에서 고른 날짜
  sheetClass: null,      // 예약 확인 시트에 연 수업
  mineTab: 'upcoming',   // 내 예약 탭
  adminClass: null,      // 관리자 수업 상세 패널
  weekOffset: 0,         // 주간 시간표: 이번 주 기준 몇 주 뒤
  memberQuery: '',       // 회원 검색어
  focus: null,           // 다음 그리기 뒤 초점 줄 요소 선택자
});

export const app = {
  state: null,
  now: new Date(),
  route: null,
  ui: freshUi(),
  seen: loadSeen(),
  storageOk: true,

  get today() {
    return toDateStr(this.now);
  },

  /** 화면 이동: app.go('admin', 'week') */
  go(mode, page) {
    const hash = page && page !== PAGES[mode][0] ? `#${mode}/${page}` : `#${mode}`;
    if (location.hash === hash) render();
    else location.hash = hash;
  },

  /** 화면 상태만 바꾸고 다시 그리기 */
  set(patch) {
    Object.assign(this.ui, patch);
    render();
  },

  /**
   * 핵심 로직 결과 반영: 성공이면 저장·알림·다시 그리기, 실패면 오류 알림.
   * @returns {boolean} 성공 여부
   */
  apply(result, message) {
    if (!result.ok) {
      toast(result.message, 'error');
      return false;
    }
    this.state = result.state;
    if (!saveState(this.state)) this.storageOk = false;
    render();
    const text = typeof message === 'function' ? message(result) : message;
    if (text) toast(text);
    return true;
  },

  markSeen(ids) {
    this.seen = [...new Set([...this.seen, ...ids])];
    saveSeen(this.seen);
    render();
  },

  async reset() {
    const ok = await confirmBox({
      title: '시연을 처음 상태로 되돌릴까요?',
      body: [h('p', null, '지금까지 한 예약·취소·출석·수업 변경이 모두 지워지고, 오늘 날짜 기준 샘플로 다시 시작합니다.')],
      ok: '처음 상태로 되돌리기',
      danger: true,
    });
    if (!ok) return;
    this.now = new Date();
    this.state = resetState(this.now);
    this.seen = [];
    this.ui = freshUi();
    render();
    toast('처음 샘플 상태로 되돌렸습니다');
  },
};

function parseRoute() {
  const [mode, page] = location.hash.replace(/^#\/?/, '').split('/');
  if (PAGES[mode]) return { mode, page: PAGES[mode].includes(page) ? page : PAGES[mode][0] };
  const fallback = window.innerWidth < MOBILE_MAX ? 'customer' : 'admin';
  history.replaceState(null, '', `#${fallback}`);
  return { mode: fallback, page: PAGES[fallback][0] };
}

// ───────── 맨 위 띠 ─────────
function band() {
  const { mode } = app.route;
  const link = (m, short, long) => h('a', { href: `#${m}`, 'aria-current': mode === m ? 'page' : null }, short, h('span', { class: 'long' }, long));
  return h('header', { class: 'band' },
    h('div', { class: 'brand' },
      h('span', { class: 'mark' }, icon('leaf', 'i s')),
      h('div', { class: 'brand-text' }, h('strong', null, '브리즈 필라테스'), h('small', null, '가상의 스튜디오 · 시연용'))),
    h('div', { class: 'band-actions' },
      h('nav', { class: 'seg', 'aria-label': '화면 전환' }, link('customer', '고객', ' 화면'), link('admin', '관리자', ' 화면')),
      h('button', { type: 'button', class: 'reset', onclick: () => app.reset() }, h('span', { class: 'long' }, '시연 '), '초기화')));
}

// ───────── 그리기 ─────────
let pendingRender = false;

function render() {
  pendingRender = false;
  app.now = new Date();
  app.route = parseRoute();
  if (app.ui.custDate && app.ui.custDate < app.today) app.ui.custDate = null;

  const scrolls = [...root.querySelectorAll('[data-scroll]')].map((el) => [el.dataset.scroll, el.scrollLeft, el.scrollTop]);
  const view = app.route.mode === 'customer' ? renderCustomer(app) : renderAdmin(app);
  root.replaceChildren(...[
    band(),
    app.storageOk ? null : h('p', { class: 'alert storage-alert', role: 'alert' }, icon('alert', 'i s'),
      h('span', null, '브라우저 저장 공간을 쓸 수 없습니다. 사생활 보호 모드라면 일반 창에서 열어 주세요.')),
    view,
  ].filter(Boolean));
  for (const [key, left, top] of scrolls) {
    const el = root.querySelector(`[data-scroll="${key}"]`);
    if (el) {
      el.scrollLeft = left;
      el.scrollTop = top;
    }
  }
  if (app.ui.focus) {
    root.querySelector(app.ui.focus)?.focus({ preventScroll: true });
    app.ui.focus = null;
  }
  document.body.dataset.mode = app.route.mode;
}

/** 입력 중이거나 확인 창이 열려 있으면 다시 그리기를 미룬다 */
function renderWhenIdle() {
  const typing = document.activeElement?.matches?.('input, select, textarea');
  if (isDialogOpen() || typing) pendingRender = true;
  else render();
}

// ───────── 시작 ─────────
function start() {
  app.now = new Date();
  const { state, reseeded } = loadState(app.now);
  app.state = state;
  app.storageOk = storageAvailable();
  render();
  if (reseeded === 'stale') toast('시간표를 오늘 날짜 기준 샘플로 새로 만들었습니다');

  window.addEventListener('hashchange', () => {
    app.ui.sheetClass = null;
    app.ui.adminClass = null;
    render();
  });

  // 앱을 켜 둔 채 시각·날짜가 바뀌면 다시 계산 (1분 단위)
  let lastTick = toTimeStr(app.now) + app.today;
  setInterval(() => {
    const n = new Date();
    const key = toTimeStr(n) + toDateStr(n);
    if (key !== lastTick || pendingRender) {
      lastTick = key;
      renderWhenIdle();
    }
  }, 15000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') renderWhenIdle();
  });

  // 다른 탭(예: 고객 탭 ↔ 관리자 탭)에서 바꾼 내용 반영
  window.addEventListener('storage', (e) => {
    if (e.key !== 'breeze.v1' || !e.newValue) return;
    try {
      app.state = JSON.parse(e.newValue);
      app.seen = loadSeen();
      renderWhenIdle();
    } catch { /* 무시 */ }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || isDialogOpen()) return;
    if (app.ui.sheetClass) app.set({ sheetClass: null });
    else if (app.ui.adminClass) app.set({ adminClass: null });
  });
}

start();
