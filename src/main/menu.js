'use strict';

// 메뉴는 화면에 있는 기능을 다시 한 번 보여주는 자리다.
// 단축키도 여기에 함께 적어 자연스럽게 익히도록 한다.
// 실제 동작은 화면이 맡는다. 여기서는 이름만 건네준다.

const { Menu, app } = require('electron');

function send(command) {
  return (_item, browserWindow) => {
    if (browserWindow) browserWindow.webContents.send('skywarden:menu', command);
  };
}

function build() {
  const isMac = process.platform === 'darwin';

  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { type: 'separator' }, { role: 'quit', label: '종료' }],
          },
        ]
      : []),
    {
      label: '파일',
      submenu: [
        { label: '새로 만들기…', click: send('file.new') },
        { label: '열기…', click: send('file.open') },
        { type: 'separator' },
        { label: '백업…', click: send('file.backup') },
        { label: '오래된 기록 내보내기…', click: send('file.export') },
        { type: 'separator' },
        { label: '파일 위치 열기', click: send('file.reveal') },
        ...(isMac ? [] : [{ type: 'separator' }, { role: 'quit', label: '종료' }]),
      ],
    },
    {
      label: '편집',
      submenu: [
        { role: 'undo', label: '되돌리기' },
        { role: 'redo', label: '다시 실행' },
        { type: 'separator' },
        { role: 'cut', label: '잘라내기' },
        { role: 'copy', label: '복사' },
        { role: 'paste', label: '붙여넣기' },
        { role: 'selectAll', label: '모두 선택' },
      ],
    },
    {
      label: '이동',
      submenu: [
        { label: '대시보드', click: send('go.dashboard') },
        { label: '교적', click: send('go.members') },
        { label: '출석', click: send('go.attendance') },
        { label: '재정', click: send('go.finance') },
        { label: '기부금영수증', click: send('go.receipts') },
        { label: '보고서', click: send('go.reports') },
        { label: '이력', click: send('go.activity') },
        { label: '설정', click: send('go.settings') },
        { type: 'separator' },
        { label: '검색창으로 이동', accelerator: 'CmdOrCtrl+F', click: send('focus.search') },
        { label: '새 항목 등록', accelerator: 'CmdOrCtrl+N', click: send('create.new') },
      ],
    },
    {
      label: '보기',
      submenu: [
        { label: '테마 전환', click: send('view.theme') },
        { type: 'separator' },
        { role: 'resetZoom', label: '실제 크기' },
        { role: 'zoomIn', label: '확대' },
        { role: 'zoomOut', label: '축소' },
        { type: 'separator' },
        { role: 'reload', label: '새로 고침' },
        { role: 'toggleDevTools', label: '개발자 도구' },
      ],
    },
    {
      label: '도움말',
      submenu: [
        { label: '단축키 안내', click: send('help.shortcuts') },
        { label: '하늘지기에 대하여', click: send('help.about') },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

module.exports = { build };
