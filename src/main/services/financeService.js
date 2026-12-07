'use strict';

// 업무 로직: 재정. 단식부기. 금액은 원 단위 정수로만 다룬다.

const connection = require('../data/connection');
const finance = require('../data/finance');
const categories = require('../data/categories');
const members = require('../data/members');
const activity = require('../data/activity');
const { pad, today, thisYear } = require('../util');

/** 화면이 보낸 기간을 빠짐없는 형태로 다듬는다. 비어 있으면 이번 달이다. */
function normalizePeriod(period = {}) {
  const now = new Date();
  return {
    mode: period.mode === 'year' ? 'year' : 'month',
    year: Number(period.year) || thisYear(),
    month: Math.min(Math.max(Number(period.month) || now.getMonth() + 1, 1), 12),
  };
}

/** 기간 선택(월/연)을 날짜 범위로 옮긴다. */
function range(input = {}) {
  const period = normalizePeriod(input);
  if (period.mode === 'year') {
    return Object.assign({}, period, {
      from: `${period.year}-01-01`,
      to: `${period.year}-12-31`,
      label: `${period.year}년`,
    });
  }
  const lastDay = new Date(period.year, period.month, 0).getDate();
  return Object.assign({}, period, {
    from: `${period.year}-${pad(period.month)}-01`,
    to: `${period.year}-${pad(period.month)}-${pad(lastDay)}`,
    label: `${period.year}년 ${period.month}월`,
  });
}

function describe(row) {
  const sign = row.kind === 'income' ? '수입' : '지출';
  const who = row.donor_label ? ` ${row.donor_label}` : '';
  return `재정 ${sign} · ${row.record_date} ${row.category_name}${who} ${row.amount.toLocaleString('ko-KR')}원`;
}

/** 헌금자는 등록 성도면 묶고, 아니면 적힌 이름 그대로 둔다. */
function resolveDonor(input, before) {
  const payload = Object.assign({}, input);
  if (payload.kind === 'expense') {
    payload.donor_member_id = null;
    payload.donor_name = '';
    return payload;
  }
  const typed = String(payload.donor_name || '').trim();
  payload.donor_name = typed;
  if (!typed) {
    payload.donor_member_id = null;
    return payload;
  }
  // 이름을 고치지 않았으면 이미 묶인 성도를 그대로 둔다.
  if (before && before.donor_member_id && typed === before.donor_label) {
    payload.donor_member_id = before.donor_member_id;
    return payload;
  }
  const matches = members.findByExactName(typed);
  payload.donor_member_id = matches.length === 1 ? matches[0].id : null;
  return payload;
}

function view(input = {}) {
  const period = range(input.period);
  return {
    period,
    summary: finance.summary(period.from, period.to),
    rows: finance.list({
      from: period.from,
      to: period.to,
      kind: input.kind,
      categoryId: input.categoryId,
      query: input.query,
    }),
    years: (() => {
      const list = finance.years();
      const current = thisYear();
      return list.includes(current) ? list : [current, ...list];
    })(),
  };
}

function detail({ id }) {
  const row = finance.find(id);
  if (!row) throw new Error('기록을 찾을 수 없습니다.');
  return row;
}

/** 새 기록 화면의 초기값. 쓸 수 있는 수입 항목이 없으면 지출로 시작한다. */
function blank() {
  const first =
    categories.list({ kind: 'income', onlyActive: true })[0] ||
    categories.list({ kind: 'expense', onlyActive: true })[0];
  return {
    id: null,
    record_date: today(),
    kind: first ? first.kind : 'income',
    category_id: first ? first.id : null,
    donor_name: '',
    amount: 0,
    note: '',
  };
}

function pickList() {
  return {
    categories: categories.list({}).map((row) => ({
      id: row.id,
      kind: row.kind,
      name: row.name,
      active: row.active === 1,
    })),
    donors: members.nameSuggestions().map((row) => row.name),
  };
}

function create(input) {
  const db = connection.get();
  const id = db.transaction(() => {
    const payload = resolveDonor(input);
    const newId = finance.insert(payload);
    activity.write('finance', 'create', `${describe(finance.find(newId))} 등록`);
    return newId;
  })();
  return finance.find(id);
}

function update(input) {
  const db = connection.get();
  const id = Number(input.id);
  db.transaction(() => {
    const before = finance.find(id);
    if (!before) throw new Error('기록을 찾을 수 없습니다.');
    finance.update(id, resolveDonor(input, before));
    activity.write('finance', 'update', `${describe(finance.find(id))} 수정`);
  })();
  return finance.find(id);
}

function remove({ id }) {
  const db = connection.get();
  db.transaction(() => {
    const before = finance.find(id);
    if (!before) throw new Error('기록을 찾을 수 없습니다.');
    finance.remove(id);
    activity.write('finance', 'delete', `${describe(before)} 삭제`);
  })();
  return { id };
}

module.exports = { routes: { view, detail, blank, pickList, create, update, remove }, range };
