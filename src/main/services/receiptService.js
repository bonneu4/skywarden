'use strict';

// 업무 로직: 기부금영수증 준비.
//
// 작업용 파일은 홈택스에 바로 올리는 파일이 아니다. 공식 일괄발급 서식에 옮겨 붙이는 재료다.
// 서식의 시트 이름·코드값은 확인하지 못했으므로, 확실한 칸만 담는다.
// 주민등록번호 칸은 언제나 비워 둔다. 하늘지기는 주민등록번호를 받지도 저장하지도 않는다.

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { app, BrowserWindow } = require('electron');

const connection = require('../data/connection');
const meta = require('../data/meta');
const activity = require('../data/activity');
const financeData = require('../data/finance');
const { baseName } = require('./exportService');
const { chooseSavePath } = require('../dialogs');
const { thisYear, today, isDate, safeFileName, yearChoices } = require('../util');
const donations = require('../data/donations');
const receiptHtml = require('./receiptHtml');

const DOMAIN = 'receipts';
// 기부내용 코드 41(종교단체 기부금)·구분 '금전'은 법정 서식(별지 제63호의3서식) 작성방법으로 확인했다.
const CSV_HEAD = ['관리번호', '성명', '주민등록번호', '기부내용코드', '구분', '기부일자', '기부금액'];
// 「법인세법 시행령」 제39조제1항제1호마목 = 근거법령 코드 405(종교 단체와 그 소속 단체)
const DEFAULT_LAW = '「법인세법 시행령」 제39조제1항제1호마목';
const FONT = path.join(__dirname, '..', '..', '..', 'assets', 'fonts', 'PretendardVariable.woff2');

/** 영수증은 보통 지난해 것을 낸다. 지난해와 올해는 언제나 고를 수 있다. */
function years() {
  return yearChoices(financeData.years(), thisYear(), thisYear() - 1);
}

function normalizeYear(value) {
  const year = Number(value);
  return Number.isInteger(year) && year > 1900 && year < 3000 ? year : thisYear() - 1;
}

/** 관리번호. 작업용 파일과 따로 보관하는 명단을 맞춰 보는 열쇠다. */
function managementNo(memberId) {
  return `R${String(memberId).padStart(5, '0')}`;
}

// ── 한 해 합계 ───────────────────────────────────────

