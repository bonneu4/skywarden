'use strict';

// 업무 로직: 성도. 세대 묶기와 이력 남기기를 여기서 판단한다.
// 화면은 무엇을 보여줄지만 알고, 데이터 접근은 어떻게 저장할지만 안다.

const connection = require('../data/connection');
const members = require('../data/members');
const households = require('../data/households');
const visits = require('../data/visits');
const finance = require('../data/finance');
const activity = require('../data/activity');

const STATUSES = ['재적', '이명', '별세'];

function list(filter) {
  return members.list(filter);
}

/** 목록 필터에 채울 후보값 */
function options() {
  return {
    districts: members.distinctValues('district'),
    positions: members.distinctValues('position'),
    statuses: STATUSES,
    households: households.all().map((row) => row.name),
  };
}

function detail({ id }) {
  const member = members.find(id);
  if (!member) throw new Error('성도를 찾을 수 없습니다.');
  return {
    member,
    family: households.membersOf(member.household_id, member.id),
    visits: visits.listByMember(member.id),
    financeCount: finance.countByDonor(member.id),
  };
}

/** 화면은 세대를 '이름'으로 다룬다. 없는 이름이면 여기서 만든다. */
function resolveHousehold(input) {
  const payload = Object.assign({}, input);
  payload.household_id = households.ensure(payload.household_name);
  if (!payload.household_id) payload.household_role = '';
  delete payload.household_name;
  return payload;
}

function create(input) {
  const db = connection.get();
  const id = db.transaction(() => {
    const payload = resolveHousehold(input);
    const newId = members.insert(payload);
    activity.write('registry', 'create', `성도 등록 · ${payload.name}`);
    households.pruneEmpty();
    return newId;
  })();
  return detail({ id });
}

function update(input) {
  const db = connection.get();
  const id = Number(input.id);
  db.transaction(() => {
    const before = members.find(id);
    if (!before) throw new Error('성도를 찾을 수 없습니다.');
    const payload = resolveHousehold(input);
    members.update(id, payload);
    const renamed = before.name !== payload.name ? ` (이전 이름 ${before.name})` : '';
    activity.write('registry', 'update', `성도 수정 · ${payload.name}${renamed}`);
    households.pruneEmpty();
  })();
  return detail({ id });
}

function remove({ id }) {
  const db = connection.get();
  db.transaction(() => {
    const before = members.find(id);
    if (!before) throw new Error('성도를 찾을 수 없습니다.');
    members.remove(id);
    activity.write('registry', 'delete', `성도 삭제 · ${before.name}`);
    households.pruneEmpty();
  })();
  return { id };
}

module.exports = {
  routes: { list, options, detail, create, update, remove },
  STATUSES,
};
