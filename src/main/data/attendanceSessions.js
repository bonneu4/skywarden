'use strict';

// 예배 회차와 개인별 체크.

const connection = require('./connection');
const { nowStamp } = require('../util');

const db = () => connection.get();

const SELECT = `
  SELECT s.id, s.service_id, s.held_on, s.headcount, s.visitor_count, s.note,
         v.name AS service_name, v.active AS service_active,
         (SELECT COUNT(*) FROM attendance_marks m WHERE m.session_id = s.id) AS checked_count
    FROM attendance_sessions s
    JOIN attendance_services v ON v.id = s.service_id
`;

function list(filter) {
  const query = String(filter.query || '').trim();
  return db()
    .prepare(
      `${SELECT}
        WHERE s.held_on >= @from AND s.held_on <= @to
          AND (@serviceId = 0 OR s.service_id = @serviceId)
          AND (@query = '' OR v.name LIKE @like OR s.note LIKE @like)
        ORDER BY s.held_on DESC, v.sort_order, s.id DESC`
    )
    .all({
      from: filter.from,
      to: filter.to,
      serviceId: Number(filter.serviceId || 0),
      query,
      like: `%${query}%`,
    });
}

function find(id) {
  return db().prepare(`${SELECT} WHERE s.id = ?`).get(id);
}

function memberIds(sessionId) {
  return db()
    .prepare('SELECT member_id FROM attendance_marks WHERE session_id = ? ORDER BY member_id')
    .all(sessionId)
    .map((row) => row.member_id);
}

/** 체크할 수 있는 성도: 재적 성도와, 이 회차에 이미 체크된 성도 */
function roster(sessionId) {
  return db()
    .prepare(
      `SELECT id, name, district, status
         FROM members
        WHERE status = '재적'
           OR id IN (SELECT member_id FROM attendance_marks WHERE session_id = @sessionId)
        ORDER BY district = '', district, name, id`
    )
    .all({ sessionId: Number(sessionId || 0) });
}

/** 실제로 있는 성도 번호만 남긴다. */
function existingMembers(ids) {
  if (!ids.length) return [];
  const placeholders = ids.map(() => '?').join(', ');
  return db()
    .prepare(`SELECT id FROM members WHERE id IN (${placeholders})`)
    .all(...ids)
    .map((row) => row.id);
}

function replaceMarks(sessionId, ids) {
  db().prepare('DELETE FROM attendance_marks WHERE session_id = ?').run(sessionId);
  const insert = db().prepare('INSERT INTO attendance_marks (session_id, member_id) VALUES (?, ?)');
  ids.forEach((memberId) => insert.run(sessionId, memberId));
}

function insert(row) {
  const stamp = nowStamp();
  return db()
    .prepare(
      `INSERT INTO attendance_sessions (service_id, held_on, headcount, visitor_count, note, created_at, updated_at)
       VALUES (@service_id, @held_on, @headcount, @visitor_count, @note, @stamp, @stamp)`
    )
    .run(Object.assign({ stamp }, row)).lastInsertRowid;
}

function update(id, row) {
  db()
    .prepare(
      `UPDATE attendance_sessions
          SET service_id = @service_id, held_on = @held_on, headcount = @headcount,
              visitor_count = @visitor_count, note = @note, updated_at = @stamp
        WHERE id = @id`
    )
    .run(Object.assign({ id, stamp: nowStamp() }, row));
}

function remove(id) {
  db().prepare('DELETE FROM attendance_sessions WHERE id = ?').run(id);
}

function years() {
  return db()
    .prepare('SELECT DISTINCT CAST(substr(held_on, 1, 4) AS INTEGER) AS year FROM attendance_sessions ORDER BY year DESC')
    .all()
    .map((row) => row.year)
    .filter((year) => Number.isFinite(year) && year > 0);
}

module.exports = { list, find, memberIds, roster, existingMembers, replaceMarks, insert, update, remove, years };
