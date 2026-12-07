'use strict';

// 화면 조각을 만드는 가장 작은 도구. 다른 파일은 모두 이 위에 놓인다.

(function (R) {
  function append(parent, children) {
    if (children === null || children === undefined || children === false) return;
    if (Array.isArray(children)) {
      children.forEach((child) => append(parent, child));
      return;
    }
    parent.appendChild(children instanceof Node ? children : document.createTextNode(String(children)));
  }

  /**
   * el('div.card.wide', { text: '안녕' }, [자식…])
   * 'on클릭' 같은 on* 속성은 이벤트로, 나머지는 속성으로 붙는다.
   */
  function el(spec, props, children) {
    const [tag, ...classes] = String(spec).split('.');
    const node = document.createElement(tag || 'div');
    if (classes.length) node.className = classes.join(' ');

    Object.entries(props || {}).forEach(([key, value]) => {
      if (value === null || value === undefined || value === false) return;
      if (key === 'class') node.className = [node.className, value].filter(Boolean).join(' ');
      else if (key === 'text') node.textContent = value;
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else if (key === 'style') Object.assign(node.style, value);
      else if (key.startsWith('on') && typeof value === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (key === 'value' || key === 'checked' || key === 'disabled' || key === 'selected') {
        node[key] = value;
      } else {
        node.setAttribute(key, value === true ? '' : value);
      }
    });

    append(node, children);
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
    return node;
  }

  function fill(node, children) {
    clear(node);
    append(node, children);
    return node;
  }

  /** 갈래 고르기(.seg) 안의 단추 하나 */
  function segItem(active, label, onclick) {
    return el(`button.seg-item${active ? '.is-active' : ''}`, { type: 'button', text: label, onclick });
  }

  /** 선택 상자의 후보를 갈아 끼운다. 고른 값이 아직 있으면 그대로 둔다. */
  function setSelectOptions(select, options) {
    const previous = select.value;
    clear(select);
    options.forEach((option) =>
      select.appendChild(el('option', { value: option.value, text: option.label, disabled: option.disabled === true }))
    );
    const stillThere = options.some((option) => String(option.value) === previous);
    select.value = stillThere ? previous : options.length ? options[0].value : '';
  }

  function debounce(fn, wait) {
    let timer = null;
    return function debounced(...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  /**
   * 지금 쓸 수 없는 버튼은 감추지 않고 회색으로 둔다.
   * 왜 지금 쓸 수 없는지 함께 알린다. 이유 없이 회색이면 고장으로 보인다.
   */
  function availability(button, enabled, reason, hintNode) {
    button.disabled = !enabled;
    button.title = enabled ? button.dataset.tip || '' : reason || '';
    if (hintNode) hintNode.textContent = enabled ? '' : reason || '';
    return button;
  }

  R.dom = { el, clear, fill, append, segItem, setSelectOptions, debounce, availability };
})((window.Skywarden = window.Skywarden || {}));
