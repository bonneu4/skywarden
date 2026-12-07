'use strict';

// 기부금영수증 화면. 헌금자 정리 → 연간 내역(종이 영수증) → 작업용 파일 순으로 쓴다.

(function (R) {
  const { el, fill, availability, segItem } = R.dom;
  const { format, feedback } = R;

  const api = R.api.receipts;

  const TABS = [
    ['names', '헌금자 정리'],
    ['annual', '연간 내역'],
    ['file', '작업용 파일'],
  ];

  function card(title, desc, body) {
    return el('div.card', {}, [el('div.card-title', { text: title }), desc ? el('div.card-desc', { text: desc }) : null, body]);
  }

  function table(head, rows, emptyText) {
    if (!rows.length) return el('div.rc-empty', { text: emptyText });
    return el('table.table.rc-table', {}, [
      el('thead', {}, el('tr', {}, head.map(([title, numeric]) => el(numeric ? 'th.rc-num' : 'th', { text: title })))),
      el('tbody', {}, rows),
    ]);
  }

  function summary(cells) {
    return el(
      'div.card.flush',
      {},
      el(
        'div.summary-bar.rc-summary',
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

  function notes(lines) {
    return el('div.rc-notes', {}, lines.map((line) => el('div.field-hint', { text: line })));
  }

  /** 헌금자 이름을 이을 성도를 고르는 창 */
  async function chooseMember(item) {
    const choices = await api.memberChoices({ name: item.name });
    if (!choices.length) {
      await feedback.alert({ title: '성도가 없습니다', message: '교적에 성도를 먼저 등록하세요.' });
      return null;
    }
    const search = el('input.search-input', { type: 'search', placeholder: '이름 · 구역 찾기' });
    const select = el('select.select.rc-pick', { size: 9 });
    const error = el('div.field-hint');
    function paint() {
      const term = search.value.trim();
      const keep = select.value;
      fill(
        select,
        choices
          .filter((row) => !term || row.name.includes(term) || (row.district || '').includes(term))
          .map((row) =>
            el('option', {
              value: row.id,
              text: format.join([row.name, row.district, row.status === '재적' ? '' : row.status]),
            })
          )
      );
      // 같은 이름일 때만 미리 고른다. 다른 사람에게 잘못 잇지 않게, 아니면 직접 고르게 한다.
      select.value = keep;
      if (!select.value) select.selectedIndex = choices[0] && choices[0].name === item.name && !term ? 0 : -1;
    }
    search.addEventListener('input', paint);
    paint();
    return feedback.openModal({
      title: `'${item.name}' 헌금자를 성도에 잇기`,
      wide: true,
      body: el('div.field-grid.one', {}, [
        el('div.field-hint', {
          text:
            item.sameName > 1
              ? `같은 이름의 성도가 ${item.sameName}명입니다. 구역을 보고 고르세요.`
              : item.sameName === 1
                ? '같은 이름의 성도를 미리 골라 두었습니다. 맞는지 확인하세요.'
                : '같은 이름의 성도가 없습니다. 이을 성도를 직접 고르세요.',
        }),
        search,
        select,
        error,
      ]),
      actions: [
        { label: '취소', value: null },
        {
          label: '잇기',
          primary: true,
          resolve: () => {
            if (!select.value) {
              error.textContent = '성도를 고르세요.';
              return undefined;
            }
            return Number(select.value);
          },
        },
      ],
    });
  }

  function mount(container, context) {
    let tab = 'names';
    let year = new Date().getFullYear() - 1; // 영수증은 보통 지난해 것을 낸다.
    let ticket = 0;

    const tabSeg = el('div.seg');
    const yearSelect = el('select.select', {
      onchange: () => {
        year = Number(yearSelect.value);
        reload();
      },
    });
    const content = el('div.rc-content');

    fill(
      container,
      el(
        'div.single',
        {},
        el('div.single-inner', {}, [
          el('div', {}, [
            el('div.detail-title', { text: '기부금영수증' }),
            el('div.detail-subtitle', { text: '하늘지기는 주민등록번호를 받지도 저장하지도 않습니다. 영수증과 작업용 파일의 그 칸은 비워 둡니다.' }),
          ]),
          el('div.rc-head', {}, [tabSeg, el('div.rc-controls', {}, yearSelect)]),
          content,
        ])
      )
    );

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
      yearSelect.style.display = tab === 'names' ? 'none' : '';
      if (years) {
        const list = years.includes(year) ? years : [year, ...years];
        fill(yearSelect, list.sort((a, b) => b - a).map((value) => el('option', { value, text: `${value}년` })));
      }
      yearSelect.value = String(year);
    }

    // ── 헌금자 정리 ─────────────────────────────────────

    function namesContent(list) {
      const open = list.filter((item) => !item.linked);
      const linked = list.filter((item) => item.linked);

      async function doLink(item) {
        const memberId = await chooseMember(item);
        if (!memberId) return;
        try {
          await api.link({ name: item.name, memberId });
          feedback.toast('이었습니다.');
          reload();
        } catch (error) {
          feedback.failure(error);
        }
      }

      async function doUnlink(item) {
        const yes = await feedback.confirm({
          title: '잇기를 풀까요?',
          message: `'${item.name}' 헌금이 ${item.linked.name} 성도의 합계에서 빠집니다.\n재정 기록은 그대로입니다.`,
          confirmLabel: '풀기',
        });
        if (!yes) return;
        try {
          await api.unlink({ name: item.name });
          feedback.toast('풀었습니다.');
          reload();
        } catch (error) {
          feedback.failure(error);
        }
      }

      const nameRow = (item, action) =>
        el('tr', {}, [
          el('td', {}, [
            el('div', { text: item.name }),
            item.sameName > 1 ? el('div.field-hint', { text: `같은 이름의 성도 ${item.sameName}명` }) : null,
          ]),
          el('td.rc-num', { text: `${format.number(item.count)}건` }),
          el('td.rc-num', { text: format.won(item.total) }),
          el('td.rc-muted', { text: item.firstOn === item.lastOn ? item.firstOn : `${item.firstOn} ~ ${item.lastOn}` }),
          el('td', { text: item.linked ? format.join([item.linked.name, item.linked.district]) : '—' }),
          el('td.rc-actions', {}, action),
        ]);

      return [
        card(
          `이어지지 않은 헌금자 · ${format.number(open.length)}명`,
          '재정에 적힌 헌금자 이름 가운데 성도와 이어지지 않은 이름입니다. 이어야 연간 합계와 영수증에 들어갑니다. 재정 기록은 고치지 않습니다.',
          table(
            [['이름'], ['건수', true], ['합계', true], ['기간'], ['성도'], ['']],
            open.map((item) => nameRow(item, el('button.btn.btn-sm.btn-primary', { type: 'button', text: '성도에 잇기', onclick: () => doLink(item) }))),
            '모든 헌금자가 성도와 이어져 있습니다.'
          )
        ),
        card(
          `이 화면에서 이은 헌금자 · ${format.number(linked.length)}명`,
          null,
          table(
            [['이름'], ['건수', true], ['합계', true], ['기간'], ['성도'], ['']],
            linked.map((item) =>
              nameRow(item, [
                el('button.btn.btn-sm', { type: 'button', text: '바꾸기', onclick: () => doLink(item) }),
                el('button.btn.btn-sm.btn-quiet', { type: 'button', text: '풀기', onclick: () => doUnlink(item) }),
              ])
            ),
            '아직 이은 헌금자가 없습니다.'
          )
        ),
        notes(['재정 화면에서 헌금자를 성도 이름 그대로 적으면 저절로 이어집니다. 동명이인은 여기서 골라 이으세요.']),
      ];
    }

    // ── 연간 내역 · 종이 영수증 ───────────────────────────

    function annualContent(data, status) {
      const issued = el('input.input.rc-date', { type: 'date', value: format.today() });
      const reason = el('div.field-hint');
      const pdfAll = el('button.btn.btn-primary', { type: 'button', text: '모두 PDF로 저장' });
      const printAll = el('button.btn', { type: 'button', text: '모두 인쇄' });
      const blocked = status.missing.length
        ? `설정에서 ${status.missing.join('·')}을(를) 먼저 적으세요.`
        : `${data.year}년에 영수증을 낼 성도가 없습니다.`;
      availability(pdfAll, status.ready, blocked, reason);
      availability(printAll, status.ready, blocked);

      async function run(kind, memberIds) {
        try {
          const payload = { year: data.year, issuedOn: issued.value, memberIds };
          if (kind === 'pdf') {
            const result = await api.savePdf(payload);
            if (result.canceled) return;
            feedback.toast(`영수증 ${result.count}장을 저장했습니다.`);
          } else {
            const result = await api.print(payload);
            if (result.printed) feedback.toast(`영수증 ${result.count}장을 인쇄로 보냈습니다.`);
          }
        } catch (error) {
          feedback.failure(error);
        }
      }
      pdfAll.addEventListener('click', () => run('pdf'));
      printAll.addEventListener('click', () => run('print'));

      const s = data.summary;
      return [
        summary([
          ['영수증 대상 헌금', format.won(s.total)],
          [`성도 ${format.number(s.donors)}명`, format.won(s.donorTotal), true],
          [`이어지지 않은 이름 ${format.number(s.unlinkedNames)}개`, format.won(s.unlinkedTotal)],
          [`무기명 ${format.number(s.anonymousCount)}건`, format.won(s.anonymousTotal)],
        ]),
        card(
          '종이 영수증',
          '법정 서식(법인세법 시행규칙 별지 제63호의3서식) 앞쪽입니다. 한 사람에 한 장, 기부내용은 한 해 합계 한 줄(코드 41 · 금전)입니다. 주민등록번호와 서명은 손으로 채웁니다.',
          el('div', {}, [
            el('div.button-row', {}, [el('label.field-label.rc-inline', { text: '발급일' }), issued, pdfAll, printAll]),
            reason,
          ])
        ),
        card(
          `성도별 합계 · ${data.year}년`,
          data.excluded.length ? `영수증에서 뺀 헌금 종류: ${data.excluded.join(', ')}` : null,
          table(
            [['관리번호'], ['이름'], ['건수', true], ['합계', true], ['']],
            data.donors.map((donor) => {
              const pdfOne = el('button.btn.btn-sm', { type: 'button', text: 'PDF', onclick: () => run('pdf', [donor.id]) });
              const printOne = el('button.btn.btn-sm.btn-quiet', { type: 'button', text: '인쇄', onclick: () => run('print', [donor.id]) });
              availability(pdfOne, status.missing.length === 0, blocked);
              availability(printOne, status.missing.length === 0, blocked);
              return el('tr', {}, [
                el('td.rc-muted', { text: donor.managementNo }),
                el('td', {}, [
                  el('div', {}, [
                    el('span', { text: donor.name }),
                    donor.status !== '재적' ? el('span.badge.muted.rc-badge', { text: donor.status }) : null,
                    donor.district ? el('span.rc-note', { text: donor.district }) : null,
                  ]),
                  el('div.field-hint', { text: donor.categories.map((item) => `${item.name} ${format.won(item.amount)}`).join(' · ') }),
                ]),
                el('td.rc-num', { text: `${format.number(donor.count)}건` }),
                el('td.rc-num.rc-strong', { text: format.won(donor.total) }),
                el('td.rc-actions', {}, [pdfOne, printOne]),
              ]);
            }),
            '이 해에는 성도와 이어진 영수증 대상 헌금이 없습니다.'
          )
        ),
        data.unlinked.length
          ? card(
              '이어지지 않은 이름',
              '헌금자 정리 탭에서 성도에 이으면 합계와 영수증에 들어갑니다.',
              table(
                [['이름'], ['건수', true], ['합계', true]],
                data.unlinked.map((item) =>
                  el('tr', {}, [
                    el('td', { text: item.name }),
                    el('td.rc-num', { text: `${format.number(item.count)}건` }),
                    el('td.rc-num', { text: format.won(item.total) }),
                  ])
                ),
                ''
              )
            )
          : null,
        notes([
          '전자기부금영수증(홈택스)으로 이미 발급한 성도에게는 종이 영수증을 다시 내지 마세요. 서식의 유의사항입니다.',
          '주소는 교적의 주소를 씁니다. 일련번호는 연도와 관리번호라 다시 뽑아도 같습니다.',
        ]),
      ];
    }

    // ── 작업용 파일 ─────────────────────────────────────

    function fileContent(status) {
      const saveButton = el('button.btn.btn-primary', { type: 'button', text: '작업용 파일 저장' });
      const reason = el('div.field-hint');
      availability(saveButton, status.donors > 0, `${status.year}년에는 성도와 이어진 영수증 대상 헌금이 없습니다.`, reason);
      saveButton.addEventListener('click', async () => {
        try {
          const result = await api.exportFile({ year: status.year });
          if (result.canceled) return;
          feedback.toast('저장했습니다.');
          await feedback.alert({
            title: '작업용 파일을 저장했습니다',
            message: `${result.path}\n성도 ${result.donors}명 · ${result.rows}줄\n\n주민등록번호 칸을 채운 뒤 홈택스 일괄발급 서식에 옮겨 붙이세요.\n다 쓴 파일은 주민등록번호가 담겨 있으니 안전하게 지우세요.`,
          });
        } catch (error) {
          feedback.failure(error);
        }
      });

      return [
        summary([
          ['담을 성도', `${format.number(status.donors)}명`, true],
          ['줄 수(성도·날짜별)', `${format.number(status.rows)}줄`],
          ['합계', format.won(status.donorTotal)],
        ]),
        card(
          '홈택스 전자기부금영수증용 작업 파일',
          '홈택스에 바로 올리는 파일이 아닙니다. 홈택스에서 받은 일괄발급 서식에 옮겨 붙이는 재료입니다. 같은 날 여러 건은 합쳐 한 줄로 적습니다.',
          el('div', {}, [
            el('div.rc-columns', {}, status.columns.map((name) => el('span.badge', { text: name }))),
            el('div.button-row.rc-gap', {}, saveButton),
            reason,
          ])
        ),
        status.unlinkedNames || status.anonymousTotal
          ? notes([
              status.unlinkedNames
                ? `이어지지 않은 이름 ${status.unlinkedNames}개(${format.won(status.unlinkedTotal)})는 빠집니다. 헌금자 정리 탭에서 이으세요.`
                : '',
              status.anonymousTotal ? `무기명 헌금 ${format.won(status.anonymousTotal)}은 빠집니다.` : '',
            ].filter(Boolean))
          : null,
        notes([
          '주민등록번호 칸은 비어 있습니다. 엑셀에서 채우고, 관리번호로 따로 보관하는 명단과 맞춰 보세요.',
          '기부일자는 20251231 처럼 여덟 자리입니다. 서식과 다르면 맞춰 바꾸세요.',
          '코드 41(종교단체 기부금)과 근거법령 405는 법정 서식 작성방법에 따른 값입니다.',
          '직전 연도 발급 합계가 3억 원을 넘는 단체는 다음 해 1월 10일까지 전자 발급해야 합니다.',
        ]),
      ];
    }

    async function reload() {
      const mine = (ticket += 1);
      paintControls();
      try {
        let body;
        let years = null;
        if (tab === 'names') {
          body = namesContent(await api.names());
        } else if (tab === 'annual') {
          const data = await api.annual({ year });
          year = data.year;
          years = data.years;
          body = annualContent(data, data.print);
        } else {
          const status = await api.exportStatus({ year });
          year = status.year;
          years = status.years;
          body = fileContent(status);
        }
        if (mine !== ticket) return;
        paintControls(years);
        fill(content, body);
      } catch (error) {
        if (mine === ticket) feedback.failure(error);
      }
    }

    reload();
    return {};
  }

  R.views = R.views || {};
  R.views.receipts = { title: '기부금영수증', requiresFile: true, mount };
})((window.Skywarden = window.Skywarden || {}));
