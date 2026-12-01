/**
 * 端到端连通性测试（真实调用云服务 + 真实解析）
 *
 * 验证四件事：
 * 1. prompt.js 拼出的提示词能被模型正确理解
 * 2. llm.js 的 SSE 客户端在真实网络分块下能跑通
 * 3. 返回的 JSON 结构覆盖 result 页渲染需要的一切字段
 * 4. 高德地名检索能定位到真实坐标
 *
 * 跑法：node test/e2e.test.js
 * 注意：会消耗少量模型额度，不是每次提交都必要跑。
 */

const https = require('https');
const { URL } = require('url');
const fs = require('fs');
const path = require('path');

// ---------- 用 Node https 实现 wx.request 的桩 ----------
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
    const body = opt.data && (opt.method === 'POST') ? JSON.stringify(opt.data) : null;
    const headers = Object.assign({}, opt.header);
    if (body) headers['content-length'] = Buffer.byteLength(body);

    // 模拟 wx.request：GET 时把 data 拼到 query string
    let reqPath = u.pathname + u.search;
    if (!body && opt.data) {
      const qs = Object.keys(opt.data)
        .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(opt.data[k]))
        .join('&');
      if (qs) reqPath += (reqPath.indexOf('?') >= 0 ? '&' : '?') + qs;
    }

    const req = https.request(
      {
        hostname: u.hostname,
        path: reqPath,
        method: opt.method || 'GET',
        headers: headers
      },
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
          // 高德返回 status=0 时 amap.js 会静默成「未找到」，看起来像产品缺陷，这里显形
          if (data && data.status === '0') {
            console.log('  [高德] status=0 info=' + data.info + ' code=' + data.infocode);
          }
          opt.success && opt.success({ statusCode: res.statusCode, data: data });
        });
      }
    );

    task._req = req;
    req.setTimeout(opt.timeout || 180000, () => req.destroy(new Error('timeout')));
    req.on('error', (err) => {
      if (aborted) return;
      // 桩自己的失败要显形，否则会被 amap 静默成「未找到」，看起来像产品缺陷
      console.log('  [桩] 请求失败 ' + err.message + '  ' + opt.url.slice(0, 80));
      opt.fail && opt.fail({ errMsg: 'request:fail ' + err.message });
    });
    if (body) req.write(body);
    req.end();
    return task;
  }
};

const llm = require('../utils/llm');
const prompt = require('../utils/prompt');
const amap = require('../utils/amap');
const config = require('../utils/config');
const hoursMod = require('../utils/hours');
const dateUtil = require('../utils/date');
const reserveMod = require('../utils/reserve');
const fallbackMod = require('../utils/fallback');

let failed = 0;

function check(name, cond, detail) {
  if (cond) {
    console.log('  PASS  ' + name + (detail ? '  (' + detail + ')' : ''));
  } else {
    failed++;
    console.log('  FAIL  ' + name + (detail ? '  ' + detail : ''));
  }
}

const FORM = {
  dest: '成都',
  days: 2,
  people: 2,
  startDate: '2026-11-08',
  budgetLow: '2000',
  budgetHigh: '4000',
  flightCost: '1200',
  hotelCost: '',
  transport: '地铁公交',
  arrivalOut: '高铁动车',
  arrivalBack: '飞机',
  pace: '适中',
  prefs: ['美食', '人文历史'],
  xhs: '',
  extra: '不吃辣'
};

