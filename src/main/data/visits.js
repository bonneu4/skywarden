'use strict';

const connection = require('./connection');
const { nowStamp, requireDate } = require('../util');

function listByMember(memberId) {
  return connection
    .get()
    .prepare(
      `SELECT id, member_id, visited_on, content
         FROM visits
        WHERE member_id = ?
        ORDER BY visited_on DESC, id DESC`
    )
    .all(memberId);
}

/** 가장 최근에 남긴 심방 기록. 성도 이름을 함께 준다. */
function recent(limit) {
  return connection
    .get()
    .prepare(
      `SELECT v.id, v.member_id, v.visited_on, v.content, m.name
         FROM visits v
         JOIN members m ON m.id = v.member_id
        ORDER BY v.visited_on DESC, v.id DESC
        LIMIT ?`
    )
    .all(limit);
}

function find(id) {
  return connection.get().prepare('SELECT * FROM visits WHERE id = ?').get(id);
}

function insert({ member_id, visited_on, content }) {
  if (!member_id) throw new Error('성도를 먼저 선택하세요.');
  const result = connection
    .get()
    .prepare(
      'INSERT INTO visits (member_id, visited_on, content, created_at) VALUES (?, ?, ?, ?)'
    )
    .run(member_id, requireDate(visited_on), String(content || '').trim(), nowStamp());
  return result.lastInsertRowid;
}

function update(id, { visited_on, content }) {
  connection
    .get()
    .prepare('UPDATE visits SET visited_on = ?, content = ? WHERE id = ?')
    .run(requireDate(visited_on), String(content || '').trim(), id);
  return id;
}

function remove(id) {
  connection.get().prepare('DELETE FROM visits WHERE id = ?').run(id);
}

module.exports = { listByMember, recent, find, insert, update, remove };
