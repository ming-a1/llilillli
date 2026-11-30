/* ============================================================
   Lumina Chat · 主应用逻辑
   ============================================================ */
(function () {
  "use strict";

  var $ = function (sel) { return document.querySelector(sel); };
  var esc = LuminaMD.escapeHtml;
  var md = function (text) { return LuminaMD.render(text); };

  var ICONS = {
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
    refresh: '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="m20 6-11 11-5-5"/></svg>',
    cube: '<svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    speak: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    pin: '<svg viewBox="0 0 24 24"><path d="M9 4h6l-1 6 3 3H7l3-3-1-6z"/><path d="M12 13v7"/></svg>',
    folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>',
    archive: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/></svg>'
  };

  var SUGGESTIONS = [
    { title: "写一段代码", desc: "用 Python 写一个贪吃蛇小游戏，带注释", text: "用 Python 写一个贪吃蛇小游戏，代码带详细中文注释。" },
    { title: "头脑风暴", desc: "给我的产品想 5 个 slogan", text: "帮我为一款面向开发者的 AI 聊天工具想 5 个 slogan，风格简洁有力。" },
    { title: "解释概念", desc: "用小学生能懂的话解释量子纠缠", text: "用小学生也能听懂的话，解释什么是量子纠缠，并举一个生活中的类比。" },
    { title: "润色文案", desc: "把这段话改得更专业自然", text: "帮我润色下面这段文字，让表达更专业、自然、有节奏感：\n" }
  ];

  /* ---------- 运行时状态 ---------- */
  var stream = { running: false, controller: null, convId: null, msgId: null, token: 0 };
  var form = { editingId: null, fetched: null, selected: null };
  var picker = { mode: "form", providerId: null, models: [], selected: {}, visible: [] };
  var assistantDraft = { avatar: "" };
  var shareDraftLogo = ""; // 分享卡片 Logo 草稿（URL 或 dataURL）
  var deferredInstallPrompt = null; // PWA 安装事件句柄
  var convFilter = { view: "all", folderId: null }; // 会话筛选：all / folder / archived
  var moveTargetId = null;

  /* ============================================================
     工具
     ============================================================ */
  /* 渲染安全兜底：即使渲染层出错，也不允许 <style>/<script>/危险 URL 破坏页面 */
  function sanitizeRendered(root) {
    if (!root) return;
    Array.prototype.forEach.call(
      root.querySelectorAll("style,script,link,meta,base,iframe,object,embed,form"),
      function (el) {
        if (el.parentNode) el.parentNode.removeChild(el);
      }
    );
    Array.prototype.forEach.call(root.querySelectorAll("*"), function (el) {
      Array.prototype.slice.call(el.attributes || []).forEach(function (attr) {
        var name = attr.name.toLowerCase();
        var value = String(attr.value || "").replace(/[\u0000-\u0020\u00a0\u2028\u2029\s]+/g, "");
        if (name.indexOf("on") === 0) {
          el.removeAttribute(attr.name);
        } else if ((name === "href" || name === "src" || name === "xlink:href") &&
                   !/^(https?:|data:image\/|mailto:|#)/i.test(value)) {
          el.removeAttribute(attr.name);
        }
      });
    });
  }

  /* ---------- 渲染增强：KaTeX 公式 + Mermaid 图表（CDN 可用时生效） ---------- */
  function initMermaid() {
    if (!window.mermaid) return;
    try {
      window.mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "neutral", fontFamily: "inherit" });
    } catch (err) { /* 忽略重复初始化 */ }
  }

  function renderEnhancements(root) {
    if (!root) return;
    if (window.renderMathInElement) {
      try {
        window.renderMathInElement(root, {
          delimiters: [
            { left: "$$", right: "$$", display: true },
            { left: "\\[", right: "\\]", display: true },
            { left: "$", right: "$", display: false },
            { left: "\\(", right: "\\)", display: false }
          ],
          ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code", "option"]
        });
      } catch (err) { /* 公式渲染失败时保留原文 */ }
    }
    if (window.mermaid) {
      Array.prototype.forEach.call(
        root.querySelectorAll(".mermaid-host[data-diagram]:not([data-done])"),
        function (host) {
          host.setAttribute("data-done", "1");
          host.textContent = host.getAttribute("data-diagram") || "";
          try {
            if (window.mermaid.run) window.mermaid.run({ nodes: [host] });
            else if (window.mermaid.init) window.mermaid.init(undefined, host);
          } catch (err) {
            host.classList.add("mermaid-error");
          }
        }
      );
    }
  }

  /* ---------- HTML 预览（沙箱 iframe） ---------- */
  var previewCode = "";
  function openPreview(code) {
    previewCode = code;
    var frame = $("#previewFrame");
    if (frame) frame.srcdoc = code;
    openModal("modalPreview");
  }

  function toast(message, type) {
    var wrap = $("#toasts");
    var el = document.createElement("div");
    el.className = "toast" + (type === "err" ? " err" : "");
    el.innerHTML = '<span class="bar"></span><span class="toast-text"></span>';
    el.querySelector(".toast-text").textContent = message;
    wrap.appendChild(el);
    setTimeout(function () {
      el.classList.add("out");
      setTimeout(function () { el.remove(); }, 240);
    }, 3200);
  }

  /* ---------- 自定义确认 / 输入弹窗（替代原生 confirm/prompt） ---------- */
  var askState = null;

  function settleAsk(value) {
    if (!askState) return;
    var resolve = askState.resolve;
    askState = null;
    resolve(value);
  }

  function askConfirm(message, okLabel) {
    return new Promise(function (resolve) {
      askState = { resolve: resolve, kind: "confirm" };
      $("#confirmMessage").textContent = String(message || "");
      $("#confirmOk").textContent = okLabel || "确定";
      openModal("modalConfirm");
      setTimeout(function () { $("#confirmOk").focus(); }, 60);
    });
  }

  function askPrompt(message, value, title) {
    return new Promise(function (resolve) {
      askState = { resolve: resolve, kind: "prompt" };
      $("#promptMessage").textContent = String(message || "");
      $("#promptTitle").textContent = title || "输入";
      $("#promptInput").value = value == null ? "" : String(value);
      openModal("modalPrompt");
      setTimeout(function () {
        var input = $("#promptInput");
        input.focus();
        input.select();
      }, 60);
    });
  }

  function formatTime(ts) {
    var d = new Date(ts);
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function formatConvTime(ts) {
    var now = new Date();
    var startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (ts >= startToday) return "今天";
    if (ts >= startToday - 86400000) return "昨天";
    if (ts >= startToday - 7 * 86400000) return "近 7 天";
    return "更早";
  }

  function openModal(id) {
    var el = document.getElementById(id);
    if (el) el.hidden = false;
  }

  function closeModal(id) {
    var el = document.getElementById(id);
    if (el) el.hidden = true;
  }

  function anyModalOpen() {
    // 返回最上层（DOM 靠后）的可见弹窗，保证 Esc 逐层关闭
    var list = Array.prototype.slice.call(document.querySelectorAll(".modal-backdrop"));
    for (var i = list.length - 1; i >= 0; i--) {
      if (!list[i].hidden) return list[i];
    }
    return null;
  }

  /* ============================================================
     主题
     ============================================================ */
  function applyTheme() {
    var mode = Store.state.settings.theme || "light";
    var resolved = mode;
    if (mode === "auto") {
      resolved = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    document.documentElement.dataset.theme = resolved;
    var accent = Store.state.settings.accent || "mono";
    document.documentElement.dataset.accent = accent;
    document.documentElement.dataset.fontsize = Store.state.settings.fontSize || "normal";
    document.documentElement.dataset.density = Store.state.settings.density || "normal";
    Array.prototype.forEach.call(document.querySelectorAll("#themeSegmented button"), function (btn) {
      btn.classList.toggle("active", btn.dataset.themeValue === mode);
    });
    Array.prototype.forEach.call(document.querySelectorAll("#accentSwatches .swatch"), function (btn) {
      btn.classList.toggle("active", btn.dataset.accentValue === accent);
    });
  }

  /* ============================================================
     供应商 & 模型
     ============================================================ */
  function allModels() { return Store.allModels(); }

  function currentModel() {
    var conv = Store.activeConversation();
    var models = allModels();
    if (conv && conv.modelRef) {
      var found = models.find(function (m) {
        return m.providerId === conv.modelRef.providerId && m.modelId === conv.modelRef.modelId;
      });
      if (found) return found;
    }
    return models[0] || null;
  }

  /* ---------- 形象（名称 + 头像）：助手 / 我 ---------- */
  function assistantIdentity() {
    var conv = Store.activeConversation();
    var global = (Store.state.settings && Store.state.settings.assistant) || {};
    var custom = (conv && conv.assistant) || {};
    return {
      name: custom.name || global.name || "AI 助手",
      avatar: custom.avatar || global.avatar || ""
    };
  }

  function userIdentity() {
    var conv = Store.activeConversation();
    var global = (Store.state.settings && Store.state.settings.user) || {};
    var custom = (conv && conv.user) || {};
    return {
      name: custom.name || global.name || "我",
      avatar: custom.avatar || global.avatar || ""
    };
  }

  function avatarInner(name, avatar) {
    // 只接受 http(s) 与 data:image，杜绝空串/相对路径被解析成页面自身
    if (avatar && /^(https?:\/\/|data:image\/)/i.test(avatar)) {
      return '<img src="' + esc(avatar) + '" alt="" />';
    }
    var ch = String(name || "AI").trim().slice(0, 1).toUpperCase();
    return esc(ch);
  }

  /* ---------- 推理等级（Codex 风格滑条） ---------- */
  var EFFORT_LEVELS = [
    { name: "关闭", api: null,      desc: "不发送推理参数，走模型默认行为" },
    { name: "极简", api: "minimal", desc: "最快响应，几乎不思考" },
    { name: "低",   api: "low",     desc: "速度优先，浅度思考" },
    { name: "中",   api: "medium",  desc: "默认推理深度" },
    { name: "高",   api: "high",    desc: "更深的思考，回答更缜密" },
    { name: "最高", api: "xhigh",   desc: "全力推理 · 星云全开" }
  ];
  var EFFORT_MAX = EFFORT_LEVELS.length - 1;
  var EFFORT_STARS = 22;

  function hash01(n) {
    var x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function lerpHex(a, b, t) {
    t = Math.max(0, Math.min(1, t));
    var ca = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)];
    var cb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)];
    return "#" + ca.map(function (v, i) {
      var out = Math.round(v + (cb[i] - v) * t).toString(16);
      return out.length < 2 ? "0" + out : out;
    }).join("");
  }

  /* 色彩/能量由位置连续驱动：0 → 蓝 #4d93f8，前 1/3 恒蓝，
     2/3 → 紫罗兰 #9333ea，1 → 深紫 #4c1d95；能量（星云/星尘）第二档后才亮起 */
  function effortPct(v) { return Math.max(0, Math.min(1, v / EFFORT_MAX)); }
  function effortEnergy(v) { return Math.max(0, (effortPct(v) - 1 / 3) / (2 / 3)); }
  function effortFillColor(v) {
    var pct = effortPct(v);
    if (pct <= 1 / 3) return "#4d93f8";
    if (pct <= 2 / 3) return lerpHex("#4d93f8", "#9333ea", (pct - 1 / 3) * 3);
    return lerpHex("#9333ea", "#4c1d95", (pct - 2 / 3) * 3);
  }
  function effortValueColor(v) {
    var e = effortEnergy(v);
    return e <= 0 ? "" : lerpHex("#4d93f8", "#8b5cf6", Math.min(1, e * 1.4));
  }

  function currentModelKey() {
    var model = currentModel();
    return model ? model.key : "__default__";
  }

  function effortApiForConv(conv) {
    if (!conv || !conv.modelRef) return null;
    var idx = Math.round(Store.effortForModel(conv.modelRef.providerId + "::" + conv.modelRef.modelId));
    var level = EFFORT_LEVELS[Math.max(0, Math.min(EFFORT_MAX, idx))];
    return level ? level.api : null;
  }

  function starsHtml(energy) {
    // 确定性星尘：相位=黄金比低差异序列；高度=确定性乱序槽位（避免排成斜线）；
    // 亮度 0.5~1 且越亮越大；±8% 时长差保留速度层次；reduced-motion 时整体放慢 2.6×
    var order = [];
    for (var i = 0; i < EFFORT_STARS; i++) order.push(i);
    order.sort(function (a, b) { return hash01(a * 3 + 7) - hash01(b * 3 + 7); });
    var slotOf = {};
    order.forEach(function (star, slot) { slotOf[star] = slot; });

    var speed = 0.35 + 1.65 * energy;
    var count = Math.round(EFFORT_STARS * energy);
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var html = "";
    for (var i = 0; i < EFFORT_STARS; i++) {
      var b = 0.5 + 0.5 * hash01(i * 2 + 1);
      var top = 8 + 84 * (slotOf[i] / (EFFORT_STARS - 1));
      var dur = (3 / speed) * (1 + (hash01(i * 5 + 3) - 0.5) * 0.16) * (reduce ? 2.6 : 1);
      var delay = -hash01(i * 0.6180339887 + 0.2) * dur;
      html += '<i class="effort-star" style="--b:' + b.toFixed(2) +
        ";top:" + top.toFixed(1) + "%;animation-duration:" + dur.toFixed(2) +
        "s;animation-delay:" + delay.toFixed(2) + "s" +
        (i < count ? "" : ";display:none") + '"></i>';
    }
    return html;
  }

  function effortSectionHtml() {
    var idx = Math.max(0, Math.min(EFFORT_MAX, Math.round(Store.effortForModel(currentModelKey()))));
    var pct = effortPct(idx);
    var energy = effortEnergy(idx);
    var fill = effortFillColor(idx);
    var valueColor = effortValueColor(idx);
    return (
      '<div class="effort-row" id="effortRow" style="--pct:' + pct.toFixed(4) +
      ";--energy:" + energy.toFixed(3) +
      ";--row-a:" + (0.16 + 0.34 * energy).toFixed(3) +
      ";--star-a:" + (energy > 0 ? (0.6 + 0.4 * energy).toFixed(3) : "0") +
      ";--fill-end:" + fill +
      ";--knob-bg:" + fill + '">' +
      '<div class="effort-head"><span class="effort-label">推理等级</span>' +
      '<span class="effort-value" id="effortValue"' +
      (valueColor ? ' style="color:' + valueColor + '"' : "") + ">" + EFFORT_LEVELS[idx].name + "</span></div>" +
      '<div class="effort-track">' +
      '<div class="effort-fill"></div><div class="effort-energy"></div>' +
      '<div class="effort-stars">' + starsHtml(energy) + "</div>" +
      '<input type="range" class="effort-input" id="effortInput" min="0" max="' + EFFORT_MAX +
      '" step="any" value="' + idx + '" aria-label="推理等级" />' +
      "</div>" +
      '<div class="effort-desc" id="effortDesc">' + EFFORT_LEVELS[idx].desc + "</div></div>"
    );
  }

  function updateEffortUI(v) {
    var row = $("#effortRow");
    if (!row) return;
    var idx = Math.max(0, Math.min(EFFORT_MAX, Math.round(v)));
    var pct = effortPct(v);
    var energy = effortEnergy(v);
    var fill = effortFillColor(v);
    row.style.setProperty("--pct", pct.toFixed(4));
    row.style.setProperty("--energy", energy.toFixed(3));
    row.style.setProperty("--row-a", (0.16 + 0.34 * energy).toFixed(3));
    row.style.setProperty("--star-a", energy > 0 ? (0.6 + 0.4 * energy).toFixed(3) : "0");
    row.style.setProperty("--fill-end", fill);
    row.style.setProperty("--knob-bg", fill);

    var valueEl = $("#effortValue");
    if (valueEl) {
      valueEl.textContent = EFFORT_LEVELS[idx].name;
      var color = effortValueColor(idx);
      if (color) valueEl.style.color = color;
      else valueEl.style.removeProperty("color");
    }
    var desc = $("#effortDesc");
    if (desc) desc.textContent = EFFORT_LEVELS[idx].desc;

    var stars = row.querySelectorAll(".effort-star");
    var count = Math.round(stars.length * energy);
    for (var i = 0; i < stars.length; i++) {
      stars[i].style.display = i < count ? "" : "none";
    }
  }

  function openProviderForm(providerId) {
    form.editingId = providerId || null;
    form.fetched = null;
    form.selected = null;
    form.fetchedNames = {};

    var provider = providerId ? Store.getProvider(providerId) : null;
    $("#providerModalTitle").textContent = provider ? "编辑供应商" : "添加供应商";
    $("#pfName").value = provider ? provider.name : "";
    $("#pfBaseURL").value = provider ? provider.baseURL : "";
    $("#pfApiKey").value = provider ? provider.apiKey : "";
    $("#pfApiKeysExtra").value = provider && Array.isArray(provider.apiKeys)
      ? provider.apiKeys.filter(function (k) { return k !== provider.apiKey; }).join("\n")
      : "";
    var backupSel = $("#pfBackup");
    if (backupSel) {
      backupSel.innerHTML = '<option value="">无</option>' + Store.state.providers
        .filter(function (p) { return p.id !== providerId; })
        .map(function (p) {
          return '<option value="' + esc(p.id) + '"' +
            ((provider && provider.backupId === p.id) ? " selected" : "") + ">" + esc(p.name) + "</option>";
        }).join("");
    }
    $("#pfStatus").textContent = provider
      ? "已有 " + (provider.models || []).length + " 个模型。可点击「获取模型」重新选择。"
      : "";
    $("#pfStatus").className = "form-status";
    $("#btnFetchModels").disabled = false;
    $("#fetchModelsLabel").textContent = "获取模型";
    openModal("modalProvider");
    setTimeout(function () { $("#pfName").focus(); }, 60);
  }

  function readProviderForm() {
    var primary = $("#pfApiKey").value.trim();
    var extra = $("#pfApiKeysExtra").value.split("\n")
      .map(function (s) { return s.trim(); })
      .filter(Boolean);
    var apiKeys = [];
    if (primary) apiKeys.push(primary);
    extra.forEach(function (k) { if (apiKeys.indexOf(k) === -1) apiKeys.push(k); });
    return {
      name: $("#pfName").value.trim(),
      baseURL: $("#pfBaseURL").value.trim(),
      apiKey: primary,
      apiKeys: apiKeys,
      backupId: $("#pfBackup").value || ""
    };
  }

  function validateProviderForm(requireKey) {
    var data = readProviderForm();
    if (!data.name) { toast("请填写供应商名称", "err"); $("#pfName").focus(); return null; }
    if (!data.baseURL || !/^https?:\/\//i.test(data.baseURL)) {
      toast("Base URL 需以 http(s):// 开头", "err");
      $("#pfBaseURL").focus();
      return null;
    }
    if (requireKey && !data.apiKey) {
      toast("请填写 API Key（获取模型需要）", "err");
      $("#pfApiKey").focus();
      return null;
    }
    return data;
  }

  function handleFetchModels() {
    var data = validateProviderForm(true);
    if (!data) return;
    form.selected = null; // 重新拉取后旧勾选失效，须经弹窗重新确认
    var btn = $("#btnFetchModels");
    var status = $("#pfStatus");
    btn.disabled = true;
    $("#fetchModelsLabel").textContent = "获取中…";
    status.className = "form-status loading";
    status.textContent = "正在请求 " + LuminaAPI.modelEndpoints(data.baseURL)[0] + " …";

    LuminaAPI.fetchModels(data).then(function (result) {
      btn.disabled = false;
      $("#fetchModelsLabel").textContent = "获取模型";
      status.className = "form-status ok";
      status.textContent = "已发现 " + result.models.length + " 个模型（" + result.endpoint + "）";
      form.fetched = result.models;
      // 已选模型：编辑时保留原有选择，新建时默认全选
      var preselected = {};
      var editingProvider = form.editingId ? Store.getProvider(form.editingId) : null;
      var existing = editingProvider ? (editingProvider.models || []) : [];
      result.models.forEach(function (m) {
        var isExisting = existing.some(function (e) { return e.id === m.id; });
        preselected[m.id] = form.editingId ? isExisting : true;
      });
      openModelPicker("form", null, result.models, preselected);
    }).catch(function (err) {
      btn.disabled = false;
      $("#fetchModelsLabel").textContent = "获取模型";
      status.className = "form-status err";
      status.textContent = (err && err.message) || String(err);
    });
  }

  function handleSaveProvider() {
    var data = validateProviderForm(false);
    if (!data) return;

    var models;
    if (form.selected) {
      models = form.fetched
        .filter(function (m) { return form.selected[m.id]; })
        .map(function (m) { return { id: m.id, name: m.name }; });
    } else if (form.editingId) {
      var editingProvider = Store.getProvider(form.editingId);
      models = editingProvider ? (editingProvider.models || []) : [];
    } else {
      models = [];
    }

    var provider = {
      id: form.editingId || undefined,
      name: data.name,
      baseURL: data.baseURL,
      apiKey: data.apiKey,
      apiKeys: data.apiKeys,
      backupId: data.backupId,
      models: models
    };
    var saved = Store.upsertProvider(provider);
    closeModal("modalProvider");
    renderAll();
    toast(form.editingId ? "供应商已更新 · " + saved.name : "已添加供应商 · " + saved.name + "（" + models.length + " 个模型）");
    if (!models.length) {
      toast("提示：还没有模型，可在供应商管理里「获取模型」", "err");
    }
    form.editingId = null;
    form.fetched = null;
    form.selected = null;
  }

  /* ---------- 形象弹窗（助手 / 我 共用） ---------- */
  var identityScope = "assistant"; // 'assistant' | 'user'

  function openIdentityModal(scope) {
    identityScope = scope === "user" ? "user" : "assistant";
    syncIdentityModal();
    openModal("modalAssistant");
    setTimeout(function () { $("#assistantName").focus(); }, 60);
  }

  function syncIdentityModal() {
    var conv = Store.activeConversation();
    var identity = identityScope === "user" ? userIdentity() : assistantIdentity();
    assistantDraft.avatar = identity.avatar;
    $("#identityTitle").textContent = identityScope === "user" ? "我的形象" : "助手形象";
    Array.prototype.forEach.call(document.querySelectorAll("#identitySegmented button"), function (btn) {
      btn.classList.toggle("active", btn.dataset.identity === identityScope);
    });
    $("#assistantName").value = identity.name;
    $("#avatarUrl").value = /^https?:/i.test(identity.avatar || "") ? identity.avatar : "";
    $("#assistantOnlyConv").checked = !!(conv && conv[identityScope]);
    $("#assistantScopeWrap").style.display = conv ? "" : "none";
    updateAvatarPreview();
  }

  function updateAvatarPreview() {
    var fallback = identityScope === "user" ? "我" : "AI 助手";
    var name = $("#assistantName").value.trim() || fallback;
    $("#avatarPreview").innerHTML = avatarInner(name, assistantDraft.avatar);
  }

  function handleAvatarFile(file) {
    if (!file) return;
    if (!/^image\//i.test(file.type)) { toast("请选择图片文件", "err"); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        // 居中裁方 + 压缩为 128×128 JPEG，避免撑爆 localStorage
        var size = 128;
        var canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        var ctx = canvas.getContext("2d");
        var side = Math.min(img.width, img.height);
        ctx.drawImage(
          img,
          (img.width - side) / 2, (img.height - side) / 2, side, side,
          0, 0, size, size
        );
        assistantDraft.avatar = canvas.toDataURL("image/jpeg", 0.85);
        $("#avatarUrl").value = "";
        updateAvatarPreview();
        toast("头像已载入，点击「保存」生效");
      };
      img.onerror = function () { toast("图片读取失败", "err"); };
      img.src = reader.result;
    };
    reader.onerror = function () { toast("图片读取失败", "err"); };
    reader.readAsDataURL(file);
  }

  function handleSaveIdentity() {
    var conv = Store.activeConversation();
    var isUser = identityScope === "user";
    var value = {
      name: $("#assistantName").value.trim() || (isUser ? "我" : "AI 助手"),
      avatar: assistantDraft.avatar || ""
    };
    if ($("#assistantOnlyConv").checked && conv) {
      conv[identityScope] = value;
    } else {
      Store.state.settings[identityScope] = value;
    }
    Store.save();
    closeModal("modalAssistant");
    renderAll();
    toast((isUser ? "我的形象" : "助手形象") + "已更新 · " + value.name);
  }

  /* ---------- 模型选择弹窗 ---------- */
  function openModelPicker(mode, providerId, models, preselected) {
    picker.mode = mode;
    picker.providerId = providerId;
    picker.models = models;
    picker.selected = preselected || {};
    $("#modelSearch").value = "";
    renderModelPicker();
    openModal("modalModels");
    setTimeout(function () { $("#modelSearch").focus(); }, 60);
  }

  function renderModelPicker() {
    var keyword = $("#modelSearch").value.trim().toLowerCase();
    picker.visible = picker.models.filter(function (m) {
      return !keyword || m.id.toLowerCase().indexOf(keyword) !== -1 || (m.name || "").toLowerCase().indexOf(keyword) !== -1;
    });

    var grid = $("#modelGrid");
    if (!picker.visible.length) {
      grid.innerHTML = '<div class="model-grid-empty">没有匹配的模型</div>';
    } else {
      grid.innerHTML = picker.visible.map(function (m) {
        var checked = picker.selected[m.id] ? " checked" : "";
        return (
          '<label class="model-card' + (picker.selected[m.id] ? " checked" : "") + '">' +
          '<input type="checkbox" data-model-id="' + esc(m.id) + '"' + checked + " />" +
          '<span class="model-id" title="' + esc(m.name || m.id) + '">' + esc(m.id) + "</span>" +
          "</label>"
        );
      }).join("");
    }

    var total = picker.models.length;
    var picked = Object.keys(picker.selected).filter(function (id) { return picker.selected[id]; }).length;
    $("#modelPickerMeta").textContent = "共 " + total + " 个模型 · 已选 " + picked + " 个";
    $("#btnConfirmModels").textContent = picker.mode === "merge"
      ? "更新模型列表（" + picked + "）"
      : "添加所选模型（" + picked + "）";
  }

  function handleConfirmModels() {
    var pickedIds = Object.keys(picker.selected).filter(function (id) { return picker.selected[id]; });
    var pickedModels = picker.models
      .filter(function (m) { return picker.selected[m.id]; })
      .map(function (m) { return { id: m.id, name: m.name }; });

    if (picker.mode === "form") {
      form.selected = {};
      pickedIds.forEach(function (id) { form.selected[id] = true; });
      closeModal("modalModels");
      $("#pfStatus").className = "form-status ok";
      $("#pfStatus").textContent = "已选择 " + pickedIds.length + " 个模型，点击「保存供应商」完成添加。";
      return;
    }

    // merge：直接更新供应商模型
    var provider = Store.getProvider(picker.providerId);
    if (provider) {
      provider.models = pickedModels;
      Store.save();
    }
    closeModal("modalModels");
    renderAll();
    renderProviderList();
    toast("模型列表已更新 · " + pickedIds.length + " 个模型");
  }

  /* ---------- 供应商管理 ---------- */
  function renderProviderList() {
    var wrap = $("#providerList");
    var providers = Store.state.providers;
    if (!providers.length) {
      wrap.innerHTML =
        '<div class="provider-empty">还没有供应商<br />点击下方「添加供应商」接入你的第一个 API。<br /><br />' +
        "支持 DeepSeek / OpenAI / Moonshot / 智谱 / Ollama 等一切 OpenAI 兼容接口。</div>";
      return;
    }
    wrap.innerHTML = providers.map(function (p) {
      return (
        '<div class="provider-card" data-provider-id="' + esc(p.id) + '">' +
        '<div class="provider-logo">' + esc((p.name || "?").slice(0, 1).toUpperCase()) + "</div>" +
        '<div class="provider-info">' +
        "<strong>" + esc(p.name) + "</strong>" +
        "<p>" + esc(p.baseURL) + "</p>" +
        '<div class="tags"><span class="tag">' + (p.models || []).length + " 个模型</span>" +
        '<span class="tag">Key ···' + esc(String(p.apiKey || "").slice(-4)) + "</span></div>" +
        "</div>" +
        '<div class="provider-actions">' +
        '<button data-action="provider-models">' + ICONS.cube + "获取模型</button>" +
        '<button data-action="provider-edit">' + ICONS.edit + "编辑</button>" +
        '<button class="danger" data-action="provider-delete">' + ICONS.trash + "删除</button>" +
        "</div></div>"
      );
    }).join("");
  }

  function handleProviderAction(action, providerId, btn) {
    var provider = Store.getProvider(providerId);
    if (!provider) return;

    if (action === "provider-edit") {
      closeModal("modalProviders");
      openProviderForm(providerId);
      return;
    }

    if (action === "provider-delete") {
      askConfirm("删除供应商「" + provider.name + "」？其 API Key 会一并移除。", "删除").then(function (ok) {
        if (!ok) return;
        Store.removeProvider(providerId);
        renderAll();
        renderProviderList();
        toast("已删除供应商 · " + provider.name);
      });
      return;
    }

    if (action === "provider-models") {
      if (btn) { btn.disabled = true; }
      LuminaAPI.fetchModels(provider).then(function (result) {
        if (btn) btn.disabled = false;
        var preselected = {};
        result.models.forEach(function (m) {
          preselected[m.id] = (provider.models || []).some(function (e) { return e.id === m.id; });
        });
        openModelPicker("merge", providerId, result.models, preselected);
      }).catch(function (err) {
        if (btn) btn.disabled = false;
        toast((err && err.message) || String(err), "err");
      });
      return;
    }
  }

  /* ============================================================
     对话列表 & 消息
     ============================================================ */
  function renderFilterChips() {
    var wrap = $("#filterChips");
    if (!wrap) return;
    var folders = Store.state.folders || [];
    var chips = ['<button class="filter-chip' + (convFilter.view === "all" ? " active" : "") + '" data-filter="all">全部</button>'];
    folders.forEach(function (f) {
      chips.push(
        '<button class="filter-chip' + (convFilter.view === "folder" && convFilter.folderId === f.id ? " active" : "") +
        '" data-filter="folder" data-folder-id="' + esc(f.id) + '">' + esc(f.name) + "</button>"
      );
    });
    chips.push('<button class="filter-chip' + (convFilter.view === "archived" ? " active" : "") + '" data-filter="archived">已归档</button>');
    chips.push('<button class="filter-chip filter-chip-add" data-filter="new-folder" title="新建文件夹">＋</button>');
    wrap.innerHTML = chips.join("");
  }

  function openMoveModal(convId) {
    moveTargetId = convId;
    renderFolderList();
    openModal("modalMove");
  }

  function renderFolderList() {
    var wrap = $("#folderList");
    if (!wrap) return;
    var conv = Store.getConversation(moveTargetId);
    var current = conv ? (conv.folderId || "") : "";
    var folders = Store.state.folders || [];
    var html = '<div class="folder-item' + (current === "" ? " active" : "") + '">' +
      '<button class="folder-pick" data-folder-id="">不入文件夹</button></div>';
    html += folders.map(function (f) {
      return '<div class="folder-item' + (current === f.id ? " active" : "") + '">' +
        '<button class="folder-pick" data-folder-id="' + esc(f.id) + '">' + esc(f.name) + "</button>" +
        '<button class="folder-del" data-action="folder-del" data-folder-id="' + esc(f.id) + '" title="删除文件夹">✕</button>' +
        "</div>";
    }).join("");
    wrap.innerHTML = html;
  }

  function renderConversations() {
    var list = $("#convList");
    var keyword = $("#convSearch").value.trim().toLowerCase();
    var conversations = Store.state.conversations.filter(function (c) {
      if (keyword && (c.title || "").toLowerCase().indexOf(keyword) === -1) return false;
      if (convFilter.view === "archived") return !!c.archived;
      if (c.archived) return false;
      if (convFilter.view === "folder") return (c.folderId || "") === convFilter.folderId;
      return true;
    }).sort(function (a, b) {
      var pa = a.pinned ? 1 : 0;
      var pb = b.pinned ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return b.updatedAt - a.updatedAt;
    });

    if (!conversations.length) {
      list.innerHTML = '<div class="conv-empty">' + (keyword ? "没有匹配的对话" : "这里还没有对话<br />点击「新建对话」开始") + "</div>";
      return;
    }

    var html = "";
    var lastGroup = null;
    conversations.forEach(function (c) {
      var group = c.pinned ? "置顶" : formatConvTime(c.updatedAt);
      if (convFilter.view !== "folder" && group !== lastGroup) {
        html += '<div class="conv-group-label">' + group + "</div>";
        lastGroup = group;
      }
      var active = c.id === Store.state.activeId ? " active" : "";
      html +=
        '<div class="conv-item' + active + '" data-conv-id="' + esc(c.id) + '">' +
        '<span class="dot"></span>' +
        '<span class="conv-name" title="双击重命名">' + (c.pinned ? "📌 " : "") + esc(c.title || "新对话") + "</span>" +
        '<span class="conv-actions">' +
        '<button data-action="conv-pin" title="' + (c.pinned ? "取消置顶" : "置顶") + '">' + ICONS.pin + "</button>" +
        '<button data-action="conv-folder" title="移动到文件夹">' + ICONS.folder + "</button>" +
        '<button data-action="conv-archive" title="' + (c.archived ? "取消归档" : "归档") + '">' + ICONS.archive + "</button>" +
        '<button data-action="conv-rename" title="重命名">' + ICONS.edit + "</button>" +
        '<button data-action="conv-delete" title="删除">' + ICONS.trash + "</button>" +
        "</span></div>";
    });
    list.innerHTML = html;
  }

  function renderTopbar() {
    var conv = Store.activeConversation();
    var model = currentModel();
    var identity = assistantIdentity();
    $("#topbarAvatar").innerHTML = avatarInner(identity.name, identity.avatar);
    $("#btnAssistant").title = "助手形象 · " + identity.name;
    $("#settingsAvatar").innerHTML = avatarInner(identity.name, identity.avatar);
    $("#settingsAssistantName").textContent = identity.name;
    var me = userIdentity();
    $("#settingsUserAvatar").innerHTML = avatarInner(me.name, me.avatar);
    $("#settingsUserName").textContent = me.name;
    $("#convTitle").textContent = conv ? (conv.title || "新对话") : "新对话";
    if (model) {
      $("#convSubtitle").textContent = model.providerName + " · " + model.modelId;
      $("#btnModelName").textContent = model.modelId;
    } else {
      $("#convSubtitle").textContent = "先添加供应商，选择模型后开始聊天";
      $("#btnModelName").textContent = "未选择模型";
    }
    // 席位上的推理等级（关闭档保持默认灰）
    var effortIdx = Math.max(0, Math.min(EFFORT_MAX, Math.round(Store.effortForModel(currentModelKey()))));
    var effEl = $("#btnModelEffort");
    if (effEl) {
      effEl.textContent = EFFORT_LEVELS[effortIdx].name;
      var effColor = effortValueColor(effortIdx);
      if (effColor) {
        effEl.style.color = effColor;
        effEl.style.background = "color-mix(in srgb, " + effortFillColor(effortIdx) + " 20%, transparent)";
      } else {
        effEl.style.removeProperty("color");
        effEl.style.removeProperty("background");
      }
    }
  }

  var CHEVRON_RIGHT = '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>';
  var CHEVRON_LEFT = '<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>';

  function showMenuView(name) {
    var menu = $("#modelMenu");
    if (!menu) return;
    Array.prototype.forEach.call(menu.querySelectorAll(".menu-view"), function (view) {
      view.hidden = view.dataset.view !== name;
    });
    menu.scrollTop = 0;
  }

  function renderModelMenu() {
    var menu = $("#modelMenu");
    var models = allModels();
    if (!models.length) {
      menu.innerHTML =
        '<div class="dropdown-empty">还没有可用模型<br />添加供应商并获取模型后即可选择。' +
        '<button class="btn-outline" data-action="add-provider">添加供应商</button></div>';
      return;
    }
    var current = currentModel();
    var groups = {};
    var order = [];
    models.forEach(function (m) {
      if (!groups[m.providerName]) { groups[m.providerName] = []; order.push(m.providerName); }
      groups[m.providerName].push(m);
    });

    // 第二级：模型列表（radio 式单选 + 能力标记）
    var listHtml = order.map(function (name) {
      return (
        '<div class="dropdown-group"><div class="dropdown-label">' + esc(name) + "</div>" +
        groups[name].map(function (m) {
          var isCurrent = current && current.key === m.key;
          return (
            '<div class="model-row">' +
            '<button class="dropdown-item' + (isCurrent ? " active" : "") +
            '" role="menuitemradio" aria-checked="' + (isCurrent ? "true" : "false") +
            '" data-model-key="' + esc(m.key) + '">' +
            '<span>' + esc(m.modelId) + "</span>" +
            '<span class="check">' + ICONS.check + "</span></button>" +
            capTagsHtml(m) +
            "</div>"
          );
        }).join("") +
        "</div>"
      );
    }).join("");

    // 根面板（DSH 风格）：「模型 ›」菜单行 + 推理等级滑条卡片
    menu.innerHTML =
      '<div class="menu-view" data-view="root">' +
      '<button class="menu-row" data-action="show-models">' +
      '<span class="menu-row-label">模型</span>' +
      '<span class="menu-row-value">' + esc(current ? current.modelId : "选择模型") + "</span>" +
      CHEVRON_RIGHT +
      "</button>" +
      effortSectionHtml() +
      "</div>" +
      '<div class="menu-view" data-view="models" hidden>' +
      '<button class="menu-row menu-row-back" data-action="show-root">' +
      CHEVRON_LEFT + '<span class="menu-row-label">选择模型</span>' +
      "</button>" +
      listHtml +
      "</div>";
  }

  /* ---------- 消息分支版本：一条消息多个回答，‹ › 切换 ---------- */
  function variantOf(msg) {
    if (msg && msg.variants && msg.variants.length) {
      var vi = Math.max(0, Math.min(msg.variants.length - 1, msg.vi || 0));
      return msg.variants[vi] || { content: msg.content || "", reasoning: msg.reasoning || "" };
    }
    return { content: (msg && msg.content) || "", reasoning: (msg && msg.reasoning) || "" };
  }

  function commitVariant(msg) {
    if (!msg) return;
    var data = { content: msg.content || "", reasoning: msg.reasoning || "" };
    if (!msg.variants || !msg.variants.length) {
      msg.variants = [data];
      msg.vi = 0;
      return;
    }
    var vi = Math.max(0, Math.min(msg.variants.length - 1, msg.vi || 0));
    msg.variants[vi] = data;
  }

  function thinkBlockHtml(msg, isStreamingThis) {
    var reasoning = isStreamingThis ? (msg.reasoning || "") : (variantOf(msg).reasoning || "");
    if (!reasoning) return "";
    var thinking = isStreamingThis && !msg.content;
    var open = msg._thinkTouched && msg._thinkOpen; // 默认折叠（思考中也折叠），手动展开后记住
    return (
      '<details class="think-block"' + (open ? " open" : "") + ">" +
      '<summary class="think-head">' +
      '<svg class="think-chev" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>' +
      '<span class="think-title">' + (thinking ? "正在思考…" : "思考过程") + "</span>" +
      '<span class="think-meta">' + reasoning.length + " 字</span>" +
      "</summary>" +
      '<div class="think-body md">' + md(reasoning) + "</div>" +
      "</details>"
    );
  }

  function messageHtml(msg) {
    var isUser = msg.role === "user";
    var identity = isUser ? userIdentity() : assistantIdentity();
    var isStreamingThis = stream.running && stream.msgId === msg.id;
    var v = isStreamingThis ? { content: msg.content || "", reasoning: msg.reasoning || "" } : variantOf(msg);

    // 用户消息原地编辑态
    if (isUser && msg._editing) {
      return (
        '<div class="msg user" id="msg-' + esc(msg.id) + '">' +
        '<div class="msg-avatar">' + avatarInner(identity.name, identity.avatar) + "</div>" +
        '<div class="msg-body">' +
        '<div class="msg-meta"><span class="msg-role">' + esc(identity.name) + "</span></div>" +
        '<div class="msg-editor">' +
        '<textarea class="msg-editor-input" rows="3">' + esc(msg.content) + "</textarea>" +
        '<div class="msg-editor-actions">' +
        '<button class="btn-primary" data-action="msg-edit-save" data-msg-id="' + esc(msg.id) + '">保存并重新生成</button>' +
        '<button class="btn-ghost" data-action="msg-edit-cancel" data-msg-id="' + esc(msg.id) + '">取消</button>' +
        "</div></div></div></div>"
      );
    }

    var think = !isUser ? thinkBlockHtml(msg, isStreamingThis) : "";
    var imgHtml = "";
    if (isUser && msg.images && msg.images.length) {
      imgHtml = '<div class="msg-images">' + msg.images.map(function (src) {
        return '<img src="' + esc(src) + '" alt="图片" loading="lazy" />';
      }).join("") + "</div>";
    }
    var content = isUser
      ? imgHtml + '<div class="msg-content">' + esc(v.content) + "</div>"
      : think + '<div class="msg-content md">' + (msg.error
          ? '<div class="msg-error">' + esc(msg.error) + "</div>"
          : (v.content
            ? md(v.content) + (isStreamingThis ? '<span class="cursor-blink"></span>' : "")
            : (isStreamingThis
              ? '<div class="typing"><i></i><i></i><i></i></div>'
              : (msg.aborted ? '<span class="stopped-note">（已停止生成）</span>' : "")))) + "</div>";

    var actions = "";
    if (!stream.running || stream.msgId !== msg.id) {
      var variantNav = "";
      if (!isUser && msg.variants && msg.variants.length > 1) {
        variantNav =
          '<button data-action="msg-prev" data-msg-id="' + esc(msg.id) + '" title="上一版本">‹</button>' +
          '<span class="variant-count">' + ((msg.vi || 0) + 1) + "/" + msg.variants.length + "</span>" +
          '<button data-action="msg-next" data-msg-id="' + esc(msg.id) + '" title="下一版本">›</button>';
      }
      actions =
        '<div class="msg-actions">' +
        variantNav +
        '<button data-action="msg-copy" data-msg-id="' + esc(msg.id) + '">' + ICONS.copy + "复制</button>" +
        (isUser
          ? '<button data-action="msg-edit" data-msg-id="' + esc(msg.id) + '">' + ICONS.edit + "编辑</button>"
          : (!msg.error
            ? '<button data-action="msg-regen" data-msg-id="' + esc(msg.id) + '">' + ICONS.refresh + "重新生成</button>" +
              (v.content
                ? '<button data-action="msg-speak" data-msg-id="' + esc(msg.id) + '">' + ICONS.speak +
                  (speakingMsgId === msg.id ? "停止朗读" : "朗读") + "</button>"
                : "")
            : "")) +
        '<button data-action="msg-delete" data-msg-id="' + esc(msg.id) + '">' + ICONS.trash + "删除</button>" +
        "</div>";
    }

    return (
      '<div class="msg ' + (isUser ? "user" : "assistant") + '" id="msg-' + esc(msg.id) + '">' +
      '<div class="msg-avatar">' + avatarInner(identity.name, identity.avatar) + "</div>" +
      '<div class="msg-body">' +
      '<div class="msg-meta"><span class="msg-role">' + esc(identity.name) + "</span>" +
      '<span class="msg-time">' + formatTime(msg.createdAt) + "</span></div>" +
      content + actions +
      "</div></div>"
    );
  }

  function renderMessages(scrollToBottom) {
    var conv = Store.activeConversation();
    var wrap = $("#messages");
    if (!conv || !conv.messages.length) {
      wrap.innerHTML = "";
      renderEmptyState();
      return;
    }
    $("#emptyState").innerHTML = "";
    wrap.innerHTML = conv.messages.map(messageHtml).join("");
    sanitizeRendered(wrap);
    renderEnhancements(wrap);
    if (scrollToBottom !== false) scrollToBottomOfChat(true);
  }

  function renderEmptyState() {
    var box = $("#emptyState");
    if (!Store.state.providers.length) {
      box.innerHTML =
        '<div class="hero">' +
        '<span class="hero-badge">✦ 三步开始</span>' +
        "<h2>接入你自己的模型，<span class=\"grad\">开始对话</span></h2>" +
        "<p>添加任意 OpenAI 兼容供应商（DeepSeek、OpenAI、Moonshot、智谱、本地 Ollama…），自动拉取模型列表，勾选需要的模型后即可聊天。API Key 仅保存在浏览器本地。</p>" +
        '<div class="hero-actions">' +
        '<button class="btn-primary" data-action="add-provider">添加供应商</button>' +
        '<button class="btn-outline" data-action="assistant">助手形象</button>' +
        '<button class="btn-outline" data-action="open-settings">打开设置</button>' +
        "</div>" +
        '<div class="suggest-grid">' +
        '<div class="suggest-card"><strong>① 填 Base URL</strong><span>任意 OpenAI 兼容接口，自动补全 /v1</span></div>' +
        '<div class="suggest-card"><strong>② 自动获取模型</strong><span>弹窗勾选需要的模型，随时增删</span></div>' +
        '<div class="suggest-card"><strong>③ 开始聊天</strong><span>流式输出、Markdown、代码高亮</span></div>' +
        "</div></div>";
      return;
    }
    box.innerHTML =
      '<div class="hero"><h2>今天想聊点<span class="grad">什么</span>？</h2>' +
      "<p>选择右上角的模型，或直接输入消息开始。</p></div>" +
      '<div class="suggest-grid">' +
      SUGGESTIONS.map(function (s, idx) {
        return (
          '<button class="suggest-card" data-action="suggest" data-index="' + idx + '">' +
          "<strong>" + esc(s.title) + "</strong><span>" + esc(s.desc) + "</span></button>"
        );
      }).join("") +
      "</div>";
  }

  function scrollToBottomOfChat(force) {
    var scroller = $("#chatScroll");
    var nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 160;
    if (force || nearBottom) {
      scroller.scrollTop = scroller.scrollHeight;
    }
  }

  /* ============================================================
     发送 & 流式
     ============================================================ */
  function ensureConversation() {
    var conv = Store.activeConversation();
    if (conv) return conv;
    var model = currentModel();
    return Store.createConversation(model ? { providerId: model.providerId, modelId: model.modelId } : null);
  }

  function autoGrow() {
    var input = $("#input");
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 220) + "px";
  }

  function setStreamingUI(running) {
    var btn = $("#btnSend");
    if (!btn) return;
    // 发送/停止合一：生成中变红色「停止」，空闲恢复「发送」
    btn.classList.toggle("is-stop", !!running);
    btn.innerHTML = running
      ? '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg> 停止'
      : '发送 <svg viewBox="0 0 24 24"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>';
    btn.title = running ? "停止生成" : "发送（生成中点击可停止）";
  }

  function sendMessage(text) {
    var model = currentModel();
    if (!model) {
      toast("请先添加供应商并选择模型", "err");
      openModal("modalProviders");
      renderProviderList();
      return;
    }
    var conv = ensureConversation();
    conv.modelRef = { providerId: model.providerId, modelId: model.modelId };

    var userMsg = {
      id: Store.uid("msg"),
      role: "user",
      content: text,
      images: pendingImages.slice(),
      createdAt: Date.now()
    };
    if (userMsg.images.length) {
      var capsNow = capsOf(model.key, model.modelId);
      if (!capsNow.vision) toast("提示：当前模型可能不支持看图，建议切换到带「视」标记的模型", "err");
    }
    var assistantMsg = {
      id: Store.uid("msg"),
      role: "assistant",
      content: "",
      reasoning: "",
      variants: [{ content: "", reasoning: "" }],
      vi: 0,
      createdAt: Date.now()
    };
    conv.messages.push(userMsg, assistantMsg);
    if (conv.messages.filter(function (m) { return m.role === "user"; }).length === 1) {
      conv.title = text.replace(/\s+/g, " ").slice(0, 26) || "新对话";
    }
    Store.touchConversation(conv);

    $("#input").value = "";
    pendingImages = [];
    renderAttachStrip();
    autoGrow();
    renderAll();
    startStream(conv, assistantMsg);
  }

  function startStream(conv, assistantMsg) {
    var provider = Store.getProvider(conv.modelRef.providerId);
    if (!provider) {
      assistantMsg.error = "供应商不存在，请重新添加。";
      Store.save();
      renderMessages();
      return;
    }

    // 历史只取目标消息之前的内容（重新生成时不会带入"未来"轮次），
    // 并过滤空内容消息（部分供应商会拒绝空 content）
    var targetIndex = conv.messages.indexOf(assistantMsg);
    var history = conv.messages.slice(0, targetIndex)
      .map(function (m) { return { role: m.role, content: variantOf(m).content, error: m.error, images: m.images }; })
      .filter(function (m) { return !m.error && ((m.content || "").trim() !== "" || (m.images && m.images.length)); })
      .map(function (m) {
        // 视觉消息：OpenAI 兼容的 content 数组格式（text + image_url）
        if (m.images && m.images.length) {
          var parts = [];
          if ((m.content || "").trim()) parts.push({ type: "text", text: m.content });
          m.images.forEach(function (src) {
            parts.push({ type: "image_url", image_url: { url: src } });
          });
          return { role: m.role, content: parts };
        }
        return { role: m.role, content: m.content };
      });
    var systemPrompt = (Store.state.settings.systemPrompt || "").trim();
    var payload = systemPrompt
      ? [{ role: "system", content: systemPrompt }].concat(history)
      : history;

    stream.running = true;
    stream.controller = new AbortController();
    stream.convId = conv.id;
    stream.msgId = assistantMsg.id;
    stream.token += 1;
    var token = stream.token; // 回调令牌：中止/新流启动后旧回调自动失效
    setStreamingUI(true);
    renderMessages();

    function runWith(activeProvider, isFallback) {
      stream.controller = new AbortController();
      LuminaAPI.streamChat({
        provider: activeProvider,
        model: conv.modelRef.modelId,
        messages: payload,
        temperature: Number(Store.state.settings.temperature),
        reasoningEffort: effortApiForConv(conv),
        signal: stream.controller.signal,
        onDelta: function (chunk, accumulated) {
          if (token !== stream.token) return;
          assistantMsg.content = accumulated != null ? accumulated : (assistantMsg.content + chunk);
          updateStreamingMessage(assistantMsg);
        },
        onReasoning: function (chunk, accumulatedReasoning) {
          if (token !== stream.token) return;
          assistantMsg.reasoning = accumulatedReasoning != null ? accumulatedReasoning : (assistantMsg.reasoning + chunk);
          updateStreamingMessage(assistantMsg);
        },
        onDone: function (result) {
          if (token !== stream.token) return;
          stream.running = false;
          stream.controller = null;
          setStreamingUI(false);
          assistantMsg.content = result.content || assistantMsg.content;
          assistantMsg.reasoning = result.reasoning || assistantMsg.reasoning;
          if (result.aborted && !assistantMsg.content) {
            assistantMsg.aborted = true;
          }
          commitVariant(assistantMsg);
          Store.touchConversation(conv);
          renderAll();
          notifyDone(conv, assistantMsg);
          scrollToBottomOfChat(false);
        },
        onError: function (err) {
          if (token !== stream.token) return;
          // 全部 Key 失败 → 自动切换备用供应商重试一次
          if (!isFallback && provider.backupId) {
            var backup = Store.getProvider(provider.backupId);
            if (backup && backup.id !== provider.id) {
              toast("主供应商「" + provider.name + "」失败，自动切换备用「" + backup.name + "」");
              assistantMsg.content = "";
              assistantMsg.reasoning = "";
              runWith(backup, true);
              return;
            }
          }
          stream.running = false;
          stream.controller = null;
          setStreamingUI(false);
          assistantMsg.error = (err && err.message) || String(err);
          Store.save();
          renderMessages();
          toast("请求失败，请检查供应商配置", "err");
        }
      }).catch(function () { /* 已在 onError 处理 */ });
    }
    runWith(provider, false);
  }

  function updateStreamingMessage(msg) {
    var el = document.getElementById("msg-" + msg.id);
    if (!el) return;

    // 首个思考片段到达时，一次性重建骨架把思考块插进去；之后全部走增量更新（避免整条闪烁）
    if (msg.reasoning && !el.querySelector("details.think-block")) {
      var holder = document.createElement("div");
      holder.innerHTML = messageHtml(msg);
      var fresh = holder.firstElementChild;
      if (fresh && el.parentNode) el.parentNode.replaceChild(fresh, el);
      return;
    }

    // 1) 思考块：只更新思考文字 / 标题 / 字数 / 展开状态，不动消息骨架
    var think = el.querySelector("details.think-block");
    if (think && msg.reasoning) {
      var thinkBody = think.querySelector(".think-body");
      if (thinkBody && thinkBody.getAttribute("data-len") !== String(msg.reasoning.length)) {
        thinkBody.innerHTML = md(msg.reasoning);
        thinkBody.setAttribute("data-len", String(msg.reasoning.length));
        sanitizeRendered(thinkBody);
        renderEnhancements(thinkBody);
      }
      var thinking = stream.running && !msg.content;
      var title = think.querySelector(".think-title");
      if (title) title.textContent = thinking ? "正在思考…" : "思考过程";
      var meta = think.querySelector(".think-meta");
      if (meta) meta.textContent = msg.reasoning.length + " 字";
      // 不主动改 open：思考块默认折叠，用户手动展开的状态由 DOM 自然保持
      //（此前这里强制 open，且会触发 toggle 被误记为"用户展开"，导致永不折叠）
    }

    // 2) 正文：只重建正文区域（保留代码块展开状态），头像/署名/思考块都保持不动
    var body = el.querySelector(".msg-content");
    if (!body) return;
    if (body.getAttribute("data-len") !== String((msg.content || "").length) ||
        body.getAttribute("data-state") !== (stream.running ? "1" : "0")) {
      body.setAttribute("data-len", String((msg.content || "").length));
      body.setAttribute("data-state", stream.running ? "1" : "0");
      var codeOpens = Array.prototype.map.call(
        body.querySelectorAll("details.code-block"),
        function (d) { return d.open; }
      );
      body.innerHTML = msg.content
        ? md(msg.content) + (stream.running ? '<span class="cursor-blink"></span>' : "")
        : (stream.running
          ? '<div class="typing"><i></i><i></i><i></i></div>'
          : (msg.aborted ? '<span class="stopped-note">（已停止生成）</span>' : ""));
      var blocks = body.querySelectorAll("details.code-block");
      for (var i = 0; i < blocks.length && i < codeOpens.length; i++) {
        blocks[i].open = codeOpens[i];
      }
      sanitizeRendered(body);
      renderEnhancements(body);
    }
    updateUsageMeter();
    scrollToBottomOfChat(false);
  }

  function stopStream() {
    stream.token += 1; // 让迟到的 onDone/onError 回调失效
    if (stream.controller) {
      stream.controller.abort();
      stream.controller = null;
    }
    stream.running = false;
    setStreamingUI(false);
    var conv = Store.getConversation(stream.convId);
    var msg = conv && conv.messages.find(function (m) { return m.id === stream.msgId; });
    if (msg && !(msg.content || "").trim()) {
      msg.aborted = true;
    }
    if (msg) commitVariant(msg);
    Store.save();
    renderMessages();
    toast("已停止生成");
  }

  function regenerateMessage(msgId) {
    var conv = Store.activeConversation();
    if (!conv || stream.running) return;
    var idx = conv.messages.findIndex(function (m) { return m.id === msgId; });
    if (idx === -1) return;
    var msg = conv.messages[idx];
    if (msg.role !== "assistant") return;
    // 旧回答保留为分支版本，新回答追加为新版本（‹ › 可切换）
    if (!msg.variants || !msg.variants.length) {
      msg.variants = [{ content: msg.content || "", reasoning: msg.reasoning || "" }];
      msg.vi = 0;
    }
    msg.vi = msg.variants.length;
    msg.variants.push({ content: "", reasoning: "" });
    msg.content = "";
    msg.reasoning = "";
    msg.error = null;
    Store.save();
    renderMessages();
    startStream(conv, msg);
  }

  function saveEditedAndResend(msg, conv) {
    var el = document.getElementById("msg-" + msg.id);
    var ta = el && el.querySelector(".msg-editor-input");
    var value = ta ? ta.value : msg.content;
    if (!value.trim()) { toast("消息内容不能为空", "err"); return; }
    if (stream.running) stopStream();
    msg.content = value;
    msg.variants = null;
    msg.vi = 0;
    delete msg._editing;
    var idx = conv.messages.indexOf(msg);
    conv.messages = conv.messages.slice(0, idx + 1); // 丢弃旧分支的后续消息
    var assistantMsg = {
      id: Store.uid("msg"),
      role: "assistant",
      content: "",
      reasoning: "",
      variants: [{ content: "", reasoning: "" }],
      vi: 0,
      createdAt: Date.now()
    };
    conv.messages.push(assistantMsg);
    Store.touchConversation(conv);
    renderAll();
    startStream(conv, assistantMsg);
  }

  /* ============================================================
     其它动作
     ============================================================ */
  /* ---------- 分享为图片（纯 Canvas 绘制，无第三方依赖） ---------- */
  function wrapText(ctx, text, maxWidth) {
    var out = [];
    String(text || "").split("\n").forEach(function (para) {
      if (!para.trim()) { out.push(""); return; }
      var line = "";
      for (var i = 0; i < para.length; i++) {
        var test = line + para[i];
        if (line && ctx.measureText(test).width > maxWidth) {
          out.push(line);
          line = para[i];
        } else {
          line = test;
        }
      }
      if (line) out.push(line);
    });
    return out;
  }

  function loadAvatarImage(src, cb) {
    if (!src || !/^(https?:\/\/|data:image\/)/i.test(src)) { cb(null); return; }
    var img = new Image();
    img.onload = function () { cb(img); };
    img.onerror = function () { cb(null); };
    img.src = src;
  }

  function shareAsImage() {
    var conv = Store.activeConversation();
    if (!conv || !conv.messages.length) { toast("当前对话为空", "err"); return; }
    var model = currentModel();
    var me = userIdentity();
    var ai = assistantIdentity();
    var share = (Store.state.settings && Store.state.settings.share) || {};
    // 预载自定义头像与品牌 Logo（失败回退默认），并按配置生成二维码
    loadAvatarImage(me.avatar, function (meImg) {
      loadAvatarImage(ai.avatar, function (aiImg) {
        loadAvatarImage(share.logo, function (logoImg) {
          var done = function (qrImg) {
            drawShareCard(conv, model, me, ai, meImg, aiImg, logoImg, qrImg);
          };
          var qrText = String(share.qr || "").trim();
          if (qrText && typeof window.qrcode === "function") {
            try {
              var qr = window.qrcode(0, "M");
              qr.addData(qrText);
              qr.make();
              loadAvatarImage(qr.createDataURL(6, 2), done);
            } catch (err) { done(null); }
          } else {
            done(null);
          }
        });
      });
    });
  }

  function drawShareCard(conv, model, me, ai, meImg, aiImg, logoImg, qrImg) {
    // 跟随当前主题的柔和配色
    var dark = document.documentElement.dataset.theme !== "light";
    var C = dark
      ? {
          bg: "#1c2027", title: "#f2f3f5", meta: "#9aa2ae", line: "rgba(255,255,255,0.1)",
          user: "#7db0ff", ai: "#b79cff", text: "#e2e5ea", foot: "#7c8492",
          chipUser1: "#39414d", chipUser2: "#2c333d", chipUserInk: "#dfe4ec",
          chipAi1: "#8f79f5", chipAi2: "#5aa9f7", chipAiInk: "#ffffff",
          bubUser: "#2c3549", bubUserText: "#e8eefc",
          bubAi: "#262b33", bubAiLine: "rgba(255,255,255,0.08)"
        }
      : {
          bg: "#f6f7f9", title: "#1b2028", meta: "#6b7482", line: "rgba(20,24,32,0.1)",
          user: "#2f6fd6", ai: "#6d4de0", text: "#2c3340", foot: "#98a0ac",
          chipUser1: "#eceef2", chipUser2: "#dde1e8", chipUserInk: "#3b4351",
          chipAi1: "#7c5cff", chipAi2: "#26c6ff", chipAiInk: "#ffffff",
          bubUser: "#e9edfb", bubUserText: "#22283a",
          bubAi: "#ffffff", bubAiLine: "rgba(20,24,32,0.08)"
        };
    var FONT = '"Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';

    var W = 800, PAD = 56, LH = 31, GAP = 22, AVA = 28;
    var BUB_PADX = 16, BUB_PADY = 12, BUB_LH = 28, BUB_R = 14;
    var BUB_X = PAD + AVA + 12;                       // 气泡左缘（与署名对齐）
    var BUB_MAX = W - PAD - BUB_X - BUB_PADX * 2;     // 气泡内文字最大宽
    var canvas = document.createElement("canvas");
    var ctx = canvas.getContext("2d");

    // 排版阶段（1x 测量）
    var bodyLines = [];
    var used = 0;
    var truncated = false;
    conv.messages.forEach(function (m) {
      if (used >= 40) { truncated = true; return; }
      var text = speakText(variantOf(m).content);
      if (!text) return;
      bodyLines.push({ kind: "role", role: m.role, name: m.role === "user" ? me.name : ai.name });
      ctx.font = "17px " + FONT;
      var lines = wrapText(ctx, text, BUB_MAX).slice(0, 40);
      var maxW = 0;
      lines.forEach(function (l) { maxW = Math.max(maxW, ctx.measureText(l).width); });
      bodyLines.push({ kind: "bubble", role: m.role, lines: lines, width: maxW });
      bodyLines.push({ kind: "gap" });
      used++;
    });

    var headerH = 152;
    var footerH = qrImg ? 136 : 78;
    var bodyH = bodyLines.reduce(function (sum, l) {
      if (l.kind === "gap") return sum + GAP;
      if (l.kind === "role") return sum + 40;
      return sum + l.lines.length * BUB_LH + BUB_PADY * 2 + 6;
    }, 0);
    var H = headerH + bodyH + footerH;

    var dpr = 2; // 2x 保证清晰
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    // 方角卡片（无顶部彩条）
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);

    // 头部
    ctx.fillStyle = C.title;
    ctx.font = "bold 31px " + FONT;
    ctx.fillText(conv.title || "对话分享", PAD, 78);
    ctx.fillStyle = C.meta;
    ctx.font = "15.5px " + FONT;
    ctx.fillText(
      (model ? model.providerName + " · " + model.modelId : "Lumina Chat") + " · " + new Date().toLocaleString("zh-CN"),
      PAD, 110
    );
    ctx.strokeStyle = C.line;
    ctx.beginPath();
    ctx.moveTo(PAD, 136);
    ctx.lineTo(W - PAD, 136);
    ctx.stroke();

    // 右上角品牌 Logo（自定义图片，缺省为默认渐变标志）
    var LG = 36, LX = W - PAD - LG, LY = 50;
    if (logoImg) {
      ctx.save();
      if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(LX, LY, LG, LG, 10); ctx.clip(); }
      ctx.drawImage(logoImg, LX, LY, LG, LG);
      ctx.restore();
    } else {
      var lg = ctx.createLinearGradient(LX, LY, LX + LG, LY + LG);
      lg.addColorStop(0, "#7c5cff");
      lg.addColorStop(1, "#26c6ff");
      if (ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(LX, LY, LG, LG, 10);
        ctx.fillStyle = lg;
        ctx.fill();
      } else {
        ctx.fillStyle = lg;
        ctx.fillRect(LX, LY, LG, LG);
      }
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(LX + 12.5, LY + 18, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.arc(LX + 23.5, LY + 18, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 正文
    var y = headerH + 4;
    bodyLines.forEach(function (l) {
      if (l.kind === "gap") { y += GAP; return; }
      if (l.kind === "role") {
        var isU = l.role === "user";
        var AX = PAD, AY = y + 3;
        // 头像片：自定义头像图，缺省用渐变首字色片
        ctx.save();
        if (ctx.roundRect) {
          ctx.beginPath();
          ctx.roundRect(AX, AY, AVA, AVA, 9);
          ctx.clip();
        }
        var img = isU ? meImg : aiImg;
        if (img) {
          ctx.drawImage(img, AX, AY, AVA, AVA);
        } else {
          var g = ctx.createLinearGradient(AX, AY, AX + AVA, AY + AVA);
          if (isU) { g.addColorStop(0, C.chipUser1); g.addColorStop(1, C.chipUser2); }
          else { g.addColorStop(0, C.chipAi1); g.addColorStop(1, C.chipAi2); }
          ctx.fillStyle = g;
          ctx.fillRect(AX, AY, AVA, AVA);
          ctx.fillStyle = isU ? C.chipUserInk : C.chipAiInk;
          ctx.font = "bold 13px " + FONT;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(String(l.name || "·").trim().slice(0, 1), AX + AVA / 2, AY + AVA / 2 + 1);
          ctx.textAlign = "start";
          ctx.textBaseline = "alphabetic";
        }
        ctx.restore();
        ctx.fillStyle = isU ? C.user : C.ai;
        ctx.font = "bold 17px " + FONT;
        ctx.fillText(l.name, PAD + AVA + 12, y + 22);
        y += 40;
        return;
      }
      // 消息气泡（按内容自适应宽度，14px 圆角）
      var bw = Math.min(l.width + BUB_PADX * 2, W - PAD - BUB_X);
      var bh = l.lines.length * BUB_LH + BUB_PADY * 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(BUB_X, y, bw, bh, BUB_R);
      else ctx.rect(BUB_X, y, bw, bh);
      ctx.fillStyle = l.role === "user" ? C.bubUser : C.bubAi;
      ctx.fill();
      if (l.role !== "user") {
        ctx.strokeStyle = C.bubAiLine;
        ctx.stroke();
      }
      ctx.fillStyle = l.role === "user" ? C.bubUserText : C.text;
      ctx.font = "17px " + FONT;
      l.lines.forEach(function (t, i) {
        ctx.fillText(t, BUB_X + BUB_PADX, y + BUB_PADY + 18 + i * BUB_LH);
      });
      y += bh + 6;
    });

    // 页脚
    ctx.fillStyle = C.foot;
    ctx.font = "14.5px " + FONT;
    ctx.fillText("Lumina Chat · 共 " + used + " 条消息" + (truncated ? " · 内容过长已截断" : ""), PAD, H - 32);

    // 右下角二维码（配置内容后显示；深色卡片自动垫白底保证可扫）
    if (qrImg) {
      var QS = 104, QX = W - PAD - QS, QY = H - 32 - QS;
      ctx.fillStyle = "#ffffff";
      if (ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(QX - 8, QY - 8, QS + 16, QS + 16, 10);
        ctx.fill();
      } else {
        ctx.fillRect(QX - 8, QY - 8, QS + 16, QS + 16);
      }
      ctx.drawImage(qrImg, QX, QY, QS, QS);
    }

    canvas.toBlob(function (blob) {
      if (!blob) { toast("生成图片失败", "err"); return; }
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = (conv.title || "chat").replace(/[\\/:*?"<>|]/g, "_") + ".png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      toast("已生成分享图片");
    }, "image/png");
  }

  function exportConversation() {
    var conv = Store.activeConversation();
    if (!conv || !conv.messages.length) { toast("当前对话为空", "err"); return; }
    var model = currentModel();
    var lines = [
      "# " + (conv.title || "对话导出"),
      "",
      "> 模型：" + (model ? model.providerName + " · " + model.modelId : "未知"),
      "> 时间：" + new Date().toLocaleString("zh-CN"),
      ""
    ];
    conv.messages.forEach(function (m) {
      lines.push(m.role === "user" ? "**🧑 你**" : "**🤖 AI**", "");
      var vv = variantOf(m);
      if (vv.reasoning) {
        lines.push("<details><summary>思考过程</summary>", "", vv.reasoning, "", "</details>", "");
      }
      lines.push(vv.content, "", "---", "");
    });
    var blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = (conv.title || "chat").replace(/[\\/:*?"<>|]/g, "_") + ".md";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast("已导出 Markdown");
  }

  /* ---------- 代码下载 ---------- */
  var CODE_EXT = {
    js: "js", javascript: "js", mjs: "js", cjs: "js", jsx: "jsx",
    ts: "ts", typescript: "ts", tsx: "tsx",
    python: "py", py: "py", python3: "py",
    html: "html", htm: "html", css: "css", scss: "scss", less: "less",
    json: "json", yaml: "yml", yml: "yml", toml: "toml", xml: "xml",
    bash: "sh", sh: "sh", shell: "sh", zsh: "sh", powershell: "ps1", ps1: "ps1", bat: "bat",
    sql: "sql", mysql: "sql", postgres: "sql", postgresql: "sql", sqlite: "sql",
    java: "java", c: "c", cpp: "cpp", "c++": "cpp", csharp: "cs", cs: "cs",
    go: "go", rust: "rs", php: "php", swift: "swift", kotlin: "kt", dart: "dart",
    vue: "vue", md: "md", markdown: "md", dockerfile: "dockerfile", makefile: "makefile",
    text: "txt", txt: "txt"
  };

  function downloadCode(code, lang) {
    if (!code) { toast("代码为空", "err"); return; }
    var key = String(lang || "").toLowerCase().trim();
    var ext = CODE_EXT[key] || (key || "txt");
    var stamp = new Date().toISOString().slice(0, 19).replace(/[:T-]/g, "").replace(/(\d{8})(\d{6})/, "$1-$2");
    var filename = "code-" + stamp + "." + ext;
    var blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast("已下载 " + filename);
  }

  function copyText(text, okMessage) {
    var done = function () { toast(okMessage || "已复制"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text); done(); });
    } else {
      fallbackCopy(text);
      done();
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (err) { /* 忽略 */ }
    ta.remove();
  }

  /* ============================================================
     渲染入口
     ============================================================ */
  /* ---------- Token 用量估算（≈值：CJK 1字≈1 token，其余≈4字符/token） ---------- */
  function estimateTokens(text) {
    if (!text) return 0;
    var s = String(text);
    var cjk = (s.match(/[\u3400-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]/g) || []).length;
    return Math.ceil(cjk + (s.length - cjk) / 4);
  }

  function conversationTokens(conv) {
    var total = 0;
    var sys = (Store.state.settings.systemPrompt || "").trim();
    if (sys) total += estimateTokens(sys);
    if (conv) {
      conv.messages.forEach(function (m) {
        var v = variantOf(m);
        total += estimateTokens(v.content) + estimateTokens(v.reasoning || "");
      });
    }
    return total;
  }

  function formatTokens(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + "M";
    return n >= 1000 ? (n / 1000).toFixed(1) + "K" : String(n);
  }

  function updateUsageMeter() {
    var meter = $("#usageMeter");
    if (!meter) return;
    var conv = Store.activeConversation();
    if (!conv || !conv.messages.length) {
      meter.hidden = true;
      return;
    }
    var used = conversationTokens(conv);
    var limit = Math.max(4, Number(Store.state.settings.contextWindowK) || 128) * 1000;
    var pct = Math.min(1, used / limit);
    meter.hidden = false;
    meter.classList.toggle("warn", pct >= 0.7 && pct < 0.9);
    meter.classList.toggle("crit", pct >= 0.9);
    var fill = $("#usageBarFill");
    if (fill) fill.style.width = Math.max(2, pct * 100).toFixed(1) + "%";
    var text = $("#usageText");
    if (text) text.textContent = "≈" + formatTokens(used) + "/" + formatTokens(limit);
    meter.title = "当前对话约 " + used + " tokens（估算） · 上下文窗口 " + limit;
  }

  /* ---------- 生成完成通知（页面在后台时） ---------- */
  function playDoneSound() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      var ctx = new Ctx();
      var now = ctx.currentTime;
      [880, 1174.7].forEach(function (freq, i) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, now + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.12, now + i * 0.12 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.12);
        osc.stop(now + i * 0.12 + 0.32);
      });
      setTimeout(function () { if (ctx.close) ctx.close(); }, 800);
    } catch (err) { /* 音频不可用时静默 */ }
  }

  function notifyDone(conv, msg) {
    if (!Store.state.settings.notifyDone) return;
    if (!document.hidden && (!document.hasFocus || document.hasFocus())) return;
    playDoneSound();
    try {
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      var v = msg ? variantOf(msg) : { content: "" };
      new Notification("Lumina Chat · 生成完成", {
        body: (conv ? conv.title : "对话") + "：" + String(v.content || "").replace(/\s+/g, " ").slice(0, 60)
      });
    } catch (err) { /* 通知不可用时静默 */ }
  }

  /* ---------- 语音输入（Web Speech）与朗读（speechSynthesis） ---------- */
  var recognition = null;
  var listening = false;
  var micBaseText = "";
  var speakingMsgId = null;

  function setMicUI(on) {
    var btn = $("#btnMic");
    if (!btn) return;
    btn.classList.toggle("listening", !!on);
    btn.title = on ? "正在聆听…点击停止" : "语音输入（点击开始/停止）";
  }

  function setupRecognition() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    var rec = new SR();
    rec.lang = "zh-CN";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = function (event) {
      var interim = "";
      var finalText = "";
      for (var i = event.resultIndex; i < event.results.length; i++) {
        var r = event.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      if (finalText) micBaseText += finalText;
      var input = $("#input");
      if (input) {
        input.value = micBaseText + interim;
        autoGrow();
      }
    };
    rec.onerror = function (e) {
      var reason = e && e.error === "not-allowed" ? "麦克风权限被拒绝" : ((e && e.error) || "未知错误");
      toast("语音识别：" + reason, "err");
      listening = false;
      setMicUI(false);
    };
    rec.onend = function () {
      if (listening) {
        try { rec.start(); } catch (err) { /* 已在运行 */ }
      } else {
        setMicUI(false);
      }
    };
    return rec;
  }

  function toggleListening() {
    if (!recognition) recognition = setupRecognition();
    if (!recognition) {
      toast("当前浏览器不支持语音识别（推荐 Chrome / Edge，并用 localhost 或 https 打开）", "err");
      return;
    }
    if (listening) {
      listening = false;
      try { recognition.stop(); } catch (err) { /* 忽略 */ }
      setMicUI(false);
      return;
    }
    micBaseText = $("#input").value ? $("#input").value.replace(/\s+$/, "") + " " : "";
    listening = true;
    setMicUI(true);
    try {
      recognition.start();
    } catch (err) {
      listening = false;
      setMicUI(false);
      toast("语音识别启动失败", "err");
    }
  }

  function speakText(text) {
    return String(text || "")
      .replace(/```[\s\S]*?```/g, " 代码块已省略。 ")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[#>*_~]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function toggleSpeak(msg) {
    if (!("speechSynthesis" in window)) {
      toast("当前浏览器不支持朗读", "err");
      return;
    }
    if (speakingMsgId === msg.id) {
      window.speechSynthesis.cancel();
      speakingMsgId = null;
      renderMessages(false);
      return;
    }
    var text = speakText(variantOf(msg).content);
    if (!text) { toast("没有可朗读的内容", "err"); return; }
    window.speechSynthesis.cancel();
    var utter = new SpeechSynthesisUtterance(text);
    utter.lang = "zh-CN";
    utter.rate = 1;
    var finish = function () {
      if (speakingMsgId === msg.id) {
        speakingMsgId = null;
        renderMessages(false);
      }
    };
    utter.onend = finish;
    utter.onerror = finish;
    speakingMsgId = msg.id;
    window.speechSynthesis.speak(utter);
    renderMessages(false);
  }

  /* ---------- 模型能力标记（视/推/工，可点击切换） ---------- */
  var CAP_DEFS = [
    { id: "vision", label: "视", title: "视觉（可读图）" },
    { id: "reasoning", label: "推", title: "推理（思考过程）" },
    { id: "tools", label: "工", title: "工具调用" }
  ];

  function inferCaps(modelId) {
    var id = String(modelId || "").toLowerCase();
    return {
      vision: /vision|gpt-4o|4o-mini|claude|gemini|glm-4v|glm-4\.\d*v|qwen.*vl|vl-|image|multimodal|pixtral|llava|monkey/i.test(id),
      reasoning: /(^|[^a-z0-9])(r1|o1|o3|o4)([^a-z0-9]|$)|reason|think|deepseek-r|mini-r|qwq/i.test(id),
      tools: !/asr|tts|whisper|embedding|embed|dall-e|image|moderation|rerank|audio/i.test(id)
    };
  }

  function capsOf(modelKey, modelId) {
    var map = Store.state.settings.modelCaps || {};
    var base = inferCaps(modelId);
    var over = map[modelKey] || {};
    return {
      vision: over.vision !== undefined ? !!over.vision : base.vision,
      reasoning: over.reasoning !== undefined ? !!over.reasoning : base.reasoning,
      tools: over.tools !== undefined ? !!over.tools : base.tools
    };
  }

  function capTagsHtml(m) {
    var caps = capsOf(m.key, m.modelId);
    return '<span class="cap-tags">' + CAP_DEFS.map(function (c) {
      return '<button class="cap-tag' + (caps[c.id] ? " on" : "") +
        '" data-action="cap" data-model-key="' + esc(m.key) + '" data-cap="' + c.id +
        '" title="' + c.title + '（点击切换）">' + c.label + "</button>";
    }).join("") + "</span>";
  }

  /* ---------- 图片附件（拖入/粘贴/选择 → 视觉消息） ---------- */
  var pendingImages = [];

  function compressImage(file, maxSize, quality, cb) {
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        var canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        cb(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = function () { cb(null); };
      img.src = reader.result;
    };
    reader.onerror = function () { cb(null); };
    reader.readAsDataURL(file);
  }

  function addPendingImages(files) {
    var list = Array.prototype.slice.call(files || []).filter(function (f) {
      return /^image\//i.test(f.type);
    });
    if (!list.length) return;
    if (pendingImages.length + list.length > 6) {
      toast("最多附加 6 张图片", "err");
      return;
    }
    var remain = list.length;
    list.forEach(function (f) {
      compressImage(f, 768, 0.82, function (dataUrl) {
        remain--;
        if (dataUrl) pendingImages.push(dataUrl);
        if (remain === 0) {
          renderAttachStrip();
          if (pendingImages.length) toast("已附加图片，将随消息发送给模型");
        }
      });
    });
  }

  function renderAttachStrip() {
    var strip = $("#attachStrip");
    if (!strip) return;
    if (!pendingImages.length) {
      strip.hidden = true;
      strip.innerHTML = "";
      return;
    }
    strip.hidden = false;
    strip.innerHTML = pendingImages.map(function (src, i) {
      return '<span class="attach-thumb"><img src="' + esc(src) + '" alt="" />' +
        '<button data-action="attach-remove" data-index="' + i + '" title="移除">✕</button></span>';
    }).join("");
  }

  /* ---------- Prompt 模板（/ 唤起）与快捷键 ---------- */
  var slashIndex = 0;

  var lastSettingsTab = "identity";

  function showSettingsTab(name) {
    lastSettingsTab = name;
    Array.prototype.forEach.call(document.querySelectorAll("#settingsTabs [data-tab-value]"), function (b) {
      b.classList.toggle("active", b.dataset.tabValue === name);
    });
    Array.prototype.forEach.call(document.querySelectorAll("#modalSettings .tab-panel"), function (p) {
      p.hidden = p.dataset.tab !== name;
    });
  }

  function syncPrefSegs() {
    var s = Store.state.settings;
    Array.prototype.forEach.call(document.querySelectorAll("#fontSizeSeg button"), function (b) {
      b.classList.toggle("active", b.dataset.fontsizeValue === (s.fontSize || "normal"));
    });
    Array.prototype.forEach.call(document.querySelectorAll("#densitySeg button"), function (b) {
      b.classList.toggle("active", b.dataset.densityValue === (s.density || "normal"));
    });
  }

  function renderPromptList() {
    var wrap = $("#promptList");
    if (!wrap) return;
    var prompts = (Store.state.settings && Store.state.settings.prompts) || [];
    if (!prompts.length) {
      wrap.innerHTML = '<div class="prompt-empty">暂无模板，在上方添加</div>';
      return;
    }
    wrap.innerHTML = prompts.map(function (p, i) {
      return '<div class="prompt-item">' +
        '<div class="prompt-item-main"><strong>' + esc(p.name) + "</strong><p>" + esc(String(p.content).slice(0, 60)) + "</p></div>" +
        '<button class="btn-ghost" data-action="prompt-del" data-index="' + i + '">删除</button>' +
        "</div>";
    }).join("");
  }

  function slashMatches() {
    var value = $("#input").value;
    var m = value.match(/^\/([^\s]*)$/);
    if (!m) return null;
    var q = m[1].toLowerCase();
    return ((Store.state.settings && Store.state.settings.prompts) || []).filter(function (p) {
      return !q || p.name.toLowerCase().indexOf(q) !== -1 || String(p.content).toLowerCase().indexOf(q) !== -1;
    });
  }

  function renderSlashMenu() {
    var menu = $("#slashMenu");
    if (!menu) return false;
    var items = slashMatches();
    if (!items || !items.length) {
      menu.hidden = true;
      return false;
    }
    if (slashIndex >= items.length) slashIndex = 0;
    menu.hidden = false;
    menu.innerHTML = items.map(function (p, i) {
      return '<button class="dropdown-item slash-item' + (i === slashIndex ? " active" : "") +
        '" data-action="slash-pick" data-index="' + i + '">' +
        "<strong>/" + esc(p.name) + "</strong>" +
        "<span>" + esc(String(p.content).slice(0, 40)) + "</span></button>";
    }).join("");
    return true;
  }

  function applySlashPick(index) {
    var items = slashMatches();
    if (!items || !items[index]) return;
    $("#input").value = items[index].content;
    var menu = $("#slashMenu");
    if (menu) menu.hidden = true;
    autoGrow();
    $("#input").focus();
  }

  function switchConversation(delta) {
    var list = Store.state.conversations;
    if (list.length < 2) return;
    var idx = list.findIndex(function (c) { return c.id === Store.state.activeId; });
    var next = Math.max(0, Math.min(list.length - 1, (idx < 0 ? 0 : idx) + delta));
    if (list[next] && list[next].id !== Store.state.activeId) {
      Store.state.activeId = list[next].id;
      Store.save();
      renderAll();
    }
  }

  /* ---------- 数据备份与 WebDAV 同步 ---------- */
  function buildBackup() {
    return {
      app: "lumina-chat",
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      state: JSON.parse(JSON.stringify(Store.state))
    };
  }

  function exportBackup() {
    var blob = new Blob([JSON.stringify(buildBackup(), null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    var stamp = new Date().toISOString().slice(0, 19).replace(/[:T-]/g, "").replace(/(\d{8})(\d{6})/, "$1-$2");
    a.download = "lumina-backup-" + stamp + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast("备份已导出（含 API Key，请妥善保管）");
  }

  function importBackupObject(obj) {
    var st = obj && obj.state ? obj.state : (obj && Array.isArray(obj.providers) ? obj : null);
    if (!st || !Array.isArray(st.providers) || !Array.isArray(st.conversations)) {
      toast("备份文件格式不正确", "err");
      return;
    }
    return askConfirm("导入将覆盖当前全部数据（供应商 / 对话 / 设置），继续？", "导入").then(function (ok) {
      if (!ok) return;
      Store.replaceState(st);
      applyTheme();
      renderAll();
      toast("已恢复备份（" + st.conversations.length + " 个对话）");
    });
  }

  function davConfig() {
    var d = Store.state.settings.webdav || {};
    return {
      url: String(d.url || "").trim(),
      user: String(d.user || "").trim(),
      pass: String(d.pass || ""),
      path: String(d.path || "lumina-chat/backup.json").trim()
    };
  }

  function davTarget(cfg) {
    return cfg.url.replace(/\/+$/, "") + "/" + cfg.path.replace(/^\/+/, "");
  }

  function davAuth(cfg) {
    return "Basic " + btoa(unescape(encodeURIComponent(cfg.user + ":" + cfg.pass)));
  }

  function davUpload() {
    var cfg = davConfig();
    if (!/^https?:\/\//i.test(cfg.url)) { toast("请先填写 WebDAV 地址", "err"); return; }
    toast("正在上传到 WebDAV…");
    fetch(davTarget(cfg), {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: davAuth(cfg) },
      body: JSON.stringify(buildBackup(), null, 2)
    }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      toast("已上传：" + cfg.path);
    }).catch(function (err) {
      toast("WebDAV 上传失败：" + ((err && err.message) || err) + "（可能被 CORS 拦截）", "err");
    });
  }

  function davDownload() {
    var cfg = davConfig();
    if (!/^https?:\/\//i.test(cfg.url)) { toast("请先填写 WebDAV 地址", "err"); return; }
    toast("正在从 WebDAV 拉取…");
    fetch(davTarget(cfg), { headers: { Authorization: davAuth(cfg) } })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(importBackupObject)
      .catch(function (err) {
        toast("WebDAV 拉取失败：" + ((err && err.message) || err) + "（可能被 CORS 拦截）", "err");
      });
  }

  function updateLockStatus() {
    var el = $("#lockStatus");
    if (!el) return;
    el.textContent = Store.lockEnabled()
      ? "当前：已加密（AES-GCM）。忘记口令将无法解密本地数据。"
      : "当前：未加密。启用后 API Key 与对话将以 AES-GCM 加密保存在本地。";
  }

  function renderAll() {
    renderConversations();
    renderFilterChips();
    renderTopbar();
    renderModelMenu();
    renderMessages();
    var count = $("#providerCount");
    count.textContent = String(Store.state.providers.length);
    count.classList.toggle("has-data", Store.state.providers.length > 0);
    updateUsageMeter();
  }

  /* ============================================================
     事件绑定
     ============================================================ */
  function bindEvents() {
    /* --- 侧边栏 --- */
    $("#btnNewChat").addEventListener("click", function () {
      var model = currentModel();
      Store.createConversation(model ? { providerId: model.providerId, modelId: model.modelId } : null);
      renderAll();
      $("#input").focus();
    });
    $("#convSearch").addEventListener("input", renderConversations);

    $("#btnSidebarOpen").addEventListener("click", function () {
      $("#sidebar").classList.add("open");
      $("#sidebarOverlay").classList.add("show");
    });
    function closeSidebar() {
      $("#sidebar").classList.remove("open");
      $("#sidebarOverlay").classList.remove("show");
    }
    $("#btnSidebarClose").addEventListener("click", closeSidebar);
    $("#sidebarOverlay").addEventListener("click", closeSidebar);

    $("#btnTheme").addEventListener("click", function () {
      var current = document.documentElement.dataset.theme;
      Store.state.settings.theme = current === "dark" ? "light" : "dark";
      Store.save();
      applyTheme();
    });

    $("#btnProviders").addEventListener("click", function () {
      renderProviderList();
      openModal("modalProviders");
    });

    $("#btnSettings").addEventListener("click", function () {
      var s = Store.state.settings;
      $("#temperatureRange").value = s.temperature;
      $("#temperatureValue").textContent = s.temperature;
      $("#contextWindowInput").value = s.contextWindowK || 128;
      $("#notifyDone").checked = s.notifyDone !== false;
      $("#sendOnEnter").checked = !!s.sendOnEnter;
      $("#closeOnOutside").checked = !!s.closeOnOutsideClick;
      $("#settingsSystemPrompt").value = s.systemPrompt || "";
      var dav = s.webdav || {};
      $("#davUrl").value = dav.url || "";
      $("#davUser").value = dav.user || "";
      $("#davPass").value = dav.pass || "";
      $("#davPath").value = dav.path || "lumina-chat/backup.json";
      $("#lockRememberPref").value = s.lockRemember || "session";
      $("#lockRememberModal").value = s.lockRemember || "session";
      var shareCfg = s.share || {};
      shareDraftLogo = shareCfg.logo || "";
      $("#shareLogoUrl").value = /^https?:/i.test(shareDraftLogo) ? shareDraftLogo : "";
      $("#shareQrText").value = shareCfg.qr || "";
      syncPrefSegs();
      renderPromptList();
      updateLockStatus();
      showSettingsTab(lastSettingsTab);
      applyTheme();
      openModal("modalSettings");
    });

    /* --- 会话筛选 / 文件夹 --- */
    $("#filterChips").addEventListener("click", function (e) {
      var chip = e.target.closest("[data-filter]");
      if (!chip) return;
      var f = chip.dataset.filter;
      if (f === "new-folder") {
        askPrompt("新文件夹名称：", "", "新建文件夹").then(function (name) {
          if (name && name.trim()) {
            Store.createFolder(name.trim());
            renderAll();
          }
        });
        return;
      }
      convFilter.view = f;
      convFilter.folderId = f === "folder" ? (chip.dataset.folderId || "") : null;
      renderAll();
    });
    $("#folderList").addEventListener("click", function (e) {
      var del = e.target.closest('[data-action="folder-del"]');
      if (del) {
        var fid = del.dataset.folderId;
        askConfirm("删除该文件夹？其中的对话会移出（不删除）。", "删除").then(function (ok) {
          if (!ok) return;
          Store.removeFolder(fid);
          renderFolderList();
          renderAll();
        });
        return;
      }
      var pick = e.target.closest("[data-folder-id]");
      if (!pick) return;
      var conv = Store.getConversation(moveTargetId);
      if (conv) {
        conv.folderId = pick.dataset.folderId || "";
        Store.save();
      }
      closeModal("modalMove");
      renderAll();
    });
    $("#btnNewFolder").addEventListener("click", function () {
      askPrompt("新文件夹名称：", "", "新建文件夹").then(function (name) {
        if (name && name.trim()) {
          Store.createFolder(name.trim());
          renderFolderList();
          renderAll();
        }
      });
    });

    /* --- 会话列表 --- */
    $("#convList").addEventListener("click", function (e) {
      var item = e.target.closest(".conv-item");
      if (!item) return;
      var convId = item.dataset.convId;
      var actionBtn = e.target.closest("[data-action]");
      var action = actionBtn ? actionBtn.dataset.action : null;

      if (action === "conv-delete") {
        var conv = Store.getConversation(convId);
        askConfirm("删除对话「" + (conv ? conv.title : "") + "」？", "删除").then(function (ok) {
          if (!ok) return;
          Store.removeConversation(convId);
          renderAll();
        });
        return;
      }
      if (action === "conv-rename") {
        var target = Store.getConversation(convId);
        if (!target) return;
        askPrompt("重命名对话：", target.title || "", "重命名").then(function (name) {
          if (name && name.trim()) {
            target.title = name.trim();
            Store.save();
            renderAll();
          }
        });
        return;
      }
      if (action === "conv-pin") {
        var pc = Store.getConversation(convId);
        if (pc) {
          pc.pinned = !pc.pinned;
          Store.save();
          renderAll();
        }
        return;
      }
      if (action === "conv-archive") {
        var ac = Store.getConversation(convId);
        if (ac) {
          ac.archived = !ac.archived;
          Store.save();
          renderAll();
          toast(ac.archived ? "已归档「" + ac.title + "」" : "已取消归档「" + ac.title + "」");
        }
        return;
      }
      if (action === "conv-folder") {
        openMoveModal(convId);
        return;
      }
      if (stream.running) stopStream();
      Store.state.activeId = convId;
      Store.save();
      renderAll();
      scrollToBottomOfChat(true);
    });

    $("#convList").addEventListener("dblclick", function (e) {
      if (e.target.closest("[data-action]")) return; // 避免与重命名/删除按钮的 click 叠加弹多个 prompt
      var item = e.target.closest(".conv-item");
      if (!item) return;
      var target = Store.getConversation(item.dataset.convId);
      if (!target) return;
      askPrompt("重命名对话：", target.title || "", "重命名").then(function (name) {
        if (name && name.trim()) {
          target.title = name.trim();
          Store.save();
          renderAll();
        }
      });
    });

    /* --- 顶栏 --- */
    $("#btnModel").addEventListener("click", function (e) {
      e.stopPropagation();
      var menu = $("#modelMenu");
      menu.hidden = !menu.hidden;
      if (!menu.hidden) renderModelMenu();
    });

    $("#modelMenu").addEventListener("click", function (e) {
      var actionBtn = e.target.closest("[data-action]");
      if (actionBtn) {
        var act = actionBtn.dataset.action;
        if (act === "show-models") { showMenuView("models"); return; }
        if (act === "show-root") { showMenuView("root"); return; }
        if (act === "add-provider") {
          $("#modelMenu").hidden = true;
          renderProviderList();
          openModal("modalProviders");
          return;
        }
        if (act === "cap") {
          var capKey = actionBtn.dataset.modelKey;
          var capName = actionBtn.dataset.cap;
          var capModel = allModels().find(function (x) { return x.key === capKey; });
          if (!capModel) return;
          if (!Store.state.settings.modelCaps) Store.state.settings.modelCaps = {};
          var cur = capsOf(capKey, capModel.modelId);
          var over = Store.state.settings.modelCaps[capKey] || {};
          over[capName] = !cur[capName];
          Store.state.settings.modelCaps[capKey] = over;
          Store.save();
          renderModelMenu();
          showMenuView("models");
          return;
        }
      }
      var item = e.target.closest("[data-model-key]");
      if (!item) return;
      var key = item.dataset.modelKey;
      var parts = key.split("::");
      var model = allModels().find(function (m) { return m.key === key; });
      if (!model) return;
      var conv = ensureConversation();
      conv.modelRef = { providerId: parts[0], modelId: model.modelId };
      Store.save();
      $("#modelMenu").hidden = true;
      renderAll();
    });

    /* --- 推理等级滑条（拖动连续、跨档即时生效） --- */
    $("#modelMenu").addEventListener("input", function (e) {
      if (e.target.id !== "effortInput") return;
      var v = Number(e.target.value);
      updateEffortUI(v);
      var idx = Math.round(v);
      var key = currentModelKey();
      if (Store.effortForModel(key) !== idx) {
        Store.setEffortForModel(key, idx);
        renderTopbar();
      }
    });

    document.addEventListener("click", function (e) {
      var menu = $("#modelMenu");
      if (!menu.hidden && !e.target.closest(".model-picker")) menu.hidden = true;
    });

    $("#btnShare").addEventListener("click", shareAsImage);
    $("#btnExport").addEventListener("click", exportConversation);
    $("#btnPreviewOpen").addEventListener("click", function () {
      if (!previewCode) return;
      var blob = new Blob([previewCode], { type: "text/html;charset=utf-8" });
      window.open(URL.createObjectURL(blob), "_blank");
    });

    /* --- 形象（助手 / 我） --- */
    $("#btnAssistant").addEventListener("click", function () { openIdentityModal("assistant"); });
    $("#btnEditAssistant").addEventListener("click", function () { openIdentityModal("assistant"); });
    $("#btnEditUser").addEventListener("click", function () { openIdentityModal("user"); });
    $("#identitySegmented").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-identity]");
      if (btn) openIdentityModal(btn.dataset.identity);
    });
    $("#btnAvatarUpload").addEventListener("click", function () { $("#avatarFile").click(); });
    /* --- 分享卡片（Logo / 二维码） --- */
    $("#shareLogoUrl").addEventListener("input", function () {
      shareDraftLogo = this.value.trim();
    });
    $("#btnShareLogoUpload").addEventListener("click", function () { $("#shareLogoFile").click(); });
    $("#shareLogoFile").addEventListener("change", function () {
      var file = this.files && this.files[0];
      this.value = "";
      if (!file) return;
      compressImage(file, 256, 0.9, function (dataUrl) {
        if (!dataUrl) { toast("Logo 读取失败", "err"); return; }
        shareDraftLogo = dataUrl;
        $("#shareLogoUrl").value = "";
        toast("Logo 已载入，点击「保存设置」生效");
      });
    });
    $("#btnShareLogoReset").addEventListener("click", function () {
      shareDraftLogo = "";
      $("#shareLogoUrl").value = "";
      toast("已恢复默认标志（保存后生效）");
    });
    $("#avatarFile").addEventListener("change", function () {
      handleAvatarFile(this.files && this.files[0]);
      this.value = ""; // 允许连续选择同一文件
    });
    $("#btnAvatarReset").addEventListener("click", function () {
      assistantDraft.avatar = "";
      $("#avatarUrl").value = "";
      updateAvatarPreview();
    });
    $("#avatarUrl").addEventListener("input", function () {
      assistantDraft.avatar = this.value.trim();
      updateAvatarPreview();
    });
    $("#assistantName").addEventListener("input", updateAvatarPreview);
    $("#btnSaveAssistant").addEventListener("click", handleSaveIdentity);

    /* --- 输入区 --- */
    var input = $("#input");
    input.addEventListener("input", autoGrow);
    input.addEventListener("input", function () {
      slashIndex = 0;
      renderSlashMenu();
    });
    input.addEventListener("keydown", function (e) {
      var slashMenu = $("#slashMenu");
      var menuOpen = slashMenu && !slashMenu.hidden;
      if (menuOpen && (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === "Escape")) {
        e.preventDefault();
        if (e.key === "ArrowDown") { slashIndex++; renderSlashMenu(); }
        else if (e.key === "ArrowUp") { slashIndex = Math.max(0, slashIndex - 1); renderSlashMenu(); }
        else if (e.key === "Enter") { applySlashPick(slashIndex); }
        else { slashMenu.hidden = true; }
        return;
      }
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        doSend();
        return;
      }
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing && Store.state.settings.sendOnEnter) {
        e.preventDefault();
        doSend();
      }
    });
    $("#btnSend").addEventListener("click", function () {
      if (stream.running) { stopStream(); return; }
      doSend();
    });
    $("#btnMic").addEventListener("click", toggleListening);
    $("#btnAttach").addEventListener("click", function () { $("#imageFile").click(); });
    $("#imageFile").addEventListener("change", function () {
      addPendingImages(this.files);
      this.value = "";
    });
    $("#attachStrip").addEventListener("click", function (e) {
      var btn = e.target.closest('[data-action="attach-remove"]');
      if (!btn) return;
      pendingImages.splice(Number(btn.dataset.index) || 0, 1);
      renderAttachStrip();
    });
    $("#input").addEventListener("paste", function (e) {
      var files = e.clipboardData && e.clipboardData.files;
      if (files && files.length) {
        e.preventDefault();
        addPendingImages(files);
      }
    });
    document.addEventListener("dragover", function (e) {
      if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") !== -1) {
        e.preventDefault();
      }
    });
    document.addEventListener("drop", function (e) {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        e.preventDefault();
        addPendingImages(e.dataTransfer.files);
      }
    });

    function doSend() {
      if (stream.running) return;
      var text = $("#input").value.trim();
      if (!text) return;
      var slashMenu = $("#slashMenu");
      if (slashMenu) slashMenu.hidden = true;
      sendMessage(text);
    }

    /* --- 消息区（事件代理） --- */
    /* 思考过程折叠状态（<details> 的 toggle 不冒泡，用捕获阶段监听） */
    $("#messages").addEventListener("toggle", function (e) {
      var think = e.target && e.target.closest ? e.target.closest("details.think-block") : null;
      if (!think) return;
      var msgEl = think.closest(".msg");
      if (!msgEl || msgEl.id.indexOf("msg-") !== 0) return;
      var conv = Store.activeConversation();
      var target = conv && conv.messages.find(function (m) { return m.id === msgEl.id.slice(4); });
      if (target) {
        target._thinkTouched = true;
        target._thinkOpen = think.open;
      }
    }, true);
    $("#messages").addEventListener("click", function (e) {
      var pvBtn = e.target.closest(".code-preview");
      if (pvBtn) {
        e.preventDefault(); // 按钮在 <summary> 里：阻止触发折叠/展开
        openPreview(pvBtn.dataset.code || "");
        return;
      }
      var dlBtn = e.target.closest(".code-download");
      if (dlBtn) {
        e.preventDefault(); // 按钮在 <summary> 里：阻止触发折叠/展开
        downloadCode(dlBtn.dataset.code || "", dlBtn.dataset.lang || "");
        return;
      }
      var codeBtn = e.target.closest(".code-copy");
      if (codeBtn) {
        e.preventDefault(); // 按钮在 <summary> 里：阻止触发折叠/展开
        copyText(codeBtn.dataset.code || "", "代码已复制");
        return;
      }
      var btn = e.target.closest("[data-action]");
      if (!btn) return;
      var action = btn.dataset.action;
      var msgId = btn.dataset.msgId;
      var conv = Store.activeConversation();
      if (!conv) return;
      var msg = conv.messages.find(function (m) { return m.id === msgId; });
      if (!msg) return;

      if (action === "msg-copy") copyText(variantOf(msg).content, "消息已复制");
      if (action === "msg-regen") regenerateMessage(msgId);
      if (action === "msg-speak") toggleSpeak(msg);
      if (action === "msg-edit") {
        msg._editing = true;
        renderAll();
        var editEl = document.getElementById("msg-" + msgId);
        var editTa = editEl && editEl.querySelector(".msg-editor-input");
        if (editTa) {
          editTa.focus();
          editTa.selectionStart = editTa.value.length;
        }
      }
      if (action === "msg-edit-cancel") {
        delete msg._editing;
        renderAll();
      }
      if (action === "msg-edit-save") saveEditedAndResend(msg, conv);
      if (action === "msg-prev" || action === "msg-next") {
        if (!msg.variants || msg.variants.length < 2) return;
        msg.vi = Math.max(0, Math.min(msg.variants.length - 1, (msg.vi || 0) + (action === "msg-next" ? 1 : -1)));
        Store.save();
        renderAll();
      }
      if (action === "msg-delete") {
        conv.messages = conv.messages.filter(function (m) { return m.id !== msgId; });
        Store.touchConversation(conv);
        renderAll();
      }
    });

    /* --- 空状态（事件代理） --- */
    $("#emptyState").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-action]");
      if (!btn) return;
      var action = btn.dataset.action;
      if (action === "add-provider") { renderProviderList(); openModal("modalProviders"); }
      if (action === "open-settings") $("#btnSettings").click();
      if (action === "assistant") openIdentityModal("assistant");
      if (action === "suggest") {
        var item = SUGGESTIONS[Number(btn.dataset.index)];
        if (item) {
          $("#input").value = item.text;
          autoGrow();
          $("#input").focus();
        }
      }
    });

    /* --- 自定义确认 / 输入弹窗按钮 --- */
    $("#confirmOk").addEventListener("click", function () { closeModal("modalConfirm"); settleAsk(true); });
    $("#confirmCancel").addEventListener("click", function () { closeModal("modalConfirm"); settleAsk(false); });
    $("#promptOk").addEventListener("click", function () {
      var v = $("#promptInput").value;
      closeModal("modalPrompt");
      settleAsk(v);
    });
    $("#promptCancel").addEventListener("click", function () { closeModal("modalPrompt"); settleAsk(null); });
    $("#promptInput").addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        var v = $("#promptInput").value;
        closeModal("modalPrompt");
        settleAsk(v);
      }
    });

    /* --- 弹窗通用 --- */
    document.addEventListener("click", function (e) {
      var closer = e.target.closest("[data-close]");
      if (closer) {
        var cid = closer.dataset.close;
        if (cid === "modalConfirm") settleAsk(false);
        if (cid === "modalPrompt") settleAsk(null);
        closeModal(cid);
        return;
      }
      if (e.target.classList && e.target.classList.contains("modal-backdrop") &&
          e.target.id !== "modalLock" && Store.state.settings.closeOnOutsideClick) {
        if (e.target.id === "modalConfirm") settleAsk(false);
        if (e.target.id === "modalPrompt") settleAsk(null);
        e.target.hidden = true;
      }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        var modal = anyModalOpen();
        if (modal && modal.id === "modalLock") return; // 锁定弹窗不可关闭
        if (modal) {
          if (modal.id === "modalConfirm") settleAsk(false);
          if (modal.id === "modalPrompt") settleAsk(null);
          modal.hidden = true;
          return;
        }
        if (stream.running) stopStream();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        $("#btnNewChat").click();
        return;
      }
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        switchConversation(e.key === "ArrowDown" ? 1 : -1);
        return;
      }
      if (e.key === "?" && !e.target.closest("input, textarea")) {
        e.preventDefault();
        openModal("modalKeys");
      }
    });

    /* --- 供应商表单 --- */
    $("#pfToggleKey").addEventListener("click", function () {
      var keyInput = $("#pfApiKey");
      var show = keyInput.type === "password";
      keyInput.type = show ? "text" : "password";
      $("#pfToggleKey").textContent = show ? "隐藏" : "显示";
    });
    $("#btnFetchModels").addEventListener("click", handleFetchModels);
    $("#btnSaveProvider").addEventListener("click", handleSaveProvider);

    /* --- 供应商管理 --- */
    $("#btnAddProvider").addEventListener("click", function () {
      closeModal("modalProviders");
      openProviderForm(null);
    });
    $("#providerList").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-action]");
      if (!btn) return;
      var card = btn.closest("[data-provider-id]");
      if (!card) return;
      handleProviderAction(btn.dataset.action, card.dataset.providerId, btn);
    });

    /* --- 模型选择 --- */
    $("#modelSearch").addEventListener("input", renderModelPicker);
    $("#btnSelectAll").addEventListener("click", function () {
      picker.visible.forEach(function (m) { picker.selected[m.id] = true; });
      renderModelPicker();
    });
    $("#btnSelectNone").addEventListener("click", function () {
      picker.visible.forEach(function (m) { picker.selected[m.id] = false; });
      renderModelPicker();
    });
    $("#modelGrid").addEventListener("change", function (e) {
      var box = e.target.closest("input[type=checkbox]");
      if (!box) return;
      picker.selected[box.dataset.modelId] = box.checked;
      var card = box.closest(".model-card");
      if (card) card.classList.toggle("checked", box.checked);
      renderModelPicker();
    });
    $("#btnConfirmModels").addEventListener("click", handleConfirmModels);

    /* --- 设置 --- */
    $("#themeSegmented").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-theme-value]");
      if (!btn) return;
      Store.state.settings.theme = btn.dataset.themeValue;
      Store.save();
      applyTheme();
    });
    $("#accentSwatches").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-accent-value]");
      if (!btn) return;
      Store.state.settings.accent = btn.dataset.accentValue;
      Store.save();
      applyTheme();
    });
    $("#settingsTabs").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-tab-value]");
      if (btn) showSettingsTab(btn.dataset.tabValue);
    });
    $("#fontSizeSeg").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-fontsize-value]");
      if (!btn) return;
      Store.state.settings.fontSize = btn.dataset.fontsizeValue;
      Store.save();
      applyTheme();
      syncPrefSegs();
    });
    $("#densitySeg").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-density-value]");
      if (!btn) return;
      Store.state.settings.density = btn.dataset.densityValue;
      Store.save();
      applyTheme();
      syncPrefSegs();
    });
    $("#btnAddPrompt").addEventListener("click", function () {
      var name = $("#promptNameInput").value.trim();
      var content = $("#promptContentInput").value;
      if (!name || !content.trim()) { toast("请填写模板名称与内容", "err"); return; }
      if (!Store.state.settings.prompts) Store.state.settings.prompts = [];
      Store.state.settings.prompts.push({ id: Store.uid("prompt"), name: name, content: content });
      Store.save();
      $("#promptNameInput").value = "";
      $("#promptContentInput").value = "";
      renderPromptList();
      toast("模板已添加，输入框输入 / 即可唤起");
    });
    $("#promptList").addEventListener("click", function (e) {
      var btn = e.target.closest('[data-action="prompt-del"]');
      if (!btn) return;
      Store.state.settings.prompts.splice(Number(btn.dataset.index) || 0, 1);
      Store.save();
      renderPromptList();
    });
    $("#slashMenu").addEventListener("click", function (e) {
      var btn = e.target.closest('[data-action="slash-pick"]');
      if (!btn) return;
      applySlashPick(Number(btn.dataset.index) || 0);
    });
    $("#btnOpenKeys").addEventListener("click", function () { openModal("modalKeys"); });
    /* --- PWA 安装提示 --- */
    var installBanner = $("#installBanner");
    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault(); // 拦截浏览器自动弹窗，改用应用内按钮
      deferredInstallPrompt = e;
      if (installBanner) installBanner.hidden = false;
    });
    window.addEventListener("appinstalled", function () {
      deferredInstallPrompt = null;
      if (installBanner) installBanner.hidden = true;
      toast("已安装为应用 ✓");
    });
    $("#btnInstallPwa").addEventListener("click", function () {
      if (!deferredInstallPrompt) {
        toast("当前环境不满足安装条件：请通过 http://localhost 或 https 访问", "err");
        return;
      }
      var evt = deferredInstallPrompt;
      deferredInstallPrompt = null;
      if (installBanner) installBanner.hidden = true;
      evt.prompt();
      if (evt.userChoice && evt.userChoice.then) {
        evt.userChoice.then(function (choice) {
          if (choice && choice.outcome === "accepted") toast("已安装为应用 ✓");
        });
      }
    });
    $("#btnInstallDismiss").addEventListener("click", function () {
      if (installBanner) installBanner.hidden = true;
    });
    $("#btnExportBackup").addEventListener("click", exportBackup);
    $("#btnImportBackup").addEventListener("click", function () { $("#backupFile").click(); });
    $("#backupFile").addEventListener("change", function () {
      var file = this.files && this.files[0];
      this.value = "";
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          importBackupObject(JSON.parse(reader.result));
        } catch (err) {
          toast("备份文件不是合法 JSON", "err");
        }
      };
      reader.readAsText(file);
    });
    $("#btnDavUpload").addEventListener("click", davUpload);
    $("#btnDavDownload").addEventListener("click", davDownload);
    $("#btnEnableLock").addEventListener("click", function () {
      var p1 = $("#lockPass").value;
      var p2 = $("#lockPass2").value;
      if (!p1 || p1.length < 4) { toast("口令至少 4 位", "err"); return; }
      if (p1 !== p2) { toast("两次输入的口令不一致", "err"); return; }
      Store.enableLock(p1, $("#lockRememberPref").value).then(function () {
        $("#lockPass").value = "";
        $("#lockPass2").value = "";
        updateLockStatus();
        toast("已启用本地加密" + ($("#lockRememberPref").value === "none" ? "，每次打开需输入口令" : "，刷新无需重复输入"));
      }).catch(function (err) {
        toast("启用失败：" + ((err && err.message) || err), "err");
      });
    });
    $("#btnDisableLock").addEventListener("click", function () {
      if (!Store.lockEnabled()) { toast("当前未启用加密", "err"); return; }
      askConfirm("关闭加密后数据将恢复明文保存，继续？", "关闭加密").then(function (ok) {
        if (!ok) return;
        Store.disableLock();
        updateLockStatus();
        toast("已关闭本地加密");
      });
    });
    $("#temperatureRange").addEventListener("input", function () {
      $("#temperatureValue").textContent = this.value;
    });
    $("#btnSaveSettings").addEventListener("click", function () {
      Store.state.settings.temperature = Number($("#temperatureRange").value);
      Store.state.settings.contextWindowK = Math.max(4, Math.min(2000, Number($("#contextWindowInput").value) || 128));
      Store.state.settings.notifyDone = $("#notifyDone").checked;
      if ($("#notifyDone").checked && "Notification" in window && Notification.permission === "default") {
        Notification.requestPermission();
      }
      Store.state.settings.sendOnEnter = $("#sendOnEnter").checked;
      Store.state.settings.closeOnOutsideClick = $("#closeOnOutside").checked;
      Store.state.settings.systemPrompt = $("#settingsSystemPrompt").value;
      Store.state.settings.share = {
        logo: shareDraftLogo,
        qr: $("#shareQrText").value.trim()
      };
      Store.state.settings.lockRemember = $("#lockRememberPref").value || "session";
      Store.state.settings.webdav = {
        url: $("#davUrl").value.trim(),
        user: $("#davUser").value.trim(),
        pass: $("#davPass").value,
        path: $("#davPath").value.trim() || "lumina-chat/backup.json"
      };
      Store.save();
      closeModal("modalSettings");
      renderTopbar();
      updateUsageMeter();
      toast("设置已保存");
    });
    $("#btnResetAll").addEventListener("click", function () {
      askConfirm("确定清除所有本地数据？此操作不可恢复。", "全部清除").then(function (ok) {
        if (!ok) return;
        Store.reset();
        closeModal("modalSettings");
        applyTheme();
        renderAll();
        toast("已清除所有数据");
      });
    });

    /* --- 系统主题跟随 --- */
    if (window.matchMedia) {
      var themeMq = window.matchMedia("(prefers-color-scheme: dark)");
      var onSchemeChange = function () {
        if (Store.state.settings.theme === "auto") applyTheme();
      };
      if (themeMq.addEventListener) themeMq.addEventListener("change", onSchemeChange);
      else if (themeMq.addListener) themeMq.addListener(onSchemeChange); // 旧 Safari
    }
  }

  /* ============================================================
     启动
     ============================================================ */
  function boot() {
    var raw = Store.peekRaw();
    if (raw && Store.isLockedPayload(raw)) {
      var cred = Store.readCredential();
      if (cred) {
        // 已记住口令：自动解锁（刷新免输）
        Store.unlockWith(cred).then(function () {
          startApp();
        }).catch(function () {
          Store.clearCredential();
          showLockGate();
        });
        return;
      }
      showLockGate();
      return;
    }
    startApp();
  }

  function showLockGate() {
    var unlockBtn = $("#btnUnlock");
    var unlockInput = $("#lockPassInput");
    var doUnlock = function () {
      var mode = $("#lockRememberModal").value;
      Store.unlockWith(unlockInput.value, mode).then(function () {
        closeModal("modalLock");
        startApp();
        toast("已解锁");
      }).catch(function () {
        toast("口令错误或数据损坏", "err");
        unlockInput.value = "";
        unlockInput.focus();
      });
    };
    unlockBtn.addEventListener("click", doUnlock);
    unlockInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); doUnlock(); }
    });
    openModal("modalLock");
    setTimeout(function () { unlockInput.focus(); }, 60);
  }

  function startApp() {
    Store.load();
    applyTheme();
    // 先渲染再绑定：即使事件绑定出错，界面也不会白屏
    renderAll();
    autoGrow();
    try {
      bindEvents();
    } catch (err) {
      console.error("[Lumina] 事件绑定出错（部分交互可能不可用）：", err);
    }
    initMermaid();
    // PWA：http(s) 下注册 Service Worker（file:// 不支持，静默跳过）
    if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register("sw.js").catch(function () { /* 忽略注册失败 */ });
    }
    // KaTeX/Mermaid 是 defer 的 CDN 库，加载完成后补渲染一次
    window.addEventListener("load", function () {
      initMermaid();
      renderEnhancements($("#messages"));
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
