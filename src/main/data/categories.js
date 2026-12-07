'use strict';

const connection = require('./connection');

function list(filter = {}) {
  const kind = String(filter.kind || '');
  const onlyActive = filter.onlyActive === true;
  return connection
    .get()
    .prepare(
      `SELECT c.id, c.kind, c.name, c.sort_order, c.active,
              (SELECT COUNT(*) FROM finance_records f WHERE f.category_id = c.id) AS used_count
         FROM categories c
        WHERE (@kind = '' OR c.kind = @kind)
          AND (@onlyActive = 0 OR c.active = 1)
        ORDER BY c.kind DESC, c.sort_order, c.id`
    )
    .all({ kind, onlyActive: onlyActive ? 1 : 0 });
}

function find(id) {
  return connection.get().prepare('SELECT * FROM categories WHERE id = ?').get(id);
}

function insert({ kind, name }) {
  const trimmed = String(name || '').trim();
  if (!trimmed) throw new Error('이름을 입력하세요.');
  if (!['income', 'expense'].includes(kind)) throw new Error('구분이 올바르지 않습니다.');
  const next = connection
    .get()
    .prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM categories WHERE kind = ?')
    .get(kind).next;
  const result = connection
    .get()
    .prepare('INSERT INTO categories (kind, name, sort_order, active) VALUES (?, ?, ?, 1)')
    .run(kind, trimmed, next);
  return result.lastInsertRowid;
}

function rename(id, name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) throw new Error('이름을 입력하세요.');
  connection.get().prepare('UPDATE categories SET name = ? WHERE id = ?').run(trimmed, id);
}

function setActive(id, active) {
  connection.get().prepare('UPDATE categories SET active = ? WHERE id = ?').run(active ? 1 : 0, id);
}

/** 같은 구분 안에서 위아래 항목과 순서를 맞바꾼다. */
function move(id, direction) {
  const db = connection.get();
  const current = find(id);
  if (!current) throw new Error('항목을 찾을 수 없습니다.');
  const neighbour = db
    .prepare(
      direction === 'up'
        ? 'SELECT * FROM categories WHERE kind = ? AND sort_order < ? ORDER BY sort_order DESC LIMIT 1'
        : 'SELECT * FROM categories WHERE kind = ? AND sort_order > ? ORDER BY sort_order LIMIT 1'
    )
    .get(current.kind, current.sort_order);
  if (!neighbour) return false;
  db.transaction(() => {
    const update = db.prepare('UPDATE categories SET sort_order = ? WHERE id = ?');
    update.run(neighbour.sort_order, current.id);
    update.run(current.sort_order, neighbour.id);
  })();
  return true;
}

function usageCount(id) {
  return connection
    .get()
    .prepare('SELECT COUNT(*) AS c FROM finance_records WHERE category_id = ?')
    .get(id).c;
}

/** 과거 기록이 딸린 항목은 지우지 않는다. 사용 중지로 정리한다. */
function remove(id) {
  if (usageCount(id) > 0) throw new Error('이 항목을 쓴 기록이 있어 삭제할 수 없습니다.');
  connection.get().prepare('DELETE FROM categories WHERE id = ?').run(id);
}

module.exports = { list, find, insert, rename, setActive, move, usageCount, remove };
