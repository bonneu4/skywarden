'use strict';

// 입력 묶음. 교적 상세와 재정 상세가 같은 부품을 쓴다.
// 바뀐 것이 있는지 스스로 알고 있어서, 저장 단추의 상태를 화면이 따로 계산하지 않는다.

(function (R) {
  const { el, setSelectOptions } = R.dom;

  let sequence = 0;

  function buildControl(field, onInput) {
    const shared = {
      id: field.id,
      name: field.name,
      disabled: field.disabled === true,
      placeholder: field.placeholder || '',
      oninput: onInput,
      onchange: onInput,
    };

    if (field.type === 'select') {
      const select = el('select.select', shared);
      setSelectOptions(select, field.options || []);
      return select;
    }

    if (field.type === 'textarea') {
      return el('textarea.textarea', Object.assign({ rows: field.rows || 4 }, shared));
    }

    if (field.type === 'number') {
      return el('input.input.input-num', Object.assign({ type: 'number', min: '0', step: '1' }, shared));
    }

    if (field.type === 'date') {
      return el('input.input', Object.assign({ type: 'date' }, shared));
    }

    if (field.type === 'datalist') {
      sequence += 1;
      const listId = `datalist-${sequence}`;
      const input = el('input.input', Object.assign({ type: 'text', list: listId, autocomplete: 'off' }, shared));
      const list = el('datalist', { id: listId });
      (field.options || []).forEach((option) => list.appendChild(el('option', { value: option })));
      input._datalist = list;
      return input;
    }

    return el('input.input', Object.assign({ type: 'text', autocomplete: 'off' }, shared));
  }

  /**
   * @param {{fields: Array, columns?: number, onDirtyChange?: Function}} spec
   */
  function create(spec) {
    const controls = new Map();
    const grid = el(`div.field-grid${spec.columns === 1 ? '.one' : ''}`);
    let baseline = '';
    let dirty = false;

    function snapshot() {
      return JSON.stringify(values());
    }

    function checkDirty() {
      const next = snapshot() !== baseline;
      if (next !== dirty) {
        dirty = next;
        if (spec.onDirtyChange) spec.onDirtyChange(dirty);
      }
    }

    (spec.fields || []).forEach((field) => {
      sequence += 1;
      const withId = Object.assign({ id: `field-${sequence}` }, field);
      const control = buildControl(withId, checkDirty);
      controls.set(field.name, { field: withId, control });

      grid.appendChild(
        el(`div.field${field.wide ? '.wide' : ''}`, { dataset: { field: field.name } }, [
          // 구역 제목이 이미 이름을 말하고 있으면 라벨을 비워 겹쳐 적지 않는다.
          field.label ? el('label.field-label', { for: withId.id, text: field.label }) : null,
          control,
          control._datalist || null,
          field.hint ? el('div.field-hint', { text: field.hint }) : null,
        ])
      );
    });

    function values() {
      const out = {};
      controls.forEach(({ field, control }, name) => {
        out[name] = field.type === 'number' ? Math.trunc(Number(control.value) || 0) : control.value;
      });
      return out;
    }

    function set(data, options = {}) {
      controls.forEach(({ field, control }, name) => {
        const value = data[name];
        control.value = value === null || value === undefined ? (field.type === 'number' ? 0 : '') : value;
      });
      if (options.keepDirty !== true) markClean();
      else checkDirty();
    }

    function markClean() {
      baseline = snapshot();
      if (dirty) {
        dirty = false;
        if (spec.onDirtyChange) spec.onDirtyChange(false);
      }
    }

    function reset() {
      const previous = baseline;
      controls.forEach(({ control }, name) => {
        const parsed = JSON.parse(previous);
        control.value = parsed[name] === null || parsed[name] === undefined ? '' : parsed[name];
      });
      checkDirty();
    }

    function control(name) {
      const entry = controls.get(name);
      return entry ? entry.control : null;
    }

    function setOptions(name, options) {
      const target = control(name);
      if (!target || target.tagName !== 'SELECT') return;
      setSelectOptions(target, options);
      checkDirty();
    }

    function setDisabled(name, disabled, reason) {
      const entry = controls.get(name);
      if (!entry) return;
      entry.control.disabled = disabled;
      entry.control.title = disabled ? reason || '' : '';
      const wrapper = grid.querySelector(`[data-field="${name}"]`);
      if (!wrapper) return;
      let hint = wrapper.querySelector('.field-hint');
      if (disabled && reason) {
        if (!hint) {
          hint = el('div.field-hint');
          wrapper.appendChild(hint);
        }
        hint.textContent = reason;
      } else if (hint && !entry.field.hint) {
        hint.remove();
      } else if (hint) {
        hint.textContent = entry.field.hint;
      }
    }

    function focusFirst() {
      const first = grid.querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
      if (first) first.focus();
    }

    markClean();

    return {
      el: grid,
      values,
      set,
      reset,
      markClean,
      control,
      setOptions,
      setDisabled,
      focusFirst,
      isDirty: () => dirty,
    };
  }

  R.form = { create };
})((window.Skywarden = window.Skywarden || {}));
