'use strict';

// 영수증용 집계. 재정·교적 테이블은 읽기만 하고, 잇기와 제외는 receipts_ 테이블에만 쓴다.

const connection = require('./connection');
const { nowStamp } = require('../util');

const db = () => connection.get();

/**
 * 한 해의 영수증 대상 헌금. 헌금자는 이렇게 정한다.
 * 재정 기록이 이은 성도 → 영수증에서 이은 성도 → 이어지지 않은 이름 → 무기명
 */
function donationsOf(year) {
  return db()
    .prepare(
      `SELECT f.record_date, f.amount, f.donor_name,
              c.id AS category_id, c.name AS category_name,
              COALESCE(f.donor_member_id, a.member_id) AS member_id,
              m.name AS member_name, m.district, m.status, m.address
         FROM finance_records f
         JOIN categories c ON c.id = f.category_id
         LEFT JOIN receipts_aliases a
                ON f.donor_member_id IS NULL AND f.donor_name <> '' AND a.donor_name = f.donor_name
         LEFT JOIN members m ON m.id = COALESCE(f.donor_member_id, a.member_id)
        WHERE f.kind = 'income'
          AND f.record_date >= ? AND f.record_date <= ?
          AND NOT EXISTS (SELECT 1 FROM receipts_excluded x WHERE x.category_id = c.id)
        ORDER BY f.record_date, f.id`
    )
    .all(`${year}-01-01`, `${year}-12-31`);
}

/** 재정 기록에서 성도와 이어지지 않은 헌금자 이름. 영수증에서 이었으면 그 성도를 함께 준다. */
function unlinkedNames() {
  return db()
    .prepare(
      `SELECT f.donor_name, COUNT(*) AS count, SUM(f.amount) AS total,
              MIN(f.record_date) AS first_on, MAX(f.record_date) AS last_on,
              a.member_id, m.name AS member_name, m.district AS member_district, m.status AS member_status,
              (SELECT COUNT(*) FROM members s WHERE s.name = f.donor_name) AS same_name
         FROM finance_records f
         LEFT JOIN receipts_aliases a ON a.donor_name = f.donor_name
         LEFT JOIN members m ON m.id = a.member_id
        WHERE f.kind = 'income' AND f.donor_member_id IS NULL AND f.donor_name <> ''
        GROUP BY f.donor_name
        ORDER BY a.member_id IS NOT NULL, f.donor_name`
    )
    .all();
}

/** 이을 성도 후보. 같은 이름이 맨 위다. */
function memberChoices(name) {
  return db()
    .prepare(
      `SELECT id, name, district, status
         FROM members
        ORDER BY name <> @name, name, id`
    )
    .all({ name: String(name || '') });
}

function findMember(id) {
  return db().prepare('SELECT id, name, district, status FROM members WHERE id = ?').get(id);
}

function nameInUse(name) {
  return (
    db()
      .prepare(
        "SELECT COUNT(*) AS c FROM finance_records WHERE kind = 'income' AND donor_member_id IS NULL AND donor_name = ?"
      )
      .get(name).c > 0
  );
}

function findAlias(name) {
  return db().prepare('SELECT * FROM receipts_aliases WHERE donor_name = ?').get(name);
}

function link(name, memberId) {
  db()
    .prepare(
      `INSERT INTO receipts_aliases (donor_name, member_id, linked_at) VALUES (?, ?, ?)
       ON CONFLICT(donor_name) DO UPDATE SET member_id = excluded.member_id, linked_at = excluded.linked_at`
    )
    .run(name, memberId, nowStamp());
}

function unlink(name) {
  db().prepare('DELETE FROM receipts_aliases WHERE donor_name = ?').run(name);
}

/** 수입 항목과 영수증 대상 여부 */
function incomeCategories() {
  return db()
    .prepare(
      `SELECT c.id, c.name, c.active,
              NOT EXISTS (SELECT 1 FROM receipts_excluded x WHERE x.category_id = c.id) AS included
         FROM categories c
        WHERE c.kind = 'income'
        ORDER BY c.sort_order, c.id`
    )
    .all();
}

function findIncomeCategory(id) {
  return db().prepare("SELECT id, name FROM categories WHERE id = ? AND kind = 'income'").get(id);
}

function setIncluded(categoryId, included) {
  if (included) db().prepare('DELETE FROM receipts_excluded WHERE category_id = ?').run(categoryId);
  else db().prepare('INSERT OR IGNORE INTO receipts_excluded (category_id) VALUES (?)').run(categoryId);
}

// 영수증에 찍을 교회 정보
const store = require('./keyValue').create('receipts_settings');

module.exports = {
  settings: store.all,
  saveSetting: store.set,
  donationsOf,
  unlinkedNames,
  memberChoices,
  findMember,
  nameInUse,
  findAlias,
  link,
  unlink,
  incomeCategories,
  findIncomeCategory,
  setIncluded,
};
