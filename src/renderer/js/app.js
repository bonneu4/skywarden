'use strict';

// 화면 전체를 이어 붙이는 자리. 메뉴 · 단축키 · 파일 상태를 여기서 한 번만 다룬다.

(function (R) {
  const { el, fill } = R.dom;
  const { api, feedback, format } = R;

  // 이력은 기능이 아니라 확인하는 자리라 설정 바로 위에 둔다.
  const NAV = ['dashboard', 'members', 'attendance', 'finance', 'receipts', 'reports', 'activity', 'settings'];
  const isMac = window.skywarden.platform === 'darwin';
  const MOD = isMac ? 'Cmd' : 'Ctrl';

  const context = { state: null, modifierLabel: MOD, refreshFileState, navigate };
  let currentName = null;
  let current = null;

  const nodes = {};

  // ── 화면 틀 ───────────────────────────────────────────

  function paintChrome() {
    const state = context.state || {};
    const churchName = state.churchName || state.fileName || '';

    nodes.churchName.textContent = state.open ? churchName || '이름 없는 교회' : '데이터 파일 없음';
    document.title = state.open && churchName ? `하늘지기 — ${churchName}` : '하늘지기';

    fill(
      nodes.nav,
      NAV.map((name) => {
        const view = R.views[name];
        const button = el(`button.nav-item${currentName === name ? '.is-active' : ''}`, {
          type: 'button',
          text: view.title,
          onclick: () => navigate(name),
        });
        const reason = unavailableReason(name);
        R.dom.availability(button, !reason, reason);
        return button;
      })
    );

    fill(
      nodes.fileInfo,
      state.open
        ? [el('div', { text: state.fileName }), el('div', { text: state.sizeText })]
        : el('div', { text: '열린 파일 없음' })
    );
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
  }

  async function refreshFileState() {
    context.state = await api.file.state();
    paintChrome();
    return context.state;
  }

  /** 지금 화면에 저장하지 않은 내용이 있으면 버려도 되는지 묻는다. */
  async function confirmLeave() {
    return current && current.confirmLeave ? current.confirmLeave() : true;
  }

  /** 그 화면을 지금 열 수 없으면 이유, 열 수 있으면 빈 문자열. */
  function unavailableReason(name) {
    const view = R.views[name];
    if (!view || !NAV.includes(name)) return '쓸 수 없는 화면입니다.';
    const state = context.state || {};
    if (view.requiresFile && !state.open) return '데이터 파일을 먼저 열어 주세요.';
    return '';
  }

  /** target 은 그 화면이 처음 열릴 때 고를 대상이다. 예: navigate('members', { memberId }) */
  async function navigate(name, target = null) {
    const reason = unavailableReason(name);
    if (reason) {
      feedback.toast(reason, 'error');
      return;
    }
    if (!(await confirmLeave())) return;
    show(name, target);
  }

  function show(name, target = null) {
    if (current && typeof current.destroy === 'function') current.destroy();
    currentName = name;
    fill(nodes.view, []);
    // 화면은 mount 하는 동안 context.target 을 읽어 둔다. 다음 화면에 새지 않게 바로 지운다.
    context.target = target;
    try {
      current = R.views[name].mount(nodes.view, context) || {};
    } finally {
      context.target = null;
    }
    paintChrome();
  }

  /** 파일을 열면 처음 보일 화면. 고른 화면을 쓸 수 없으면 대시보드다. */
  function startView(state) {
    const name = state.startView;
    return name && name !== 'settings' && !unavailableReason(name) ? name : 'dashboard';
  }

  /** 설정에서 고를 수 있는 시작 화면 */
  function startChoices() {
    return NAV
      .filter((name) => name !== 'settings' && R.views[name])
      .map((name) => ({ name, title: R.views[name].title }));
  }

  /** 파일이 바뀌었을 때 화면 전체를 새 상태에 맞춘다. */
  function adoptState(state, options = {}) {
    context.state = state;
    applyTheme(state.theme);
    feedback.banner.clear();

    if (state.openError) feedback.toast(state.openError, 'error');
    if (state.notice) showSizeNotice(state.notice);

    show(state.open ? options.view || startView(state) : 'welcome');
  }

  /**
   * 200MB는 고장나는 크기가 아니라 눈여겨볼 크기다.
   * 무시해도 아무 일도 일어나지 않는다.
   */
  function showSizeNotice(notice) {
    feedback.banner.show({
      id: 'file-size',
      tone: 'warn',
      title: `데이터 파일이 ${notice.sizeText}입니다`,
      message: notice.canExport
        ? `${notice.limitText}가 넘었습니다. 설정에서 오래된 기록을 별도 파일로 덜어낼 수 있습니다. 그냥 두어도 괜찮습니다.`
        : `${notice.limitText}가 넘었습니다. 지금은 내보낼 수 없는 조건이라 설정에서 이유를 확인할 수 있습니다. 그냥 두어도 괜찮습니다.`,
      actions: [{ label: '설정 열기', primary: true, onClick: () => navigate('settings') }],
    });
  }

  // ── 파일에 관한 동작 ──────────────────────────────────

  const actions = {
    async newFile() {
      if (!(await confirmLeave())) return;
      const churchName = await feedback.prompt({
        title: '새 데이터 파일',
        message: '빈 파일을 만들고 교회 이름을 적어 둡니다.',
        label: '교회 이름',
        confirmLabel: '다음',
      });
      if (!churchName) return;
      try {
        const state = await api.file.create({ churchName });
        if (state.canceled) return;
        adoptState(state);
        feedback.toast('새 데이터 파일을 만들었습니다.');
      } catch (error) {
        feedback.failure(error);
      }
    },

    async openFile() {
      if (!(await confirmLeave())) return;
      try {
        const state = await api.file.open();
        if (state.canceled) return;
        adoptState(state);
        feedback.toast('파일을 열었습니다.');
      } catch (error) {
        feedback.failure(error);
      }
    },

    async reopen() {
      if (!(await confirmLeave())) return;
      try {
        adoptState(await api.file.autoOpen());
      } catch (error) {
        feedback.failure(error);
      }
    },

    async backup() {
      try {
        const result = await api.file.backup();
        if (result.canceled) return;
        feedback.toast('백업했습니다.');
        await feedback.alert({
          title: '백업이 끝났습니다',
          message: `${result.path}\n크기 ${result.sizeText}`,
        });
      } catch (error) {
        feedback.failure(error);
      }
    },

    async exportOld() {
      let status;
      try {
        status = await api.export.status();
      } catch (error) {
        feedback.failure(error);
        return;
      }
      if (!status.canExport) {
        await feedback.alert({ title: '지금은 내보낼 수 없습니다', message: status.reasons.join('\n') });
        return;
      }

      const yes = await feedback.confirm({
        title: `${status.boundaryYear - 1}년 이전 기록을 내보낼까요?`,
        message:
          status.oldParts
            .filter((part) => part.count)
            .map((part) => `${part.label} ${format.number(part.count)}건`)
            .join(', ') +
          '이 옮겨집니다.\n' +
          '성도·세대·심방 기록과 항목은 양쪽 파일에 모두 남습니다.\n\n' +
          '사본을 다 만들고 내용이 맞는지 확인한 뒤에 원본에서 지웁니다.\n' +
          '도중에 실패하면 원본은 손대지 않은 채로 둡니다.',
        confirmLabel: '내보내기',
      });
      if (!yes) return;

      try {
        const result = await api.export.run();
        if (result.canceled) return;
        await refreshFileState();
        await feedback.alert({
          title: '내보내기가 끝났습니다',
          message:
            `${result.archiveName} (${result.archiveSizeText})\n` +
            `${format.number(result.movedCount)}건을 옮겼습니다.\n` +
            (result.compacted
              ? `원본은 ${result.sourceSizeText}로 줄었습니다.\n\n`
              : `원본의 빈자리를 정리하지 못해 크기는 ${result.sourceSizeText} 그대로입니다. 디스크 공간이 모자랐을 수 있습니다.\n\n`) +
            '사본은 따로 보관하세요. 백업은 지금 열려 있는 파일만 복사합니다.',
        });
        feedback.banner.dismiss('file-size');
      } catch (error) {
        feedback.failure(error);
      }
    },

    async reveal() {
      try {
        await api.file.reveal();
      } catch (error) {
        feedback.failure(error);
      }
    },

    async setTheme(theme) {
      try {
        const result = await api.file.setTheme({ theme });
        applyTheme(result.theme);
        if (context.state) context.state.theme = result.theme;
      } catch (error) {
        feedback.failure(error);
      }
    },

    toggleTheme() {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      actions.setTheme(next).then(() => {
        if (currentName === 'settings' && current && current.refresh) current.refresh();
      });
    },

    shortcuts() {
      const rows = [
        [`${MOD}+F`, '검색창으로 이동'],
        [`${MOD}+N`, '새 항목 등록'],
        ['↑ ↓', '목록 이동'],
        ['Esc', '입력 취소 · 닫기'],
      ];
      feedback.openModal({
        title: '단축키',
        body: el(
          'table.shortcut-table',
          {},
          el(
            'tbody',
            {},
            rows.map(([key, label]) =>
              el('tr', {}, [el('td', {}, el('span.kbd', { text: key })), el('td', { text: label })])
            )
          )
        ),
        actions: [{ label: '닫기', primary: true }],
      });
    },

    about() {
      feedback.openModal({
        title: '하늘지기',
        message:
          '성도를 살피고 교회 살림을 돌보는 로컬 전용 프로그램입니다.\n' +
          '모든 기록은 이 PC의 파일 하나에 담기며, 밖으로 나가지 않습니다.\n' +
          '앱은 쓰는 사람이 누구인지 알지 않습니다.',
        actions: [{ label: '닫기', primary: true }],
      });
    },
  };

  // ── 메뉴와 단축키 ─────────────────────────────────────

  const MENU_COMMANDS = {
    'file.new': () => actions.newFile(),
    'file.open': () => actions.openFile(),
    'file.backup': () => actions.backup(),
    'file.export': () => actions.exportOld(),
    'file.reveal': () => actions.reveal(),
    'file.reopen': () => actions.reopen(),
    'focus.search': () => current && current.focusSearch && current.focusSearch(),
    'create.new': () => current && current.createNew && current.createNew(),
    'view.theme': () => actions.toggleTheme(),
    'help.shortcuts': () => actions.shortcuts(),
    'help.about': () => actions.about(),
  };

  function bindKeys() {
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        // 창이 떠 있으면 그쪽이 먼저 받는다. 여기까지 오면 화면이 처리한다.
        if (document.getElementById('modal-root').childElementCount) return;
        if (current && current.onEscape && current.onEscape()) {
          event.preventDefault();
          return;
        }
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      }
    });
  }

  // ── 시작 ──────────────────────────────────────────────

  async function boot() {
    nodes.churchName = document.getElementById('church-name');
    nodes.nav = document.getElementById('nav');
    nodes.fileInfo = document.getElementById('file-info');
    nodes.view = document.getElementById('view');

    window.skywarden.onMenu((command) => {
      // 화면 이동은 'go.<이름>' 으로 온다. 없는 이름이면 navigate 가 무시한다.
      const handler = MENU_COMMANDS[command] || (command.startsWith('go.') ? () => navigate(command.slice(3)) : null);
      if (handler) handler();
    });
    bindKeys();

    try {
      adoptState(await api.file.autoOpen());
    } catch (error) {
      feedback.failure(error);
      adoptState({ open: false, theme: 'light' });
    }
  }

  R.app = {
    actions,
    navigate,
    startChoices,
    refreshFileState,
    get state() { return context.state; },
  };

  document.addEventListener('DOMContentLoaded', boot);
})((window.Skywarden = window.Skywarden || {}));
