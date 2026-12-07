'use strict';

// 날짜·시간은 모두 지역 시간 기준 문자열로 다룬다.
// UTC를 쓰면 연말·연초에 해가 어긋나 내보내기 경계가 틀어진다.

function pad(n) {
  return String(n).padStart(2, '0');
}

/** 'YYYY-MM-DD' */
function today(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 'YYYY-MM-DD HH:mm:ss' — 문자열 비교만으로 시간순이 된다. */
function nowStamp(date = new Date()) {
  return `${today(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function thisYear(date = new Date()) {
  return date.getFullYear();
}

function thisMonth(date = new Date()) {
  return date.getMonth() + 1;
}

/** 해당 연도가 시작하는 지점. 이보다 작으면 '작년 이전'이다. */
function yearStart(year) {
  return `${year}-01-01`;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '-';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))}KB`;
  if (mb < 1024) return `${mb.toFixed(1)}MB`;
  return `${(mb / 1024).toFixed(2)}GB`;
}

/** 실제로 있는 날짜의 'YYYY-MM-DD' 인지 본다. */
function isDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

/** 꼭 있어야 하는 날짜. 맞으면 그대로 돌려준다. */
function requireDate(value) {
  if (!value) throw new Error('날짜를 입력하세요.');
  if (!isDate(value)) throw new Error('날짜는 2025-01-31 형식으로 입력하세요.');
  return String(value);
}

/** 파일 이름에 쓸 수 없는 글자를 걷어낸다. */
function safeFileName(name) {
  return String(name || '')
    .replace(/[\\/:*?"<>|]/g, '')
    .trim() || '하늘지기';
}

/** 데이터 파일 확장자 */
const DATA_EXT = 'sky';

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/** 나눗셈. 전체가 0이면 0. */
function share(part, whole) {
  return whole > 0 ? part / whole : 0;
}

/** 고를 수 있는 연도. 기록이 있는 해에 always 를 보태 최근 해부터. */
function yearChoices(list, ...always) {
  return [...new Set([...list, ...always])].sort((a, b) => b - a);
}

module.exports = {
  DATA_EXT,
  MONTHS,
  share,
  yearChoices,
  pad,
  today,
  nowStamp,
  thisYear,
  thisMonth,
  yearStart,
  formatBytes,
  isDate,
  requireDate,
  safeFileName,
};
