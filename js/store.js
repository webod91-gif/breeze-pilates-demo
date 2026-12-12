// 브라우저 저장소(localStorage). 저장이 안 되는 환경(사생활 보호 모드 등)에서는 메모리로만 동작한다.

import { diffDays, toDateStr } from './core/date.js';
import { createSample, SCHEMA_VERSION } from './core/seed.js';

const KEY = 'breeze.v1';
const SEEN_KEY = 'breeze.v1.seen'; // 고객이 이미 본 "대기 확정" 알림
export const STALE_DAYS = 7;       // 샘플이 이보다 오래되면 오늘 기준으로 다시 만든다

let available = true;

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    available = false;
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    available = false;
    return false;
  }
}

export const storageAvailable = () => available;

function looksValid(s) {
  return s && s.schemaVersion === SCHEMA_VERSION && typeof s.seededOn === 'string'
    && Array.isArray(s.classes) && Array.isArray(s.members) && Array.isArray(s.bookings)
    && Array.isArray(s.instructors) && s.settings;
}

/**
 * 저장된 상태를 읽는다. 없거나 깨졌거나 오래됐으면 새 샘플을 만든다.
 * @returns {{ state, reseeded: 'first'|'stale'|'broken'|null }}
 */
export function loadState(now) {
  const raw = read(KEY);
  let parsed = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }
  let reseeded = null;
  if (!raw) reseeded = 'first';
  else if (!looksValid(parsed)) reseeded = 'broken';
  else if (diffDays(parsed.seededOn, toDateStr(now)) > STALE_DAYS) reseeded = 'stale';
  if (!reseeded) return { state: parsed, reseeded };
  const state = createSample(now);
  saveState(state);
  write(SEEN_KEY, '[]');
  return { state, reseeded };
}

export function saveState(state) {
  return write(KEY, JSON.stringify(state));
}

export function resetState(now) {
  const state = createSample(now);
  saveState(state);
  write(SEEN_KEY, '[]');
  return state;
}

export function loadSeen() {
  try {
    const v = JSON.parse(read(SEEN_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function saveSeen(ids) {
  write(SEEN_KEY, JSON.stringify(ids));
}
