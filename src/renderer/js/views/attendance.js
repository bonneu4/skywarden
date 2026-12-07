'use strict';

// 출석 화면. 재정과 같은 3분할이고, 회차를 고르지 않았을 때 오른쪽 창에 통계를 보여 준다.

(function (R) {
  const { el, fill, availability, debounce, segItem } = R.dom;
  const { format, feedback } = R;

  const api = R.api.attendance;

  const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);
  const AUTO_HINT = '개인 체크가 있으면 체크 수 + 방문자 수로 정해집니다.';
  const MANUAL_HINT = '체크 없이 인원수만 남길 때 직접 적습니다. 방문자도 포함합니다.';

  function people(value) {
    return `${format.number(value)}명`;
  }

  function percent(share) {
    return `${((share || 0) * 100).toFixed(1)}%`;
  }

  function bar(share) {
    const width = Math.max(0, Math.min(1, share || 0)) * 100;
    return el('div.at-bar', {}, el('div.at-bar-fill', { style: { width: `${width}%` } }));
  }

  function card(title, desc, body) {
    return el('div.card', {}, [el('div.card-title', { text: title }), desc ? el('div.card-desc', { text: desc }) : null, body]);
  }

  function table(head, rows, emptyText) {
    if (!rows.length) return el('div.at-empty', { text: emptyText });
    return el('table.table.at-table', {}, [
      el('thead', {}, el('tr', {}, head.map(([title, numeric]) => el(numeric ? 'th.at-num' : 'th', { text: title })))),
      el('tbody', {}, rows),
    ]);
  }

  function statsPane(data) {
    const service = data.services.find((row) => row.id === data.serviceId);
    const serviceName = service ? service.name : '';

    const summaryCard = card(
      '예배별 요약',
      data.period.label,
      table(
        [['예배'], ['회차', true], ['평균', true], ['최고', true], ['최저', true]],
        data.byService.map((row) =>
          el('tr', {}, [
            el('td', { text: `${row.name}${row.active ? '' : ' (사용 중지)'}` }),
            el('td.at-num', { text: `${row.sessions}회` }),
            el('td.at-num.at-strong', { text: people(row.average) }),
            el('td.at-num', { text: people(row.highest) }),
            el('td.at-num', { text: people(row.lowest) }),
          ])
        ),
        '이 기간에는 출석 기록이 없습니다.'
      )
    );

    const trendRows = data.trend.mode === 'month'
      ? data.trend.rows.map((row) => ({ label: `${row.month}월`, value: row.average, cells: [people(row.average), `${row.sessions}회`] }))
      : data.trend.rows.map((row) => ({ label: row.held_on, value: row.headcount, cells: [people(row.headcount)] }));
    const max = Math.max(0, ...trendRows.map((row) => row.value));
    const trendCard = card(
      `${serviceName} 추이`,
      data.trend.mode === 'month' ? `${data.period.year}년 · 달마다 평균 총원` : `${data.period.label} · 회차별 총원`,
      table(
        data.trend.mode === 'month' ? [['월'], [''], ['평균', true], ['회차', true]] : [['날짜'], [''], ['총원', true]],
        trendRows.map((row) =>
          el('tr', {}, [
            el('td.at-label', { text: row.label }),
            el('td.at-bar-cell', {}, bar(max > 0 ? row.value / max : 0)),
            ...row.cells.map((text, index) => el(`td.at-num${index > 0 ? '.at-muted' : ''}`, { text })),
          ])
        ),
        '이 기간에는 이 예배의 기록이 없습니다.'
      )
    );

    const rate = data.rate;
    const rateCard = card(
      `${serviceName} 출석률`,
      rate && rate.checkedSessions
        ? `개인 체크를 한 ${rate.checkedSessions}회(전체 ${rate.sessions}회 중) · 지금 재적 ${people(data.activeTotal)} 기준`
        : '개인 체크를 한 회차가 없어 출석률을 셀 수 없습니다.',
      rate && rate.checkedSessions
        ? el('div', {}, [
            el('div.at-big', { text: percent(rate.average) }),
            table(
              [['구역'], [''], ['출석률', true], ['재적', true]],
              data.districts.map((row) =>
                el('tr', {}, [
                  el('td.at-label', { text: row.label }),
                  el('td.at-bar-cell', {}, bar(row.share)),
                  el('td.at-num', { text: percent(row.share) }),
                  el('td.at-num.at-muted', { text: people(row.members) }),
                ])
              ),
              '재적 성도가 없습니다.'
            ),
          ])
        : null
    );

    const absence = data.absence;
    const absenceCard = card(
      '연속 결석',
      absence.ready
        ? `${absence.serviceName} 최근 ${absence.count}회(${absence.from} ~ ${absence.to}) 동안 체크가 없는 재적 성도 ${people(absence.rows.length)} · 기준은 설정에서 바꿉니다.`
        : absence.reason,
      absence.ready
        ? table(
            [['이름'], ['구역'], ['마지막 출석'], ['연락처']],
            absence.rows.map((row) =>
              el('tr', {}, [
                el('td', { text: row.name }),
                el('td', { text: row.district || '—' }),
                el('td', { text: row.last_attended || '기록 없음' }),
                el('td.selectable', { text: row.phone || '—' }),
              ])
            ),
            '연속으로 결석한 성도가 없습니다.'
          )
        : null
    );

    return el('div.detail-scroll', {}, [
      el(
        'div.detail-head',
        {},
        el('div', {}, [
          el('div.detail-title', { text: '출석 통계' }),
          el('div.detail-subtitle', { text: `${data.period.label} · 회차를 고르면 그 회차가 열립니다.` }),
        ])
      ),
      el('div.at-content', {}, [
        data.byService.length > 1 ? summaryCard : null,
        trendCard,
        rateCard,
        absenceCard,
        el('div.at-notes', {}, [
          el('div.field-hint', { text: '출석률과 연속 결석은 개인 체크를 한 회차만 셉니다. 재적 인원과 구역은 지금 기준입니다.' }),
          el('div.field-hint', { text: '연속 결석은 기간 선택과 관계없이 오늘까지의 기록으로 셉니다.' }),
        ]),
      ]),
    ]);
  }

  function mount(container, context) {
    const now = new Date();
    const period = { mode: 'month', year: now.getFullYear(), month: now.getMonth() + 1 };

    // ── 기간 선택 ────────────────────────────────────────

    function periodControls(onChange) {
      const modeSeg = el('div.seg');
      const yearSelect = el('select.select', {
        onchange: () => {
          period.year = Number(yearSelect.value);
          onChange();
        },
      });
      const monthSelect = el(
        'select.select',
        {
          onchange: () => {
            period.month = Number(monthSelect.value);
            onChange();
          },
        },
        MONTHS.map((month) => el('option', { value: month, text: `${month}월` }))
      );
      function paint(years) {
        fill(modeSeg, [
          segItem(period.mode === 'month', '월', () => {
            if (period.mode === 'month') return;
            period.mode = 'month';
            onChange();
          }),
          segItem(period.mode === 'year', '연', () => {
            if (period.mode === 'year') return;
            period.mode = 'year';
            onChange();
          }),
        ]);
        monthSelect.style.display = period.mode === 'month' ? '' : 'none';
        monthSelect.value = String(period.month);
        if (years) {
          const list = years.includes(period.year) ? years : [period.year, ...years];
          fill(yearSelect, list.sort((a, b) => b - a).map((year) => el('option', { value: year, text: `${year}년` })));
        }
        yearSelect.value = String(period.year);
      }
      return { el: [modeSeg, yearSelect, monthSelect], paint };
    }

    // ── 기록 ────────────────────────────────────────────

    function mountRecords() {
      let services = [];
      let currentRecord = null;
      let draft = false;

      const view = R.splitView.create({
        searchPlaceholder: '예배 · 비고 검색',
        createLabel: '+ 새 회차 등록',
        createTip: `새 회차 (${context.modifierLabel}+N)`,
        emptyText: '이 기간에는 출석 기록이 없습니다.',
        filters: [{ name: 'service', label: '예배', options: [{ value: '', label: '예배 전체' }] }],
        renderRow: (row) => [
          el('div.row-main', {}, [
            el('div.row-title', { text: format.join([row.held_on, row.service_name]) }),
            el('div.row-meta', {
              text: row.checked_count
                ? format.join([`개인 체크 ${people(row.checked_count)}`, row.visitor_count ? `방문자 ${people(row.visitor_count)}` : '', row.note])
                : format.join(['인원수만', row.note]),
            }),
          ]),
          el('div.row-amount.income', { text: people(row.headcount) }),
        ],
        onChange: () => reload({ keepSelection: true }),
        onCreate: () => startDraft(),
        onSelect: (id) => openRecord(id),
        isDirty: () => Boolean(currentRecord && currentRecord.controls && currentRecord.controls.isDirty()),
      });
      fill(container, view.el);

      const controls = periodControls(() => reload());
      const summaryBar = el('div.summary-bar');
      fill(view.headerSlot, [el('div.period-bar', {}, controls.el), summaryBar]);

      function serviceOptions({ includeAll = false, current: keep = null } = {}) {
        const list = services
          .filter((row) => includeAll || row.active || row.id === keep)
          .map((row) => ({ value: row.id, label: `${row.name}${row.active ? '' : ' (사용 중지)'}` }));
        return includeAll ? [{ value: '', label: '예배 전체' }, ...list] : list;
      }

      async function reload(opts = {}) {
        try {
          const data = await api.view({
            period,
            serviceId: Number(view.filter('service') || 0),
            query: view.query(),
          });
          services = data.services;
          const chosen = view.filter('service');
          view.setFilterOptions('service', serviceOptions({ includeAll: true }));
          if (chosen) view.listPane.querySelector('.filter-bar select').value = chosen;
          const multiple = services.filter((row) => row.active || row.used_count > 0).length > 1;
          view.listPane.querySelector('.filter-bar').style.display = multiple ? '' : 'none';
          period.mode = data.period.mode;
          period.year = data.period.year;
          period.month = data.period.month;
          controls.paint(data.years);
          fill(summaryBar, [
            el('div.summary-cell', {}, [el('div.summary-label', { text: '회차' }), el('div.summary-value', { text: `${data.summary.sessions}회` })]),
            el('div.summary-cell.balance', {}, [
              el('div.summary-label', { text: `평균 총원 · ${data.period.label}` }),
              el('div.summary-value', { text: people(data.summary.average) }),
            ]),
          ]);
          view.setRows(data.rows, { keepSelection: opts.keepSelection === true && !draft });
          if (!draft && view.selectedId === null) showEmpty();
        } catch (error) {
          feedback.failure(error);
        }
      }

      /** 고른 회차가 없을 때의 오른쪽 창. 목록과 같은 기간·예배의 통계를 보여 준다. */
      async function showEmpty() {
        currentRecord = null;
        const isCurrent = view.claimDetail();
        try {
          const data = await api.statistics({ period, serviceId: Number(view.filter('service') || 0) });
          if (isCurrent()) view.showDetail(statsPane(data));
        } catch (error) {
          if (isCurrent()) feedback.failure(error);
        }
      }

      async function backToStats() {
        if (!(await view.confirmLeave())) return;
        draft = false;
        view.select(null, { silent: true });
        showEmpty();
      }

      function renderDetail(record) {
        currentRecord = record;
        draft = !record.id;
        const original = [...record.member_ids].sort((a, b) => a - b);
        const selected = new Set(record.member_ids);

        const saveButton = el('button.btn.btn-primary', { type: 'button', text: draft ? '등록' : '저장' });
        const revertButton = el('button.btn', { type: 'button', text: '되돌리기' });
        const deleteButton = el('button.btn.btn-danger', { type: 'button', text: '삭제' });
        const reason = el('div.action-reason');

        const form = R.form.create({
          onDirtyChange: refreshActions,
          fields: [
            { name: 'held_on', label: '날짜', type: 'date' },
            { name: 'service_id', label: '예배', type: 'select', options: serviceOptions({ current: record.service_id }) },
            { name: 'visitor_count', label: '방문자 수', type: 'number', hint: '등록하지 않은 사람' },
            { name: 'headcount', label: '총원', type: 'number', hint: MANUAL_HINT },
            { name: 'note', label: '비고', wide: true },
          ],
        });

        // ── 개인별 체크 ──
        const searchInput = el('input.search-input', { type: 'search', placeholder: '이름 · 구역 찾기' });
        const countLabel = el('div.field-hint');
        const clearButton = el('button.btn.btn-sm', { type: 'button', text: '체크 모두 해제' });
        const rosterBox = el('div.at-roster');

        function marksChanged() {
          const now = [...selected].sort((a, b) => a - b);
          return now.length !== original.length || now.some((id, index) => id !== original[index]);
        }

        function isDirty() {
          return form.isDirty() || marksChanged();
        }

        function applyHeadcountRule() {
          const visitors = Math.max(0, Math.trunc(Number(form.control('visitor_count').value) || 0));
          if (selected.size) {
            form.control('headcount').value = selected.size + visitors;
            form.setDisabled('headcount', true, AUTO_HINT);
          } else {
            form.setDisabled('headcount', false);
          }
          countLabel.textContent = selected.size
            ? `체크 ${people(selected.size)} + 방문자 ${people(visitors)} = 총원 ${people(selected.size + visitors)}`
            : '체크한 사람이 없습니다. 총원을 직접 적습니다.';
          availability(clearButton, selected.size > 0, '체크한 사람이 없습니다.');
        }

        function paintRoster() {
          const term = searchInput.value.trim();
          const groups = new Map();
          record.roster.forEach((member) => {
            const district = member.district || '구역 미입력';
            if (term && !member.name.includes(term) && !district.includes(term)) return;
            if (!groups.has(district)) groups.set(district, []);
            groups.get(district).push(member);
          });
          if (!groups.size) {
            fill(rosterBox, el('div.field-hint', { text: term ? '찾는 성도가 없습니다.' : '재적 성도가 없습니다.' }));
            return;
          }
          fill(
            rosterBox,
            [...groups.entries()].map(([district, list]) =>
              el('div.at-group', {}, [
                el('div.at-group-title', {
                  text: `${district} · ${list.filter((member) => selected.has(member.id)).length}/${list.length}`,
                }),
                el(
                  'div.at-group-list',
                  {},
                  list.map((member) =>
                    el('label.at-member', {}, [
                      el('input', {
                        type: 'checkbox',
                        checked: selected.has(member.id),
                        onchange: (event) => {
                          if (event.target.checked) selected.add(member.id);
                          else selected.delete(member.id);
                          applyHeadcountRule();
                          paintRoster();
                          refreshActions();
                        },
                      }),
                      el('span', { text: member.name }),
                      member.status !== '재적' ? el('span.badge.muted', { text: member.status }) : null,
                    ])
                  )
                ),
              ])
            )
          );
        }

        searchInput.addEventListener('input', debounce(paintRoster, 120));
        clearButton.addEventListener('click', () => {
          selected.clear();
          applyHeadcountRule();
          paintRoster();
          refreshActions();
        });
        form.control('visitor_count').addEventListener('input', () => {
          applyHeadcountRule();
          refreshActions();
        });

        function refreshActions() {
          const data = form.values();
          const dirty = isDirty();
          if (!data.service_id) {
            availability(saveButton, false, '예배를 먼저 만들어야 합니다. 설정 화면에서 추가하세요.', reason);
          } else if (!data.held_on) {
            availability(saveButton, false, '날짜를 입력해야 저장할 수 있습니다.', reason);
          } else if (draft) {
            availability(saveButton, true, '', reason);
          } else {
            availability(saveButton, dirty, '바뀐 내용이 없습니다.', reason);
          }
          availability(revertButton, dirty, '되돌릴 내용이 없습니다.');
          availability(deleteButton, !draft, '아직 등록하지 않은 회차입니다. 그만두려면 Esc 를 누르세요.');
        }

        form.set({
          held_on: record.held_on,
          service_id: record.service_id,
          visitor_count: record.visitor_count,
          headcount: record.headcount,
          note: record.note,
        });
        applyHeadcountRule();
        form.markClean();

        function revert() {
          form.reset();
          selected.clear();
          original.forEach((id) => selected.add(id));
          applyHeadcountRule();
          paintRoster();
          refreshActions();
        }

        let saving = false;
        async function save() {
          if (saving) return;
          saving = true;
          saveButton.disabled = true;
          try {
            const payload = Object.assign(form.values(), { member_ids: [...selected] });
            const saved = draft ? await api.create(payload) : await api.update(Object.assign({ id: record.id }, payload));
            feedback.toast(draft ? '등록했습니다.' : '저장했습니다.');
            draft = false;
            period.year = Number(saved.held_on.slice(0, 4));
            if (period.mode === 'month') period.month = Number(saved.held_on.slice(5, 7));
            await reload();
            view.select(saved.id, { silent: true });
            renderDetail(saved);
          } catch (error) {
            feedback.failure(error);
          } finally {
            saving = false;
            refreshActions();
          }
        }

        async function remove() {
          const yes = await feedback.confirm({
            title: '이 회차를 삭제할까요?',
            message: `${record.held_on} ${record.service_name} 총원 ${people(record.headcount)}\n개인 체크도 함께 지워집니다. 이력에는 삭제한 사실이 남습니다.`,
            confirmLabel: '삭제',
            danger: true,
          });
          if (!yes) return;
          try {
            await api.remove({ id: record.id });
            feedback.toast('삭제했습니다.');
            currentRecord = null;
            await reload();
          } catch (error) {
            feedback.failure(error);
          }
        }

        saveButton.addEventListener('click', save);
        revertButton.addEventListener('click', revert);
        deleteButton.addEventListener('click', remove);

        view.showDetail(
          el('div.detail-scroll', {}, [
            el('div.detail-head', {}, [
              el('div', {}, [
                el('div.detail-title', { text: draft ? '새 회차' : `총원 ${people(record.headcount)}` }),
                el('div.detail-subtitle', {
                  text: draft ? '날짜와 예배를 고르고 인원수를 적거나 성도를 체크하세요.' : format.join([record.held_on, record.service_name]),
                }),
              ]),
              !draft && record.service_active === 0 ? el('span.badge', { text: '사용 중지된 예배' }) : null,
              el('button.btn.btn-quiet.btn-sm', { type: 'button', text: '통계 보기', onclick: backToStats }),
            ]),
            el('div.section', {}, [el('div.section-title', { text: '회차' }), form.el]),
            el('div.section', {}, [
              el('div.section-title', { text: '개인별 체크' }),
              el('div.at-roster-head', {}, [searchInput, clearButton]),
              countLabel,
              rosterBox,
            ]),
            el('div.action-bar', {}, [saveButton, revertButton, reason, el('div.spacer'), deleteButton]),
          ])
        );

        paintRoster();
        currentRecord.controls = { isDirty, revert };
        refreshActions();
      }

      async function openRecord(id) {
        if (id === null) {
          showEmpty();
          return;
        }
        const isCurrent = view.claimDetail();
        try {
          draft = false;
          const record = await api.detail({ id });
          if (!isCurrent()) return;
          renderDetail(record);
        } catch (error) {
          if (!isCurrent()) return;
          feedback.failure(error);
          showEmpty();
        }
      }

      async function startDraft() {
        const isCurrent = view.claimDetail();
        try {
          const blank = await api.blank();
          if (!isCurrent()) return;
          if (!blank.service_id) {
            await feedback.alert({
              title: '예배가 없습니다',
              message: '예배 종류를 먼저 만들어야 출석을 남길 수 있습니다.\n설정 화면에서 추가하세요.',
            });
            return;
          }
          draft = true;
          view.select(null, { silent: true });
          renderDetail(Object.assign({ service_active: 1 }, blank));
          const first = container.querySelector('.pane-detail input');
          if (first) first.focus();
        } catch (error) {
          feedback.failure(error);
        }
      }

      reload();

      return {
        focusSearch: () => view.focusSearch(),
        createNew: () => view.triggerCreate(),
        confirmLeave: view.confirmLeave,
        onEscape: () => {
          if (draft) {
            draft = false;
            showEmpty();
            return true;
          }
          if (currentRecord && currentRecord.controls && currentRecord.controls.isDirty()) {
            currentRecord.controls.revert();
            return true;
          }
          if (currentRecord) {
            view.select(null, { silent: true });
            showEmpty();
            return true;
          }
          return false;
        },
        destroy: () => view.destroy(),
      };
    }

    return mountRecords();
  }

  R.views = R.views || {};
  R.views.attendance = { title: '출석', requiresFile: true, mount };
})((window.Skywarden = window.Skywarden || {}));
