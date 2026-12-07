'use strict';

// 스키마와 갱신. user_version 을 눈금 삼아 필요한 만큼만 올린다.
// "데이터 구조가 바뀌어도 이전에 만든 파일을 열면 자동으로 갱신되도록 한다."
//
// 구조를 바꿀 때는 기존 단계를 고치지 말고 MIGRATIONS 끝에 하나를 더한다.
// 이미 배포된 파일은 지난 단계를 이미 밟았기 때문이다.

const DEFAULT_CATEGORIES = [
  ['income', '십일조'],
  ['income', '감사헌금'],
  ['income', '주정헌금'],
  ['income', '건축헌금'],
  ['income', '선교헌금'],
  ['income', '절기헌금'],
];

const MIGRATIONS = [
  function v1(db) {
    db.exec(`
      CREATE TABLE meta (
        key   TEXT PRIMARY KEY,
        value TEXT
      );

      CREATE TABLE households (
        id   INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE
      );

      CREATE TABLE members (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        name           TEXT NOT NULL,
        birth_date     TEXT NOT NULL DEFAULT '',
        gender         TEXT NOT NULL DEFAULT '',
        phone          TEXT NOT NULL DEFAULT '',
        address        TEXT NOT NULL DEFAULT '',
        position       TEXT NOT NULL DEFAULT '',
        district       TEXT NOT NULL DEFAULT '',
        registered_on  TEXT NOT NULL DEFAULT '',
        baptized_on    TEXT NOT NULL DEFAULT '',
        faith_grade    TEXT NOT NULL DEFAULT '',
        household_id   INTEGER REFERENCES households(id) ON DELETE SET NULL,
        household_role TEXT NOT NULL DEFAULT '',
        status         TEXT NOT NULL DEFAULT '재적',
        memo           TEXT NOT NULL DEFAULT '',
        created_at     TEXT NOT NULL,
        updated_at     TEXT NOT NULL
      );
      CREATE INDEX idx_members_name ON members(name);
      CREATE INDEX idx_members_household ON members(household_id);

      CREATE TABLE visits (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id  INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        visited_on TEXT NOT NULL,
        content    TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_visits_member ON visits(member_id, visited_on DESC);

      -- 기록은 이름이 아니라 항목 자체를 가리킨다.
      -- 그래야 이름을 바꿔도 과거 기록이 따라온다.
      CREATE TABLE categories (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        kind       TEXT NOT NULL,
        name       TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        active     INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX idx_categories_kind ON categories(kind, sort_order);

      CREATE TABLE finance_records (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        record_date     TEXT NOT NULL,
        kind            TEXT NOT NULL,
        category_id     INTEGER NOT NULL REFERENCES categories(id),
        donor_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        donor_name      TEXT NOT NULL DEFAULT '',
        amount          INTEGER NOT NULL DEFAULT 0,
        note            TEXT NOT NULL DEFAULT '',
        created_at      TEXT NOT NULL,
        updated_at      TEXT NOT NULL
      );
      CREATE INDEX idx_finance_date ON finance_records(record_date DESC, id DESC);
      CREATE INDEX idx_finance_category ON finance_records(category_id);

      -- 성도·재정과 따로 남긴다. 항목이 지워진 뒤에도 이력은 남아야 한다.
      CREATE TABLE activity_log (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        logged_at   TEXT NOT NULL,
        action      TEXT NOT NULL,
        domain      TEXT NOT NULL,
        description TEXT NOT NULL
      );
      CREATE INDEX idx_activity_at ON activity_log(logged_at DESC, id DESC);
    `);

    const insert = db.prepare(
      'INSERT INTO categories (kind, name, sort_order, active) VALUES (?, ?, ?, 1)'
    );
    DEFAULT_CATEGORIES.forEach(([kind, name], index) => insert.run(kind, name, index));
  },

  // 출석 · 기부금영수증 · 대시보드 설정을 본체 테이블로 둔다.
  // 예전에 따로 쓰던 파일은 같은 테이블이 이미 있으므로 없는 것만 만들고 기록은 그대로 둔다.
  function v2(db) {
    const existed = (table) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
    const hadServices = existed('attendance_services');
    const hadCare = existed('care_settings');

    db.exec(`
      -- 예배 종류. 기록은 이름이 아니라 항목을 가리킨다.
      CREATE TABLE IF NOT EXISTS attendance_services (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        name       TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        active     INTEGER NOT NULL DEFAULT 1
      );

      -- 예배 한 회차. 총원은 확정값으로 남긴다. 나중에 교적이 바뀌어도 흔들리지 않는다.
      CREATE TABLE IF NOT EXISTS attendance_sessions (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        service_id    INTEGER NOT NULL REFERENCES attendance_services(id),
        held_on       TEXT NOT NULL,
        headcount     INTEGER NOT NULL DEFAULT 0,
        visitor_count INTEGER NOT NULL DEFAULT 0,
        note          TEXT NOT NULL DEFAULT '',
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL,
        UNIQUE (service_id, held_on)
      );
      CREATE INDEX IF NOT EXISTS idx_attendance_sessions_date ON attendance_sessions(held_on DESC, id DESC);

      -- 개인별 체크. 회차를 지우면 따라 지워지고, 체크가 딸린 성도는 지울 수 없다.
      CREATE TABLE IF NOT EXISTS attendance_marks (
        session_id INTEGER NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
        member_id  INTEGER NOT NULL REFERENCES members(id) ON DELETE RESTRICT,
        PRIMARY KEY (session_id, member_id)
      );
      CREATE INDEX IF NOT EXISTS idx_attendance_marks_member ON attendance_marks(member_id);

      CREATE TABLE IF NOT EXISTS attendance_settings (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL DEFAULT ''
      );

      -- 성도와 이어지지 않은 헌금자 이름을 성도에게 잇는다. 재정 기록은 고치지 않는다.
      CREATE TABLE IF NOT EXISTS receipts_aliases (
        donor_name TEXT PRIMARY KEY,
        member_id  INTEGER NOT NULL REFERENCES members(id) ON DELETE RESTRICT,
        linked_at  TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_receipts_aliases_member ON receipts_aliases(member_id);

      -- 영수증에서 뺄 수입 항목. 적지 않은 수입 항목은 모두 대상이다.
      CREATE TABLE IF NOT EXISTS receipts_excluded (
        category_id INTEGER PRIMARY KEY REFERENCES categories(id) ON DELETE CASCADE
      );

      -- 영수증에 찍을 교회 정보.
      CREATE TABLE IF NOT EXISTS receipts_settings (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS dashboard_settings (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL DEFAULT ''
      );
    `);

    if (!hadServices) {
      db.prepare('INSERT INTO attendance_services (name, sort_order, active) VALUES (?, 0, 1)').run('주일예배');
    }

    // 연속 결석 기준이 meta 에 남아 있던 파일
    db.exec(`
      INSERT OR IGNORE INTO attendance_settings (key, value)
        SELECT substr(key, 12), value FROM meta
         WHERE key IN ('attendance.absence_service', 'attendance.absence_count');
      DELETE FROM meta WHERE key IN ('attendance.absence_service', 'attendance.absence_count');
    `);

    // 돌봄 화면은 대시보드가 되었다.
    if (hadCare) {
      db.exec(`
        INSERT OR IGNORE INTO dashboard_settings (key, value) SELECT key, value FROM care_settings;
        DROP TABLE care_settings;
      `);
    }
    db.exec(`
      UPDATE activity_log SET domain = 'dashboard' WHERE domain = 'care';
      DELETE FROM meta WHERE key LIKE 'module.%';
    `);
  },
];

function migrate(db) {
  const current = db.pragma('user_version', { simple: true });
  if (current > MIGRATIONS.length) {
    throw new Error('이 앱보다 새 버전에서 만든 파일입니다. 앱을 최신 버전으로 업데이트한 뒤 여세요.');
  }
  for (let step = current; step < MIGRATIONS.length; step += 1) {
    const apply = MIGRATIONS[step];
    db.transaction(() => {
      apply(db);
      db.pragma(`user_version = ${step + 1}`);
    })();
  }
}

module.exports = { migrate, VERSION: MIGRATIONS.length };
