'use strict';

// 파일 고르기 창. 새로 만들 .sky 경로는 언제나 아직 없는 파일이다.

const fs = require('fs');
const path = require('path');
const { dialog, BrowserWindow } = require('electron');
const { DATA_EXT } = require('./util');

const FILTERS = [{ name: '하늘지기 데이터 파일', extensions: [DATA_EXT] }];

function win() {
  return BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0] || null;
}

/** 저장 창을 띄운다. 그만두면 null. 확장자 ext 가 빠졌으면 붙인다. */
async function chooseSavePath({ title, message, defaultPath, filters, ext }) {
  const result = await dialog.showSaveDialog(win(), {
    title,
    message,
    defaultPath,
    filters,
    properties: ['createDirectory'],
  });
  if (result.canceled || !result.filePath) return null;
  return result.filePath.toLowerCase().endsWith(`.${ext}`) ? result.filePath : `${result.filePath}.${ext}`;
}

/** 새 .sky 경로를 고른다. 그만두면 null. 이미 있는 파일을 고르면 멈춘다. */
async function chooseNewData({ title, message, defaultPath, existsMessage }) {
  const chosen = await chooseSavePath({ title, message, defaultPath, filters: FILTERS, ext: DATA_EXT });
  if (!chosen) return null;
  if (fs.existsSync(chosen)) {
    throw new Error(existsMessage || `${path.basename(chosen)} 파일이 이미 있습니다. 다른 이름을 고르세요.`);
  }
  return chosen;
}

/** 열기 창을 띄운다. 그만두면 null. */
async function chooseData({ title }) {
  const result = await dialog.showOpenDialog(win(), { title, filters: FILTERS, properties: ['openFile'] });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
}

module.exports = { chooseSavePath, chooseNewData, chooseData };
