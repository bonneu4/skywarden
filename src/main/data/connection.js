'use strict';

// 데이터 접근 계층의 뿌리. 열려 있는 .sky 파일은 언제나 하나뿐이다.
// "두 파일을 합쳐 보여주지 않는다. 읽는 경로는 언제나 하나여야 한다."

const fs = require('fs');
const Database = require('better-sqlite3');
const schema = require('./schema');

let db = null;
let currentPath = null;

/**
 * @param {string} filePath
 * @param {{create?: boolean}} options create=true 면 없는 파일을 새로 만든다.
 */
function open(filePath, options = {}) {
  const create = options.create === true;
  if (!create && !fs.existsSync(filePath)) {
    throw new Error('파일을 찾을 수 없습니다.');
  }
  // 새 파일이 제대로 열린 뒤에야 지금 파일을 닫는다.
  const handle = new Database(filePath, { fileMustExist: !create });
  try {
    // WAL은 쓰지 않는다. 곁에 -wal, -shm 파일이 생기면
    // '데이터는 파일 하나'라는 약속이 깨지고 백업이 복사만으로 끝나지 않는다.
    handle.pragma('journal_mode = DELETE');
    handle.pragma('foreign_keys = ON');
    schema.migrate(handle);
  } catch (error) {
    handle.close();
    throw error;
  }
  close();
  db = handle;
  currentPath = filePath;
  return currentPath;
}

function close() {
  if (db) {
    try {
      db.close();
    } catch {
      // 이미 닫혔다면 그대로 둔다.
    }
  }
  db = null;
  currentPath = null;
}

function isOpen() {
  return db !== null;
}

function get() {
  if (!db) throw new Error('열린 데이터 파일이 없습니다.');
  return db;
}

function path() {
  return currentPath;
}

function sizeBytes() {
  if (!currentPath) return 0;
  try {
    return fs.statSync(currentPath).size;
  } catch {
    return 0;
  }
}

/** 지운 자리를 실제로 되돌려 파일 크기를 줄인다. 트랜잭션 밖에서만 된다. */
function vacuum() {
  get().exec('VACUUM');
}

module.exports = { open, close, isOpen, get, path, sizeBytes, vacuum };
