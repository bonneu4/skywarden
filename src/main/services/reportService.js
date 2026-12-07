'use strict';

// 업무 로직: 보고서. 모으고 나누기만 한다. 아무것도 고치지 않는다.

const statistics = require('../data/statistics');
const financeData = require('../data/finance');
const { range } = require('./financeService');
const { STATUSES } = require('./memberService');
const { today, thisYear, isDate, MONTHS, share, yearChoices } = require('../util');

const EMPTY = '미입력';
const AGE_BANDS = ['10세 미만', '10대', '20대', '30대', '40대', '50대', '60대', '70대', '80세 이상'];

/** 열린 파일에 기록이 있는 해. 올해는 언제나 고를 수 있다. */
function years() {
  return yearChoices(statistics.years(), thisYear());
}

/** 1~12월을 빠짐없이 채운다. 기록이 없는 달은 0이다. */
function fillMonths(rows, blank) {
  return MONTHS.map((month) => Object.assign({ month }, blank, rows.find((row) => row.month === month) || {}));
}

// ── 재정 ─────────────────────────────────────────────

function finance({ period } = {}) {
  const p = range(period);
  const summary = financeData.summary(p.from, p.to);
  const rows = statistics.financeByCategory(p.from, p.to);
  const byKind = (kind, whole) =>
    rows
      .filter((row) => row.kind === kind)
      .map((row) => ({
        id: row.id,
        name: row.name,
        active: row.active === 1,
        total: row.total,
        count: row.count,
        share: share(row.total, whole),
      }));

  const trend =
    p.mode === 'year'
      ? {
          mode: 'month',
          rows: fillMonths(statistics.financeByMonth(p.year), { income: 0, expense: 0 }).map((row) =>
            Object.assign(row, { balance: row.income - row.expense })
          ),
        }
      : { mode: 'day', rows: statistics.incomeByDay(p.from, p.to) };

  return {
    period: p,
    summary,
    income: byKind('income', summary.income),
    expense: byKind('expense', summary.expense),
    trend,
    years: years(),
  };
}

// ── 교적 ─────────────────────────────────────────────

/** 값별로 센다. 많은 순, 미입력은 맨 뒤. */
function countBy(rows, pick) {
  const counts = new Map();
  rows.forEach((row) => {
    const value = String(pick(row) || '').trim() || EMPTY;
    counts.set(value, (counts.get(value) || 0) + 1);
  });
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count, share: share(count, rows.length) }))
    .sort((a, b) => (a.label === EMPTY) - (b.label === EMPTY) || b.count - a.count || a.label.localeCompare(b.label, 'ko'));
}

/** 오늘 기준 만 나이로 연령대를 고른다. 날짜가 아니면 미입력이다. */
function ageBand(birthDate, now) {
  if (!isDate(birthDate)) return EMPTY;
  const [year, month, day] = birthDate.split('-').map(Number);
  let age = now.getFullYear() - year;
  if (now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day)) age -= 1;
  if (age < 0) return EMPTY;
  if (age < 10) return AGE_BANDS[0];
  if (age >= 80) return AGE_BANDS[AGE_BANDS.length - 1];
  return AGE_BANDS[Math.floor(age / 10)];
}

function registry() {
  const now = new Date();
  const year = thisYear(now);
  const all = statistics.members();
  const active = all.filter((row) => row.status === '재적');

  const statuses = countBy(all, (row) => row.status).sort(
    (a, b) => (STATUSES.indexOf(a.label) + 1 || 99) - (STATUSES.indexOf(b.label) + 1 || 99)
  );
  const ages = countBy(active, (row) => ageBand(row.birth_date, now)).sort(
    (a, b) => (AGE_BANDS.indexOf(a.label) + 1 || 99) - (AGE_BANDS.indexOf(b.label) + 1 || 99)
  );

  const registered = all.filter((row) => String(row.registered_on || '').startsWith(`${year}-`));
  const registeredByMonth = MONTHS.map((month) => ({
    month,
    count: registered.filter((row) => Number(row.registered_on.slice(5, 7)) === month).length,
  }));

  return {
    asOf: today(now),
    total: all.length,
    active: active.length,
    households: new Set(active.map((row) => row.household_id).filter((id) => id !== null)).size,
    baptized: active.filter((row) => String(row.baptized_on || '').trim() !== '').length,
    statuses,
    positions: countBy(active, (row) => row.position),
    districts: countBy(active, (row) => row.district),
    genders: countBy(active, (row) => row.gender),
    ages,
    newRegistrations: { year, count: registered.length, byMonth: registeredByMonth },
  };
}

// ── 심방 ─────────────────────────────────────────────

function visits({ period } = {}) {
  const p = range(period);
  return {
    period: p,
    summary: statistics.visitsSummary(p.from, p.to),
    byMonth: fillMonths(statistics.visitsByMonth(p.year), { count: 0, members: 0 }),
    years: years(),
  };
}

module.exports = { routes: { finance, registry, visits } };
