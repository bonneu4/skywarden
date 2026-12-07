'use strict';

const connection = require('./connection');
const { nowStamp, requireDate } = require('../util');

const SELECT = `
  SELECT f.id, f.record_date, f.kind, f.category_id, f.donor_member_id, f.donor_name,
         f.amount, f.note,
         c.name AS category_name, c.active AS category_active,
         COALESCE(m.name, f.donor_name) AS donor_label
    FROM finance_records f
    JOIN categories c ON c.id = f.category_id
    LEFT JOIN members m ON m.id = f.donor_member_id
`;

function normalize(input) {
  const amount = Math.trunc(Number(input.amount));
  const recordDate = requireDate(input.record_date);
  if (!['income', 'expense'].includes(input.kind)) throw new Error('구분이 올바르지 않습니다.');
  if (!input.category_id) throw new Error('항목을 선택하세요.');
  if (!Number.isFinite(amount) || amount < 0) throw new Error('금액은 0 이상의 정수여야 합니다.');
  return {
    record_date: recordDate,
    kind: input.kind,
    category_id: Number(input.category_id),
    donor_member_id: input.donor_member_id ? Number(input.donor_member_id) : null,
    donor_name: input.kind === 'expense' ? '' : String(input.donor_name || '').trim(),
    amount,
    note: String(input.note || '').trim(),
  };
}

function list(filter = {}) {
  return connection
    .get()
    .prepare(
      `${SELECT}
        WHERE f.record_date >= @from AND f.record_date <= @to
          AND (@kind = '' OR f.kind = @kind)
          AND (@categoryId = 0 OR f.category_id = @categoryId)
          AND (@query = '' OR COALESCE(m.name, f.donor_name) LIKE @like OR f.note LIKE @like OR c.name LIKE @like)
        ORDER BY f.record_date DESC, f.id DESC`
    )
    .all({
      from: filter.from,
      to: filter.to,
      kind: String(filter.kind || ''),
      categoryId: Number(filter.categoryId || 0),
      query: String(filter.query || '').trim(),
      like: `%${String(filter.query || '').trim()}%`,
    });
}

function find(id) {
  return connection.get().prepare(`${SELECT} WHERE f.id = ?`).get(id);
}

function summary(from, to) {
  const row = connection
    .get()
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN kind = 'income'  THEN amount END), 0) AS income,
         COALESCE(SUM(CASE WHEN kind = 'expense' THEN amount END), 0) AS expense,
         COUNT(*) AS count
       FROM finance_records
      WHERE record_date >= ? AND record_date <= ?`
    )
    .get(from, to);
  return { income: row.income, expense: row.expense, balance: row.income - row.expense, count: row.count };
}

function insert(input) {
  const row = normalize(input);
  const stamp = nowStamp();
  const result = connection
    .get()
    .prepare(
      `INSERT INTO finance_records
         (record_date, kind, category_id, donor_member_id, donor_name, amount, note, created_at, updated_at)
       VALUES (@record_date, @kind, @category_id, @donor_member_id, @donor_name, @amount, @note, @created_at, @updated_at)`
    )
    .run(Object.assign(row, { created_at: stamp, updated_at: stamp }));
  return result.lastInsertRowid;
}

function update(id, input) {
  const row = normalize(input);
  connection
    .get()
    .prepare(
      `UPDATE finance_records
          SET record_date = @record_date, kind = @kind, category_id = @category_id,
              donor_member_id = @donor_member_id, donor_name = @donor_name,
              amount = @amount, note = @note, updated_at = @updated_at
        WHERE id = @id`
    )
    .run(Object.assign(row, { id, updated_at: nowStamp() }));
  return id;
}

function remove(id) {
  connection.get().prepare('DELETE FROM finance_records WHERE id = ?').run(id);
}

function countByDonor(memberId) {
  return connection.get().prepare('SELECT COUNT(*) AS c FROM finance_records WHERE donor_member_id = ?').get(memberId).c;
}

/** 기간 선택 상자에 채울 연도. 기록이 없으면 올해만. */
function years() {
  const rows = connection
    .get()
    .prepare("SELECT DISTINCT substr(record_date, 1, 4) AS year FROM finance_records ORDER BY year DESC")
    .all();
  return rows.map((row) => Number(row.year)).filter((year) => Number.isFinite(year));
}

module.exports = { list, find, summary, insert, update, remove, years, countByDonor };
