// 自定义确认对话框（替代原生 confirm/alert）
// 用法：const ok = await uiConfirm({ title, message, okText, cancelText, danger })
(function () {
  'use strict';
  let current = null;   // 当前激活的解析函数

  function build(opts) {
    const mask = document.createElement('div');
    mask.className = 'ui-mask';

    const dlg = document.createElement('div');
    dlg.className = 'ui-dialog';
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-modal', 'true');

    const t = document.createElement('h3');
    t.className = 'ui-title';
    t.textContent = opts.title || '确认';

    const body = document.createElement('p');
    body.className = 'ui-message';
    body.textContent = opts.message || '';

    const actions = document.createElement('div');
    actions.className = 'ui-actions';

    const mkBtn = (text, cls, run) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ui-btn ' + (cls || '');
      b.textContent = text;
      b.addEventListener('click', run);
      return b;
    };

    const hasCancel = opts.showCancel !== false;
    if (hasCancel) actions.appendChild(mkBtn(opts.cancelText || '取消', 'ghost', () => done(false)));
    const okBtn = mkBtn(opts.okText || '确定', opts.danger ? 'primary danger' : 'primary', () => done(true));
    actions.appendChild(okBtn);

    dlg.append(t, body, actions);
    mask.appendChild(dlg);

    function close() {
      mask.remove();
      document.removeEventListener('keydown', onKey, true);
      current = null;
    }
    function done(v) {
      const r = current;
      close();
      if (r) r(v);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); done(false); }
      else if (e.key === 'Enter') { e.preventDefault(); done(true); }
    }

    mask.addEventListener('click', e => { if (e.target === mask) done(false); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(mask);
    setTimeout(() => okBtn.focus(), 0);
    return close;
  }

  window.uiConfirm = function (opts) {
    if (current) return Promise.resolve(false);   // 已有弹窗时忽略
    return new Promise(resolve => {
      current = resolve;
      build(opts || {});
    });
  };
})();
