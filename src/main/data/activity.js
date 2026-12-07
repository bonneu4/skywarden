'use strict';

const connection = require('./connection');
const { nowStamp } = require('../util');

const ACTIONS = ['create', 'update', 'delete'];
const DOMAINS = ['registry', 'finance', 'attendance', 'receipts', 'dashboard'];

/**
 * 이력은 '언제 무엇이 바뀌었는지'만 남긴다. 누가 했는지는 남기지 않는다.
 */
function write(domain, action, description) {
  if (!DOMAINS.includes(domain)) throw new Error('알 수 없는 분류입니다.');
  if (!ACTIONS.includes(action)) throw new Error('알 수 없는 행위입니다.');
  connection
    .get()
    .prepare('INSERT INTO activity_log (logged_at, action, domain, description) VALUES (?, ?, ?, ?)')
    .run(nowStamp(), action, domain, String(description || ''));
}

function filterParams(filter) {
  const query = String(filter.query || '').trim();
  return {
    domain: String(filter.domain || ''),
    action: String(filter.action || ''),
    query,
    like: `%${query}%`,
  };
}

const WHERE = `
        WHERE (@domain = '' OR domain = @domain)
          AND (@action = '' OR action = @action)
          AND (@query = '' OR description LIKE @like)`;

function list(filter = {}) {
  const limit = Math.min(Math.max(Number(filter.limit) || 200, 1), 1000);
  return connection
    .get()
    .prepare(
      `SELECT id, logged_at, action, domain, description
         FROM activity_log ${WHERE}
        ORDER BY logged_at DESC, id DESC
        LIMIT @limit OFFSET @offset`
    )
    .all(Object.assign(filterParams(filter), { limit, offset: Math.max(Number(filter.offset) || 0, 0) }));
}

function count(filter = {}) {
  return connection.get().prepare(`SELECT COUNT(*) AS c FROM activity_log ${WHERE}`).get(filterParams(filter)).c;
}

module.exports = { write, list, count };
