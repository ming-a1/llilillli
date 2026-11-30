/* ============================================================
   Lumina Chat · 本地状态存储（localStorage）
   ============================================================ */
(function (root) {
  "use strict";

  var STORAGE_KEY = "lumina-chat:v1";
  var SCHEMA_VERSION = 2;
  var DEFAULT_EFFORT_LEVEL = 3; // 推理等级默认档（0=关闭 … 5=最高）
  // v1 曾内置的默认系统提示词，升级时如仍是它则清空
  var LEGACY_DEFAULT_PROMPT = "你是一个乐于助人的 AI 助手，回答尽量准确、简洁。";

  function defaults() {
    return {
      version: SCHEMA_VERSION,
      providers: [],        // {id, name, baseURL, apiKey, models:[{id,name}], createdAt}
      conversations: [],    // {id, title, modelRef:{providerId, modelId}, messages:[], createdAt, updatedAt}
      activeId: null,
      folders: [],          // [{id, name}] 会话文件夹
      settings: {
        theme: "light",      // light | dark | auto（默认浅色）
        accent: "mono",      // 配色主题：mono(黑白 DSH, 默认) / aurora / ocean / forest / sunset / sakura
        systemPrompt: "",    // 默认置空，由用户自行填写
        temperature: 0.7,
        sendOnEnter: true,
        contextWindowK: 128,                         // 上下文窗口（K tokens），用于用量条
        notifyDone: true,                            // 生成完成时通知（含提示音）
        closeOnOutsideClick: false,                  // 是否允许点击弹窗遮罩关闭弹窗
        assistant: { name: "AI 助手", avatar: "" }, // 助手名称 + 头像（URL 或 dataURL）
        user: { name: "我", avatar: "" },           // "我"的名称 + 头像
        efforts: {},                                 // 按模型记忆推理等级 { [modelKey]: 0-5 }
        modelCaps: {},                               // 模型能力标记覆盖 { [modelKey]: {vision,reasoning,tools} }
        fontSize: "normal",                          // 正文字号：small / normal / large
        density: "normal",                           // 消息密度：compact / normal / loose
        prompts: [                                   // Prompt 模板（输入框 / 唤起）
          { id: "p1", name: "翻译", content: "请将以下内容翻译成中文，保持术语准确、语气自然：\n" },
          { id: "p2", name: "润色", content: "请润色以下文字，让它更专业、简洁、有节奏感：\n" },
          { id: "p3", name: "解释代码", content: "请逐段解释以下代码的逻辑与关键点：\n" },
          { id: "p4", name: "总结", content: "请用不超过 5 条要点总结以下内容：\n" },
          { id: "p5", name: "头脑风暴", content: "围绕以下主题给出 10 个有创意的点子：\n" },
          { id: "p6", name: "写周报", content: "根据以下工作内容写一份简洁周报（进展/问题/下周计划）：\n" }
        ],
        webdav: { url: "", user: "", pass: "", path: "lumina-chat/backup.json" }, // WebDAV 同步
        lockRemember: "session",                      // 解锁记忆：session / device / none
        share: { logo: "", qr: "" }                   // 分享卡片：品牌 Logo（URL/dataURL）+ 二维码内容
      }
    };
  }

  function uid(prefix) {
    return (prefix || "id") + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function deepMerge(base, extra) {
    if (!extra || typeof extra !== "object") return base;
    Object.keys(extra).forEach(function (key) {
      if (extra[key] === undefined) return;
      if (
        extra[key] && typeof extra[key] === "object" && !Array.isArray(extra[key]) &&
        base[key] && typeof base[key] === "object" && !Array.isArray(base[key])
      ) {
        deepMerge(base[key], extra[key]);
      } else {
        base[key] = extra[key];
      }
    });
    return base;
  }

  var state = defaults();

  /* 存量数据一次性迁移：清空内置提示词、默认改浅色 */
  function migrate(fromVersion) {
    if (fromVersion >= SCHEMA_VERSION) return;
    if (state.settings && state.settings.systemPrompt === LEGACY_DEFAULT_PROMPT) {
      state.settings.systemPrompt = "";
    }
    if (state.settings && state.settings.theme === "dark") {
      state.settings.theme = "light";
    }
    state.version = SCHEMA_VERSION;
  }

  /* ---------- 本地加密（应用锁：PBKDF2 派生 + AES-GCM） ---------- */
  var lockPass = null; // 解锁口令，仅存内存；非空即表示启用加密

  function b64encode(buf) {
    var bytes = new Uint8Array(buf);
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }

  function b64decode(str) {
    var s = atob(str);
    var bytes = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes;
  }

  function cryptoAvailable() {
    return !!(root.crypto && root.crypto.subtle && root.TextEncoder);
  }

  function deriveKey(pass, salt) {
    return root.crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"])
      .then(function (base) {
        return root.crypto.subtle.deriveKey(
          { name: "PBKDF2", salt: salt, iterations: 150000, hash: "SHA-256" },
          base,
          { name: "AES-GCM", length: 256 },
          false,
          ["encrypt", "decrypt"]
        );
      });
  }

  function peekRaw() {
    return root.localStorage ? root.localStorage.getItem(STORAGE_KEY) : null;
  }

  function isLockedPayload(raw) {
    try {
      var p = JSON.parse(raw);
      return !!(p && p.locked && p.data && p.salt && p.iv);
    } catch (err) { return false; }
  }

  /* 解锁凭据记忆：session=本标签页（刷新免输），device=此设备 30 天 */
  var CRED_SESSION = "lumina-chat:lock-cred";
  var CRED_DEVICE = "lumina-chat:lock-cred-device";

  function readCredential() {
    try {
      if (root.sessionStorage) {
        var s = root.sessionStorage.getItem(CRED_SESSION);
        if (s) return s;
      }
      if (root.localStorage) {
        var raw = root.localStorage.getItem(CRED_DEVICE);
        if (raw) {
          var p = JSON.parse(raw);
          if (p && p.pass && p.exp > Date.now()) return p.pass;
          root.localStorage.removeItem(CRED_DEVICE); // 过期清理
        }
      }
    } catch (err) { /* 忽略 */ }
    return null;
  }

  function saveCredential(pass, mode) {
    try {
      if (root.sessionStorage) root.sessionStorage.removeItem(CRED_SESSION);
      if (root.localStorage) root.localStorage.removeItem(CRED_DEVICE);
      if (mode === "session" && root.sessionStorage) {
        root.sessionStorage.setItem(CRED_SESSION, String(pass));
      } else if (mode === "device" && root.localStorage) {
        root.localStorage.setItem(CRED_DEVICE, JSON.stringify({
          pass: String(pass),
          exp: Date.now() + 30 * 86400000
        }));
      }
    } catch (err) { /* 忽略 */ }
  }

  function clearCredential() {
    try {
      if (root.sessionStorage) root.sessionStorage.removeItem(CRED_SESSION);
      if (root.localStorage) root.localStorage.removeItem(CRED_DEVICE);
    } catch (err) { /* 忽略 */ }
  }

  function lockEnabled() { return lockPass !== null; }

  function enableLock(pass, rememberMode) {
    if (!cryptoAvailable()) return Promise.reject(new Error("当前环境不支持 WebCrypto"));
    lockPass = String(pass);
    save();
    if (rememberMode) saveCredential(String(pass), rememberMode);
    return Promise.resolve();
  }

  function disableLock() {
    lockPass = null;
    clearCredential();
    save(); // 明文重写
  }

  function unlockWith(pass, rememberMode) {
    if (!cryptoAvailable()) return Promise.reject(new Error("当前环境不支持 WebCrypto"));
    var raw = peekRaw();
    if (!raw || !isLockedPayload(raw)) return Promise.reject(new Error("没有加密数据"));
    var p = JSON.parse(raw);
    return deriveKey(String(pass), b64decode(p.salt)).then(function (key) {
      return root.crypto.subtle.decrypt({ name: "AES-GCM", iv: b64decode(p.iv) }, key, b64decode(p.data));
    }).then(function (buf) {
      var parsed = JSON.parse(new TextDecoder().decode(buf));
      lockPass = String(pass);
      var fresh = defaults();
      state.providers = Array.isArray(parsed.providers) ? parsed.providers : [];
      state.conversations = Array.isArray(parsed.conversations) ? parsed.conversations : [];
      state.folders = Array.isArray(parsed.folders) ? parsed.folders : [];
      state.activeId = parsed.activeId || null;
      if (parsed.settings && typeof parsed.settings === "object") deepMerge(fresh.settings, parsed.settings);
      state.settings = fresh.settings;
      state.version = SCHEMA_VERSION;
      migrate(Number(parsed.version) || 1);
      if (rememberMode) saveCredential(String(pass), rememberMode); // 自动解锁时不传，保留原记忆
      save(); // 用新 IV 重新加密落盘
      return state;
    });
  }

  function load() {
    var storedVersion = 0;
    try {
      var raw = root.localStorage ? root.localStorage.getItem(STORAGE_KEY) : null;
      if (raw && isLockedPayload(raw)) return state; // 加密数据须先经 unlockWith 载入
      if (raw) {
        var parsed = JSON.parse(raw);
        storedVersion = (parsed && parsed.version) || 1;
        deepMerge(state, parsed);
      }
    } catch (err) {
      console.warn("[Lumina] 读取本地数据失败，使用默认数据：", err);
    }
    if (!state.settings || typeof state.settings !== "object") state.settings = defaults().settings;
    if (!Array.isArray(state.providers)) state.providers = [];
    if (!Array.isArray(state.conversations)) state.conversations = [];
    migrate(storedVersion);
    // 思考块展开状态属于临时 UI 状态，不持久化；并清理旧版 bug 留下的污染标记
    state.conversations.forEach(function (c) {
      (c.messages || []).forEach(function (m) {
        delete m._thinkTouched;
        delete m._thinkOpen;
      });
    });
    return state;
  }

  function save() {
    try {
      if (!root.localStorage) return;
      if (lockPass && cryptoAvailable()) {
        // 启用应用锁：AES-GCM 加密后落盘（每次新随机 salt/iv）
        var encBytes = new TextEncoder().encode(JSON.stringify(state));
        var salt = root.crypto.getRandomValues(new Uint8Array(16));
        var iv = root.crypto.getRandomValues(new Uint8Array(12));
        deriveKey(lockPass, salt).then(function (key) {
          return root.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, encBytes);
        }).then(function (buf) {
          root.localStorage.setItem(STORAGE_KEY, JSON.stringify({
            locked: true,
            salt: b64encode(salt),
            iv: b64encode(iv),
            data: b64encode(buf)
          }));
        }).catch(function (err) {
          console.warn("[Lumina] 加密保存失败：", err);
        });
      } else {
        root.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }
    } catch (err) {
      console.warn("[Lumina] 保存本地数据失败：", err);
    }
  }

  function reset() {
    lockPass = null;
    state.providers = [];
    state.conversations = [];
    state.activeId = null;
    state.settings = defaults().settings;
    save();
    return state;
  }

  /* ---------- 供应商 ---------- */
  function upsertProvider(provider) {
    var existing = provider.id ? getProvider(provider.id) : null;
    if (existing) {
      Object.assign(existing, provider);
    } else {
      provider.id = provider.id || uid("prov");
      provider.createdAt = provider.createdAt || Date.now();
      provider.models = provider.models || [];
      state.providers.push(provider);
    }
    save();
    return provider.id ? getProvider(provider.id) : provider;
  }

  function getProvider(id) {
    return state.providers.find(function (p) { return p.id === id; }) || null;
  }

  function removeProvider(id) {
    state.providers = state.providers.filter(function (p) { return p.id !== id; });
    save();
  }

  /* ---------- 对话 ---------- */
  function createConversation(modelRef) {
    var conv = {
      id: uid("conv"),
      title: "新对话",
      modelRef: modelRef || null,
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    state.conversations.unshift(conv);
    state.activeId = conv.id;
    save();
    return conv;
  }

  function getConversation(id) {
    return state.conversations.find(function (c) { return c.id === id; }) || null;
  }

  function activeConversation() {
    return getConversation(state.activeId);
  }

  function removeConversation(id) {
    state.conversations = state.conversations.filter(function (c) { return c.id !== id; });
    if (state.activeId === id) {
      state.activeId = state.conversations.length ? state.conversations[0].id : null;
    }
    save();
  }

  function touchConversation(conv) {
    conv.updatedAt = Date.now();
    // 最近使用的排前面
    state.conversations.sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    save();
  }

  /* ---------- 模型清单 ---------- */
  function allModels() {
    var result = [];
    state.providers.forEach(function (p) {
      (p.models || []).forEach(function (m) {
        result.push({
          key: p.id + "::" + m.id,
          providerId: p.id,
          providerName: p.name,
          modelId: m.id,
          modelName: m.name || m.id
        });
      });
    });
    return result;
  }

  function findModel(providerId, modelId) {
    return allModels().find(function (m) {
      return m.providerId === providerId && m.modelId === modelId;
    }) || null;
  }

  /* ---------- 推理等级（按模型记忆） ---------- */
  function effortForModel(modelKey) {
    var map = state.settings.efforts || {};
    var value = map[modelKey];
    return typeof value === "number" ? value : DEFAULT_EFFORT_LEVEL;
  }

  function setEffortForModel(modelKey, level) {
    if (!state.settings.efforts || typeof state.settings.efforts !== "object") {
      state.settings.efforts = {};
    }
    state.settings.efforts[modelKey] = level;
    save();
  }

  /* ---------- 文件夹 ---------- */
  function createFolder(name) {
    if (!Array.isArray(state.folders)) state.folders = [];
    var folder = { id: uid("folder"), name: String(name || "新文件夹").slice(0, 12) };
    state.folders.push(folder);
    save();
    return folder;
  }

  function removeFolder(id) {
    state.folders = (state.folders || []).filter(function (f) { return f.id !== id; });
    state.conversations.forEach(function (c) {
      if (c.folderId === id) c.folderId = "";
    });
    save();
  }

  /* ---------- 备份恢复：整体替换状态 ---------- */
  function replaceState(next) {
    var fresh = defaults();
    state.providers = Array.isArray(next.providers) ? next.providers : [];
    state.conversations = Array.isArray(next.conversations) ? next.conversations : [];
    state.folders = Array.isArray(next.folders) ? next.folders : [];
    state.activeId = next.activeId || null;
    if (next.settings && typeof next.settings === "object") {
      deepMerge(fresh.settings, next.settings);
    }
    state.settings = fresh.settings;
    state.version = SCHEMA_VERSION;
    save();
    return state;
  }

  root.Store = {
    uid: uid,
    get state() { return state; },
    load: load,
    save: save,
    reset: reset,
    effortForModel: effortForModel,
    setEffortForModel: setEffortForModel,
    upsertProvider: upsertProvider,
    getProvider: getProvider,
    removeProvider: removeProvider,
    createConversation: createConversation,
    getConversation: getConversation,
    activeConversation: activeConversation,
    removeConversation: removeConversation,
    createFolder: createFolder,
    removeFolder: removeFolder,
    replaceState: replaceState,
    peekRaw: peekRaw,
    isLockedPayload: isLockedPayload,
    lockEnabled: lockEnabled,
    enableLock: enableLock,
    disableLock: disableLock,
    unlockWith: unlockWith,
    readCredential: readCredential,
    clearCredential: clearCredential,
    touchConversation: touchConversation,
    allModels: allModels,
    findModel: findModel
  };
})(typeof window !== "undefined" ? window : globalThis);
