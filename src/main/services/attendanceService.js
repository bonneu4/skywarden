'use strict';

// 업무 로직: 출석.
// 개인 체크가 있는 회차는 총원 = 체크 수 + 방문자 수.
// 체크가 없는 회차는 총원을 직접 적는다(인원수만 남기는 방식).

const connection = require('../data/connection');
const activity = require('../data/activity');
const { range } = require('./financeService');
const { today, thisYear, isDate, requireDate, MONTHS, share, yearChoices } = require('../util');
const services = require('../data/attendanceServices');
const sessions = require('../data/attendanceSessions');
const stats = require('../data/attendanceStats');
const store = require('../data/keyValue').create('attendance_settings');

const DOMAIN = 'attendance';
const EMPTY = '미입력';
const ABSENCE_DEFAULT = 3;
const ABSENCE_MIN = 2;
const ABSENCE_MAX = 12;

function count(value, message) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) throw new Error(message);
  return number;
}

function round1(value) {
  return Math.round((Number(value) || 0) * 10) / 10;
}

function describe(row) {
  return `출석 · ${row.held_on} ${row.service_name} 총원 ${row.headcount}명`;
}

function years() {
  return yearChoices(sessions.years(), thisYear());
}

function serviceOptions() {
  return services.list().map((row) => ({ id: row.id, name: row.name, active: row.active === 1, used_count: row.used_count }));
}

// ── 회차 ─────────────────────────────────────────────

