'use strict';

// 이력 화면. 무엇이 언제 바뀌었는지 되짚어 보는 자리다.
// 고치는 곳이 아니므로 목록 하나로 충분하다.

(function (R) {
  const { el, fill, debounce } = R.dom;
  const { format, api, feedback } = R;

  const PAGE = 100;

  function mount(container) {
    let offset = 0;
    let rows = [];

    const search = el('input.search-input.limit-search', {
      type: 'search',
      placeholder: '설명 검색',
      oninput: debounce(() => reload(), 140),
    });

    const domainSelect = el('select.select.limit-filter', { onchange: () => reload() }, [
      el('option', { value: '', text: '분류 전체' }),
      ...format.domains().map((value) => el('option', { value, text: format.domainLabel(value) })),
    ]);

    const actionSelect = el('select.select.limit-filter', { onchange: () => reload() }, [
      el('option', { value: '', text: '행위 전체' }),
      ...['create', 'update', 'delete'].map((value) => el('option', { value, text: format.actionLabel(value) })),
    ]);

    const countLabel = el('div.field-hint');
    const tableBody = el('tbody');
    const moreButton = el('button.btn.btn-block', { type: 'button', text: '더 보기', onclick: () => loadMore() });
    const moreWrap = el('div', {}, moreButton);

    const table = el('table.table', {}, [
      el('thead', {}, el('tr', {}, [
        el('th.col-stamp', { text: '일시' }),
        el('th.col-narrow', { text: '분류' }),
        el('th.col-narrow', { text: '행위' }),
        el('th', { text: '설명' }),
      ])),
      tableBody,
    ]);

    fill(
      container,
      el('div.single', {}, el('div.single-inner', {}, [
        el('div', {}, [
          el('div.detail-title', { text: '이력' }),
          el('div.detail-subtitle', { text: '누가 했는지는 남기지 않습니다. 언제 무엇이 바뀌었는지만 남습니다.' }),
        ]),
        el('div.filter-bar', {}, [search, domainSelect, actionSelect]),
        countLabel,
        el('div.card.flush', {}, table),
        moreWrap,
      ]))
    );

    function filters() {
      return { domain: domainSelect.value, action: actionSelect.value, query: search.value.trim() };
    }

    function paint(total) {
      fill(
        tableBody,
        rows.length
          ? rows.map((row) =>
              el('tr', {}, [
                el('td.stamp', { text: format.stamp(row.logged_at) }),
                el('td', {}, el('span.badge', { text: format.domainLabel(row.domain) })),
                el('td', { text: format.actionLabel(row.action) }),
                el('td.selectable', { text: row.description }),
              ])
            )
          : el('tr', {}, el('td', { colspan: '4' }, el('div.list-empty', { text: '남은 이력이 없습니다.' })))
      );
      countLabel.textContent = total ? `${format.number(total)}건 중 ${format.number(rows.length)}건 표시` : '';
    }

    async function load(append) {
      offset = append ? offset + PAGE : 0;
      try {
        const data = await api.activity.list(Object.assign({ limit: PAGE, offset }, filters()));
        rows = append ? rows.concat(data.rows) : data.rows;
        paint(data.total);
        moreWrap.style.display = data.hasMore ? '' : 'none';
      } catch (error) {
        feedback.failure(error);
      }
    }

    const reload = () => load(false);
    const loadMore = () => load(true);

    reload();

    return { focusSearch: () => search.focus() };
  }

  R.views = R.views || {};
  R.views.activity = { title: '이력', requiresFile: true, mount };
})((window.Skywarden = window.Skywarden || {}));
