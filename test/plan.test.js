/**
 * 渲染层数据转换测试
 *
 * 重点验证：AI 把景点排在闭馆日 / 闭馆后时，页面能不能准确标出来。
 * 标错方向很要命——把开着说成闭馆用户会白改行程，把闭馆说成开着用户会白跑一趟。
 *
 * 跑法：node test/plan.test.js
 */

const plan = require('../utils/plan');

let pass = 0;
let fail = 0;

function eq(name, actual, expected) {
  if (actual === expected) {
    pass++;
    console.log('  PASS  ' + name + '  → ' + actual);
  } else {
    fail++;
    console.log('  FAIL  ' + name + '  → 得到 ' + JSON.stringify(actual) + '，应为 ' + JSON.stringify(expected));
  }
}

// 成都博物馆的真实排班（周一闭馆、暑期和平季学生时间不同）
const BOWUGUAN =
  '07/04-08/31 周二–周四, 周日 09:00–18:30开放 最晚进入18:00；' +
  '07/04-08/31 周五–周六 09:00–20:30开放 最晚进入20:00；' +
  '07/04-08/31 周一 全天不开放；' +
  '09/01-12/31 周二–周四, 周日 09:00–17:00开放 最晚进入16:30；' +
  '09/01-12/31 周五–周六 09:00–20:30开放 最晚进入20:00；' +
  '09/01-12/31 周一 全天不开放';

const CHAOSHOU = '周一至周日 09:00-21:30';
const CAOTANG = '周一至周日 08:30-19:00';

// 2026-11-08 是周日，所以第 2 天 = 11-09 周一
const REQ = { dest: '成都', startDate: '2026-11-08' };

function biz(full) {
  return { opentime2: full, open_time: '' };
}

function makePlan(spots) {
  return {
    summary: '测试行程',
    budget_estimate: '人均约 2000',
    start_point: '成都东站',
    end_point: '成都东站',
    days: [{ day: 2, theme: '博物馆日', spots: spots }],
    hotels: [{ area: '春熙路/太古里', reason: '地铁方便', price: '约300元/晚', tip: '选高层' }]
  };
}

console.log('=== 1. 周一排博物馆 → 必须标出闭馆 ===');
{
  const data = makePlan([
    { time: '10:00', name: '成都博物馆', _located: true, _biz: biz(BOWUGUAN) },
    { time: '12:00', name: '某酒店', _isHotel: true, _located: false, _biz: null }
  ]);
  const out = plan.normalize(data, REQ);
  const sp0 = out.days[0].spots[0];

  eq('日期显示', out.days[0].dateText + ' ' + out.days[0].weekdayName, '11月9日 周一');
  eq('博物馆状态', sp0.hoursStatus, 'closed-day');
  eq('博物馆等级', sp0.hoursLevel, 'bad');
  eq('提示文案含闭馆', sp0.hoursLabel.indexOf('闭馆') >= 0 || sp0.hoursLabel.indexOf('不开放') >= 0 ? 'yes' : sp0.hoursLabel, 'yes');
  eq('酒店不参与判定', out.days[0].spots[1].hoursStatus, 'unknown');
  eq('冲突计数', out.conflictTotal, 1);
}

console.log('\n=== 2. 停止入场之后到达 → 必须标出 ===');
{
  // 成都博物馆平季：09:00-17:00 开放，但 16:30 就停止入场
  const at1645 = plan.normalize(
    makePlan([{ time: '16:45', name: '成都博物馆', _located: true, _biz: biz(BOWUGUAN) }]),
    { dest: '成都', startDate: '2026-11-09' } // 第2天 = 11-10 周二
  ).days[0].spots[0];

  eq('周二 16:45 到达（馆还开着但已停止入场）', at1645.hoursStatus, 'closed-time');
  eq('等级', at1645.hoursLevel, 'bad');
  eq('措辞指向停止入场', at1645.hoursLabel.indexOf('停止入场') >= 0 ? 'yes' : at1645.hoursLabel, 'yes');

  const at1630 = plan.normalize(
    makePlan([{ time: '16:30', name: '成都博物馆', _located: true, _biz: biz(BOWUGUAN) }]),
    { dest: '成都', startDate: '2026-11-09' }
  ).days[0].spots[0];
  eq('周二 16:30 正好卡点也进不去', at1630.hoursStatus, 'closed-time');

  const at1700 = plan.normalize(
    makePlan([{ time: '17:00', name: '成都博物馆', _located: true, _biz: biz(BOWUGUAN) }]),
    { dest: '成都', startDate: '2026-11-09' }
  ).days[0].spots[0];
  eq('周二 17:00 已闭馆（措辞应为闭馆而非停止入场）', at1700.hoursLabel.indexOf('已闭馆') >= 0 ? 'yes' : at1700.hoursLabel, 'yes');

  const at1629 = plan.normalize(
    makePlan([{ time: '16:29', name: '成都博物馆', _located: true, _biz: biz(BOWUGUAN) }]),
    { dest: '成都', startDate: '2026-11-09' }
  ).days[0].spots[0];
  eq('周二 16:29 还能进', at1629.hoursStatus, 'open');
}

