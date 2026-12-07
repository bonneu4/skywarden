'use strict';

// 설정 화면. 항목 관리 · 데이터 파일 · 테마.

(function (R) {
  const { el, fill, availability, segItem } = R.dom;
  const { api, feedback, format } = R;

  const KIND_TITLE = { income: '헌금 종류', expense: '지출 항목' };
  const CARD_ORDER = ['dashboard', 'attendance', 'receipts'];

  function mount(container, context) {
    const root = el('div.single-inner');
    fill(container, el('div.single', {}, root));

    /** knownState 는 방금 받아 온 파일 상태. 없으면 새로 받는다. */
    async function render(knownState) {
      try {
        const [state, board, exportStatus, cards] = await Promise.all([
          knownState || api.file.state(),
          api.categories.board(),
          api.export.status(),
          sectionCards(),
        ]);
        fill(root, [
          el('div', {}, [
            el('div.detail-title', { text: '설정' }),
            el('div.detail-subtitle', { text: '수정한 내용은 파일에 곧바로 반영됩니다. 따로 저장할 것이 없습니다.' }),
          ]),
          churchCard(state),
          categoriesCard('income', board.income),
          categoriesCard('expense', board.expense),
          ...cards,
          fileCard(state, exportStatus),
          startCard(state),
          themeCard(state),
        ]);
      } catch (error) {
        feedback.failure(error);
      }
    }

    // 카드 하나가 그려지지 않아도 나머지 설정은 그대로 보인다.
    function sectionCards() {
      return Promise.all(
        CARD_ORDER.flatMap((name) => R.settingsCards[name] || []).map(async (build) => {
          try {
            return await build({ refresh: render });
          } catch (error) {
            return el('div.card', {}, el('div.field-hint', { text: `설정을 그리지 못했습니다. ${error.message}` }));
          }
        })
      );
    }

    // ── 교회 이름 ───────────────────────────────────────

    function churchCard(state) {
      const input = el('input.input.limit-narrow', { type: 'text', value: state.churchName || '' });
      const saveButton = el('button.btn.btn-primary', { type: 'button', text: '저장' });

      function refresh() {
        const changed = input.value.trim() !== (state.churchName || '');
        const empty = input.value.trim() === '';
        availability(
          saveButton,
          changed && !empty,
          empty ? '교회 이름을 입력하세요.' : '바뀐 내용이 없습니다.'
        );
      }

      input.addEventListener('input', refresh);
      saveButton.addEventListener('click', async () => {
        try {
          await api.file.setChurchName({ churchName: input.value });
          feedback.toast('저장했습니다.');
          await render(await context.refreshFileState());
        } catch (error) {
          feedback.failure(error);
        }
      });
      refresh();

      return el('div.card', {}, [
        el('div.card-title', { text: '교회' }),
        el('div.card-desc', { text: '백업 파일 이름과 창 제목에 쓰입니다.' }),
        el('div.button-row', {}, [input, saveButton]),
      ]);
    }

    // ── 헌금 종류 · 지출 항목 ───────────────────────────

    function categoriesCard(kind, items) {
      const addButton = el('button.btn.btn-sm', {
        type: 'button',
        text: '+ 추가',
        onclick: async () => {
          const name = await feedback.prompt({
            title: `${KIND_TITLE[kind]} 추가`,
            label: '표시 이름',
            confirmLabel: '추가',
          });
          if (!name) return;
          await run(() => api.categories.create({ kind, name }), '추가했습니다.');
        },
      });

      const rows = items.length
        ? items.map((item, index) => categoryRow(kind, item, index, items.length))
        : el('div.row-line', {}, el('div.field-hint', { text: '아직 항목이 없습니다.' }));

      return el('div.card', {}, [
        el('div.card-head', {}, [el('div.card-title', { text: KIND_TITLE[kind] }), addButton]),
        el('div.card-desc', {
          text: '이름을 바꿔도 과거 기록은 그대로 따라옵니다. 더 이상 쓰지 않는 항목은 사용 중지로 정리하세요.',
        }),
        el('div.rows', {}, rows),
      ]);
    }

    function categoryRow(kind, item, index, total) {
      const upButton = el('button.btn.btn-icon.btn-quiet', { type: 'button', text: '↑' });
      const downButton = el('button.btn.btn-icon.btn-quiet', { type: 'button', text: '↓' });
      availability(upButton, index > 0, '맨 위 항목입니다.');
      availability(downButton, index < total - 1, '맨 아래 항목입니다.');
      upButton.addEventListener('click', () => run(() => api.categories.move({ id: item.id, direction: 'up' })));
      downButton.addEventListener('click', () => run(() => api.categories.move({ id: item.id, direction: 'down' })));

      const removeButton = el('button.btn.btn-sm.btn-danger', { type: 'button', text: '삭제' });
      availability(removeButton, item.removable, item.removeBlockedReason);
      removeButton.addEventListener('click', async () => {
        const yes = await feedback.confirm({
          title: '항목을 삭제할까요?',
          message: `${item.name} 항목이 목록에서 사라집니다.`,
          confirmLabel: '삭제',
          danger: true,
        });
        if (!yes) return;
        await run(() => api.categories.remove({ id: item.id }), '삭제했습니다.');
      });

      return el(`div.row-line${item.active ? '' : '.is-off'}`, {}, [
        el('div.grow', {}, [
          el('div', { text: item.name }),
          el('div.field-hint', {
            text: item.used_count ? `기록 ${format.number(item.used_count)}건` : '아직 쓰인 적 없음',
          }),
        ]),
        item.active ? null : el('span.badge', { text: '사용 중지' }),
        upButton,
        downButton,
        el('button.btn.btn-sm', {
          type: 'button',
          text: '이름 변경',
          onclick: async () => {
            const name = await feedback.prompt({
              title: '이름 변경',
              label: '표시 이름',
              value: item.name,
              confirmLabel: '변경',
            });
            if (!name || name === item.name) return;
            await run(() => api.categories.rename({ id: item.id, name }), '변경했습니다.');
          },
        }),
        el('button.btn.btn-sm', {
          type: 'button',
          text: item.active ? '사용 중지' : '다시 사용',
          onclick: () =>
            run(
              () => api.categories.setActive({ id: item.id, active: !item.active }),
              item.active ? '사용을 중지했습니다.' : '다시 사용합니다.'
            ),
        }),
        removeButton,
      ]);
    }

    async function run(action, message) {
      try {
        await action();
        if (message) feedback.toast(message);
        await render();
      } catch (error) {
        feedback.failure(error);
      }
    }

    // ── 데이터 파일 ─────────────────────────────────────

    function fileCard(state, exportStatus) {
      const exportButton = el('button.btn', { type: 'button', text: '오래된 기록 내보내기' });
      const exportReason = el('div.field-hint');
      availability(exportButton, exportStatus.canExport, exportStatus.reasons.join(' '), exportReason);
      exportButton.addEventListener('click', async () => {
        await R.app.actions.exportOld();
        await render();
      });

      return el('div.card', {}, [
        el('div.card-title', { text: '데이터 파일' }),
        el('div.card-desc', {
          text: '모든 기록은 이 파일 하나에 담깁니다. 백업은 파일 복사, 이전은 파일 이동으로 끝납니다.',
        }),
        el('div.field-grid', {}, [
          field('파일', state.fileName || '—'),
          field('크기', state.sizeText || '—'),
          field('위치', state.folder || '—', true),
          field('등록된 성도', `${format.number(state.memberCount || 0)}명`),
        ]),
        el('div.button-row.top-gap', {}, [
          el('button.btn', { type: 'button', text: '새로 만들기', onclick: () => R.app.actions.newFile() }),
          el('button.btn', { type: 'button', text: '열기', onclick: () => R.app.actions.openFile() }),
          el('button.btn', { type: 'button', text: '백업', onclick: () => R.app.actions.backup() }),
          el('button.btn.btn-quiet', { type: 'button', text: '파일 위치 열기', onclick: () => R.app.actions.reveal() }),
        ]),
        el('div.divider-top', {}, [
          el('div.card-title', { text: '오래된 기록 내보내기' }),
          el('div.card-desc', {
            text: `올해 기록만 원본에 남기고 ${exportStatus.boundaryYear - 1}년 이전은 별도 .sky 파일로 덜어냅니다. 사본도 똑같은 파일이라 '열기'로 언제든 볼 수 있습니다.`,
          }),
          exportButton,
          exportReason,
        ]),
      ]);
    }

    function field(label, value, wide) {
      return el(`div.field${wide ? '.wide' : ''}`, {}, [
        el('div.field-label', { text: label }),
        el('div.field-value.selectable', { text: value }),
      ]);
    }

    // ── 시작 화면 ───────────────────────────────────────

    function startCard(state) {
      const choices = R.app.startChoices();
      const current = choices.some((item) => item.name === state.startView) ? state.startView : 'dashboard';
      const seg = el(
        'div.seg',
        {},
        choices.map((item) =>
          segItem(current === item.name, item.title, async () => {
            if (current === item.name) return;
            try {
              await api.file.setStartView({ view: item.name });
              const state = await context.refreshFileState();
              feedback.toast(`파일을 열면 ${item.title} 화면부터 보입니다.`);
              await render(state);
            } catch (error) {
              feedback.failure(error);
            }
          })
        )
      );
      return el('div.card', {}, [
        el('div.card-title', { text: '시작 화면' }),
        el('div.card-desc', { text: '파일을 열면 처음 보일 화면입니다. 이 PC에만 적용됩니다.' }),
        seg,
      ]);
    }

    // ── 테마 ────────────────────────────────────────────

    function themeCard(state) {
      const seg = el('div.seg', {}, [
        themeItem('light', '라이트', state.theme),
        themeItem('dark', '다크', state.theme),
      ]);
      return el('div.card', {}, [
        el('div.card-title', { text: '테마' }),
        el('div.card-desc', { text: '차분한 무채색 바탕에 퍼플 강조입니다.' }),
        seg,
      ]);
    }

    function themeItem(theme, label, current) {
      return segItem(current === theme, label, async () => {
        if (current === theme) return;
        await R.app.actions.setTheme(theme);
        await render();
      });
    }

    render();

    return { refresh: render };
  }

  R.views = R.views || {};
  R.views.settings = { title: '설정', requiresFile: true, mount };
})((window.Skywarden = window.Skywarden || {}));
