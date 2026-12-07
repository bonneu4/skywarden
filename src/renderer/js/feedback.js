'use strict';

// 알림 · 확인 · 되물음. 화면마다 다르게 만들지 않는다.

(function (R) {
  const { el, clear } = R.dom;

  const toastArea = () => document.getElementById('toasts');
  const modalRoot = () => document.getElementById('modal-root');
  const bannerArea = () => document.getElementById('banners');

  /** 저장 시 짧은 확인 표시를 띄운다. 즉시 사라지면 반영 여부를 알 수 없다. */
  function toast(message, kind = 'ok') {
    const node = el(`div.toast${kind === 'error' ? '.error' : ''}`, {}, [
      el('span.mark', { text: kind === 'error' ? '!' : '✓' }),
      el('span', { text: message }),
    ]);
    toastArea().appendChild(node);
    setTimeout(() => {
      node.classList.add('is-leaving');
      setTimeout(() => node.remove(), 220);
    }, kind === 'error' ? 3600 : 1900);
  }

  function failure(error) {
    toast(error && error.message ? error.message : String(error), 'error');
  }

  /**
   * 확인 창. 열려 있는 동안 Esc 는 닫기, Enter 는 기본 단추다.
   * @returns {Promise<any>} 취소하면 null
   */
  function openModal({ title, message, body, actions, wide, onMount }) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKey, true);
        backdrop.remove();
        resolve(value);
      };

      const buttons = (actions || []).map((action) =>
        el(`button.btn${action.primary ? '.btn-primary' : ''}${action.danger ? '.btn-danger' : ''}`, {
          type: 'button',
          text: action.label,
          onclick: () => {
            const value = action.value !== undefined ? action.value : true;
            if (action.resolve) {
              const resolved = action.resolve();
              if (resolved === undefined) return; // 아직 닫지 않는다
              finish(resolved);
              return;
            }
            finish(value);
          },
        })
      );

      const modal = el(`div.modal${wide ? '.wide' : ''}`, { role: 'dialog', 'aria-modal': 'true' }, [
        title ? el('div.modal-title', { text: title }) : null,
        message ? el('div.modal-message', { text: message }) : null,
        body ? el('div.modal-body', {}, body) : null,
        buttons.length ? el('div.modal-actions', {}, buttons) : null,
      ]);

      const backdrop = el('div.modal-backdrop', {
        onmousedown: (event) => {
          if (event.target === backdrop) finish(null);
        },
      }, modal);

      function onKey(event) {
        if (event.key === 'Escape') {
          event.stopPropagation();
          event.preventDefault();
          finish(null);
        } else if (event.key === 'Enter' && event.target.tagName !== 'TEXTAREA') {
          // 창 안의 단추에 초점이 있으면 그 단추가 눌린다.
          if (event.target.tagName === 'BUTTON' && modal.contains(event.target)) return;
          const primary = buttons.find((button) => button.classList.contains('btn-primary'));
          if (primary) {
            event.preventDefault();
            primary.click();
          }
        }
      }

      document.addEventListener('keydown', onKey, true);
      modalRoot().appendChild(backdrop);

      const focusTarget = modal.querySelector('input, textarea, select') || buttons.find((b) => b.classList.contains('btn-primary')) || buttons[0];
      if (focusTarget) focusTarget.focus();
      if (typeof onMount === 'function') onMount(modal, finish);
    });
  }

  /** 삭제는 확인 절차를 거친다. */
  async function confirm({ title, message, confirmLabel = '확인', cancelLabel = '취소', danger = false }) {
    const result = await openModal({
      title,
      message,
      actions: [
        { label: cancelLabel, value: false },
        { label: confirmLabel, value: true, primary: !danger, danger },
      ],
    });
    return result === true;
  }

  /** 저장하지 않은 내용을 버리고 넘어갈지 묻는다. */
  function confirmDiscard() {
    return confirm({
      title: '저장하지 않은 내용이 있습니다',
      message: '이대로 넘어가면 고친 내용이 사라집니다.',
      confirmLabel: '버리고 넘어가기',
      danger: true,
    });
  }

  async function alert({ title, message }) {
    await openModal({ title, message, actions: [{ label: '확인', value: true, primary: true }] });
  }

  /** 한 줄 입력을 되묻는다. 취소하면 null */
  async function prompt({ title, message, label, value = '', placeholder = '', confirmLabel = '확인' }) {
    const input = el('input.input', { type: 'text', value, placeholder });
    const error = el('div.field-hint');
    const result = await openModal({
      title,
      message,
      body: el('div.field', {}, [label ? el('label.field-label', { text: label }) : null, input, error]),
      actions: [
        { label: '취소', value: null },
        {
          label: confirmLabel,
          primary: true,
          resolve: () => {
            const typed = input.value.trim();
            if (!typed) {
              error.textContent = '내용을 입력하세요.';
              input.focus();
              return undefined;
            }
            return typed;
          },
        },
      ],
      onMount: () => input.select(),
    });
    return result;
  }

  /**
   * 위쪽 띠 알림. 무시해도 아무 일도 일어나지 않는 종류의 알림에 쓴다.
   */
  const banner = {
    show({ id, title, message, tone = 'info', actions = [] }) {
      const area = bannerArea();
      const existing = area.querySelector(`[data-banner="${id}"]`);
      if (existing) existing.remove();
      const node = el(`div.banner${tone === 'warn' ? '.warn' : ''}`, { dataset: { banner: id } }, [
        el('div.banner-body', {}, [
          title ? el('div.banner-title', { text: title }) : null,
          message ? el('div', { text: message }) : null,
        ]),
        ...actions.map((action) =>
          el(`button.btn.btn-sm${action.primary ? '.btn-primary' : ''}`, {
            type: 'button',
            text: action.label,
            onclick: action.onClick,
          })
        ),
        el('button.btn.btn-quiet.btn-sm', { type: 'button', text: '닫기', onclick: () => node.remove() }),
      ]);
      area.appendChild(node);
    },
    dismiss(id) {
      const node = bannerArea().querySelector(`[data-banner="${id}"]`);
      if (node) node.remove();
    },
    clear() {
      clear(bannerArea());
    },
  };

  R.feedback = { toast, failure, confirm, confirmDiscard, alert, prompt, openModal, banner };
})((window.Skywarden = window.Skywarden || {}));