console.log('\n=== 3. 正常时段 → 不应该报冲突 ===');
{
  const data = makePlan([
    { time: '10:00', name: '成都博物馆', _located: true, _biz: biz(BOWUGUAN) },
    { time: '18:30', name: '龙抄手总店', _located: true, _biz: biz(CHAOSHOU) },
    { time: '15:00', name: '杜甫草堂', _located: true, _biz: biz(CAOTANG) }
  ]);
  const out = plan.normalize(data, { dest: '成都', startDate: '2026-11-09' });
  eq('博物馆 10:00', out.days[0].spots[0].hoursStatus, 'open');
  eq('餐厅 18:30', out.days[0].spots[1].hoursStatus, 'open');
  eq('草堂 15:00', out.days[0].spots[2].hoursStatus, 'open');
  eq('冲突计数为 0', out.conflictTotal, 0);
}

console.log('\n=== 4. 没填出行日期 → 只能判断时间，不能判断星期 ===');
{
  const data = makePlan([
    { time: '10:00', name: '龙抄手总店', _located: true, _biz: biz(CHAOSHOU) },
    { time: '10:00', name: '成都博物馆', _located: true, _biz: biz(BOWUGUAN) }
  ]);
  const out = plan.normalize(data, { dest: '成都', startDate: '' });
  eq('全周相同时段仍可判断', out.days[0].spots[0].hoursStatus, 'open');
  // 成都博物馆排班随季节变化，没日期无法确定用哪段 → 只报区间，不下结论
  eq('季节排班不硬判', out.days[0].spots[1].hoursStatus, 'unknown');
  eq('hasDate 标记', out.hasDate, false);
  eq('无日期不误报冲突', out.conflictTotal, 0);
}

console.log('\n=== 5. 拿不到营业时间 → unknown，不许编 ===');
{
  const data = makePlan([
    { time: '10:00', name: '某不知名小馆', _located: true, _biz: null },
    { time: '11:00', name: '另一个地方', _located: false }
  ]);
  const out = plan.normalize(data, REQ);
  eq('无 biz → unknown', out.days[0].spots[0].hoursStatus, 'unknown');
  eq('未定位 → unknown', out.days[0].spots[1].hoursStatus, 'unknown');
  eq('不误报冲突', out.conflictTotal, 0);
}

console.log('\n=== 6. 空数据不崩 ===');
{
  const out = plan.normalize({}, {});
  eq('days 为空数组', Array.isArray(out.days) && out.days.length, 0);
  eq('hotels 为空数组', Array.isArray(out.hotels) && out.hotels.length, 0);
  const out2 = plan.normalize(null, null);
  eq('全 null 也不崩', out2.conflictTotal, 0);
}

console.log('\n=== 7. 酒店关键词仍按目的地拼装 ===');
{
  const data = makePlan([]);
  const out = plan.normalize(data, REQ);
  eq('酒店复制关键词', out.hotels[0].keyword, '成都 春熙路/太古里');
}

console.log('\n=== 8. 预约标记：该标的标，不该标的闭嘴 ===');
{
  const data = makePlan([
    {
      time: '09:30', name: '成都博物馆', _located: true, _biz: biz(BOWUGUAN),
      _poi: { tel: '028-68277011', website: '', type: '科教文化服务;博物馆;博物馆', keytag: '博物馆' }
    },
    {
      time: '14:00', name: '宽窄巷子', _located: true, _biz: biz(CHAOSHOU),
      _poi: { tel: '', website: '', type: '风景名胜;风景名胜;特色街区', keytag: '' }
    },
    {
      time: '18:00', name: '龙抄手春熙路店', _located: true, _biz: biz(CHAOSHOU),
      _poi: { tel: '028-88888888', website: '', type: '餐饮服务;中餐厅;中餐厅', keytag: '' }
    },
    {
      time: '20:00', name: '某酒店', _isHotel: true, _located: false, _biz: null, _poi: null
    }
  ]);
  const out = plan.normalize(data, REQ);
  const s = out.days[0].spots;

  eq('博物馆 → must', s[0].reserveLevel, 'must');
  eq('博物馆标签', s[0].reserveLabel, '需提前预约');
  eq('博物馆拨号', s[0].telDial, '028-68277011');
  eq('街区 → free', s[1].reserveLevel, 'free');
  eq('街区无标签', s[1].reserveLabel, '');
  eq('餐厅 → none', s[2].reserveLevel, 'none');
  eq('酒店 → none', s[3].reserveLevel, 'none');
  eq('顶部只统计 must', out.reserveTotal, 1);
}

console.log('\n=== 9. 没有 POI 数据时预约字段不能报错 ===');
{
  const data = makePlan([
    { time: '10:00', name: '成都博物馆', _located: false, _biz: null }
  ]);
  const out = plan.normalize(data, REQ);
  const sp = out.days[0].spots[0];
  eq('未定位也按名字判断', sp.reserveLevel, 'must');
  eq('无电话为空串', sp.telDial, '');
  eq('无官网为空串', sp.website, '');
}

console.log('\n' + (fail === 0 ? '全部通过 ✔  ' + pass + ' 项' : fail + ' 项失败 ✘  ' + pass + ' 项通过'));
process.exit(fail === 0 ? 0 : 1);
