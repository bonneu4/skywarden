'use strict';

// 읽기 전용 집계. 코어 테이블을 읽기만 한다.

const connection = require('./connection');

const db = () => connection.get();

/** 기간 안에서 쓰인 항목별 합계. 사용 중지된 항목도 기록이 있으면 나온다. */
function financeByCategory(from, to) {
  return db()
    .prepare(
      `SELECT c.id, c.kind, c.name, c.active,
              SUM(f.amount) AS total, COUNT(*) AS count
         FROM finance_records f
         JOIN categories c ON c.id = f.category_id
        WHERE f.record_date >= ? AND f.record_date <= ?
        GROUP BY c.id
        ORDER BY c.kind DESC, total DESC, c.sort_order, c.id`
    )
    .all(from, to);
}

/** 한 해의 달별 수입·지출. 기록이 없는 달은 빠진다. */
function financeByMonth(year) {
  return db()
    .prepare(
      `SELECT CAST(substr(record_date, 6, 2) AS INTEGER) AS month,
              COALESCE(SUM(CASE WHEN kind = 'income'  THEN amount END), 0) AS income,
              COALESCE(SUM(CASE WHEN kind = 'expense' THEN amount END), 0) AS expense
         FROM finance_records
        WHERE record_date >= ? AND record_date <= ?
        GROUP BY month`
    )
    .all(`${year}-01-01`, `${year}-12-31`);
}

/** 기간 안의 날짜별 수입. 수입이 있는 날만 나온다. */
function incomeByDay(from, to) {
  return db()
    .prepare(
      `SELECT record_date AS day, SUM(amount) AS income, COUNT(*) AS count
         FROM finance_records
        WHERE kind = 'income' AND record_date >= ? AND record_date <= ?
        GROUP BY record_date
        ORDER BY record_date`
    )
    .all(from, to);
}

/** 성도 현황을 셀 때 쓰는 값만 */
function members() {
  return db()
    .prepare(
      `SELECT status, position, district, gender, birth_date, baptized_on, registered_on, household_id
         FROM members`
    )
    .all();
}

function visitsSummary(from, to) {
  return db()
    .prepare(
      `SELECT COUNT(*) AS count, COUNT(DISTINCT member_id) AS members
         FROM visits
        WHERE visited_on >= ? AND visited_on <= ?`
    )
    .get(from, to);
}

function visitsByMonth(year) {
  return db()
    .prepare(
      `SELECT CAST(substr(visited_on, 6, 2) AS INTEGER) AS month,
              COUNT(*) AS count, COUNT(DISTINCT member_id) AS members
         FROM visits
        WHERE visited_on >= ? AND visited_on <= ?
        GROUP BY month`
    )
    .all(`${year}-01-01`, `${year}-12-31`);
}

/** 재정이나 심방 기록이 있는 해 */
function years() {
  return db()
    .prepare(
      `SELECT DISTINCT CAST(substr(record_date, 1, 4) AS INTEGER) AS year FROM finance_records
        UNION
       SELECT DISTINCT CAST(substr(visited_on, 1, 4) AS INTEGER) AS year FROM visits`
    )
    .all()
    .map((row) => row.year)
    .filter((year) => Number.isFinite(year) && year > 0);
}

module.exports = {
  financeByCategory,
  financeByMonth,
  incomeByDay,
  members,
  visitsSummary,
  visitsByMonth,
  years,
};
