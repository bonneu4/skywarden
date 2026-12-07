'use strict';

// 업무 로직: 헌금 종류 / 지출 항목.
// 이름은 바꿔도 되고 순서도 바꿀 수 있지만, 과거 기록이 딸린 항목은 지우지 못한다.

const connection = require('../data/connection');
const categories = require('../data/categories');
const activity = require('../data/activity');

const KIND_LABEL = { income: '헌금 종류', expense: '지출 항목' };

function list(filter) {
  return categories.list(filter);
}

/** 화면이 '왜 지금 못 지우는지' 함께 보여줄 수 있도록 이유까지 담아 준다. */
function board() {
  const all = categories.list({});
  const decorate = (row) => ({
    ...row,
    active: row.active === 1,
    removable: row.used_count === 0,
    removeBlockedReason:
      row.used_count === 0 ? '' : `이 항목을 쓴 기록이 ${row.used_count}건 있어 삭제할 수 없습니다. 사용 중지로 정리하세요.`,
  });
  return {
    income: all.filter((row) => row.kind === 'income').map(decorate),
    expense: all.filter((row) => row.kind === 'expense').map(decorate),
  };
}

function create(input) {
  connection.get().transaction(() => {
    categories.insert(input);
    activity.write('finance', 'create', `${KIND_LABEL[input.kind]} 추가 · ${String(input.name).trim()}`);
  })();
  return board();
}

function rename(input) {
  connection.get().transaction(() => {
    const before = categories.find(input.id);
    if (!before) throw new Error('항목을 찾을 수 없습니다.');
    categories.rename(input.id, input.name);
    activity.write(
      'finance',
      'update',
      `${KIND_LABEL[before.kind]} 이름 변경 · ${before.name} → ${String(input.name).trim()}`
    );
  })();
  return board();
}

function setActive(input) {
  connection.get().transaction(() => {
    const before = categories.find(input.id);
    if (!before) throw new Error('항목을 찾을 수 없습니다.');
    categories.setActive(input.id, input.active);
    activity.write(
      'finance',
      'update',
      `${KIND_LABEL[before.kind]} ${input.active ? '사용' : '사용 중지'} · ${before.name}`
    );
  })();
  return board();
}

/** 순서 바꾸기는 이력에 남기지 않는다. 되짚을 일이 아니다. */
function move(input) {
  categories.move(input.id, input.direction);
  return board();
}

function remove({ id }) {
  connection.get().transaction(() => {
    const before = categories.find(id);
    if (!before) throw new Error('항목을 찾을 수 없습니다.');
    categories.remove(id);
    activity.write('finance', 'delete', `${KIND_LABEL[before.kind]} 삭제 · ${before.name}`);
  })();
  return board();
}

module.exports = { routes: { list, board, create, rename, setActive, move, remove } };
