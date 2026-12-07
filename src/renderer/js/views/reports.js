'use strict';

// 보고서 화면. 고치는 곳이 아니므로 이력 화면처럼 한 줄로 내려간다.

(function (R) {
  const { el, fill, segItem } = R.dom;
  const { format, feedback } = R;

  const api = R.api.reports;

  const TABS = [
    ['finance', '재정'],
    ['registry', '교적'],
    ['visits', '심방'],
  ];
  const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

  function percent(share) {
    return `${((share || 0) * 100).toFixed(1)}%`;
  }

  function bar(share) {
    const width = Math.max(0, Math.min(1, share || 0)) * 100;
    return el('div.rp-bar', {}, el('div.rp-bar-fill', { style: { width: `${width}%` } }));
  }

  function card(title, desc, body) {
    return el('div.card', {}, [
      el('div.card-title', { text: title }),
      desc ? el('div.card-desc', { text: desc }) : null,
      body,
    ]);
  }

  function summary(cells) {
    return el(
      'div.card.flush',
      {},
      el(
        'div.summary-bar.rp-summary',
        {},
        cells.map(([label, value, strong]) =>
          el(`div.summary-cell${strong ? '.balance' : ''}`, {}, [
            el('div.summary-label', { text: label }),
            el('div.summary-value', { text: value }),
          ])
        )
      )
    );
  }

  /** 이름 · 막대 · 값 · 비율 */
  function shareTable(rows, valueText, emptyText = '기록이 없습니다.') {
    if (!rows.length) return el('div.rp-empty', { text: emptyText });
    return el(
      'table.table.rp-table',
      {},
      el(
        'tbody',
        {},
        rows.map((row) =>
          el('tr', {}, [
            el('td.rp-label', {}, [
              el('span', { text: row.label }),
              row.note ? el('span.rp-note', { text: row.note }) : null,
            ]),
            el('td.rp-bar-cell', {}, bar(row.share)),
            el('td.rp-num', { text: valueText(row) }),
            el('td.rp-num.rp-muted', { text: percent(row.share) }),
          ])
        )
      )
    );
  }

  /** 추이: 칸 이름 · 막대(가장 큰 값 기준) · 값들 */
  function trendTable(head, rows, emptyText = '기록이 없습니다.') {
    if (!rows.length) return el('div.rp-empty', { text: emptyText });
    const max = Math.max(...rows.map((row) => row.value), 0);
    return el('table.table.rp-table', {}, [
      el('thead', {}, el('tr', {}, head.map((title, index) => el(index < 2 ? 'th' : 'th.rp-num', { text: title })))),
      el(
        'tbody',
        {},
        rows.map((row) =>
          el('tr', {}, [
            el('td.rp-label', { text: row.label }),
            el('td.rp-bar-cell', {}, bar(max > 0 ? row.value / max : 0)),
            ...row.cells.map((text, index) => el(`td.rp-num${index > 0 ? '.rp-muted' : ''}`, { text })),
          ])
        )
      ),
    ]);
  }

  function notes(lines) {
    return el('div.rp-notes', {}, lines.map((line) => el('div.field-hint', { text: line })));
  }

  // ── 탭별 내용 ───────────────────────────────────────

  function financeContent(data) {
    const categoryRow = (row) => ({
      label: row.name,
      note: [row.active ? '' : '사용 중지', `${format.number(row.count)}건`].filter(Boolean).join(' · '),
      share: row.share,
      total: row.total,
    });
    const trend =
      data.trend.mode === 'month'
        ? card(
            '월별 추이',
            `${data.period.year}년 · 막대는 수입입니다.`,
            trendTable(
              ['월', '', '수입', '지출', '잔액'],
              data.trend.rows.map((row) => ({
                label: `${row.month}월`,
                value: row.income,
                cells: [format.won(row.income), format.won(row.expense), format.won(row.balance)],
              }))
            )
          )
        : card(
            '날짜별 수입',
            `${data.period.label} · 수입이 있는 날만 보입니다.`,
            trendTable(
              ['날짜', '', '수입', '건수'],
              data.trend.rows.map((row) => ({
                label: row.day,
                value: row.income,
                cells: [format.won(row.income), `${format.number(row.count)}건`],
              })),
              '이 기간에는 수입 기록이 없습니다.'
            )
          );

    return [
      summary([
        ['수입', format.won(data.summary.income)],
        ['지출', format.won(data.summary.expense)],
        [`잔액 · ${data.period.label}`, format.won(data.summary.balance), true],
      ]),
      card('수입 항목별', null, shareTable(data.income.map(categoryRow), (row) => format.won(row.total))),
      card('지출 항목별', null, shareTable(data.expense.map(categoryRow), (row) => format.won(row.total))),
      trend,
      notes([
        '잔액은 이 기간의 수입에서 지출을 뺀 값입니다. 이월금은 들어 있지 않습니다.',
        '지금 열린 파일의 기록만 셉니다. 작년 이전 기록을 내보냈다면 그 기록은 사본 파일에 있습니다.',
      ]),
    ];
  }

  function registryContent(data) {
    const people = (row) => `${format.number(row.count)}명`;
    const groupCard = (title, rows) => card(title, '재적 성도 기준', shareTable(rows, people, '재적 성도가 없습니다.'));
    return [
      summary([
        ['전체 성도', `${format.number(data.total)}명`],
        ['재적', `${format.number(data.active)}명`, true],
        ['세대', `${format.number(data.households)}`],
        ['세례(재적 중)', `${format.number(data.baptized)}명`],
      ]),
      card('상태별', '전체 성도 기준', shareTable(data.statuses, people, '등록된 성도가 없습니다.')),
      groupCard('직분별', data.positions),
      groupCard('구역·부서별', data.districts),
      groupCard('성별', data.genders),
      groupCard('연령대별', data.ages),
      card(
        `${data.newRegistrations.year}년 신규 등록 · ${format.number(data.newRegistrations.count)}명`,
        '등록일 기준. 지금 상태와 관계없이 셉니다.',
        trendTable(
          ['월', '', '인원'],
          data.newRegistrations.byMonth.map((row) => ({
            label: `${row.month}월`,
            value: row.count,
            cells: [`${format.number(row.count)}명`],
          }))
        )
      ),
      notes([
        `${data.asOf} 기준 현황입니다. 이명·별세 날짜는 기록하지 않아 지난 시점의 인원은 알 수 없습니다.`,
        '비어 있는 값은 미입력으로 따로 셉니다.',
      ]),
    ];
  }

  function visitsContent(data) {
    return [
      summary([
        [`심방 · ${data.period.label}`, `${format.number(data.summary.count)}건`, true],
        ['만난 성도', `${format.number(data.summary.members)}명`],
      ]),
      card(
        '월별 추이',
        `${data.period.year}년`,
        trendTable(
          ['월', '', '건수', '성도'],
          data.byMonth.map((row) => ({
            label: `${row.month}월`,
            value: row.count,
            cells: [`${format.number(row.count)}건`, `${format.number(row.members)}명`],
          }))
        )
      ),
    ];
  }

  // ── 화면 ────────────────────────────────────────────

  function mount(container) {
    const now = new Date();
    let tab = 'finance';
    const period = { mode: 'year', year: now.getFullYear(), month: now.getMonth() + 1 };
    let ticket = 0; // 늦게 도착한 이전 응답이 새 화면을 덮지 않게 한다.

    const tabSeg = el('div.seg');
    const modeSeg = el('div.seg');
    const yearSelect = el('select.select', {
      onchange: () => {
        period.year = Number(yearSelect.value);
        reload();
      },
    });
    const monthSelect = el(
      'select.select',
      {
        onchange: () => {
          period.month = Number(monthSelect.value);
          reload();
        },
      },
      MONTHS.map((month) => el('option', { value: month, text: `${month}월` }))
    );
    const periodControls = el('div.rp-controls', {}, [modeSeg, yearSelect, monthSelect]);
    const content = el('div.rp-content');

    function paintControls(years) {
      fill(
        tabSeg,
        TABS.map(([name, label]) =>
          segItem(tab === name, label, () => {
            if (tab === name) return;
            tab = name;
            reload();
          })
        )
      );
      periodControls.style.display = tab === 'registry' ? 'none' : '';
      fill(modeSeg, [
        segItem(period.mode === 'month', '월', () => {
          if (period.mode === 'month') return;
          period.mode = 'month';
          reload();
        }),
        segItem(period.mode === 'year', '연', () => {
          if (period.mode === 'year') return;
          period.mode = 'year';
          reload();
        }),
      ]);
      monthSelect.style.display = period.mode === 'month' ? '' : 'none';
      monthSelect.value = String(period.month);
      if (years) {
        const list = years.includes(period.year) ? years : [period.year, ...years];
        fill(yearSelect, list.map((year) => el('option', { value: year, text: `${year}년` })));
      }
      yearSelect.value = String(period.year);
    }

    async function reload() {
      const mine = (ticket += 1);
      paintControls();
      try {
        let data;
        let body;
        if (tab === 'finance') {
          data = await api.finance({ period });
          body = financeContent(data);
        } else if (tab === 'registry') {
          data = await api.registry();
          body = registryContent(data);
        } else {
          data = await api.visits({ period });
          body = visitsContent(data);
        }
        if (mine !== ticket) return;
        paintControls(data.years);
        fill(content, body);
      } catch (error) {
        if (mine === ticket) feedback.failure(error);
      }
    }

    fill(
      container,
      el(
        'div.single',
        {},
        el('div.single-inner', {}, [
          el('div', {}, [
            el('div.detail-title', { text: '보고서' }),
            el('div.detail-subtitle', { text: '열린 파일의 기록을 모아 봅니다. 고치는 곳이 아닙니다.' }),
          ]),
          el('div.rp-head', {}, [tabSeg, periodControls]),
          content,
        ])
      )
    );

    reload();
    return {};
  }

  R.views = R.views || {};
  R.views.reports = { title: '보고서', requiresFile: true, mount };
})((window.Skywarden = window.Skywarden || {}));
