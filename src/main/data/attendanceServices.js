'use strict';

// 예배 종류. 헌금 종류와 같은 규칙: 이름·순서는 바꿀 수 있고, 기록이 딸리면 지우지 못한다.

const connection = require('./connection');

const db = () => connection.get();

function list({ onlyActive = false } = {}) {
  return db()
    .prepare(
      `SELECT s.id, s.name, s.sort_order, s.active,
              (SELECT COUNT(*) FROM attendance_sessions a WHERE a.service_id = s.id) AS used_count
         FROM attendance_services s
        WHERE (@onlyActive = 0 OR s.active = 1)
        ORDER BY s.sort_order, s.id`
    )
    .all({ onlyActive: onlyActive ? 1 : 0 });
}

function find(id) {
  return db().prepare('SELECT * FROM attendance_services WHERE id = ?').get(id);
}

function cleanName(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) throw new Error('이름을 입력하세요.');
  return trimmed;
}

function insert(name) {
  const next = db().prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM attendance_services').get().next;
  return db()
    .prepare('INSERT INTO attendance_services (name, sort_order, active) VALUES (?, ?, 1)')
    .run(cleanName(name), next).lastInsertRowid;
}

function rename(id, name) {
  db().prepare('UPDATE attendance_services SET name = ? WHERE id = ?').run(cleanName(name), id);
}

function setActive(id, active) {
  db().prepare('UPDATE attendance_services SET active = ? WHERE id = ?').run(active ? 1 : 0, id);
}

/** 위아래 예배와 순서를 맞바꾼다. */
function move(id, direction) {
  const current = find(id);
  if (!current) throw new Error('예배를 찾을 수 없습니다.');
  const neighbour = db()
    .prepare(
      direction === 'up'
        ? 'SELECT * FROM attendance_services WHERE sort_order < ? ORDER BY sort_order DESC LIMIT 1'
        : 'SELECT * FROM attendance_services WHERE sort_order > ? ORDER BY sort_order LIMIT 1'
    )
    .get(current.sort_order);
  if (!neighbour) return false;
  db().transaction(() => {
    const update = db().prepare('UPDATE attendance_services SET sort_order = ? WHERE id = ?');
    update.run(neighbour.sort_order, current.id);
    update.run(current.sort_order, neighbour.id);
  })();
  return true;
}

function remove(id) {
  const used = db().prepare('SELECT COUNT(*) AS c FROM attendance_sessions WHERE service_id = ?').get(id).c;
  if (used > 0) throw new Error('이 예배로 남긴 기록이 있어 삭제할 수 없습니다.');
  db().prepare('DELETE FROM attendance_services WHERE id = ?').run(id);
}

module.exports = { list, find, insert, rename, setActive, move, remove };
