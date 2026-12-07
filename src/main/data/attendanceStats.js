'use strict';

// 출석 통계용 읽기 전용 집계.

const connection = require('./connection');

const db = () => connection.get();

/** 기간 안의 예배별 요약 */
function byService(from, to) {
  return db()
    .prepare(
      `SELECT v.id, v.name, v.active,
              COUNT(*) AS sessions, SUM(s.headcount) AS total,
              AVG(s.headcount) AS average, MAX(s.headcount) AS highest, MIN(s.headcount) AS lowest
         FROM attendance_sessions s
         JOIN attendance_services v ON v.id = s.service_id
        WHERE s.held_on >= ? AND s.held_on <= ?
        GROUP BY v.id
        ORDER BY v.sort_order, v.id`
    )
    .all(from, to);
}

/** 한 예배의 기간 안 회차. 재적 성도 체크 수를 함께 센다. */
function sessionsOf(serviceId, from, to) {
  return db()
    .prepare(
      `SELECT s.id, s.held_on, s.headcount,
              (SELECT COUNT(*) FROM attendance_marks m WHERE m.session_id = s.id) AS checked,
              (SELECT COUNT(*) FROM attendance_marks m JOIN members p ON p.id = m.member_id
                WHERE m.session_id = s.id AND p.status = '재적') AS checked_active
         FROM attendance_sessions s
        WHERE s.service_id = ? AND s.held_on >= ? AND s.held_on <= ?
        ORDER BY s.held_on`
    )
    .all(serviceId, from, to);
}

/** 재적 성도의 구역별 인원 */
function activeByDistrict() {
  return db()
    .prepare(`SELECT district, COUNT(*) AS members FROM members WHERE status = '재적' GROUP BY district`)
    .all();
}

/** 주어진 회차들에서 재적 성도의 구역별 체크 수 */
function marksByDistrict(sessionIds) {
  if (!sessionIds.length) return [];
  const placeholders = sessionIds.map(() => '?').join(', ');
  return db()
    .prepare(
      `SELECT p.district, COUNT(*) AS marks
         FROM attendance_marks m
         JOIN members p ON p.id = m.member_id
        WHERE p.status = '재적' AND m.session_id IN (${placeholders})
        GROUP BY p.district`
    )
    .all(...sessionIds);
}

/** 한 예배에서 체크한 회차 중 기준일까지의 최근 n 회 */
function recentCheckedSessions(serviceId, until, limit) {
  return db()
    .prepare(
      `SELECT s.id, s.held_on
         FROM attendance_sessions s
        WHERE s.service_id = ? AND s.held_on <= ?
          AND EXISTS (SELECT 1 FROM attendance_marks m WHERE m.session_id = s.id)
        ORDER BY s.held_on DESC
        LIMIT ?`
    )
    .all(serviceId, until, limit);
}

/** 주어진 회차에 한 번도 체크되지 않은 재적 성도. 마지막 출석일을 함께 준다. */
function absentees(serviceId, sessionIds) {
  const placeholders = sessionIds.map(() => '?').join(', ');
  return db()
    .prepare(
      `SELECT p.id, p.name, p.district, p.phone, p.registered_on,
              (SELECT MAX(s.held_on)
                 FROM attendance_marks m JOIN attendance_sessions s ON s.id = m.session_id
                WHERE m.member_id = p.id AND s.service_id = ?) AS last_attended
         FROM members p
        WHERE p.status = '재적'
          AND NOT EXISTS (SELECT 1 FROM attendance_marks m
                           WHERE m.member_id = p.id AND m.session_id IN (${placeholders}))
        ORDER BY p.district = '', p.district, p.name, p.id`
    )
    .all(serviceId, ...sessionIds);
}

/** 기준일까지 가장 최근 회차 하나 */
function latestSession(until) {
  return db()
    .prepare(
      `SELECT s.service_id, s.held_on, s.headcount, v.name AS service_name
         FROM attendance_sessions s
         JOIN attendance_services v ON v.id = s.service_id
        WHERE s.held_on <= ?
        ORDER BY s.held_on DESC, s.id DESC
        LIMIT 1`
    )
    .get(until);
}

/** 한 예배의 기준일까지 최근 n 회. 최근 것부터 */
function recentSessions(serviceId, until, limit) {
  return db()
    .prepare(
      `SELECT held_on, headcount
         FROM attendance_sessions
        WHERE service_id = ? AND held_on <= ?
        ORDER BY held_on DESC
        LIMIT ?`
    )
    .all(serviceId, until, limit);
}

function activeCount() {
  return db().prepare("SELECT COUNT(*) AS c FROM members WHERE status = '재적'").get().c;
}

module.exports = {
  byService,
  sessionsOf,
  activeByDistrict,
  marksByDistrict,
  recentCheckedSessions,
  absentees,
  latestSession,
  recentSessions,
  activeCount,
};
