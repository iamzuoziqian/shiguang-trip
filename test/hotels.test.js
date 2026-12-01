/**
 * 住宿建议补问测试
 *
 * 背景：模型偶尔会漏掉 hotels 这个顶层字段，提示词里写「必须全部出现」也未能消除。
 * 提示词是软的，得靠代码兜一层：缺了单独补问一次。
 * 这个测试验证补问真的能补出来，不是写了就算。
 *
 * 跑法：node test/hotels.test.js
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

// ---------- wx.request 桩 ----------
global.wx = {
  request(opt) {
    let chunkCb = null;
    let aborted = false;
    const task = {
      onChunkReceived(cb) {
        chunkCb = cb;
      },
      abort() {
        aborted = true;
        if (task._req) task._req.destroy();
      }
    };

    const u = new URL(opt.url);
    const body = opt.data && opt.method === 'POST' ? JSON.stringify(opt.data) : null;
    const headers = Object.assign({}, opt.header);
    if (body) headers['content-length'] = Buffer.byteLength(body);

    let reqPath = u.pathname + u.search;
    if (!body && opt.data) {
      const qs = Object.keys(opt.data)
        .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(opt.data[k]))
        .join('&');
      if (qs) reqPath += (reqPath.indexOf('?') >= 0 ? '&' : '?') + qs;
    }

    const req = https.request(
      { hostname: u.hostname, path: reqPath, method: opt.method || 'GET', headers },
      (res) => {
        const chunks = [];
        res.on('data', (buf) => {
          chunks.push(buf);
          if (chunkCb && opt.enableChunked) {
            chunkCb({ data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) });
          }
        });
        res.on('end', () => {
          if (aborted) return;
          const text = Buffer.concat(chunks).toString('utf8');
          let data = text;
          try {
            data = JSON.parse(text);
          } catch (e) {}
          opt.success && opt.success({ statusCode: res.statusCode, data });
        });
      }
    );

    task._req = req;
    req.setTimeout(opt.timeout || 180000, () => req.destroy(new Error('timeout')));
    req.on('error', (err) => {
      if (aborted) return;
      opt.fail && opt.fail({ errMsg: 'request:fail ' + err.message });
    });
    if (body) req.write(body);
    req.end();
    return task;
  }
};

const llm = require('../utils/llm');
const prompt = require('../utils/prompt');

let pass = 0;
let fail = 0;
function check(name, ok, extra) {
  if (ok) {
    pass++;
    console.log('  PASS  ' + name + (extra ? '  (' + extra + ')' : ''));
  } else {
    fail++;
    console.log('  FAIL  ' + name + (extra ? '  ' + extra : ''));
  }
}

const REQ = {
  dest: '成都',
  days: 2,
  people: 2,
  transport: '公共交通',
  startDate: '2026-11-08',
  extra: '不吃辣'
};

// 模拟模型漏掉 hotels 时的输出
const PLAN_NO_HOTELS = {
  summary: '成都两日，人文与市井兼顾',
  budget_estimate: '人均约 1800',
  start_point: '成都东站',
  end_point: '成都东站',
  days: [
    {
      day: 1,
      theme: '老城文化',
      spots: [
        { time: '10:30', name: '文殊院' },
        { time: '13:30', name: '成都博物馆' },
        { time: '16:30', name: '人民公园' },
        { time: '18:00', name: '宽窄巷子' }
      ]
    },
    {
      day: 2,
      theme: '三国与诗歌',
      spots: [
        { time: '09:00', name: '武侯祠' },
        { time: '11:00', name: '锦里古街' },
        { time: '14:00', name: '杜甫草堂' },
        { time: '16:30', name: '青羊宫' }
      ]
    }
  ]
};

function streamOnce(messages) {
  return new Promise((resolve, reject) => {
    let done = false;
    llm.streamChat({
      messages,
      onDelta: () => {},
      onDone: (text) => {
        if (done) return;
        done = true;
        resolve(text);
      },
      onError: (e) => {
        if (done) return;
        done = true;
        reject(e);
      },
      onAbort: () => {}
    });
  });
}

(async () => {
  console.log('=== 1. 补问提示词构造 ===');
  const p = prompt.buildHotelsPrompt(PLAN_NO_HOTELS, REQ);
  check('含目的地', p.includes('成都'));
  check('含第1天动线', p.includes('第1天：文殊院、成都博物馆'));
  check('含第2天动线', p.includes('第2天：武侯祠、锦里古街'));
  check('含人数', p.includes('2 人'));
  check('含补充说明', p.includes('不吃辣'));
  check('指定 JSON 结构', p.includes('"hotels"'));
  console.log('  提示词 ' + p.length + ' 字');

  console.log('\n=== 2. 真实调用补问 ===');
  const t0 = Date.now();
  let text;
  try {
    text = await streamOnce([
      { role: 'system', content: '你是旅行规划师，只输出 JSON，不要输出任何其他文字。' },
      { role: 'user', content: p }
    ]);
  } catch (e) {
    check('补问请求成功', false, e.message || String(e));
    console.log('\n' + fail + ' 项失败 ✘');
    process.exit(1);
  }
  const cost = ((Date.now() - t0) / 1000).toFixed(1);
  check('补问请求成功', !!text, cost + ' 秒');

  const obj = llm.extractJson(text);
  check('能解析为 JSON', !!obj, obj ? Object.keys(obj).join(',') : '解析失败');

  const hotels = (obj && obj.hotels) || [];
  check('hotels 非空', hotels.length > 0, hotels.length + ' 条');

  if (hotels.length) {
    const h = hotels[0];
    check('有 area', typeof h.area === 'string' && h.area.length > 0, h.area);
    check('有 reason', typeof h.reason === 'string' && h.reason.length > 0);
    check('有 price', typeof h.price === 'string' && h.price.length > 0, h.price);
    console.log('  住宿区域：' + hotels.map((x) => x.area).join(' / '));
  }

  // 补回来的数据要能直接塞进原计划，走一遍渲染转换
  PLAN_NO_HOTELS.hotels = hotels;
  const planUtil = require('../utils/plan');
  const out = planUtil.normalize(PLAN_NO_HOTELS, REQ);
  check('渲染层拿到住宿', out.hotels.length > 0, out.hotels.length + ' 条');
  check('不再标记缺失', out.hotelsMissing === false);
  check('关键词按目的地拼装', out.hotels[0].keyword.indexOf('成都') === 0, out.hotels[0].keyword);

  fs.writeFileSync(
    path.join(__dirname, 'fixtures/last_hotels_probe.json'),
    JSON.stringify({ prompt: p, raw: text, hotels }, null, 2)
  );

  console.log('\n' + (fail === 0 ? '全部通过 ✔  ' + pass + ' 项' : fail + ' 项失败 ✘  ' + pass + ' 项通过'));
  process.exit(fail === 0 ? 0 : 1);
})();
