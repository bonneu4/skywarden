'use strict';

// 목록 + 상세. 교적과 재정이 함께 쓰는 화면 조각이다.
// 한 번 익히면 다른 화면도 그대로 쓸 수 있도록, 구조를 여기서 한 번만 정한다.

(function (R) {
  const { el, fill, clear, setSelectOptions, debounce, availability } = R.dom;

  function create(spec) {
    const state = { rows: [], selectedId: null };
    let detailVersion = 0; // 상세를 갈아 끼울 때마다 오른다.

    const searchInput = el('input.search-input', {
      type: 'search',
      placeholder: spec.searchPlaceholder || '검색',
      oninput: debounce(() => spec.onChange && spec.onChange(), 140),
    });

    const filterBar = el('div.filter-bar');
    const filterControls = new Map();
    (spec.filters || []).forEach((filter) => {
      const select = el('select.select', {
        title: filter.label,
        onchange: () => spec.onChange && spec.onChange(),
      });
      setSelectOptions(select, filter.options || []);
      filterControls.set(filter.name, select);
      filterBar.appendChild(select);
    });

    const listBody = el('ul.list');
    const listScroll = el('div.list-scroll', {}, listBody);
    const countLabel = el('span.list-count');

    /** 저장하지 않은 내용이 있으면 버려도 되는지 묻는다. */
    async function confirmLeave() {
      return !(spec.isDirty && spec.isDirty()) || R.feedback.confirmDiscard();
    }

    async function leaveThen(action) {
      if (await confirmLeave()) action();
    }

    const createButton = el('button.btn.btn-primary.btn-block', {
      type: 'button',
      text: spec.createLabel || '+ 새로 등록',
      onclick: () => leaveThen(() => spec.onCreate && spec.onCreate()),
    });
    createButton.dataset.tip = spec.createTip || '';
    createButton.title = spec.createTip || '';

    const headerSlot = el('div.header-slot');

    const listPane = el('section.pane.pane-list', {}, [
      headerSlot,
      el('div.list-head', {}, [searchInput, spec.filters && spec.filters.length ? filterBar : null, countLabel]),
      listScroll,
      el('div.list-foot', {}, createButton),
    ]);

    const detail = el('section.pane.pane-detail');
    const root = el('div.split', {}, [listPane, detail]);

    function renderRows() {
      clear(listBody);
      if (!state.rows.length) {
        listBody.appendChild(el('li.list-empty', { text: spec.emptyText || '보여 줄 항목이 없습니다.' }));
        countLabel.textContent = '';
        return;
      }
      state.rows.forEach((row) => {
        const button = el(
          `button.list-row${String(row.id) === String(state.selectedId) ? '.is-selected' : ''}`,
          { type: 'button', dataset: { id: row.id }, onclick: () => choose(row.id) },
          spec.renderRow(row)
        );
        listBody.appendChild(el('li', {}, button));
      });
      countLabel.textContent = spec.countLabel ? spec.countLabel(state.rows) : `${state.rows.length}건`;
    }

    function setRows(rows, options = {}) {
      state.rows = rows || [];
      const stillThere = state.rows.some((row) => String(row.id) === String(state.selectedId));
      if (!stillThere && options.keepSelection !== true) state.selectedId = null;
      renderRows();
      if (!stillThere && state.selectedId === null && spec.onSelectionLost) spec.onSelectionLost();
    }

    function select(id, options = {}) {
      state.selectedId = id === null || id === undefined ? null : id;
      listBody.querySelectorAll('.list-row').forEach((node) => {
        node.classList.toggle('is-selected', String(node.dataset.id) === String(state.selectedId));
      });
      const active = listBody.querySelector('.list-row.is-selected');
      if (active) active.scrollIntoView({ block: 'nearest' });
      if (spec.onSelect && options.silent !== true) spec.onSelect(state.selectedId);
    }

    /** 사람이 직접 고를 때. 저장하지 않은 내용이 있으면 먼저 묻는다. */
    function choose(id) {
      return leaveThen(() => select(id));
    }

    function move(delta) {
      if (!state.rows.length) return;
      const index = state.rows.findIndex((row) => String(row.id) === String(state.selectedId));
      const next = index === -1 ? (delta > 0 ? 0 : state.rows.length - 1) : index + delta;
      if (next < 0 || next >= state.rows.length) return;
      choose(state.rows[next].id);
    }

    function onKeyDown(event) {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      if (!root.isConnected) return;
      const active = document.activeElement;
      const inList = active === document.body || listPane.contains(active);
      if (!inList) return;
      event.preventDefault();
      move(event.key === 'ArrowDown' ? 1 : -1);
    }
    document.addEventListener('keydown', onKeyDown);

    return {
      el: root,
      detail,
      headerSlot,
      listPane,
      setRows,
      select,
      choose,
      move,
      get selectedId() {
        return state.selectedId;
      },
      get rows() {
        return state.rows;
      },
      query: () => searchInput.value.trim(),
      filter: (name) => {
        const control = filterControls.get(name);
        return control ? control.value : '';
      },
      setFilterOptions(name, options) {
        const control = filterControls.get(name);
        if (control) setSelectOptions(control, options);
      },
      confirmLeave,
      /** 상세를 불러오기 시작할 때 부른다. 그사이 상세가 바뀌었으면 false 를 돌려준다. */
      claimDetail() {
        const version = ++detailVersion;
        return () => version === detailVersion;
      },
      setCreateAvailability(enabled, reason) {
        availability(createButton, enabled, reason);
      },
      focusSearch() {
        searchInput.focus();
        searchInput.select();
      },
      showDetail(children) {
        detailVersion += 1;
        fill(detail, children);
        detail.scrollTop = 0;
      },
      showEmptyDetail(title, hint) {
        detailVersion += 1;
        fill(detail, el('div.detail-empty', {}, [el('div', { text: title }), hint ? el('div.field-hint', { text: hint }) : null]));
      },
      triggerCreate() {
        if (!createButton.disabled) createButton.click();
      },
      destroy() {
        document.removeEventListener('keydown', onKeyDown);
      },
    };
  }

  R.splitView = { create };
})((window.Skywarden = window.Skywarden || {}));
