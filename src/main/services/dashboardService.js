'use strict';

// 업무 로직: 대시보드. 교회 현황과 살펴볼 성도를 한 화면에 모아 본다.
// 읽기만 한다. 고치는 것은 생일 알림 범위뿐이다.

const connection = require('../data/connection');
const activity = require('../data/activity');
const members = require('../data/members');
const visits = require('../data/visits');
const finance = require('../data/finance');
const stats = require('../data/attendanceStats');
const store = require('../data/keyValue').create('dashboard_settings');
const attendanceService = require('./attendanceService');
const { range } = require('./financeService');
const { today, isDate, thisYear, yearStart } = require('../util');

const BIRTHDAY_CHOICES = [7, 14, 30];
const BIRTHDAY_DEFAULT = 14;
const TREND_SESSIONS = 8;
const RECENT_VISITS = 5;
const RECENT_ACTIVITY = 8;
const VISIT_PREVIEW = 60;

const db = () => connection.get();

function birthdayDays() {
  const value = store.getNumber('birthday_days');
  return BIRTHDAY_CHOICES.includes(value) ? value : BIRTHDAY_DEFAULT;
}

function settings() {
  return { birthdayDays: birthdayDays(), choices: BIRTHDAY_CHOICES };
}

function saveSettings({ birthdayDays: value }) {
  const number = Number(value);
  if (!BIRTHDAY_CHOICES.includes(number)) throw new Error(`생일 범위는 ${BIRTHDAY_CHOICES.join('·')}일 가운데 고르세요.`);
  db().transaction(() => {
    store.set('birthday_days', number);
    activity.write('dashboard', 'update', `생일 알림 범위 변경 · ${number}일`);
  })();
  return settings();
}

function localDate(text) {
  const [y, m, d] = text.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function isLeap(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** 그해의 생일. 2월 29일생은 평년에 2월 28일로 본다. */
function birthdayIn(year, month, day) {
  const useDay = month === 2 && day === 29 && !isLeap(year) ? 28 : day;
  return new Date(year, month - 1, useDay);
}

/** 오늘부터 days 일 안(오늘 포함)에 생일인 재적 성도 */
function birthdays(days, now = new Date()) {
  const start = localDate(today(now));
  const list = [];
  members.withBirthDate().forEach((row) => {
    if (!isDate(row.birth_date)) return;
    const [by, bm, bd] = row.birth_date.split('-').map(Number);
    let next = birthdayIn(start.getFullYear(), bm, bd);
    if (next < start) next = birthdayIn(start.getFullYear() + 1, bm, bd);
    const until = Math.round((next - start) / 86400000);
    if (until > days - 1) return;
    const age = next.getFullYear() - by;
    if (age < 0) return;
    list.push({
      id: row.id,
      name: row.name,
      district: row.district || '',
      phone: row.phone || '',
      date: today(next),
      until,
      age,
    });
  });
  return list.sort((a, b) => a.until - b.until || a.name.localeCompare(b.name, 'ko'));
}

function overview(now) {
  const year = thisYear(now);
  const { active, households, joined } = members.overview(yearStart(year));
  return { active, households, joined, year };
}

/** 가장 최근 예배 회차와, 같은 예배의 최근 추이(오래된 것부터) */
function attendance(now) {
  const until = today(now);
  const latest = stats.latestSession(until);
  if (!latest) return null;
  const recent = stats.recentSessions(latest.service_id, until, TREND_SESSIONS);
  const previous = recent[1] || null;
  return {
    serviceName: latest.service_name,
    heldOn: latest.held_on,
    headcount: latest.headcount,
    change: previous ? latest.headcount - previous.headcount : null,
    trend: recent.slice().reverse(),
  };
}

/** 이번 달 수입·지출과 지난달 */
function money(now) {
  const month = range({ mode: 'month', year: now.getFullYear(), month: now.getMonth() + 1 });
  const before = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const last = range({ mode: 'month', year: before.getFullYear(), month: before.getMonth() + 1 });
  return {
    label: month.label,
    month: finance.summary(month.from, month.to),
    last: Object.assign({ label: last.label }, finance.summary(last.from, last.to)),
  };
}

function recentVisits() {
  return visits.recent(RECENT_VISITS).map((row) => ({
    id: row.id,
    memberId: row.member_id,
    name: row.name,
    visitedOn: row.visited_on,
    preview: row.content.length > VISIT_PREVIEW ? `${row.content.slice(0, VISIT_PREVIEW)}…` : row.content,
  }));
}

function board() {
  const now = new Date();
  const days = birthdayDays();
  return {
    asOf: today(now),
    members: overview(now),
    attendance: attendance(now),
    money: money(now),
    birthdays: { days, rows: birthdays(days, now) },
    absence: attendanceService.absence(),
    visits: recentVisits(),
    activity: activity.list({ limit: RECENT_ACTIVITY }),
  };
}

module.exports = { routes: { board, settings, saveSettings }, birthdays };
