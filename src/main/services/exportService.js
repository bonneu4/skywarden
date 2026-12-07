'use strict';

// 업무 로직: 오래된 기록 내보내기.
//
// 경계는 올해다. 파일을 통째로 복사한 뒤
// 사본에서는 올해 기록을 지우고, 원본에서는 작년 이전 기록을 지운다.
// 양쪽 모두 온전한 .sky 파일이 되므로 사본을 읽기 위한 코드가 따로 필요 없다.
//
// 사본을 다 만들고 내용이 맞는지 확인한 뒤에야 원본에 손을 댄다.
// 도중에 실패하면 원본은 건드리지 않은 채로 둔다.

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const connection = require('../data/connection');
const meta = require('../data/meta');
const members = require('../data/members');
const activity = require('../data/activity');
const { chooseNewData } = require('../dialogs');
const { thisYear, thisMonth, yearStart, formatBytes, safeFileName, nowStamp, DATA_EXT } = require('../util');

const SIZE_LIMIT = 200 * 1024 * 1024;

/** 1~2월에는 내보내지도, 크기를 알리지도 않는다. */
function isQuietMonth() {
  return thisMonth() <= 2;
}

// 연도로 가르는 테이블. 출석 체크는 회차를 따라간다.
const ARCHIVE_TABLES = [
  { table: 'finance_records', dateColumn: 'record_date', label: '재정 기록' },
  { table: 'activity_log', dateColumn: 'logged_at', label: '이력' },
  { table: 'attendance_sessions', dateColumn: 'held_on', label: '출석 기록' },
];

