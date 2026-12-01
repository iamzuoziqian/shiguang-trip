/**
 * 营业时间解析测试
 * 样本全部来自高德真实返回（2026-10 实测成都 6 个 POI）
 *
 * 跑法：node test/hours.test.js
 */

const hours = require('../utils/hours');

let pass = 0;
let fail = 0;

function eq(name, actual, expected) {
  if (actual === expected) {
    pass++;
    console.log('  PASS  ' + name + '  → ' + actual);
  } else {
    fail++;
    console.log('  FAIL  ' + name + '  → 得到 ' + actual + '，应为 ' + expected);
  }
}

function statusOf(text, ctx) {
  return hours.decide(hours.parseHours(text), ctx).status;
}

// ctx(月, 日, 周几, 时刻)  周几：0=周日
function ctx(month, day, weekday, hhmm) {
  const parts = String(hhmm).split(':').map(Number);
  return { month, day, weekday, minutes: parts[0] * 60 + parts[1] };
}

console.log('=== 1. 最简单格式：周一至周日 09:00-21:30（龙抄手）===');
const S1 = '周一至周日 09:00-21:30';
eq('周三 10:00', statusOf(S1, ctx(7, 22, 3, '10:00')), 'open');
eq('周三 09:00 边界', statusOf(S1, ctx(7, 22, 3, '09:00')), 'open');
eq('周三 08:59 未开门', statusOf(S1, ctx(7, 22, 3, '08:59')), 'not-yet');
eq('周三 21:29 临界', statusOf(S1, ctx(7, 22, 3, '21:29')), 'open');
eq('周三 21:30 已闭馆', statusOf(S1, ctx(7, 22, 3, '21:30')), 'closed-time');

console.log('\n=== 2. 带说明后缀 + 24 小时（人民公园）===');
const S2 = '周一至周日 00:00-24:00；具体营业状态以当天开放情况为准';
eq('任意时刻', statusOf(S2, ctx(7, 22, 3, '03:00')), 'open');

console.log('\n=== 3. 24 小时但有周几限制（宽窄巷子）===');
const S3 = '周一，周三至周日 00:00-24:00';
eq('周三 全天', statusOf(S3, ctx(7, 22, 3, '14:00')), 'open');
eq('周日 全天', statusOf(S3, ctx(7, 26, 0, '23:00')), 'open');
eq('周二 不在列表', statusOf(S3, ctx(7, 21, 2, '14:00')), 'closed-day');

console.log('\n=== 4. 季节区间 + 跨年（熊猫基地）===');
const S4 = '03-16至10-31 周一至周日 07:30-17:00；11-01至03-15 周一至周日 08:00-16:30';
eq('7月 10:00', statusOf(S4, ctx(7, 20, 1, '10:00')), 'open');
eq('7月 07:00 未开门', statusOf(S4, ctx(7, 20, 1, '07:00')), 'not-yet');
eq('12月 10:00（跨年区间）', statusOf(S4, ctx(12, 20, 0, '10:00')), 'open');
eq('12月 16:45 冬季已闭馆', statusOf(S4, ctx(12, 20, 0, '16:45')), 'closed-time');
eq('2月 15:00（跨年区间）', statusOf(S4, ctx(2, 10, 2, '15:00')), 'open');

console.log('\n=== 5. 多段日期 + 周一闭馆（四川博物院）===');
const S5 =
  '05/18 09:00–17:00开放 最晚进入16:00；01/01-05/17 周二–周日 09:00–17:00开放 最晚进入16:00；' +
  '05/19-10/04 周二–周日 09:00–17:00开放 最晚进入16:00；10/06-12/31 周二–周日 09:00–17:00开放 最晚进入16:00；' +
  '01/01-05/17 周一 全天不开放；05/19-10/04 周一 全天不开放；10/06-12/31 周一 全天不开放；' +
  '每周一闭馆(国家法定节假日除外）';
