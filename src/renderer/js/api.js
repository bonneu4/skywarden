'use strict';

// 화면이 업무 로직을 부르는 유일한 통로.
// 새 기능을 더할 때는 아래 목록에 이름 하나만 보태면 된다.

(function (R) {
  async function call(name, payload) {
    const response = await window.skywarden.call(name, payload);
    if (!response) throw new Error('응답이 없습니다.');
    if (!response.ok) throw new Error(response.error);
    return response.data;
  }

  function group(namespace, names) {
    const handlers = {};
    names.forEach((name) => {
      handlers[name] = (payload) => call(`${namespace}.${name}`, payload);
    });
    return handlers;
  }

  R.api = {
    call,
    file: group('file', ['state', 'autoOpen', 'create', 'open', 'backup', 'setChurchName', 'setTheme', 'setStartView', 'reveal']),
    export: group('export', ['status', 'run']),
    members: group('members', ['list', 'options', 'detail', 'create', 'update', 'remove']),
    visits: group('visits', ['listByMember', 'create', 'update', 'remove']),
    finance: group('finance', ['view', 'detail', 'blank', 'pickList', 'create', 'update', 'remove']),
    categories: group('categories', ['list', 'board', 'create', 'rename', 'setActive', 'move', 'remove']),
    activity: group('activity', ['list']),
    dashboard: group('dashboard', ['board', 'settings', 'saveSettings']),
    attendance: group('attendance', [
      'view', 'detail', 'blank', 'create', 'update', 'remove', 'statistics',
      'serviceBoard', 'createService', 'renameService', 'setServiceActive', 'moveService', 'removeService',
      'settings', 'saveSettings',
    ]),
    receipts: group('receipts', [
      'annual', 'names', 'memberChoices', 'link', 'unlink', 'exportStatus', 'exportFile', 'savePdf', 'print',
      'settings', 'saveSettings', 'categories', 'setIncluded',
    ]),
    reports: group('reports', ['finance', 'registry', 'visits']),
  };
})((window.Skywarden = window.Skywarden || {}));