/** 화면이 보낸 값을 다듬는다. before 는 고치는 중인 회차(새 회차면 없음). */
function normalize(input, before) {
  const held_on = requireDate(input.held_on);
  const serviceId = Number(input.service_id);
  const service = services.find(serviceId);
  if (!service) throw new Error('예배를 고르세요.');
  if (service.active !== 1 && !(before && before.service_id === serviceId)) {
    throw new Error('사용 중지된 예배에는 새 기록을 남길 수 없습니다.');
  }
  const visitor_count = count(input.visitor_count, '방문자 수는 0 이상의 정수여야 합니다.');
  const ids = [...new Set((input.member_ids || []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];
  if (sessions.existingMembers(ids).length !== ids.length) {
    throw new Error('목록에 없는 성도가 섞여 있습니다. 화면을 다시 연 뒤 저장하세요.');
  }

  let headcount;
  if (ids.length) {
    headcount = ids.length + visitor_count;
  } else {
    headcount = count(input.headcount, '총원은 0 이상의 정수여야 합니다.');
    if (headcount < visitor_count) throw new Error('총원은 방문자 수보다 적을 수 없습니다.');
  }

  return {
    row: { service_id: serviceId, held_on, headcount, visitor_count, note: String(input.note || '').trim() },
    ids,
  };
}

/** 같은 예배·같은 날짜는 한 회차뿐이다. */
function guardUnique(action) {
  try {
    return action();
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') throw new Error('같은 날짜에 같은 예배 기록이 이미 있습니다.');
    throw error;
  }
}

function withMarks(row) {
  return Object.assign({}, row, { member_ids: sessions.memberIds(row.id), roster: sessions.roster(row.id) });
}

function view(input = {}) {
  const period = range(input.period);
  const rows = sessions.list({
    from: period.from,
    to: period.to,
    serviceId: input.serviceId,
    query: input.query,
  });
  const total = rows.reduce((sum, row) => sum + row.headcount, 0);
  return {
    period,
    rows,
    summary: { sessions: rows.length, average: round1(share(total, rows.length)) },
    years: years(),
    services: serviceOptions(),
  };
}

function detail({ id }) {
  const row = sessions.find(id);
  if (!row) throw new Error('기록을 찾을 수 없습니다.');
  return withMarks(row);
}

function blank() {
  const first = services.list({ onlyActive: true })[0];
  return {
    id: null,
    service_id: first ? first.id : null,
    service_name: first ? first.name : '',
    held_on: today(),
    headcount: 0,
    visitor_count: 0,
    note: '',
    checked_count: 0,
    member_ids: [],
    roster: sessions.roster(0),
  };
}

function create(input) {
  const id = connection.get().transaction(() => {
    const { row, ids } = normalize(input);
    const newId = guardUnique(() => sessions.insert(row));
    sessions.replaceMarks(newId, ids);
    activity.write(DOMAIN, 'create', `${describe(sessions.find(newId))} 등록`);
    return newId;
  })();
  return detail({ id });
}

function update(input) {
  const id = Number(input.id);
  connection.get().transaction(() => {
    const before = sessions.find(id);
    if (!before) throw new Error('기록을 찾을 수 없습니다.');
    const { row, ids } = normalize(input, before);
    guardUnique(() => sessions.update(id, row));
    sessions.replaceMarks(id, ids);
    activity.write(DOMAIN, 'update', `${describe(sessions.find(id))} 수정`);
  })();
  return detail({ id });
}

function remove({ id }) {
  connection.get().transaction(() => {
    const before = sessions.find(id);
    if (!before) throw new Error('기록을 찾을 수 없습니다.');
    sessions.remove(id);
    activity.write(DOMAIN, 'delete', `${describe(before)} 삭제`);
  })();
  return { id };
}

// ── 연속 결석 기준 ────────────────────────────────────

/** 저장된 기준. 기준 예배가 없으면 사용 중인 첫 예배, 그것도 없으면 null. */
function absenceSetting() {
  const saved = store.getNumber('absence_service');
  const service = (saved && services.find(saved)) || services.list({ onlyActive: true })[0] || null;
  const savedCount = store.getNumber('absence_count');
  const count =
    savedCount === null ? ABSENCE_DEFAULT : Math.min(Math.max(Math.trunc(savedCount), ABSENCE_MIN), ABSENCE_MAX);
  return { service, count };
}

function settings() {
  const { service, count } = absenceSetting();
  return {
    serviceId: service ? service.id : null,
    count,
    min: ABSENCE_MIN,
    max: ABSENCE_MAX,
    services: serviceOptions(),
  };
}

function saveSettings({ serviceId, count: value }) {
  const service = services.find(Number(serviceId));
  if (!service) throw new Error('기준 예배를 고르세요.');
  const number = Number(value);
  if (!Number.isInteger(number) || number < ABSENCE_MIN || number > ABSENCE_MAX) {
    throw new Error(`연속 결석 기준은 ${ABSENCE_MIN}~${ABSENCE_MAX}회 사이로 고르세요.`);
  }
  connection.get().transaction(() => {
    store.set('absence_service', service.id);
    store.set('absence_count', number);
    activity.write(DOMAIN, 'update', `연속 결석 기준 변경 · ${service.name} ${number}회`);
  })();
  return settings();
}

/** 기준 예배에서 개인 체크를 한 최근 n 회 동안 한 번도 체크되지 않은 재적 성도 */
function absence(setting = absenceSetting()) {
  const { service } = setting;
  if (!service) return { ready: false, reason: '기준 예배가 없습니다. 설정에서 예배를 추가하세요.', count: setting.count };

  const recent = stats.recentCheckedSessions(service.id, today(), setting.count);
  if (recent.length < setting.count) {
    return {
      ready: false,
      serviceName: service.name,
      count: setting.count,
      reason: `개인 체크를 한 ${service.name} 기록이 ${recent.length}회뿐입니다. ${setting.count}회가 쌓이면 보입니다.`,
    };
  }
  const from = recent[recent.length - 1].held_on;
  // 그 사이에 새로 등록한 성도는 결석으로 세지 않는다.
  const rows = stats
    .absentees(service.id, recent.map((row) => row.id))
    .filter((row) => !isDate(row.registered_on) || row.registered_on <= from);
  return { ready: true, serviceName: service.name, count: setting.count, from, to: recent[0].held_on, rows };
}

// ── 통계 ─────────────────────────────────────────────

function statistics(input = {}) {
  const period = range(input.period);
  const list = serviceOptions();
  const setting = absenceSetting();
  const requested = Number(input.serviceId || 0);
  const chosen =
    list.find((row) => row.id === requested) ||
    (setting.service && list.find((row) => row.id === setting.service.id)) ||
    list.find((row) => row.active) ||
    list[0] ||
    null;

  const byService = stats.byService(period.from, period.to).map((row) => ({
    id: row.id,
    name: row.name,
    active: row.active === 1,
    sessions: row.sessions,
    total: row.total,
    average: round1(row.average),
    highest: row.highest,
    lowest: row.lowest,
  }));

  const result = {
    period,
    years: years(),
    services: list,
    serviceId: chosen ? chosen.id : null,
    byService,
    activeTotal: stats.activeCount(),
    absence: absence(setting),
  };
  if (!chosen) return Object.assign(result, { trend: { mode: 'month', rows: [] }, rate: null, districts: [] });

  const rows = stats.sessionsOf(chosen.id, period.from, period.to);

  const trend =
    period.mode === 'year'
      ? {
          mode: 'month',
          rows: MONTHS.map((month) => {
            const inMonth = rows.filter((row) => Number(row.held_on.slice(5, 7)) === month);
            const total = inMonth.reduce((sum, row) => sum + row.headcount, 0);
            return {
              month,
              sessions: inMonth.length,
              average: round1(share(total, inMonth.length)),
              highest: inMonth.length ? Math.max(...inMonth.map((row) => row.headcount)) : 0,
            };
          }),
        }
      : { mode: 'session', rows: rows.map((row) => ({ held_on: row.held_on, headcount: row.headcount })) };

  // 출석률은 개인 체크를 한 회차만, 지금 재적 성도 기준으로 센다.
  const checked = rows.filter((row) => row.checked > 0);
  const rate = {
    checkedSessions: checked.length,
    sessions: rows.length,
    average: checked.length
      ? share(checked.reduce((sum, row) => sum + share(row.checked_active, result.activeTotal), 0), checked.length)
      : 0,
  };

  const marks = new Map(stats.marksByDistrict(checked.map((row) => row.id)).map((row) => [row.district, row.marks]));
  const districts = stats
    .activeByDistrict()
    .map((row) => ({
      label: row.district || EMPTY,
      members: row.members,
      share: share(marks.get(row.district) || 0, row.members * checked.length),
    }))
    .sort((a, b) => (a.label === EMPTY) - (b.label === EMPTY) || a.label.localeCompare(b.label, 'ko'));

  return Object.assign(result, { trend, rate, districts });
}

// ── 예배 종류 관리 ────────────────────────────────────

function serviceBoard() {
  return services.list().map((row) => ({
    id: row.id,
    name: row.name,
    active: row.active === 1,
    used_count: row.used_count,
    removable: row.used_count === 0,
    removeBlockedReason:
      row.used_count === 0 ? '' : `이 예배로 남긴 기록이 ${row.used_count}건 있어 삭제할 수 없습니다. 사용 중지로 정리하세요.`,
  }));
}

function createService({ name }) {
  connection.get().transaction(() => {
    services.insert(name);
    activity.write(DOMAIN, 'create', `예배 추가 · ${String(name).trim()}`);
  })();
  return serviceBoard();
}

function renameService({ id, name }) {
  connection.get().transaction(() => {
    const before = services.find(id);
    if (!before) throw new Error('예배를 찾을 수 없습니다.');
    services.rename(id, name);
    activity.write(DOMAIN, 'update', `예배 이름 변경 · ${before.name} → ${String(name).trim()}`);
  })();
  return serviceBoard();
}

function setServiceActive({ id, active }) {
  connection.get().transaction(() => {
    const before = services.find(id);
    if (!before) throw new Error('예배를 찾을 수 없습니다.');
    services.setActive(id, active);
    activity.write(DOMAIN, 'update', `예배 ${active ? '사용' : '사용 중지'} · ${before.name}`);
  })();
  return serviceBoard();
}

/** 순서 바꾸기는 이력에 남기지 않는다. */
function moveService({ id, direction }) {
  services.move(id, direction);
  return serviceBoard();
}

function removeService({ id }) {
  connection.get().transaction(() => {
    const before = services.find(id);
    if (!before) throw new Error('예배를 찾을 수 없습니다.');
    services.remove(id);
    activity.write(DOMAIN, 'delete', `예배 삭제 · ${before.name}`);
  })();
  return serviceBoard();
}

module.exports = {
  absence,
  routes: {
    view,
    detail,
    blank,
    create,
    update,
    remove,
    statistics,
    settings,
    saveSettings,
    serviceBoard,
    createService,
    renameService,
    setServiceActive,
    moveService,
    removeService,
  },
};
