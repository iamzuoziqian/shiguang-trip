/**
 * AI 行程生成客户端（小程序版）
 *
 * 不用官方 sdk.js —— 那套 SDK 依赖 fetch / Headers / AbortController / URL，
 * 小程序运行时里没有，硬塞 polyfill 比直接调接口更脆弱。
 * 这里只实现它用到的三个能力：拉模型列表、SSE 流式补全。
 *
 * 协议（已实测）：
 *   GET  {ENDPOINT}/.cloud/llm/models
 *   POST {ENDPOINT}/.cloud/llm/chat/completions
 *   请求头 x-wb-webapp-access-key: wbpk_xxx
 *   响应 text/event-stream，每条 "data: {json}"，结束为 "data: [DONE]"
 */

var config = require('./config');
var utf8 = require('./utf8');

var cachedModel = '';

function headers() {
  return {
    'content-type': 'application/json',
    accept: 'application/json',
    'x-wb-webapp-access-key': config.ACCESS_KEY
  };
}

/**
 * 拉取可用模型，优先挑「非纯推理」的通用模型（纯推理模型太慢，生成行程会等很久）
 */
function pickModel() {
  return new Promise(function (resolve) {
    if (cachedModel) {
      resolve(cachedModel);
      return;
    }
    wx.request({
      url: config.ENDPOINT + '/.cloud/llm/models',
      method: 'GET',
      header: headers(),
      timeout: 15000,
      success: function (res) {
        var list = res.data;
        if (!Array.isArray(list) || !list.length) {
          cachedModel = config.MODEL;
          resolve(cachedModel);
          return;
        }
        var usable = list.filter(function (m) {
          return m && m.disabled !== true;
        });
        // 1) 配置里点名的模型优先（速度可控，不靠猜）
        var exact = usable.filter(function (m) {
          return m.id === config.MODEL;
        })[0];
        // 2) 退而求其次：非纯推理模型（纯推理模型生成一份行程要 3 分钟以上）
        var fast = usable.filter(function (m) {
          return m.onlyReasoning !== true;
        });
        var m = exact || fast[0] || usable[0] || { id: config.MODEL };
        cachedModel = m.id;
        resolve(cachedModel);
      },
      fail: function () {
        cachedModel = config.MODEL;
        resolve(cachedModel);
      }
    });
  });
}

function resetModel() {
  cachedModel = '';
}

/**
 * 流式对话
 * @param {Object} opt
 *   messages  [{role, content}]
 *   onDelta   (textChunk, fullText) => void
 *   onDone    (fullText) => void
 *   onError   (err) => void
 *   onAbort   () => void
 * @return {Object} { abort() }
 */
function streamChat(opt) {
  var messages = opt.messages || [];
  var fullText = '';
  var finished = false;
  var task = null;

  pickModel().then(function (model) {
    var decode = utf8.createUtf8Decoder();
    var buffer = '';

    function finishOk() {
      if (finished) return;
      finished = true;
      opt.onDone && opt.onDone(fullText);
    }

    function finishErr(err) {
      if (finished) return;
      finished = true;
      opt.onError && opt.onError(err);
    }

    task = wx.request({
      url: config.ENDPOINT + '/.cloud/llm/chat/completions',
      method: 'POST',
      header: {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        'x-wb-webapp-access-key': config.ACCESS_KEY
      },
      // 关键：开启分块接收，否则拿不到流式增量（基础库 2.20.2+）
      enableChunked: true,
      timeout: 180000,
      data: {
        model: model,
        messages: messages,
        stream: true,
        response_format: { type: 'json_object' }
      },
      success: function (res) {
        // 部分基础库下 chunk 回调可能没有正常触发，用完整响应兜底解析
        if (finished) return;
        if (res.statusCode !== 200) {
          finishErr(new Error('服务返回 ' + res.statusCode));
          return;
        }
        if (!fullText) {
          var text = '';
          var raw = res.data;
          if (typeof raw === 'string') {
            text = parseSseText(raw);
          } else if (raw && raw.choices) {
            text = (raw.choices[0].delta && raw.choices[0].delta.content) || '';
          }
          if (text) {
            fullText = text;
            opt.onDelta && opt.onDelta(text, fullText);
          }
        }
        if (!fullText) {
          finishErr(new Error('未收到内容'));
        } else {
          finishOk();
        }
      },
      fail: function (err) {
        if (finished) return;
        var msg = (err && err.errMsg) || '网络异常';
        if (msg.indexOf('abort') >= 0) {
          finished = true;
          opt.onAbort && opt.onAbort();
          return;
        }
        finishErr(new Error(msg));
      }
    });

    if (task && typeof task.onChunkReceived === 'function') {
      task.onChunkReceived(function (res) {
        if (finished) return;
        buffer += decode(res.data);

        var idx;
        while ((idx = buffer.indexOf('\n')) >= 0) {
          var line = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 1);
          line = line.replace(/\r$/, '').trim();
          if (!line || line.indexOf('data:') !== 0) continue;

          var payload = line.slice(5).trim();
          if (payload === '[DONE]') {
            finishOk();
            return;
          }
          try {
            var json = JSON.parse(payload);
            var delta = json.choices && json.choices[0] && json.choices[0].delta;
            if (delta && delta.content) {
              fullText += delta.content;
              opt.onDelta && opt.onDelta(delta.content, fullText);
            }
          } catch (e) {
            // 单个事件解析失败不影响整体，跳过
          }
        }
      });
    }
  });

  return {
    abort: function () {
      finished = true;
      if (task && task.abort) task.abort();
    }
  };
}

/**
 * 兜底：把完整的 SSE 文本切成内容拼起来
 */
function parseSseText(text) {
  var out = '';
  var lines = text.split('\n');
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (line.indexOf('data:') !== 0) continue;
    var payload = line.slice(5).trim();
    if (payload === '[DONE]') break;
    try {
      var json = JSON.parse(payload);
      var delta = json.choices && json.choices[0] && json.choices[0].delta;
      if (delta && delta.content) out += delta.content;
    } catch (e) {}
  }
  return out;
}

/**
 * 从 AI 返回文本里抠出 JSON（模型偶尔会包一层 ```json）
 */
function extractJson(raw) {
  var t = String(raw || '').trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(t);
  } catch (e) {}
  var start = t.indexOf('{');
  var end = t.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(t.slice(start, end + 1));
    } catch (e2) {}
  }
  return null;
}

module.exports = {
  pickModel: pickModel,
  resetModel: resetModel,
  streamChat: streamChat,
  extractJson: extractJson
};
