'use strict';

// 출석 설정 카드: 예배 종류 관리와 연속 결석 기준. 설정 화면에 끼워진다.

(function (R) {
  const { el, availability } = R.dom;
  const { format, feedback } = R;

  const api = R.api.attendance;

  async function run(action, message, refresh) {
    try {
      await action();
      if (message) feedback.toast(message);
      await refresh();
    } catch (error) {
      feedback.failure(error);
    }
  }

  // ── 예배 종류 ───────────────────────────────────────

  async function servicesCard({ refresh }) {
    const items = await api.serviceBoard();

    const addButton = el('button.btn.btn-sm', {
      type: 'button',
      text: '+ 추가',
      onclick: async () => {
        const name = await feedback.prompt({ title: '예배 추가', label: '표시 이름', confirmLabel: '추가' });
        if (!name) return;
        await run(() => api.createService({ name }), '추가했습니다.', refresh);
      },
    });

    function row(item, index) {
      const upButton = el('button.btn.btn-icon.btn-quiet', { type: 'button', text: '↑' });
      const downButton = el('button.btn.btn-icon.btn-quiet', { type: 'button', text: '↓' });
      availability(upButton, index > 0, '맨 위 예배입니다.');
      availability(downButton, index < items.length - 1, '맨 아래 예배입니다.');
      upButton.addEventListener('click', () => run(() => api.moveService({ id: item.id, direction: 'up' }), '', refresh));
      downButton.addEventListener('click', () => run(() => api.moveService({ id: item.id, direction: 'down' }), '', refresh));

      const removeButton = el('button.btn.btn-sm.btn-danger', { type: 'button', text: '삭제' });
      availability(removeButton, item.removable, item.removeBlockedReason);
      removeButton.addEventListener('click', async () => {
        const yes = await feedback.confirm({
          title: '예배를 삭제할까요?',
          message: `${item.name} 예배가 목록에서 사라집니다.`,
          confirmLabel: '삭제',
          danger: true,
        });
        if (!yes) return;
        await run(() => api.removeService({ id: item.id }), '삭제했습니다.', refresh);
      });

      return el(`div.row-line${item.active ? '' : '.is-off'}`, {}, [
        el('div.grow', {}, [
          el('div', { text: item.name }),
          el('div.field-hint', { text: item.used_count ? `기록 ${format.number(item.used_count)}회` : '아직 쓰인 적 없음' }),
        ]),
        item.active ? null : el('span.badge', { text: '사용 중지' }),
        upButton,
        downButton,
        el('button.btn.btn-sm', {
          type: 'button',
          text: '이름 변경',
          onclick: async () => {
            const name = await feedback.prompt({ title: '이름 변경', label: '표시 이름', value: item.name, confirmLabel: '변경' });
            if (!name || name === item.name) return;
            await run(() => api.renameService({ id: item.id, name }), '변경했습니다.', refresh);
          },
        }),
        el('button.btn.btn-sm', {
          type: 'button',
          text: item.active ? '사용 중지' : '다시 사용',
          onclick: () =>
            run(
              () => api.setServiceActive({ id: item.id, active: !item.active }),
              item.active ? '사용을 중지했습니다.' : '다시 사용합니다.',
              refresh
            ),
        }),
        removeButton,
      ]);
    }

    return el('div.card', {}, [
      el('div.card-head', {}, [el('div.card-title', { text: '예배 종류' }), addButton]),
      el('div.card-desc', {
        text: '출석을 남길 예배입니다. 이름을 바꿔도 과거 기록은 그대로 따라옵니다. 더 이상 드리지 않는 예배는 사용 중지로 정리하세요.',
      }),
      el('div.rows', {}, items.length ? items.map(row) : el('div.row-line', {}, el('div.field-hint', { text: '아직 예배가 없습니다.' }))),
    ]);
  }

  // ── 연속 결석 기준 ──────────────────────────────────

  async function absenceCard({ refresh }) {
    const setting = await api.settings();
    const serviceSelect = el(
      'select.select.limit-narrow',
      {},
      setting.services.map((row) => el('option', { value: row.id, text: `${row.name}${row.active ? '' : ' (사용 중지)'}` }))
    );
    const countSelect = el(
      'select.select.limit-narrow',
      {},
      Array.from({ length: setting.max - setting.min + 1 }, (_, index) => setting.min + index).map((value) =>
        el('option', { value, text: `${value}회 연속` })
      )
    );
    serviceSelect.value = setting.serviceId === null ? '' : String(setting.serviceId);
    countSelect.value = String(setting.count);
    const saveButton = el('button.btn.btn-primary', { type: 'button', text: '저장' });

    function refreshButton() {
      const changed = Number(serviceSelect.value) !== setting.serviceId || Number(countSelect.value) !== setting.count;
      availability(saveButton, Boolean(serviceSelect.value) && changed, serviceSelect.value ? '바뀐 내용이 없습니다.' : '예배를 먼저 추가하세요.');
    }
    serviceSelect.addEventListener('change', refreshButton);
    countSelect.addEventListener('change', refreshButton);
    saveButton.addEventListener('click', () =>
      run(() => api.saveSettings({ serviceId: Number(serviceSelect.value), count: Number(countSelect.value) }), '저장했습니다.', refresh)
    );
    refreshButton();

    return el('div.card', {}, [
      el('div.card-title', { text: '연속 결석 기준' }),
      el('div.card-desc', {
        text: '출석 통계와 대시보드의 연속 결석 목록에 쓰입니다. 고른 예배에서 개인 체크를 한 최근 회차만 셉니다.',
      }),
      el('div.button-row', {}, [serviceSelect, countSelect, saveButton]),
    ]);
  }

  R.settingsCards = Object.assign(R.settingsCards || {}, { attendance: [servicesCard, absenceCard] });
})((window.Skywarden = window.Skywarden || {}));
