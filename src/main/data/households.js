'use strict';

// 세대(같은 가정 묶음). 별도 화면 없이 성도 상세에서 이름으로 다룬다.

const connection = require('./connection');

function all() {
  return connection.get().prepare('SELECT id, name FROM households ORDER BY name').all();
}

function findByName(name) {
  return connection.get().prepare('SELECT id, name FROM households WHERE name = ?').get(name);
}

/** 이름으로 찾고 없으면 만든다. 빈 이름은 '세대 없음'을 뜻한다. */
function ensure(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return null;
  const found = findByName(trimmed);
  if (found) return found.id;
  const result = connection.get().prepare('INSERT INTO households (name) VALUES (?)').run(trimmed);
  return result.lastInsertRowid;
}

/** 아무도 속하지 않은 세대는 남겨둘 이유가 없다. */
function pruneEmpty() {
  connection
    .get()
    .prepare('DELETE FROM households WHERE id NOT IN (SELECT household_id FROM members WHERE household_id IS NOT NULL)')
    .run();
}

function membersOf(householdId, exceptMemberId = null) {
  if (!householdId) return [];
  return connection
    .get()
    .prepare(
      `SELECT id, name, household_role, status, birth_date
         FROM members
        WHERE household_id = ? AND (? IS NULL OR id <> ?)
        ORDER BY name`
    )
    .all(householdId, exceptMemberId, exceptMemberId);
}

module.exports = { all, findByName, ensure, pruneEmpty, membersOf };
