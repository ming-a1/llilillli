/* ============================================================
   Lumina Chat · OpenAI 兼容 API 客户端
   - 自动探测 /models 与 /v1/models
   - 流式（SSE）与非流式响应均支持
   ============================================================ */
(function (root) {
  "use strict";

  function normalizeBase(url) {
    return String(url || "").trim().replace(/\/+$/, "");
  }

  function authHeaders(provider) {
    return {
      "Content-Type": "application/json",
      Authorization: "Bearer " + currentKey(provider)
    };
  }

  /* 多 Key 轮询：主 Key 优先，认证/限流失败时自动切换下一个 */
  function keyList(provider) {
    var list = provider && Array.isArray(provider.apiKeys) ? provider.apiKeys.slice() : [];
    if (provider && provider.apiKey) {
      var first = String(provider.apiKey).trim();
      if (first && list.indexOf(first) === -1) list.unshift(first);
    }
    return list.map(function (k) { return String(k || "").trim(); }).filter(Boolean);
  }

  function currentKey(provider) {
    var list = keyList(provider);
    if (!list.length) return String((provider && provider.apiKey) || "").trim();
    return list[Math.abs(provider._keyIdx || 0) % list.length];
  }

  function advanceKey(provider) {
    var list = keyList(provider);
    if (list.length < 2) return false;
    provider._keyIdx = (Math.abs(provider._keyIdx || 0) + 1) % list.length;
    return true;
  }

  function keyCount(provider) {
    return keyList(provider).length;
  }

  function unique(list) {
    var seen = {};
    return list.filter(function (item) {
      if (!item || seen[item]) return false;
      seen[item] = true;
      return true;
    });
  }

  /* 候选端点：base 已带 /vN 或 /chat/completions 时优先使用原样路径 */
  function modelEndpoints(baseURL) {
    var base = normalizeBase(baseURL);
    var list = [];
    if (/\/chat\/completions$/.test(base)) base = base.replace(/\/chat\/completions$/, "");
    if (/\/v\d+[a-z]*$/i.test(base)) {
      list.push(base + "/models");
      list.push(base.replace(/\/v\d+[a-z]*$/i, "") + "/models");
      list.push(base.replace(/\/v\d+[a-z]*$/i, "") + "/v1/models");
    } else {
      list.push(base + "/models");
      list.push(base + "/v1/models");
    }
    return unique(list);
  }

  function chatEndpoints(baseURL) {
    var base = normalizeBase(baseURL);
    if (/\/chat\/completions$/.test(base)) return [base];
    if (/\/v\d+[a-z]*$/i.test(base)) return [base + "/chat/completions"];
    return unique([base + "/chat/completions", base + "/v1/chat/completions"]);
  }

  /* ---------- 获取模型列表 ---------- */
  function fetchModels(provider, signal) {
    var endpoints = modelEndpoints(provider.baseURL);
    var errors = [];
    var keyTries = 0;

    function tryNextKey() {
      if (keyTries >= keyCount(provider) - 1) return false;
      keyTries++;
      return advanceKey(provider);
    }

    function attempt(index) {
      if (index >= endpoints.length) {
        throw new Error("获取模型失败，请检查 Base URL 与 API Key：\n" + errors.join("\n"));
      }
      var url = endpoints[index];
      // 拒绝非 http(s) 端点：file:// 页面 fetch 本地路径会触发浏览器安全报错
      if (!/^https?:\/\//i.test(url)) {
        errors.push("· " + (url || "(空地址)") + " → Base URL 必须是 http(s):// 开头");
        return attempt(index + 1);
      }
      return fetch(url, { headers: authHeaders(provider), signal: signal })
        .then(function (res) {
          if (!res.ok) {
            return res.text().then(function (text) {
              errors.push("· " + url + " → HTTP " + res.status + (text ? " · " + text.slice(0, 160) : ""));
              if ((res.status === 401 || res.status === 402 || res.status === 403 || res.status === 429) && tryNextKey()) {
                errors.push("· 已切换到下一个 API Key 重试");
                return attempt(index);
              }
              return attempt(index + 1);
            });
          }
          return res.json().then(function (data) {
            var list = Array.isArray(data)
              ? data
              : (data && (data.data || data.models || data.result || [])) || [];
            var models = [];
            list.forEach(function (item) {
              var id = typeof item === "string" ? item : (item && (item.id || item.name || item.model)) || "";
              if (!id) return;
              models.push({ id: String(id), name: (item && item.name) || String(id) });
            });
            if (!models.length) {
              errors.push("· " + url + " → 返回中没有模型");
              return attempt(index + 1);
            }
            // 去重 + 排序
            var seen = {};
            models = models.filter(function (m) {
              if (seen[m.id]) return false;
              seen[m.id] = true;
              return true;
            }).sort(function (a, b) { return a.id.localeCompare(b.id); });
            return { models: models, endpoint: url };
          });
        })
        .catch(function (err) {
          if (err && err.name === "AbortError") throw err;
          if (err && /^获取模型失败/.test(err.message)) throw err;
          errors.push("· " + url + " → " + (err && err.message ? err.message : String(err)));
          return attempt(index + 1);
        });
    }

    return attempt(0);
  }

  /* ---------- 流式聊天 ---------- */
  /**
   * opts: { provider, model, messages, temperature, signal, onDelta, onDone, onError }
   */
  function streamChat(opts) {
    var provider = opts.provider;
    var payload = {
      model: opts.model,
      messages: opts.messages,
      stream: true,
      temperature: typeof opts.temperature === "number" ? opts.temperature : 0.7
    };
    // 推理等级（OpenAI reasoning_effort 兼容参数）；关闭档不发送
    if (opts.reasoningEffort) payload.reasoning_effort = opts.reasoningEffort;
    var endpoints = chatEndpoints(provider.baseURL);
    var errors = [];
    var acc = "";
    var accReasoning = ""; // 思考过程（DeepSeek-R1 等推理模型的 reasoning_content）
    var meta = { usage: null };
    var keyTries = 0;

    function tryNextKey() {
      if (keyTries >= keyCount(provider) - 1) return false;
      keyTries++;
      return advanceKey(provider);
    }

    function parseLine(line, emit, emitReasoning) {
      if (!line) return false;
      var trimmed = line.replace(/\r$/, "");
      if (trimmed.indexOf("data:") !== 0) return false;
      var body = trimmed.slice(5).trim();
      if (!body) return false;
      if (body === "[DONE]") return true;
      var json;
      try { json = JSON.parse(body); } catch (err) { return false; }
      if (json && json.usage) meta.usage = json.usage;
      var choice = json && json.choices && json.choices[0];
      var delta = choice && (choice.delta || choice.message || {});
      var content = delta && (delta.content || "");
      if (Array.isArray(content)) {
        // 兼容 content 为分段数组的端点
        content = content.map(function (part) {
          return typeof part === "string" ? part : (part && part.text) || "";
        }).join("");
      }
      if (typeof content === "string" && content) {
        acc += content;
        if (typeof emit === "function") emit(content, acc);
      }
      // 思考过程：reasoning_content（DeepSeek 系）或 reasoning 字段
      var reasoning = delta && (delta.reasoning_content != null ? delta.reasoning_content : delta.reasoning);
      if (Array.isArray(reasoning)) {
        reasoning = reasoning.map(function (part) {
          return typeof part === "string" ? part : (part && part.text) || "";
        }).join("");
      }
      if (typeof reasoning === "string" && reasoning) {
        accReasoning += reasoning;
        if (typeof emitReasoning === "function") emitReasoning(reasoning, accReasoning);
      }
      return false;
    }

    function run(url) {
      if (!/^https?:\/\//i.test(url)) {
        return Promise.reject(new Error("跳过非法端点（Base URL 必须是 http(s):// 开头）：" + (url || "(空)")));
      }
      return fetch(url, {
        method: "POST",
        headers: authHeaders(provider),
        body: JSON.stringify(payload),
        signal: opts.signal
      }).then(function (res) {
        if (!res.ok) {
          return res.text().then(function (text) {
            var message = text;
            try {
              var parsed = JSON.parse(text);
              message = (parsed.error && (parsed.error.message || parsed.error.msg)) || parsed.message || text;
            } catch (err) { /* 保留原始文本 */ }
            errors.push("· " + url + " → HTTP " + res.status + " · " + String(message).slice(0, 300));
            // 认证失败 /限流：自动轮换 API Key 重试
            if ((res.status === 401 || res.status === 402 || res.status === 403 || res.status === 429) && tryNextKey()) {
              errors.push("· 已切换到下一个 API Key 重试");
              return run(url);
            }
            // 模型/服务商不认 reasoning_effort 时自动去掉重试，避免整条请求失败
            if (res.status === 400 && payload.reasoning_effort) {
              delete payload.reasoning_effort;
              errors.push("· 已自动去掉 reasoning_effort 重试");
              return run(url);
            }
            var nxt = next(url);
            if (!nxt || acc) {
              // 没有备用端点，或已产出部分内容（避免重复吐字）
              throw new Error("请求失败，请检查 Base URL / API Key / 模型名：\n" + errors.join("\n"));
            }
            return run(nxt);
          });
        }

        var contentType = (res.headers.get("content-type") || "").toLowerCase();

        // 非流式响应：一次性解析
        if (contentType.indexOf("event-stream") === -1) {
          return res.json().then(function (json) {
            var choice = json && json.choices && json.choices[0];
            var content = (choice && ((choice.delta && choice.delta.content) || (choice.message && choice.message.content))) || "";
            if (Array.isArray(content)) {
              content = content.map(function (part) {
                return typeof part === "string" ? part : (part && part.text) || "";
              }).join("");
            }
            var reasoning = (choice && (
              (choice.delta && (choice.delta.reasoning_content || choice.delta.reasoning)) ||
              (choice.message && (choice.message.reasoning_content || choice.message.reasoning))
            )) || "";
            if (typeof reasoning === "string" && reasoning) {
              accReasoning = reasoning;
              if (typeof opts.onReasoning === "function") opts.onReasoning(reasoning, accReasoning);
            }
            if (content) {
              acc = content;
              if (opts.onDelta) opts.onDelta(content, acc);
            }
            if (json && json.usage) meta.usage = json.usage;
            return { content: acc, reasoning: accReasoning, usage: meta.usage, endpoint: url };
          });
        }

        // SSE 流式解析
        if (!res.body || !res.body.getReader) {
          return res.text().then(function (text) {
            return { content: text, usage: meta.usage, endpoint: url };
          });
        }

        var reader = res.body.getReader();
        var decoder = new TextDecoder();
        var buffer = "";
        var finished = false;

        function pump() {
          return reader.read().then(function (result) {
            buffer += decoder.decode(result.value || new Uint8Array(), { stream: !result.done });
            var lines = buffer.split("\n");
            buffer = result.done ? "" : lines.pop();
            for (var i = 0; i < lines.length; i++) {
              if (parseLine(lines[i], opts.onDelta, opts.onReasoning)) finished = true;
            }
            if (result.done || finished) {
              return { content: acc, reasoning: accReasoning, usage: meta.usage, endpoint: url };
            }
            return pump();
          });
        }
        return pump();
      });
    }

    function next(failedUrl) {
      var idx = endpoints.indexOf(failedUrl);
      return endpoints[idx + 1];
    }

    function runAll(index) {
      if (index >= endpoints.length) {
        throw new Error("请求失败，请检查 Base URL / API Key / 模型名：\n" + errors.join("\n"));
      }
      return run(endpoints[index]).catch(function (err) {
        if (err && err.name === "AbortError") {
          return { content: acc, reasoning: accReasoning, aborted: true, usage: meta.usage };
        }
        if (err && /^请求失败/.test(err.message)) throw err;
        errors.push("· " + endpoints[index] + " → " + (err && err.message ? err.message : String(err)));
        if (acc) {
          // 已经收到部分内容，不再切换端点重试
          throw new Error("请求中断：" + (err && err.message ? err.message : String(err)));
        }
        return runAll(index + 1);
      });
    }

    return runAll(0).then(function (result) {
      if (opts.onDone) opts.onDone(result);
      return result;
    }).catch(function (err) {
      if (opts.onError) opts.onError(err);
      throw err;
    });
  }

  root.LuminaAPI = {
    normalizeBase: normalizeBase,
    modelEndpoints: modelEndpoints,
    chatEndpoints: chatEndpoints,
    keyCount: keyCount,
    fetchModels: fetchModels,
    streamChat: streamChat
  };
})(typeof window !== "undefined" ? window : globalThis);