eq('6月1日 周二 10:00', statusOf(S5, ctx(6, 1, 2, '10:00')), 'open');
eq('6月1日 周一 10:00', statusOf(S5, ctx(6, 1, 1, '10:00')), 'closed-day');
eq('6月1日 周二 16:50 已停止入场', statusOf(S5, ctx(6, 1, 2, '16:50')), 'closed-time');
eq('6月1日 周二 17:10 已闭馆', statusOf(S5, ctx(6, 1, 2, '17:10')), 'closed-time');
eq('6月1日 周二 15:59 还能进', statusOf(S5, ctx(6, 1, 2, '15:59')), 'open');
eq('6月1日 周二 16:00 停止入场', statusOf(S5, ctx(6, 1, 2, '16:00')), 'closed-time');

// 措辞检查：闭馆前但已停止入场，必须说清是「停止入场」而不是「已闭馆」
const stopped = hours.decide(hours.parseHours(S5), ctx(6, 1, 2, '16:30'));
eq('停止入场措辞', stopped.label.indexOf('停止入场') >= 0 ? 'ok' : stopped.label, 'ok');
eq('6月1日 周二 08:50 未开门', statusOf(S5, ctx(6, 1, 2, '08:50')), 'not-yet');

console.log('\n=== 6. 最复杂：日期段 × 星期列举（成都博物馆）===');
const S6 =
  '07/04-08/31 周二–周四, 周日 09:00–18:30开放 最晚进入18:00；' +
  '07/04-08/31 周五–周六 09:00–20:30开放 最晚进入20:00；' +
  '07/04-08/31 周一 全天不开放；' +
  '09/01-12/31 周二–周四, 周日 09:00–17:00开放 最晚进入16:30；' +
  '09/01-12/31 周五–周六 09:00–20:30开放 最晚进入20:00；' +
  '09/01-12/31 周一 全天不开放';
eq('8月1日 周六 10:00（暑期周六到20:30）', statusOf(S6, ctx(8, 1, 6, '10:00')), 'open');
eq('8月1日 周六 19:00 仍开放', statusOf(S6, ctx(8, 1, 6, '19:00')), 'open');
eq('8月3日 周一 闭馆', statusOf(S6, ctx(8, 3, 1, '10:00')), 'closed-day');
eq('9月1日 周二 10:00（平季17:00闭）', statusOf(S6, ctx(9, 1, 2, '10:00')), 'open');
eq('9月1日 周二 18:00（平季已闭馆）', statusOf(S6, ctx(9, 1, 2, '18:00')), 'closed-time');

console.log('\n=== 7. 无信息 / 无法解析 → 必须 unknown，不许猜 ===');
eq('空文本', statusOf('', ctx(7, 22, 3, '10:00')), 'unknown');
eq('null', statusOf(null, ctx(7, 22, 3, '10:00')), 'unknown');
eq('随便一句话', statusOf('详情请咨询景区', ctx(7, 22, 3, '10:00')), 'unknown');

console.log('\n=== 8. 不给时刻，只问开放区间 ===');
eq('只问区间', statusOf(S1, { month: 7, day: 22, weekday: 3 }), 'open-hours-only');

console.log('\n=== 9. 摘要文本 ===');
eq('简短字段直接用', hours.summarize({ open_time: '09:00-21:30' }), '09:00-21:30');
const sum2 = hours.summarize({ open_time: '', opentime2: S4 });
eq('多段排班压缩', sum2.indexOf('有季节') >= 0 ? 'compressed' : sum2, 'compressed');
eq('空输入', hours.summarize(null), '');

console.log('\n=== 10. 星期解析 ===');
eq('周二–周四, 周日', JSON.stringify(hours.parseWeekdays('周二–周四, 周日')), JSON.stringify([2, 3, 4, 0]));
eq('周一，周三至周日', JSON.stringify(hours.parseWeekdays('周一，周三至周日')), JSON.stringify([1, 3, 4, 5, 6, 0]));
eq('周一至周日', JSON.stringify(hours.parseWeekdays('周一至周日')), JSON.stringify([1, 2, 3, 4, 5, 6, 0]));

console.log('\n' + (fail === 0 ? '全部通过 ✔  ' + pass + ' 项' : fail + ' 项失败 ✘  ' + pass + ' 项通过'));
process.exit(fail === 0 ? 0 : 1);
