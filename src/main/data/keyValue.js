'use strict';

// 열쇠·값 테이블 하나를 다루는 묶음. meta 와 각 설정 테이블이 함께 쓴다.
// 테이블은 (key TEXT PRIMARY KEY, value TEXT) 꼴이어야 한다.

const connection = require('./connection');

function create(table) {
  const db = () => connection.get();

  function get(key, fallback = null) {
    const row = db().prepare(`SELECT value FROM ${table} WHERE key = ?`).get(key);
    return row ? row.value : fallback;
  }

  function set(key, value) {
    db()
      .prepare(`INSERT INTO ${table} (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
      .run(key, value === null || value === undefined ? null : String(value));
  }

  function getNumber(key) {
    const value = get(key);
    if (value === null || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  /** 모든 열쇠와 값 { key: value } */
  function all() {
    const out = {};
    db()
      .prepare(`SELECT key, value FROM ${table}`)
      .all()
      .forEach((row) => {
        out[row.key] = row.value;
      });
    return out;
  }

  return { get, set, getNumber, all };
}

module.exports = { create };