(async () => {
  console.log('=== 1. 提示词构造 ===');
  const p = prompt.buildPlanPrompt(FORM);
  check('system 非空', !!p.system);
  check('user 含目的地', p.user.includes('目的地：成都'));
  check('user 含人数', p.user.includes('旅行人数：2 人'));
  check('user 含预算区间', p.user.includes('2000 ~ 4000'));
  check('user 含补充说明', p.user.includes('不吃辣'));
  check('user 含 JSON 结构要求', p.user.includes('"hotels"'));
  check('user 含不走回头路约束', p.user.includes('不走回头路'));
  check('user 含出行日期', p.user.includes('出行日期：第1天 11月8日 周日'), '11-08 是周日');
  check('user 点名周一那天', p.user.includes('第2天 是周一'));
  check('user 含开放时间约束', p.user.includes('周一闭馆'));
  check('user 含停止入场约束', p.user.includes('16:30 就停止入场'));
  check('user 区分往返与当地交通', p.user.includes('去程交通：高铁动车') && p.user.includes('返程交通：飞机') && p.user.includes('当地出行方式：地铁公交'));
  check('user 标出去返程不同', p.user.includes('与去程不同'));
  check('user 要求起终点对应交通方式', p.user.includes('高铁动车/普通火车写对应车站'));
  check('user 要求飞机写机场', p.user.includes('飞机写机场'));
  check('user 节奏有具体点位密度', p.user.includes('每天 3-4 个点'));
  console.log('  提示词长度：' + p.user.length + ' 字');

  const dd0 = dateUtil.dayInfo(FORM.startDate, 1);
  check('日期计算：2026-11-08 是周日', dd0.weekdayName === '周日', dd0.weekdayName);
  const dd1 = dateUtil.dayInfo(FORM.startDate, 2);
  check('日期计算：第2天 11-09 是周一', dd1.weekdayName === '周一', dd1.weekdayName);

  console.log('\n=== 2. 真实调用云服务（流式） ===');
  const t0 = Date.now();
  let deltaCount = 0;

  const fullText = await new Promise((resolve, reject) => {
    llm.streamChat({
      messages: [
        { role: 'system', content: p.system },
        { role: 'user', content: p.user }
      ],
      onDelta() {
        deltaCount++;
      },
      onDone: resolve,
      onError: reject
    });
  });

  const cost = ((Date.now() - t0) / 1000).toFixed(1);
  check('收到流式增量', deltaCount > 0, deltaCount + ' 个分片，用时 ' + cost + 's');
  check('内容非空', fullText.length > 200, fullText.length + ' 字');

  console.log('\n=== 3. JSON 结构校验 ===');
  const data = llm.extractJson(fullText);
  check('能解析为 JSON', !!data);
  if (!data) {
    console.log('\n原始返回前 500 字：\n' + fullText.slice(0, 500));
    process.exit(1);
  }

  check('有 days 数组', Array.isArray(data.days) && data.days.length > 0, data.days ? data.days.length + ' 天' : '-');
  check('有 summary', typeof data.summary === 'string' && data.summary.length > 0);
  check('有 budget_estimate', typeof data.budget_estimate === 'string' && data.budget_estimate.length > 0);
  check('有 start_point', typeof data.start_point === 'string' && data.start_point.length > 0);
  check('有 end_point', typeof data.end_point === 'string' && data.end_point.length > 0);
  // 模型漏字段是已知现象，只记录不判失败——产品靠下面的兜底保证一定有
  console.log(
    '  观察：AI 原始输出 hotels ' + (data.hotels || []).length + ' 条' +
      (data.hotels && data.hotels.length ? '' : '（漏了，走兜底）')
  );

  // 模型偶尔漏 hotels，产品在页面层会走补问兜底。这里走同一条路径，验证兜底真的生效
  if (!data.hotels || !data.hotels.length) {
    console.log('  ↓ AI 漏了 hotels，触发补问兜底');
    const tFallback = Date.now();
    await fallbackMod.fillHotels(data, FORM, (userPrompt) =>
      new Promise((res) => {
        llm.streamChat({
          messages: [
            { role: 'system', content: '你是旅行规划师，只输出 JSON，不要输出任何其他文字。' },
            { role: 'user', content: userPrompt }
          ],
          onDelta: () => {},
          onDone: res,
          onError: () => res(''),
          onAbort: () => {}
        });
      })
    );
    console.log(
      '  ↑ 补问 ' + ((Date.now() - tFallback) / 1000).toFixed(1) + ' 秒，拿到 ' +
        (data.hotels || []).length + ' 条住宿'
    );
  }
  check('兜底后 hotels 一定存在', Array.isArray(data.hotels) && data.hotels.length > 0, (data.hotels || []).length + ' 个');

  const d0 = data.days[0];
  check('day 有 day 字段', typeof d0.day === 'number');
  check('day 有 theme', typeof d0.theme === 'string');
  check('day 有 spots', Array.isArray(d0.spots) && d0.spots.length > 0, d0.spots ? d0.spots.length + ' 个点' : '-');

  const sp0 = d0.spots[0];
  check('spot 有 time', typeof sp0.time === 'string');
  check('spot 有 name', typeof sp0.name === 'string' && sp0.name.length > 0, sp0.name);
  check('spot 有 desc', typeof sp0.desc === 'string');

  const hotels = data.hotels || [];
  const h0 = hotels[0] || {};
  check('有 hotels 数组', hotels.length > 0, hotels.length + ' 个');
  check('hotel 有 area', typeof h0.area === 'string' && h0.area.length > 0, h0.area);
  check('hotel 有 reason', typeof h0.reason === 'string');

  console.log('\n=== 3.5 排程观察（看 AI 有没有按星期/开放规律排）===');
  // 博物馆类：周一闭馆是国内惯例，AI 必须自己避开，不能靠前端事后标红兜
  const CLOSED_MON = /博物馆|博物院|美术馆|纪念馆|科技馆|故居|展览馆/;
  data.days.forEach((d) => {
    const dd = dateUtil.dayInfo(FORM.startDate, d.day);
    console.log('第' + d.day + '天 ' + dd.text + ' ' + dd.weekdayName);
    d.spots.forEach((s) => console.log('   ' + s.time + '  ' + s.name));

    if (dd.weekdayName === '周一') {
      const bad = d.spots.filter((s) => CLOSED_MON.test(s.name)).map((s) => s.name);
      check('周一不排博物馆类「第' + d.day + '天」', bad.length === 0, bad.join('、') || '无');
    }
  });

  console.log('\n=== 4. 高德坐标 + 营业时间核对 ===');

  const targets = d0.spots.slice(0, 4).map((s) => s.name);
  for (const name of targets) {
    const loc = await amap.searchPoi(name, FORM.dest);
    const hasBiz = !!(loc && loc.biz && (loc.biz.opentime2 || loc.biz.open_time));
    check(
      '定位「' + name + '」',
      !!loc,
      loc ? loc.lng + ',' + loc.lat + (hasBiz ? ' 有营业时间' : ' 无营业时间') : '未找到'
    );

    if (loc && hasBiz) {
      const dayDate = dateUtil.dayInfo(FORM.startDate, d0.day);
      const parsed = hoursMod.parseHours(loc.biz.opentime2 || loc.biz.open_time);
      const decided = hoursMod.decide(parsed, {
        month: dayDate.month,
        day: dayDate.day,
        weekday: dayDate.weekday,
        minutes: dateUtil.toMinutes(
          (d0.spots.find((s) => s.name === name) || {}).time || '10:00'
        )
      });
      console.log(
        '        营业时间：' + hoursMod.summarize(loc.biz) + '  → ' + decided.status + ' ' + decided.label
      );
    }

    // 预约判断依赖 POI 的官方入口，字段没带回来功能就是空的
    if (loc) {
      const rv = reserveMod.decide(name, loc, {});
      const isVenue = /博物馆|博物院|美术馆|纪念馆|科技馆|祠|寺|宫|观/.test(name);
      check(
        '预约判断「' + name + '」',
        ['must', 'likely', 'free', 'none'].indexOf(rv.level) >= 0 && (!isVenue || rv.level !== 'none'),
        rv.level + (loc.tel ? ' 电话=' + loc.tel : ' 无电话')
      );
    }
  }

  console.log('\n=== 5. 预约判断覆盖全国重点场馆 ===');
  // 这几个是「不预约就进不去」的典型，必须判成 must
  const mustBook = ['三星堆博物馆', '故宫博物院', '陕西历史博物馆', '成都博物馆'];
  for (const name of mustBook) {
    const loc = await amap.searchPoi(name, '');
    const rv = reserveMod.decide(name, loc, {});
    check(
      '「' + name + '」判为需预约',
      rv.level === 'must',
      rv.level + (loc && loc.tel ? ' 电话=' + loc.tel : '')
    );
  }

  fs.writeFileSync(path.join(__dirname, 'fixtures/last_e2e_plan.json'), JSON.stringify(data, null, 2));

  console.log('\n' + (failed === 0 ? '全部通过 ✔  完整行程已存到 test/fixtures/last_e2e_plan.json' : failed + ' 项失败 ✘'));
  process.exit(failed === 0 ? 0 : 1);
})();
