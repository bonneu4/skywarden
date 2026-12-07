'use strict';

// 업무 로직: 데이터 파일. 새로 만들기 · 열기 · 백업, 그리고 크기 알림 판단.

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const connection = require('../data/connection');
const meta = require('../data/meta');
const members = require('../data/members');
const prefs = require('../prefs');
const exportService = require('./exportService');
const { chooseNewData, chooseData } = require('../dialogs');
const { today, formatBytes, safeFileName, DATA_EXT } = require('../util');

const NOTICE_LIMIT = exportService.SIZE_LIMIT; // 눈여겨볼 크기. 고장나는 크기가 아니다.
const NOTICE_STEP = 100 * 1024 * 1024; // 이만큼 더 커지면 한 번 더 알린다.

// 파일 연결(.sky 더블클릭)이나 macOS open-file 로 넘어온 경로
let pendingPath = null;

function setPendingPath(filePath) {
  pendingPath = filePath || null;
}

function state() {
  if (!connection.isOpen()) {
    return { open: false, recentPath: prefs.get('lastFilePath'), theme: prefs.get('theme') };
  }
  const filePath = connection.path();
  const size = connection.sizeBytes();
  return {
    open: true,
    path: filePath,
    fileName: path.basename(filePath),
    folder: path.dirname(filePath),
    churchName: meta.get('church_name', '') || '',
    memberCount: members.count(),
    sizeBytes: size,
    sizeText: formatBytes(size),
    theme: prefs.get('theme'),
    startView: prefs.get('startView'),
  };
}

/**
 * 파일을 열 때 한 번만 판단한다.
 * 1~2월에는 알리지 않는다. 무시해도 아무 일도 일어나지 않는다.
 */
function evaluateNotice() {
  if (exportService.isQuietMonth()) return null;
  const size = connection.sizeBytes();
  if (size <= NOTICE_LIMIT) {
    // 작아졌다면 다음에 다시 커졌을 때 알릴 수 있도록 기준을 지운다.
    if (meta.getNumber('last_notified_size') !== null) meta.set('last_notified_size', '');
    return null;
  }
  const last = meta.getNumber('last_notified_size');
  if (last !== null && size < last + NOTICE_STEP) return null;
  meta.set('last_notified_size', size);
  return {
    sizeText: formatBytes(size),
    limitText: formatBytes(NOTICE_LIMIT),
    canExport: exportService.status().canExport,
  };
}

function openPath(filePath, options = {}) {
  connection.open(filePath, options);
  prefs.set('lastFilePath', filePath);
  const result = state();
  result.notice = evaluateNotice();
  return result;
}

/** 앱을 켤 때: 파일 연결로 넘어온 경로 → 마지막으로 열었던 파일 순으로 연다. */
function autoOpen() {
  const pending = pendingPath;
  pendingPath = null;
  const candidate = pending || prefs.get('lastFilePath');
  if (!candidate) return state();
  // 더블클릭한 파일을 열지 못했다고 마지막 파일 기록까지 지우지는 않는다.
  if (!pending && !fs.existsSync(candidate)) {
    prefs.set('lastFilePath', null);
    return state();
  }
  try {
    return openPath(candidate);
  } catch (error) {
    if (!pending) prefs.set('lastFilePath', null);
    return Object.assign(state(), { openError: `${path.basename(candidate)} 을(를) 열지 못했습니다. ${error.message}` });
  }
}

async function create({ churchName }) {
  const name = String(churchName || '').trim();
  if (!name) throw new Error('교회 이름을 입력하세요.');
  const filePath = await chooseNewData({
    title: '새 데이터 파일 만들기',
    defaultPath: path.join(app.getPath('documents'), `${safeFileName(name)}.${DATA_EXT}`),
  });
  if (!filePath) return { canceled: true };
  connection.open(filePath, { create: true });
  meta.set('church_name', name);
  prefs.set('lastFilePath', filePath);
  return Object.assign(state(), { notice: null });
}

async function open() {
  const filePath = await chooseData({ title: '데이터 파일 열기' });
  if (!filePath) return { canceled: true };
  return openPath(filePath);
}

/** 날짜가 붙은 사본을 만든다. 지금 열려 있는 파일만 복사한다. */
async function backup() {
  const source = connection.path();
  if (!source) throw new Error('열린 데이터 파일이 없습니다.');
  const stamp = today().replace(/-/g, '');
  const target = await chooseNewData({
    title: '백업',
    defaultPath: path.join(path.dirname(source), `${exportService.baseName(source)}_${stamp}.${DATA_EXT}`),
  });
  if (!target) return { canceled: true };
  fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
  return { canceled: false, path: target, sizeText: formatBytes(fs.statSync(target).size) };
}

function setChurchName({ churchName }) {
  const name = String(churchName || '').trim();
  if (!name) throw new Error('교회 이름을 입력하세요.');
  meta.set('church_name', name);
  return state();
}

function setTheme({ theme }) {
  prefs.set('theme', theme === 'dark' ? 'dark' : 'light');
  return { theme: prefs.get('theme') };
}

/** 화면 이름만 받는다. 지금 쓸 수 있는 화면인지는 화면 쪽이 판단하고, 못 쓰면 대시보드로 연다. */
function setStartView({ view }) {
  const name = String(view || '');
  if (!name) throw new Error('알 수 없는 화면입니다.');
  prefs.set('startView', name);
  return { startView: name };
}

function reveal() {
  const filePath = connection.path();
  if (!filePath) throw new Error('열린 데이터 파일이 없습니다.');
  require('electron').shell.showItemInFolder(filePath);
  return { ok: true };
}

module.exports = {
  routes: { state, autoOpen, create, open, backup, setChurchName, setTheme, setStartView, reveal },
  setPendingPath,
};