/** op 는 '<'(작년 이전) 또는 '>='(올해). 테이블마다 센다. 원본과 사본 양쪽에 쓴다. */
function countSide(db, op, boundary) {
  const counts = {};
  ARCHIVE_TABLES.forEach(({ table, dateColumn }) => {
    counts[table] = db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE ${dateColumn} ${op} ?`).get(boundary).c;
  });
  return counts;
}

function total(counts) {
  return Object.values(counts).reduce((sum, count) => sum + count, 0);
}

/** 경계 한쪽의 기록을 지운다. 딸린 행은 각 테이블의 FK 가 따라 지운다. */
function removeSide(db, op, boundary) {
  ARCHIVE_TABLES.forEach(({ table, dateColumn }) => {
    db.prepare(`DELETE FROM ${table} WHERE ${dateColumn} ${op} ?`).run(boundary);
  });
}

/** 원본 파일의 기본 이름. 교회 이름이 없으면 파일 이름을 쓴다. */
function baseName(source) {
  return safeFileName(meta.get('church_name', '') || path.basename(source, path.extname(source)));
}

/**
 * 세 조건이 모두 맞을 때만 내보낼 수 있다.
 * 쓸 수 없을 때도 버튼은 남겨두고, 왜 지금 쓸 수 없는지 이유를 함께 돌려준다.
 */
function status() {
  return inspect().status;
}

/** status 와 함께, 내보내기가 쓸 테이블 목록과 테이블별 기록 수를 준다. */
function inspect() {
  if (!connection.isOpen()) {
    return { status: { canExport: false, reasons: ['열린 데이터 파일이 없습니다.'], sizeBytes: 0, sizeText: '-' } };
  }
  const db = connection.get();
  const year = thisYear();
  const boundary = yearStart(year);
  const size = connection.sizeBytes();
  const old = countSide(db, '<', boundary);
  const oldTotal = total(old);

  const reasons = [];
  if (size <= SIZE_LIMIT) {
    reasons.push(`파일이 아직 ${formatBytes(SIZE_LIMIT)}를 넘지 않았습니다. (지금 ${formatBytes(size)})`);
  }
  if (oldTotal === 0) {
    reasons.push(`${year - 1}년 이전 기록이 남아 있지 않습니다.`);
  }
  if (isQuietMonth()) {
    reasons.push('1~2월에는 내보내지 않습니다. 3월부터 다시 쓸 수 있습니다.');
  }

  return {
    old,
    status: {
      canExport: reasons.length === 0,
      reasons,
      sizeBytes: size,
      sizeText: formatBytes(size),
      limitText: formatBytes(SIZE_LIMIT),
      boundaryYear: year,
      oldTotal,
      oldParts: ARCHIVE_TABLES.map(({ table, label }) => ({ label, count: old[table] })),
    },
  };
}

/** 테이블마다 짝을 잃은(FK 가 가리키는 행이 없는) 행 수 */
function orphanCounts(db) {
  const counts = {};
  db.pragma('foreign_key_check').forEach((row) => {
    counts[row.table] = (counts[row.table] || 0) + 1;
  });
  return counts;
}

/** 사본이 온전한지 눈으로 확인하듯 세어 본다. */
function verifyArchive(archivePath, boundary, expected) {
  const copy = new Database(archivePath, { fileMustExist: true });
  try {
    const integrity = copy.pragma('integrity_check', { simple: true });
    if (integrity !== 'ok') throw new Error(`사본 검사에 실패했습니다. (${integrity})`);
    // 원본에 원래 있던 것은 탓하지 않는다. 내보내며 새로 생긴 것만 본다.
    const orphans = orphanCounts(copy);
    if (Object.keys(orphans).some((table) => orphans[table] > (expected.orphans[table] || 0))) {
      throw new Error('사본에 짝을 잃은 기록이 생겼습니다.');
    }

    const kept = countSide(copy, '<', boundary);
    if (ARCHIVE_TABLES.some(({ table }) => kept[table] !== expected.counts[table])) {
      throw new Error('사본에 남은 기록 수가 원본과 맞지 않습니다.');
    }
    if (total(countSide(copy, '>=', boundary)) !== 0) {
      throw new Error('사본에서 올해 기록이 지워지지 않았습니다.');
    }
    const memberCount = copy.prepare('SELECT COUNT(*) AS c FROM members').get().c;
    if (memberCount !== expected.members) {
      throw new Error('사본의 성도 수가 원본과 맞지 않습니다.');
    }
  } finally {
    copy.close();
  }
}

async function run() {
  const { status: check, old } = inspect();
  if (!check.canExport) {
    throw new Error(check.reasons.join(' '));
  }

  const source = connection.path();
  const year = check.boundaryYear;
  const boundary = yearStart(year);
  const archivePath = await chooseNewData({
    title: `${year - 1}년 이전 기록 내보내기`,
    message: '사본은 원본과 같은 .sky 파일입니다. 따로 보관할 위치를 고르세요.',
    defaultPath: path.join(path.dirname(source), `${baseName(source)}_${year - 1}년이전.${DATA_EXT}`),
    existsMessage: '같은 이름의 파일이 이미 있습니다. 예전 보관 파일을 지키기 위해 다른 이름을 고르세요.',
  });
  if (!archivePath) return { canceled: true };

  const db = connection.get();
  const expected = { counts: old, members: members.count(), orphans: orphanCounts(db) };
  const movedCount = check.oldTotal;

  // 1) 통째로 복사한다.
  fs.copyFileSync(source, archivePath, fs.constants.COPYFILE_EXCL);

  // 2) 사본에서는 올해 기록을 지운다. 성도·세대·심방·항목은 양쪽에 모두 둔다.
  try {
    const copy = new Database(archivePath, { fileMustExist: true });
    try {
      copy.pragma('foreign_keys = ON');
      copy.transaction(() => {
        removeSide(copy, '>=', boundary);
        const setMeta = copy.prepare(
          'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
        );
        setMeta.run('archived_at', nowStamp());
        setMeta.run('archived_until_year', String(year - 1));
        setMeta.run('last_notified_size', '');
      })();
      copy.exec('VACUUM');
    } finally {
      copy.close();
    }

    // 3) 사본이 맞는지 확인한 뒤에야 원본에 손을 댄다.
    verifyArchive(archivePath, boundary, expected);
  } catch (error) {
    // 도중에 실패하면 원본은 손대지 않은 채로 둔다. 반쯤 만들어진 사본은 치운다.
    try {
      if (fs.existsSync(archivePath)) fs.unlinkSync(archivePath);
    } catch {
      /* 지우지 못해도 원본은 그대로다. */
    }
    throw new Error(`내보내기를 멈췄습니다. 원본은 그대로입니다. ${error.message}`);
  }

  // 4) 원본에서는 작년 이전 기록을 지운다.
  db.transaction(() => {
    removeSide(db, '<', boundary);
    activity.write(
      'finance',
      'delete',
      `${year - 1}년 이전 기록 ${movedCount}건 내보내기 · ${path.basename(archivePath)}`
    );
  })();

  // 5) 지운 자리를 정리해 파일을 실제로 줄인다. 그러지 않으면 알림이 계속 뜬다.
  // 여기서 실패해도 기록은 이미 옮겨졌으므로 내보내기는 끝난 것으로 알린다.
  let compacted = true;
  try {
    meta.set('last_notified_size', '');
    connection.vacuum();
  } catch {
    compacted = false;
  }

  return {
    canceled: false,
    compacted,
    archivePath,
    archiveName: path.basename(archivePath),
    archiveSizeText: formatBytes(fs.statSync(archivePath).size),
    movedCount,
    boundaryYear: year,
    sourceSizeText: formatBytes(connection.sizeBytes()),
  };
}

module.exports = { routes: { status, run }, status, isQuietMonth, baseName, SIZE_LIMIT };
