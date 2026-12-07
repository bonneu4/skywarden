'use strict';

// 대시보드 설정 카드: 생일을 며칠 앞까지 볼지.

(function (R) {
  const { el, segItem } = R.dom;
  const { feedback } = R;

  const api = R.api.dashboard;

  async function birthdayCard({ refresh }) {
    const setting = await api.settings();
    const seg = el(
      'div.seg',
      {},
      setting.choices.map((days) =>
        segItem(setting.birthdayDays === days, `${days}일`, async () => {
          if (setting.birthdayDays === days) return;
          try {
            await api.saveSettings({ birthdayDays: days });
            feedback.toast(`생일을 ${days}일 앞까지 봅니다.`);
            await refresh();
          } catch (error) {
            feedback.failure(error);
          }
        })
      )
    );
    return el('div.card', {}, [
      el('div.card-title', { text: '대시보드 · 생일 범위' }),
      el('div.card-desc', { text: '대시보드의 다가오는 생일을 오늘부터 며칠 앞까지 보여 줄지 고릅니다.' }),
      seg,
    ]);
  }

  R.settingsCards = Object.assign(R.settingsCards || {}, { dashboard: [birthdayCard] });
})((window.Skywarden = window.Skywarden || {}));
