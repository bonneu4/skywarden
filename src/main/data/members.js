'use strict';

const connection = require('./connection');
const { nowStamp } = require('../util');

const FIELDS = [
  'name',
  'birth_date',
  'gender',
  'phone',
  'address',
  'position',
  'district',
  'registered_on',
  'baptized_on',
  'faith_grade',
  'household_id',
  'household_role',
  'status',
  'memo',
];

function normalize(input) {
  const row = {};
  FIELDS.forEach((field) => {
    const value = input[field];
    if (field === 'household_id') {
      row[field] = value === null || value === undefined || value === '' ? null : Number(value);
    } else {
      row[field] = value === null || value === undefined ? '' : String(value).trim();
    }
  });
  if (!row.name) throw new Error('이름은 비워둘 수 없습니다.');
  if (!row.status) row.status = '재적';
  return row;
}

function list(filter = {}) {
  const query = String(filter.query || '').trim();
  const like = `%${query}%`;
  return connection
    .get()
    .prepare(
      `SELECT m.id, m.name, m.gender, m.phone, m.position, m.district, m.status, m.birth_date,
              h.name AS household_name
         FROM members m
         LEFT JOIN households h ON h.id = m.household_id
        WHERE (@query = '' OR m.name LIKE @like OR m.phone LIKE @like OR m.district LIKE @like)
          AND (@district = '' OR m.district = @district)
          AND (@position = '' OR m.position = @position)
          AND (@status = '' OR m.status = @status)
        ORDER BY m.name, m.id`
    )
    .all({
      query,
      like,
      district: String(filter.district || ''),
      position: String(filter.position || ''),
      status: String(filter.status || ''),
    });
}

function find(id) {
  return connection
    .get()
    .prepare(
      `SELECT m.*, h.name AS household_name
         FROM members m
         LEFT JOIN households h ON h.id = m.household_id
        WHERE m.id = ?`
    )
    .get(id);
}

function insert(input) {
  const row = normalize(input);
  const stamp = nowStamp();
  const result = connection
    .get()
    .prepare(
      `INSERT INTO members (${FIELDS.join(', ')}, created_at, updated_at)
       VALUES (${FIELDS.map((f) => `@${f}`).join(', ')}, @created_at, @updated_at)`
    )
    .run(Object.assign(row, { created_at: stamp, updated_at: stamp }));
  return result.lastInsertRowid;
}

function update(id, input) {
  const row = normalize(input);
  connection
    .get()
    .prepare(
      `UPDATE members SET ${FIELDS.map((f) => `${f} = @${f}`).join(', ')}, updated_at = @updated_at
        WHERE id = @id`
    )
    .run(Object.assign(row, { id, updated_at: nowStamp() }));
  return id;
}

/** 심방·재정 기록 수. 이 둘은 FK 가 막지 않으므로 지우기 전에 센다. 나머지는 FK 가 막는다. */
function historyCount(id) {
  return connection
    .get()
    .prepare(
      `SELECT (SELECT COUNT(*) FROM visits WHERE member_id = @id)
            + (SELECT COUNT(*) FROM finance_records WHERE donor_member_id = @id) AS c`
    )
    .get({ id }).c;
}

function remove(id) {
  if (historyCount(id) > 0) {
    throw new Error('심방이나 재정 기록이 있는 성도는 지울 수 없습니다. 상태를 이명이나 별세로 바꾸세요.');
  }
  try {
    connection.get().prepare('DELETE FROM members WHERE id = ?').run(id);
  } catch (error) {
    // 출석 체크나 헌금자 잇기가 이 성도를 가리키고 있으면 FK 가 막는다.
    // ON DELETE RESTRICT 는 오류 코드가 FOREIGNKEY 가 아니라 TRIGGER 로 온다. 문구로 가린다.
    if (String(error.code || '').startsWith('SQLITE_CONSTRAINT') && /FOREIGN KEY/.test(error.message)) {
      throw new Error('다른 기록이 딸린 성도는 지울 수 없습니다. 상태를 이명이나 별세로 바꾸세요.');
    }
    throw error;
  }
}

/** 필터 후보. 실제로 쓰인 값만 보여준다. */
function distinctValues(column) {
  if (!['district', 'position'].includes(column)) throw new Error('알 수 없는 항목입니다.');
  return connection
    .get()
    .prepare(`SELECT DISTINCT ${column} AS value FROM members WHERE ${column} <> '' ORDER BY value`)
    .all()
    .map((row) => row.value);
}

/** 헌금자 입력 도우미 */
function nameSuggestions() {
  return connection
    .get()
    .prepare("SELECT id, name FROM members WHERE status = '재적' ORDER BY name")
    .all();
}

function findByExactName(name) {
  return connection
    .get()
    .prepare('SELECT id, name FROM members WHERE name = ? ORDER BY id LIMIT 2')
    .all(name);
}

function count() {
  return connection.get().prepare('SELECT COUNT(*) AS c FROM members').get().c;
}

/** 생일을 적은 재적 성도 */
function withBirthDate() {
  return connection
    .get()
    .prepare(`SELECT id, name, birth_date, district, phone FROM members WHERE status = '재적' AND birth_date <> ''`)
    .all();
}

/** 대시보드용 현황. 재적 성도 수, 그 세대 수, since 이후에 등록한 재적 성도 수 */
function overview(since) {
  return connection
    .get()
    .prepare(
      `SELECT COUNT(*) AS active,
              COUNT(DISTINCT household_id) AS households,
              COALESCE(SUM(CASE WHEN registered_on >= @since THEN 1 ELSE 0 END), 0) AS joined
         FROM members
        WHERE status = '재적'`
    )
    .get({ since });
}

module.exports = {
  list,
  find,
  insert,
  update,
  remove,
  distinctValues,
  nameSuggestions,
  findByExactName,
  count,
  withBirthDate,
  overview,
};
