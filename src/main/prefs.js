'use strict';

// 앱 설정. 데이터가 아니라 '이 PC에서 이 앱을 어떻게 쓰는가'에 대한 기록이므로
// .sky 파일이 아니라 사용자 폴더에 둔다. 파일을 옮겨도 따라가지 않아야 한다.

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULTS = {
  lastFilePath: null,
  theme: 'light', // light | dark
  startView: 'dashboard', // 파일을 열면 처음 보일 화면. 이 PC에서만 쓴다.
};

let cache = null;
let filePath = null;

function location() {
  if (!filePath) filePath = path.join(app.getPath('userData'), 'app-state.json');
  return filePath;
}

function load() {
  if (cache) return cache;
  try {
    cache = Object.assign({}, DEFAULTS, JSON.parse(fs.readFileSync(location(), 'utf8')));
  } catch {
    cache = Object.assign({}, DEFAULTS);
  }
  return cache;
}

function save() {
  try {
    fs.mkdirSync(path.dirname(location()), { recursive: true });
    fs.writeFileSync(location(), JSON.stringify(cache, null, 2), 'utf8');
  } catch {
    // 설정 저장 실패는 앱을 멈출 이유가 아니다.
  }
}

function get(key) {
  return load()[key];
}

function set(key, value) {
  load()[key] = value;
  save();
}

module.exports = { get, set };
