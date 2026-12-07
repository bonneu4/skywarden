'use strict';

// 대시보드. 교회 현황과 살펴볼 성도를 한 화면에 모아 본다. 아무것도 고치지 않는다.
// 이름을 누르면 교적 화면에서 그 성도가 열린다.

(function (R) {
  const { el, fill } = R.dom;
  const { format, feedback } = R;

  const api = R.api.dashboard;

  function untilText(days) {
    if (days === 0) return '오늘';
    if (days === 1) return '내일';
    return `${days}일 뒤`;
  }

  function monthDay(date) {
    return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
  }

  function signed(value) {
    return value > 0 ? `+${format.number(value)}` : value < 0 ? `−${format.number(-value)}` : '0';
  }

  function changeText(change) {
    if (change === null) return '';
    return change === 0 ? '지난 회차와 같음' : `지난 회차보다 ${signed(change)}명`;
  }

  function personLink(id, name) {
    return el('button.db-link', {
      type: 'button',
      text: name,
      title: '교적에서 열기',
      onclick: () => R.app.navigate('members', { memberId: id }),
    });
  }

  function card(title, desc, body) {
    return el('div.card', {}, [el('div.card-title', { text: title }), desc ? el('div.card-desc', { text: desc }) : null, body]);
  }

  function table(head, rows, emptyText) {
    if (!rows.length) return el('div.db-empty', { text: emptyText });
    return el('table.table.db-table', {}, [
      el('thead', {}, el('tr', {}, head.map((title) => el('th', { text: title })))),
      el('tbody', {}, rows),
    ]);
  }

  function section(title, children) {
    return el('div.db-section', {}, [el('div.db-section-title', { text: title }), ...children]);
  }

  // ── 현황 ──────────────────────────────────────────────

  function tile(label, value, sub, view) {
    return el('button.db-tile', { type: 'button', onclick: () => R.app.navigate(view) }, [
      el('div.db-tile-label', { text: label }),
      el('div.db-tile-value', { text: value }),
      el('div.db-tile-sub', { text: sub || ' ' }),
    ]);
  }

  function tiles(data) {
    const { members, attendance, money } = data;
    const latest = attendance
      ? tile(
          `최근 출석 · ${attendance.serviceName}`,
          `${format.number(attendance.headcount)}명`,
          format.join([
            monthDay(attendance.heldOn),
            changeText(attendance.change),
          ]),
          'attendance'
        )
      : tile('최근 출석', '—', '출석 기록이 아직 없습니다.', 'attendance');

    return el('div.db-tiles', {}, [
      tile(
        '재적 성도',
        `${format.number(members.active)}명`,
        format.join([
          members.households ? `${format.number(members.households)}세대` : '',
          `${members.year}년 새 등록 ${format.number(members.joined)}명`,
        ]),
        'members'
      ),
      latest,
      tile(`${money.label} 수입`, format.won(money.month.income), `지난달 ${format.won(money.last.income)}`, 'finance'),
      tile(`${money.label} 지출`, format.won(money.month.expense), `잔액 ${format.won(money.month.balance)}`, 'finance'),
    ]);
  }

  // ── 돌봄 ──────────────────────────────────────────────

  function birthdayCard(data) {
    const { days, rows } = data.birthdays;
    return card(
      `다가오는 생일 · ${format.number(rows.length)}명`,
      `오늘부터 ${days}일 안에 생일인 재적 성도입니다. 범위는 설정에서 바꿉니다.`,
      table(
        ['언제', '이름', '나이', '구역', '연락처'],
        rows.map((row) =>
          el(`tr${row.until === 0 ? '.db-today' : ''}`, {}, [
            el('td.db-when', {}, [el('span', { text: untilText(row.until) }), el('span.db-sub', { text: monthDay(row.date) })]),
            el('td', {}, personLink(row.id, row.name)),
            el('td', { text: `만 ${row.age}세` }),
            el('td', { text: row.district || '—' }),
            el('td.selectable', { text: row.phone || '—' }),
          ])
        ),
        `${days}일 안에 생일인 성도가 없습니다.`
      )
    );
  }

  function absenceCard(data) {
    const absence = data.absence;
    if (!absence.ready) return card('연속 결석', absence.reason, null);
    return card(
      `연속 결석 · ${format.number(absence.rows.length)}명`,
      `${absence.serviceName} 최근 ${absence.count}회(${absence.from} ~ ${absence.to}) 동안 체크가 없는 재적 성도입니다. 기준은 설정의 '연속 결석 기준'에서 바꿉니다.`,
      table(
        ['이름', '구역', '마지막 출석', '연락처'],
        absence.rows.map((row) =>
          el('tr', {}, [
            el('td', {}, personLink(row.id, row.name)),
            el('td', { text: row.district || '—' }),
            el('td', { text: row.last_attended || '기록 없음' }),
            el('td.selectable', { text: row.phone || '—' }),
          ])
        ),
        '연속으로 결석한 성도가 없습니다.'
      )
    );
  }

  // ── 최근 기록 ─────────────────────────────────────────

  function trendCard(attendance) {
    if (!attendance) {
      return card('최근 출석 추이', null, el('div.db-empty', { text: '출석 기록이 생기면 여기에 추이가 보입니다.' }));
    }
    const peak = Math.max(...attendance.trend.map((row) => row.headcount), 1);
    const last = attendance.trend.length - 1;
    return card(
      `${attendance.serviceName} 최근 ${attendance.trend.length}회`,
      '총원 기준입니다. 가장 최근 회차는 보라색입니다.',
      el(
        'div.db-bars',
        {},
        attendance.trend.map((row, index) =>
          el(`div.db-bar-row${index === last ? '.is-latest' : ''}`, {}, [
            el('div.db-bar-label', { text: monthDay(row.held_on) }),
            el('div.db-bar', {}, el('div.db-bar-fill', { style: { width: `${(row.headcount / peak) * 100}%` } })),
            el('div.db-bar-value', { text: `${format.number(row.headcount)}명` }),
          ])
        )
      )
    );
  }

  function visitsCard(visits) {
    const body = visits.length
      ? el(
          'div.db-list',
          {},
          visits.map((row) =>
            el('div.db-item', {}, [
              el('div.db-item-head', {}, [personLink(row.memberId, row.name), el('span.db-item-meta', { text: row.visitedOn })]),
              row.preview ? el('div.db-item-text', { text: row.preview }) : null,
            ])
          )
        )
      : el('div.db-empty', { text: '심방 기록이 아직 없습니다.' });
    return card('최근 심방', '가장 최근에 남긴 기록입니다.', body);
  }

  function activityCard(rows) {
    const body = rows.length
      ? el(
          'div.db-list',
          {},
          rows.map((row) =>
            el('div.db-item', {}, [
              el('div.db-item-head', {}, [
                el('span.badge', { text: format.domainLabel(row.domain) }),
                el('span.db-item-meta', { text: format.stamp(row.logged_at) }),
              ]),
              el('div.db-item-text', { text: row.description }),
            ])
          )
        )
      : el('div.db-empty', { text: '아직 남은 이력이 없습니다.' });
    return card('최근 이력', null, [
      body,
      el('div.db-foot', {}, el('button.btn.btn-sm', { type: 'button', text: '이력 전체 보기', onclick: () => R.app.navigate('activity') })),
    ]);
  }

  function mount(container) {
    const content = el('div.db-content');
    const subtitle = el('div.detail-subtitle', { text: '교회 현황과 살펴볼 성도를 한눈에 봅니다.' });
    fill(
      container,
      el(
        'div.single',
        {},
        el('div.single-inner', {}, [el('div', {}, [el('div.detail-title', { text: '대시보드' }), subtitle]), content])
      )
    );

    (async () => {
      try {
        const data = await api.board();
        subtitle.textContent = `${data.asOf} 기준. 교회 현황과 살펴볼 성도를 한눈에 봅니다.`;
        fill(content, [
          tiles(data),
          section('돌봄', [birthdayCard(data), absenceCard(data)]),
          el('div.db-pair', {}, [trendCard(data.attendance), visitsCard(data.visits)]),
          activityCard(data.activity),
        ]);
      } catch (error) {
        feedback.failure(error);
      }
    })();

    return {};
  }

  R.views = R.views || {};
  R.views.dashboard = { title: '대시보드', requiresFile: true, mount };
})((window.Skywarden = window.Skywarden || {}));
