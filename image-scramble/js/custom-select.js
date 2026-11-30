// 通用自定义下拉：把 <select data-custom> 替换成自定义按钮 + 列表
// 原生 select 保留在 DOM 中（display:none），value/options/change 行为不变
(function () {
  'use strict';
  function enhance(sel) {
    if (sel.dataset.customReady) return;
    sel.dataset.customReady = '1';

    const wrap = document.createElement('div');
    wrap.className = 'cselect';
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cselect-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    const label = document.createElement('span');
    label.className = 'cselect-label';
    const arrow = document.createElement('i');
    arrow.className = 'cselect-arrow';
    btn.append(label, arrow);

    const list = document.createElement('div');
    list.className = 'cselect-list';
    list.hidden = true;
    list.setAttribute('role', 'listbox');
    wrap.append(btn, list);

    function sync() {
      const op = sel.options[sel.selectedIndex];
      label.textContent = op ? op.textContent : '';
      list.innerHTML = '';
      Array.prototype.forEach.call(sel.options, function (o) {
        const item = document.createElement('div');
        item.className = 'cselect-item' + (o.selected ? ' on' : '');
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', o.selected ? 'true' : 'false');
        item.textContent = o.textContent;
        item.addEventListener('click', function () { choose(o.value); });
        list.appendChild(item);
      });
      btn.disabled = sel.disabled;
    }
    function open() {
      list.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      document.addEventListener('click', outside, true);
      document.addEventListener('keydown', keys, true);
    }
    function close() {
      list.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('click', outside, true);
      document.removeEventListener('keydown', keys, true);
    }
    function outside(e) { if (!wrap.contains(e.target)) close(); }
    function keys(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); btn.focus(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (list.hidden) { open(); return; }
        const items = Array.prototype.slice.call(list.querySelectorAll('.cselect-item'));
        const idx = items.findIndex(function (el) { return el.classList.contains('on'); });
        const next = e.key === 'ArrowDown'
          ? Math.min(items.length - 1, idx + 1)
          : Math.max(0, idx - 1);
        if (items[next]) { choose(sel.options[next].value); open(); }
      }
    }
    function choose(v) {
      sel.value = v;
      sync();
      close();
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }

    btn.addEventListener('click', function () { list.hidden ? open() : close(); });

    // 程序里直接 sel.value = x 时同步显示
    const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    Object.defineProperty(sel, 'value', {
      configurable: true,
      get: function () { return desc.get.call(sel); },
      set: function (v) { desc.set.call(sel, v); sync(); },
    });
    sel.addEventListener('change', sync);
    sync();
  }
  window.enhanceCustomSelects = function () {
    document.querySelectorAll('select[data-custom]').forEach(enhance);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enhanceCustomSelects);
  else enhanceCustomSelects();
})();
