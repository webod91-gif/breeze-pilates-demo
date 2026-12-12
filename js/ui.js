// 화면 도구: 요소 만들기(글자는 항상 텍스트 노드로), 아이콘, 알림, 확인 창, 표시 형식

import { addDays, diffDays, formatDate, fromMinutes, toMinutes, weekdayLabel } from './core/date.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 요소 만들기. 자식 문자열은 텍스트 노드로 들어가므로 HTML로 해석되지 않는다. */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = Boolean(v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of [children].flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function icon(name, cls = 'i') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

// ───────── 짧은 알림 ─────────
let toastTimer = null;
export function toast(message, kind = 'ok') {
  let el = document.getElementById('toast');
  if (!el) {
    el = h('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(el);
  }
  el.replaceChildren(icon(kind === 'error' ? 'alert' : 'check', 'i s'), h('span', null, message));
  el.className = `toast show ${kind === 'error' ? 'error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), kind === 'error' ? 4200 : 2800);
}

// ───────── 확인 창 (<dialog>) ─────────
let openDialogs = 0;
export const isDialogOpen = () => openDialogs > 0;

/**
 * 버튼을 고르는 확인 창. 고른 버튼의 value를 돌려준다(닫으면 null).
 * actions: [{ label, value, kind: 'primary'|'secondary'|'danger'|'ghost' }]
 */
export function choose({ title, body, actions }) {
  return new Promise((resolve) => {
    const dlg = h('dialog', { class: 'dlg', 'aria-label': title });
    const close = (v) => {
      dlg.close();
      resolve(v);
    };
    dlg.append(
      h('h2', { class: 'dlg-title' }, title),
      body ? h('div', { class: 'dlg-body' }, body) : null,
      h('div', { class: 'dlg-actions' },
        actions.map((a) => h('button', { type: 'button', class: `btn ${a.kind ?? 'secondary'}`, onclick: () => close(a.value) }, a.label))),
    );
    mountDialog(dlg, () => resolve(null));
  });
}

/** 확인/닫기 두 버튼짜리 */
export async function confirmBox({ title, body, ok, danger = false }) {
  const v = await choose({
    title, body,
    actions: [
      { label: ok, value: true, kind: danger ? 'danger' : 'primary' },
      { label: '닫기', value: false, kind: 'ghost' },
    ],
  });
  return v === true;
}

/**
 * 입력 창. fields: [{ name, label, type, value, options, min, max, step, required }]
 * onSubmit(values) → { ok, message } : ok면 닫고, 아니면 메시지를 보여 주고 그대로 둔다.
 */
export function formDialog({ title, fields, submitLabel, onSubmit }) {
  const dlg = h('dialog', { class: 'dlg', 'aria-label': title });
  const err = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const form = h('form', { class: 'form', novalidate: true });
  for (const f of fields) {
    const id = `f-${f.name}`;
    let input;
    if (f.type === 'select') {
      input = h('select', { id, name: f.name }, f.options.map((o) => h('option', { value: o.value, selected: o.value === f.value }, o.label)));
    } else {
      input = h('input', {
        id, name: f.name, type: f.type ?? 'text', value: f.value ?? '', min: f.min, max: f.max, step: f.step,
        inputmode: f.type === 'number' ? 'numeric' : null, required: f.required, autocomplete: 'off', list: f.list,
      });
    }
    form.append(h('label', { class: 'field', for: id }, h('span', null, f.label), input, f.hint ? h('small', null, f.hint) : null));
    if (f.datalist) form.append(h('datalist', { id: f.list }, f.datalist.map((v) => h('option', { value: v }))));
  }
  form.append(err, h('div', { class: 'dlg-actions' },
    h('button', { type: 'submit', class: 'btn primary' }, submitLabel),
    h('button', { type: 'button', class: 'btn ghost', onclick: () => dlg.close() }, '닫기')));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const values = {};
    for (const f of fields) {
      const raw = form.elements[f.name].value;
      values[f.name] = f.type === 'number' ? (raw === '' ? NaN : Number(raw)) : raw;
    }
    const r = onSubmit(values);
    if (r.ok) dlg.close();
    else {
      err.textContent = r.message;
      err.hidden = false;
    }
  });
  dlg.append(h('h2', { class: 'dlg-title' }, title), form);
  mountDialog(dlg);
}

function mountDialog(dlg, onCancel) {
  openDialogs += 1;
  dlg.addEventListener('cancel', () => onCancel?.());
  dlg.addEventListener('close', () => {
    openDialogs -= 1;
    dlg.remove();
  });
  dlg.addEventListener('click', (e) => {
    const r = dlg.getBoundingClientRect();
    const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    if (e.target === dlg && outside && e.clientX !== 0) { // 바깥(배경) 누르면 닫기 (키보드 클릭 제외)
      onCancel?.();
      dlg.close();
    }
  });
  document.body.append(dlg);
  dlg.showModal();
}

// ───────── 표시 형식 ─────────

export const timeRange = (cls) => `${cls.start} – ${fromMinutes(toMinutes(cls.start) + cls.minutes)}`;

/** '12월 12일' */
export function monthDay(date) {
  const [, m, d] = date.split('-').map(Number);
  return `${m}월 ${d}일`;
}

/** 오늘 · 내일 · 12월 14일 (월) */
export function dayLabel(date, today) {
  const diff = diffDays(today, date);
  if (diff === 0) return `오늘 · ${formatDate(date)}`;
  if (diff === 1) return `내일 · ${formatDate(date)}`;
  return formatDate(date);
}

/** 지금부터 남은 시간: '2시간 40분 후', '3일 후' */
export function untilLabel(minutes) {
  if (minutes < 60) return `${Math.max(1, minutes)}분 후`;
  if (minutes < 24 * 60) {
    const h2 = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `${h2}시간 ${m}분 후` : `${h2}시간 후`;
  }
  return `${Math.floor(minutes / 1440)}일 후`;
}

/** 취소 마감 시각 표시: '오늘 16:00', '14일 06:00' */
export function deadlineLabel({ date, time }, today) {
  const diff = diffDays(today, date);
  if (diff === 0) return `오늘 ${time}`;
  if (diff === 1) return `내일 ${time}`;
  return `${monthDay(date)} ${time}`;
}

export const greetName = (name) => (name.length >= 3 ? name.slice(1) : name);

export { addDays, formatDate, weekdayLabel };
