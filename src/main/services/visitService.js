'use strict';

// 업무 로직: 심방·돌봄 기록. 성도에 딸린 기록이므로 이력은 교적으로 남긴다.

const connection = require('../data/connection');
const visits = require('../data/visits');
const members = require('../data/members');
const activity = require('../data/activity');

function memberName(memberId) {
  const member = members.find(memberId);
  if (!member) throw new Error('성도를 찾을 수 없습니다.');
  return member.name;
}

function listByMember({ memberId }) {
  return visits.listByMember(memberId);
}

function create(input) {
  const db = connection.get();
  db.transaction(() => {
    const name = memberName(input.member_id);
    visits.insert(input);
    activity.write('registry', 'create', `심방 기록 등록 · ${name} (${input.visited_on})`);
  })();
  return visits.listByMember(input.member_id);
}

function update(input) {
  const db = connection.get();
  const memberId = db.transaction(() => {
    const before = visits.find(input.id);
    if (!before) throw new Error('기록을 찾을 수 없습니다.');
    const name = memberName(before.member_id);
    visits.update(input.id, input);
    activity.write('registry', 'update', `심방 기록 수정 · ${name} (${input.visited_on})`);
    return before.member_id;
  })();
  return visits.listByMember(memberId);
}

function remove({ id }) {
  const db = connection.get();
  const memberId = db.transaction(() => {
    const before = visits.find(id);
    if (!before) throw new Error('기록을 찾을 수 없습니다.');
    const name = memberName(before.member_id);
    visits.remove(id);
    activity.write('registry', 'delete', `심방 기록 삭제 · ${name} (${before.visited_on})`);
    return before.member_id;
  })();
  return visits.listByMember(memberId);
}

module.exports = { routes: { listByMember, create, update, remove } };
