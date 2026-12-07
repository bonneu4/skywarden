'use strict';

const path = require('path');
const { app, BrowserWindow } = require('electron');

const ipc = require('./ipc');
const menu = require('./menu');
const prefs = require('./prefs');
const connection = require('./data/connection');
const fileService = require('./services/fileService');
const { DATA_EXT } = require('./util');

const BACKGROUND = { light: '#FAF9F5', dark: '#262624' };

let mainWindow = null;

/** .sky 파일을 더블클릭해서 실행했을 때의 경로를 찾는다. */
function skywardenPathFrom(argv) {
  return argv.slice(1).find((arg) => typeof arg === 'string' && arg.toLowerCase().endsWith(`.${DATA_EXT}`)) || null;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1040,
    minHeight: 640,
    show: false,
    title: '하늘지기',
    backgroundColor: BACKGROUND[prefs.get('theme')] || BACKGROUND.light,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

// 데이터 파일은 하나만 열린다. 창도 하나면 충분하다.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const requested = skywardenPathFrom(argv);
    if (requested) fileService.setPendingPath(requested);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (requested) mainWindow.webContents.send('skywarden:menu', 'file.reopen');
    }
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    fileService.setPendingPath(filePath);
    if (mainWindow) mainWindow.webContents.send('skywarden:menu', 'file.reopen');
  });

  fileService.setPendingPath(skywardenPathFrom(process.argv));

  app.whenReady().then(() => {
    ipc.register();
    menu.build();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    connection.close();
  });
}
