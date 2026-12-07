'use strict';

// 화면과 업무 로직 사이의 다리.
// 화면은 이름으로 부르고, 여기서 그 이름에 해당하는 업무 로직을 찾아 부른다.
// 새 기능을 더할 때는 아래 표에 한 줄만 보태면 된다.

const { ipcMain } = require('electron');

const fileService = require('./services/fileService');
const exportService = require('./services/exportService');
const memberService = require('./services/memberService');
const visitService = require('./services/visitService');
const financeService = require('./services/financeService');
const categoryService = require('./services/categoryService');
const activityService = require('./services/activityService');
const attendanceService = require('./services/attendanceService');
const receiptService = require('./services/receiptService');
const reportService = require('./services/reportService');
const dashboardService = require('./services/dashboardService');

const NAMESPACES = {
  file: fileService.routes,
  export: exportService.routes,
  members: memberService.routes,
  visits: visitService.routes,
  finance: financeService.routes,
  categories: categoryService.routes,
  activity: activityService.routes,
  dashboard: dashboardService.routes,
  attendance: attendanceService.routes,
  receipts: receiptService.routes,
  reports: reportService.routes,
};

function buildRoutes() {
  const routes = new Map();
  Object.entries(NAMESPACES).forEach(([namespace, handlers]) => {
    Object.entries(handlers).forEach(([name, handler]) => {
      routes.set(`${namespace}.${name}`, handler);
    });
  });
  return routes;
}

function register() {
  const routes = buildRoutes();
  ipcMain.handle('skywarden:call', async (_event, name, payload) => {
    const handler = routes.get(name);
    if (!handler) return { ok: false, error: `알 수 없는 요청입니다. (${name})` };
    try {
      return { ok: true, data: await handler(payload || {}) };
    } catch (error) {
      // 화면까지 넘어가는 것은 사람이 읽을 수 있는 한 줄이다.
      return { ok: false, error: error.message || String(error) };
    }
  });
}

module.exports = { register };