/** 성도별·날짜별로 모은다. 이어지지 않은 이름과 무기명은 따로 센다. */
function collect(year) {
  const rows = donations.donationsOf(year);
  const donors = new Map();
  const unlinked = new Map();
  let anonymous = { count: 0, total: 0 };
  let total = 0;

  rows.forEach((row) => {
    total += row.amount;
    if (row.member_id) {
      if (!donors.has(row.member_id)) {
        donors.set(row.member_id, {
          id: row.member_id,
          managementNo: managementNo(row.member_id),
          name: row.member_name,
          district: row.district || '',
          status: row.status,
          count: 0,
          total: 0,
          categories: new Map(),
          days: new Map(),
          address: row.address || '',
        });
      }
      const donor = donors.get(row.member_id);
      donor.count += 1;
      donor.total += row.amount;
      donor.categories.set(row.category_name, (donor.categories.get(row.category_name) || 0) + row.amount);
      donor.days.set(row.record_date, (donor.days.get(row.record_date) || 0) + row.amount);
    } else if (row.donor_name) {
      const item = unlinked.get(row.donor_name) || { name: row.donor_name, count: 0, total: 0 };
      item.count += 1;
      item.total += row.amount;
      unlinked.set(row.donor_name, item);
    } else {
      anonymous = { count: anonymous.count + 1, total: anonymous.total + row.amount };
    }
  });

  const donorList = [...donors.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko') || a.id - b.id);
  return {
    year,
    total,
    donors: donorList,
    unlinked: [...unlinked.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    anonymous,
  };
}

function annual({ year } = {}) {
  const data = collect(normalizeYear(year));
  const sum = (list) => list.reduce((acc, item) => acc + item.total, 0);
  return {
    year: data.year,
    years: years(),
    summary: {
      total: data.total,
      donors: data.donors.length,
      donorTotal: sum(data.donors),
      unlinkedTotal: sum(data.unlinked),
      unlinkedNames: data.unlinked.length,
      anonymousTotal: data.anonymous.total,
      anonymousCount: data.anonymous.count,
    },
    donors: data.donors.map((donor) => ({
      id: donor.id,
      managementNo: donor.managementNo,
      name: donor.name,
      district: donor.district,
      status: donor.status,
      count: donor.count,
      total: donor.total,
      categories: [...donor.categories.entries()].map(([name, amount]) => ({ name, amount })),
    })),
    unlinked: data.unlinked,
    excluded: donations.incomeCategories().filter((row) => !row.included).map((row) => row.name),
    print: printStatus(data.donors.length),
  };
}

// ── 헌금자 잇기 ──────────────────────────────────────

function names() {
  return donations.unlinkedNames().map((row) => ({
    name: row.donor_name,
    count: row.count,
    total: row.total,
    firstOn: row.first_on,
    lastOn: row.last_on,
    sameName: row.same_name,
    linked: row.member_id
      ? { id: row.member_id, name: row.member_name, district: row.member_district || '', status: row.member_status }
      : null,
  }));
}

function memberChoices({ name }) {
  return donations.memberChoices(name);
}

function link({ name, memberId }) {
  const donorName = String(name || '').trim();
  connection.get().transaction(() => {
    if (!donorName || !donations.nameInUse(donorName)) throw new Error('이을 헌금자 이름을 찾을 수 없습니다.');
    const member = donations.findMember(Number(memberId));
    if (!member) throw new Error('성도를 고르세요.');
    donations.link(donorName, member.id);
    activity.write(DOMAIN, 'update', `헌금자 잇기 · ${donorName} → ${member.name}${member.district ? `(${member.district})` : ''}`);
  })();
  return names();
}

function unlink({ name }) {
  const donorName = String(name || '').trim();
  connection.get().transaction(() => {
    const before = donations.findAlias(donorName);
    if (!before) throw new Error('이어진 헌금자가 아닙니다.');
    const member = donations.findMember(before.member_id);
    donations.unlink(donorName);
    activity.write(DOMAIN, 'update', `헌금자 잇기 해제 · ${donorName}${member ? ` (${member.name})` : ''}`);
  })();
  return names();
}

// ── 영수증 대상 헌금 종류 ──────────────────────────────

function categories() {
  return donations.incomeCategories().map((row) => ({
    id: row.id,
    name: row.name,
    active: row.active === 1,
    included: row.included === 1,
  }));
}

function setIncluded({ categoryId, included }) {
  connection.get().transaction(() => {
    const category = donations.findIncomeCategory(Number(categoryId));
    if (!category) throw new Error('헌금 종류를 찾을 수 없습니다.');
    donations.setIncluded(category.id, Boolean(included));
    activity.write(DOMAIN, 'update', `영수증 대상 ${included ? '포함' : '제외'} · ${category.name}`);
  })();
  return categories();
}

// ── 작업용 파일 ──────────────────────────────────────

/** 엑셀이 수식으로 읽지 않게 막고, 쉼표·따옴표를 감싼다. */
function csvCell(value) {
  let text = String(value === null || value === undefined ? '' : value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 성도·날짜별 한 줄. 같은 날 여러 건은 합한다. */
function fileRows(data) {
  const rows = [];
  data.donors.forEach((donor) => {
    [...donor.days.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([day, amount]) =>
        rows.push([donor.managementNo, donor.name, '', receiptHtml.CODE_RELIGION, '금전', day.replace(/-/g, ''), amount])
      );
  });
  return rows;
}

function exportStatus({ year } = {}) {
  const data = collect(normalizeYear(year));
  return {
    year: data.year,
    years: years(),
    donors: data.donors.length,
    rows: data.donors.reduce((sum, donor) => sum + donor.days.size, 0),
    donorTotal: data.donors.reduce((sum, donor) => sum + donor.total, 0),
    unlinkedNames: data.unlinked.length,
    unlinkedTotal: data.unlinked.reduce((sum, item) => sum + item.total, 0),
    anonymousTotal: data.anonymous.total,
    columns: CSV_HEAD,
  };
}

async function exportFile({ year } = {}) {
  const data = collect(normalizeYear(year));
  if (!data.donors.length) throw new Error(`${data.year}년에는 성도와 이어진 영수증 대상 헌금이 없습니다.`);
  const rows = fileRows(data);

  const source = connection.path();
  const filePath = await chooseSavePath({
    title: `${data.year}년 기부금 작업용 파일 저장`,
    defaultPath: path.join(path.dirname(source), `${baseName(source)}_기부금_${data.year}_작업용.csv`),
    filters: [{ name: 'CSV (엑셀에서 열기)', extensions: ['csv'] }],
    ext: 'csv',
  });
  if (!filePath) return { canceled: true };

  // 엑셀이 한글을 바로 읽도록 BOM 을 붙인다.
  const body = [CSV_HEAD, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  fs.writeFileSync(filePath, `﻿${body}\r\n`, 'utf8');

  activity.write(DOMAIN, 'create', `${data.year}년 기부금 작업용 파일 저장 · ${data.donors.length}명 ${rows.length}줄`);
  return { canceled: false, path: filePath, fileName: path.basename(filePath), donors: data.donors.length, rows: rows.length };
}

// ── 종이 영수증 ──────────────────────────────────────

function settings() {
  const saved = donations.settings();
  return {
    name: meta.get('church_name', '') || '',
    number: saved.number || '',
    address: saved.address || '',
    law: saved.law || DEFAULT_LAW,
    receiver: saved.receiver || '',
    defaultLaw: DEFAULT_LAW,
  };
}

function saveSettings(input = {}) {
  connection.get().transaction(() => {
    ['number', 'address', 'law', 'receiver'].forEach((key) => {
      donations.saveSetting(key, String(input[key] || '').trim());
    });
    activity.write(DOMAIN, 'update', '영수증 단체 정보 수정');
  })();
  return settings();
}

/** 영수증을 찍을 수 없는 이유. 없으면 빈 목록. */
function missingSettings(org) {
  const reasons = [];
  if (!org.name) reasons.push('교회 이름');
  if (!org.number) reasons.push('고유번호');
  if (!org.address) reasons.push('소재지');
  if (!org.law) reasons.push('근거법령');
  return reasons;
}

/** 종이 영수증을 낼 수 있는지. 한 해 합계 화면이 함께 받아 간다. */
function printStatus(donorCount) {
  const missing = missingSettings(settings());
  return { missing, ready: missing.length === 0 && donorCount > 0 };
}

/** 고른 성도(없으면 모두)의 한 해 영수증 HTML. 일련번호는 연도와 관리번호라 다시 뽑아도 같다. */
function buildReceipts(input) {
  const org = settings();
  const missing = missingSettings(org);
  if (missing.length) throw new Error(`설정에서 ${missing.join('·')}을(를) 먼저 적으세요.`);
  const data = collect(normalizeYear(input.year));
  const wanted = Array.isArray(input.memberIds) && input.memberIds.length ? new Set(input.memberIds.map(Number)) : null;
  const receipts = data.donors
    .map((donor) => ({
      serial: `${data.year}-${donor.managementNo}`,
      id: donor.id,
      name: donor.name,
      address: donor.address,
      period: { from: `${data.year}-01-01`, to: `${data.year}-12-31` },
      amount: donor.total,
    }))
    .filter((item) => !wanted || wanted.has(item.id));
  if (!receipts.length) throw new Error(`${data.year}년에 영수증을 낼 성도가 없습니다.`);
  const issuedOn = isDate(input.issuedOn) ? input.issuedOn : today();
  const html = receiptHtml.render({
    org,
    receipts,
    issuedOn,
    fontUrl: fs.existsSync(FONT) ? pathToFileURL(FONT).href : '',
  });
  return { year: data.year, receipts, html, church: safeFileName(org.name) };
}

/** 보이지 않는 창에 영수증을 띄우고 일을 시킨 뒤 닫는다. 임시 파일은 바로 지운다. */
async function withReceiptWindow(html, work) {
  const tmp = path.join(app.getPath('temp'), `skywarden-receipt-${process.pid}-${Date.now()}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  const printer = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
  try {
    await printer.loadFile(tmp);
    return await work(printer.webContents);
  } finally {
    printer.destroy();
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* 임시 폴더라 남아도 해가 없다. */
    }
  }
}

async function savePdf(input = {}) {
  const built = buildReceipts(input);
  const single = built.receipts.length === 1 ? `_${safeFileName(built.receipts[0].name)}` : '';
  const filePath = await chooseSavePath({
    title: `${built.year}년 기부금 영수증 PDF 저장`,
    defaultPath: path.join(path.dirname(connection.path()), `${built.church}_기부금영수증_${built.year}${single}.pdf`),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
    ext: 'pdf',
  });
  if (!filePath) return { canceled: true };
  const pdf = await withReceiptWindow(built.html, (contents) =>
    contents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'none' }, preferCSSPageSize: true })
  );
  fs.writeFileSync(filePath, pdf);
  activity.write(DOMAIN, 'create', `${built.year}년 기부금 영수증 ${built.receipts.length}장 PDF 저장`);
  return { canceled: false, path: filePath, fileName: path.basename(filePath), count: built.receipts.length };
}

async function print(input = {}) {
  const built = buildReceipts(input);
  const printed = await withReceiptWindow(
    built.html,
    (contents) =>
      new Promise((resolve, reject) => {
        contents.print({ silent: false, printBackground: true, pageSize: 'A4' }, (success, reason) => {
          if (success) resolve(true);
          else if (reason === 'cancelled' || reason === 'canceled') resolve(false);
          else reject(new Error(`인쇄하지 못했습니다. (${reason})`));
        });
      })
  );
  if (printed) activity.write(DOMAIN, 'create', `${built.year}년 기부금 영수증 ${built.receipts.length}장 인쇄`);
  return { printed, count: built.receipts.length };
}

module.exports = {
  routes: {
    annual, names, memberChoices, link, unlink, categories, setIncluded, exportStatus, exportFile,
    settings, saveSettings, savePdf, print,
  },
  buildReceipts,
  managementNo,
};
