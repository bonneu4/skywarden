'use strict';

// 업무 로직: 활동 이력. 쓰는 쪽은 각 서비스이고, 여기서는 읽기만 한다.

const activity = require('../data/activity');

function list(filter = {}) {
  const limit = Number(filter.limit) || 200;
  const offset = Number(filter.offset) || 0;
  const rows = activity.list({ ...filter, limit, offset });
  const total = activity.count(filter);
  return { rows, total, offset, limit, hasMore: offset + rows.length < total };
}

module.exports = { routes: { list } };
