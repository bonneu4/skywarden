'use strict';

// 데이터 파일이 없을 때의 첫 화면. 앱 실행 → 데이터 파일 열기 → 메인 화면.

(function (R) {
  const { el, fill } = R.dom;

  function mount(container, context) {
    const recent = context.state && context.state.recentPath;

    fill(
      container,
      el('div.welcome', {}, [
        el('div.welcome-mark', { text: '하늘지기' }),
        el('div.welcome-sub', {}, [
          el('div', { text: '성도를 살피고 교회 살림을 돌보는 자리입니다.' }),
          el('div', { text: '모든 기록은 이 PC의 파일 하나에 담깁니다.' }),
        ]),
        el('div.welcome-actions', {}, [
          el('button.btn.btn-primary', {
            type: 'button',
            text: '새로 만들기',
            onclick: () => R.app.actions.newFile(),
          }),
          el('button.btn', {
            type: 'button',
            text: '열기',
            onclick: () => R.app.actions.openFile(),
          }),
        ]),
        recent
          ? el('div.field-hint', { text: `마지막으로 연 파일: ${recent}` })
          : el('div.field-hint', { text: '아직 연 파일이 없습니다.' }),
      ])
    );

    return {};
  }

  R.views = R.views || {};
  R.views.welcome = { title: '시작', requiresFile: false, mount };
})((window.Skywarden = window.Skywarden || {}));
