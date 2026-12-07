'use strict';

// 재정 화면. 교적과 같은 3분할 구조를 쓴다.

(function (R) {
  const { el, availability, fill } = R.dom;
  const { format, api, feedback } = R;

  const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);
  const KINDS = ['income', 'expense'].map((value) => ({ value, label: format.kindLabel(value) }));

  function mount(container, context) {
    const now = new Date();
    let period = { mode: 'month', year: now.getFullYear(), month: now.getMonth() + 1 };
    let picks = { categories: [], donors: [] };
    let currentRecord = null;
    let draft = false;

    const view = R.splitView.create({
      searchPlaceholder: '헌금자 · 항목 · 비고 검색',
      createLabel: '+ 새 기록 등록',
      createTip: `새 재정 기록 (${context.modifierLabel}+N)`,
      emptyText: '이 기간에는 기록이 없습니다.',
      filters: [
        {
          name: 'kind',
          options: [
            { value: '', label: '수입·지출 전체' },
            ...KINDS,
          ],
        },
        { name: 'category', options: [{ value: '', label: '항목 전체' }] },
      ],
      renderRow: (row) => [
        el('div.row-main', {}, [
          el('div.row-title', { text: format.join([row.record_date, row.category_name]) }),
          el('div.row-meta', { text: format.join([row.donor_label, row.note]) || format.kindLabel(row.kind) }),
        ]),
        el(`div.row-amount.${row.kind}`, {
          text: `${row.kind === 'expense' ? '−' : ''}${format.won(row.amount)}`,
        }),
      ],
      onChange: () => reload({ keepSelection: true }),
      onCreate: () => startDraft(),
      onSelect: (id) => openRecord(id),
      isDirty: () => hasUnsaved(),
    });

    container.appendChild(view.el);

    function hasUnsaved() {
      return Boolean(currentRecord && currentRecord.controls && currentRecord.controls.isDirty());
    }

    // ── 기간 선택과 요약 ────────────────────────────────

    const yearSelect = el('select.select', { onchange: () => {
      period.year = Number(yearSelect.value);
      reload();
    } });

    const monthSelect = el('select.select', { onchange: () => {
      period.month = Number(monthSelect.value);
      reload();
    } }, MONTHS.map((month) => el('option', { value: month, text: `${month}월` })));

    function segItem(mode, label) {
      return el(`button.seg-item${period.mode === mode ? '.is-active' : ''}`, {
        type: 'button',
        text: label,
        onclick: () => {
          if (period.mode === mode) return;
          period.mode = mode;
          reload();
        },
      });
    }

    const segment = el('div.seg');
    const periodBar = el('div.period-bar', {}, [segment, yearSelect, monthSelect]);
    const summaryBar = el('div.summary-bar');

    function paintHeader(data) {
      fill(segment, [segItem('month', '월'), segItem('year', '연')]);
      monthSelect.style.display = period.mode === 'month' ? '' : 'none';
      monthSelect.value = String(period.month);

      // 보고 있는 해가 목록에 없을 수도 있다. 그때도 고른 값이 보여야 한다.
      const years = data.years.includes(period.year) ? data.years : [period.year, ...data.years];
      fill(
        yearSelect,
        years.sort((a, b) => b - a).map((year) => el('option', { value: year, text: `${year}년` }))
      );
      yearSelect.value = String(period.year);

      fill(summaryBar, [
        el('div.summary-cell', {}, [
          el('div.summary-label', { text: '수입' }),
          el('div.summary-value', { text: format.won(data.summary.income) }),
        ]),
        el('div.summary-cell', {}, [
          el('div.summary-label', { text: '지출' }),
          el('div.summary-value', { text: format.won(data.summary.expense) }),
        ]),
        el('div.summary-cell.balance', {}, [
          el('div.summary-label', { text: '잔액' }),
          el('div.summary-value', { text: format.won(data.summary.balance), title: data.period.label }),
        ]),
      ]);
    }

    fill(view.headerSlot, [periodBar, summaryBar]);

    // ── 목록 ────────────────────────────────────────────

    /** 기록에 고를 때는 사용 중지된 항목을 빼되, 그 기록이 이미 쓰던 항목은 남긴다. */
    function categoryOptions(kind, { includeAll = false, current = null } = {}) {
      const list = picks.categories.filter(
        (row) => (kind ? row.kind === kind : true) && (includeAll || row.active || row.id === current)
      );
      const options = list.map((row) => ({
        value: row.id,
        label: `${row.name}${row.active ? '' : ' (사용 중지)'}`,
      }));
      return includeAll ? [{ value: '', label: '항목 전체' }, ...options] : options;
    }

    async function loadPicks() {
      picks = await api.finance.pickList();
      view.setFilterOptions('category', categoryOptions(view.filter('kind'), { includeAll: true }));
    }

    async function reload(opts = {}) {
      try {
        view.setFilterOptions('category', categoryOptions(view.filter('kind'), { includeAll: true }));
        const data = await api.finance.view({
          period,
          kind: view.filter('kind'),
          categoryId: view.filter('category'),
          query: view.query(),
        });
        period = { mode: data.period.mode, year: data.period.year, month: data.period.month };
        paintHeader(data);
        view.setRows(data.rows, { keepSelection: opts.keepSelection === true && !draft });
        if (!draft && view.selectedId === null) showEmpty();
      } catch (error) {
        feedback.failure(error);
      }
    }

    function showEmpty() {
      currentRecord = null;
      view.showEmptyDetail('왼쪽에서 기록을 고르세요.', '금액은 원 단위로만 적습니다.');
    }

    // ── 상세 ────────────────────────────────────────────

    function renderDetail(record) {
      currentRecord = record;
      draft = !record.id;

      const saveButton = el('button.btn.btn-primary', { type: 'button', text: draft ? '등록' : '저장' });
      const revertButton = el('button.btn', { type: 'button', text: '되돌리기' });
      const deleteButton = el('button.btn.btn-danger', { type: 'button', text: '삭제' });
      const reason = el('div.action-reason');

      const form = R.form.create({
        onDirtyChange: refreshActions,
        fields: [
          { name: 'record_date', label: '날짜', type: 'date' },
          {
            name: 'kind',
            label: '구분',
            type: 'select',
            options: KINDS,
          },
          {
            name: 'category_id',
            label: '항목',
            type: 'select',
            options: categoryOptions(record.kind, { current: record.category_id }),
          },
          { name: 'donor_name', label: '헌금자', type: 'datalist', options: picks.donors },
          { name: 'amount', label: '금액', type: 'number', hint: '0원' },
          { name: 'note', label: '비고', wide: true },
        ],
      });

      // 숫자 칸은 자릿점을 찍을 수 없으므로 읽기 좋은 모양을 아래에 함께 보여 준다.
      const amountHint = form.el.querySelector('[data-field="amount"] .field-hint');
      function paintAmount() {
        amountHint.textContent = format.won(form.values().amount);
      }
      form.control('amount').addEventListener('input', paintAmount);

      function applyKind() {
        const kind = form.values().kind;
        form.setOptions('category_id', categoryOptions(kind, { current: record.category_id }));
        form.setDisabled(
          'donor_name',
          kind === 'expense',
          kind === 'expense' ? '지출에는 헌금자를 적지 않습니다.' : ''
        );
        if (kind === 'expense') form.control('donor_name').value = '';
      }

      function refreshActions() {
        const data = form.values();
        const dirty = form.isDirty();
        if (!data.category_id) {
          availability(saveButton, false, '항목을 먼저 만들어야 합니다. 설정 화면에서 추가하세요.', reason);
        } else if (!data.record_date) {
          availability(saveButton, false, '날짜를 입력해야 저장할 수 있습니다.', reason);
        } else if (draft) {
          availability(saveButton, true, '', reason);
        } else {
          availability(saveButton, dirty, '바뀐 내용이 없습니다.', reason);
        }
        availability(revertButton, dirty, '되돌릴 내용이 없습니다.');
        availability(deleteButton, !draft, '아직 등록하지 않은 기록입니다. 그만두려면 Esc 를 누르세요.');
      }

      form.set({
        record_date: record.record_date,
        kind: record.kind,
        category_id: record.category_id,
        donor_name: record.kind === 'expense' ? '' : record.donor_label || record.donor_name || '',
        amount: record.amount,
        note: record.note,
      });
      applyKind();
      paintAmount();
      form.markClean();

      form.control('kind').addEventListener('change', () => {
        applyKind();
        refreshActions();
      });

      function revert() {
        form.reset();
        applyKind();
        // 항목 후보가 원래 구분에 맞게 다시 채워진 뒤에 원래 항목을 고른다.
        form.reset();
        paintAmount();
        refreshActions();
      }

      saveButton.addEventListener('click', save);
      revertButton.addEventListener('click', revert);
      deleteButton.addEventListener('click', remove);

      let saving = false;

      async function save() {
        // 두 번 눌러도 한 번만 저장한다.
        if (saving) return;
        saving = true;
        saveButton.disabled = true;
        try {
          const payload = form.values();
          const saved = draft
            ? await api.finance.create(payload)
            : await api.finance.update(Object.assign({ id: record.id }, payload));
          feedback.toast(draft ? '등록했습니다.' : '저장했습니다.');
          draft = false;
          // 저장한 기록이 지금 보고 있는 기간 밖이면, 그 기간으로 옮겨 보여 준다.
          const savedYear = Number(saved.record_date.slice(0, 4));
          const savedMonth = Number(saved.record_date.slice(5, 7));
          period.year = savedYear;
          if (period.mode === 'month') period.month = savedMonth;
          await reload();
          view.select(saved.id, { silent: true });
          renderDetail(saved);
          context.refreshFileState();
        } catch (error) {
          feedback.failure(error);
        } finally {
          saving = false;
          refreshActions();
        }
      }

      async function remove() {
        const yes = await feedback.confirm({
          title: '이 기록을 삭제할까요?',
          message: `${record.record_date} ${record.category_name} ${format.won(record.amount)}\n이력에는 삭제한 사실이 남습니다.`,
          confirmLabel: '삭제',
          danger: true,
        });
        if (!yes) return;
        try {
          await api.finance.remove({ id: record.id });
          feedback.toast('삭제했습니다.');
          currentRecord = null;
          await reload();
          showEmpty();
          context.refreshFileState();
        } catch (error) {
          feedback.failure(error);
        }
      }

      view.showDetail(
        el('div.detail-scroll', {}, [
          el('div.detail-head', {}, [
            el('div', {}, [
              el('div.detail-title', {
                text: draft ? '새 기록' : `${record.kind === 'expense' ? '−' : ''}${format.won(record.amount)}`,
              }),
              el('div.detail-subtitle', {
                text: draft
                  ? '날짜 · 구분 · 항목 · 금액을 채우고 등록을 누르세요.'
                  : format.join([record.record_date, format.kindLabel(record.kind), record.category_name]),
              }),
            ]),
            !draft && record.category_active === 0 ? el('span.badge', { text: '사용 중지된 항목' }) : null,
          ]),
          el('div.section', {}, [el('div.section-title', { text: '기록' }), form.el]),
          el('div.action-bar', {}, [saveButton, revertButton, reason, el('div.spacer'), deleteButton]),
        ])
      );

      currentRecord.controls = { isDirty: () => form.isDirty(), revert };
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
        const record = await api.finance.detail({ id });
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
        const blank = await api.finance.blank();
        if (!isCurrent()) return;
        if (!blank.category_id) {
          await feedback.alert({
            title: '항목이 없습니다',
            message: '헌금 종류나 지출 항목을 먼저 만들어야 기록을 남길 수 있습니다.\n설정 화면에서 추가하세요.',
          });
          return;
        }
        draft = true;
        view.select(null, { silent: true });
        renderDetail(Object.assign({ category_name: '', donor_label: '', category_active: 1 }, blank));
        const first = container.querySelector('.pane-detail input');
        if (first) first.focus();
      } catch (error) {
        feedback.failure(error);
      }
    }

    // 목록을 불러오는 사이에 '새 기록 등록'을 눌렀을 수 있다.
    // reload 가 빈 상세로 되돌릴지 스스로 판단한다.
    (async () => {
      try {
        await loadPicks();
        await reload();
      } catch (error) {
        feedback.failure(error);
      }
    })();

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
        if (hasUnsaved()) {
          currentRecord.controls.revert();
          return true;
        }
        return false;
      },
      destroy: () => view.destroy(),
    };
  }

  R.views = R.views || {};
  R.views.finance = { title: '재정', requiresFile: true, mount };
})((window.Skywarden = window.Skywarden || {}));
