/**
 * 预约判断测试
 *
 * 立场：说错方向的代价不对称。
 *   多提醒一次 → 用户多查一分钟；
 *   少提醒一次 → 用户到门口进不去，半天白费。
 * 所以「拿不准就说建议确认」，绝不说「不用预约」。
 */

const reserve = require('../utils/reserve');

let pass = 0;
let fail = 0;

function eq(label, got, want) {
  if (got === want) {
    pass += 1;
  } else {
    fail += 1;
    console.log('  FAIL ' + label + '  期望 ' + want + ' 实际 ' + got);
  }
}

function level(name, poi, opts) {
  return reserve.decide(name, poi, opts).level;
}

console.log('=== 1. 白名单场馆必须是 must ===');
eq('故宫博物院', level('故宫博物院'), 'must');
eq('三星堆博物馆', level('三星堆博物馆'), 'must');
eq('陕西历史博物馆', level('陕西历史博物馆'), 'must');
eq('成都博物馆', level('成都博物馆'), 'must');
eq('南京博物院', level('南京博物院'), 'must');
eq('成都大熊猫繁育研究基地', level('成都大熊猫繁育研究基地'), 'must');
eq('秦始皇帝陵博物院', level('秦始皇帝陵博物院'), 'must');
eq('敦煌莫高窟', level('莫高窟'), 'must');

console.log('\n=== 2. 配套设施不能误报 ===');
// 故宫角楼咖啡在故宫里，但它不需要预约。误报会让所有提示失去可信度
eq('故宫角楼咖啡', level('故宫角楼咖啡'), 'none');
eq('三星堆文创商店', level('三星堆文创商店'), 'none');
eq('成都博物馆停车场', level('成都博物馆停车场'), 'none');
eq('陕历博游客服务中心', level('陕历博游客服务中心'), 'none');

console.log('\n=== 3. 不住宿、不判断 ===');
eq('酒店不判断', level('锦江之星春熙路店', null, { isHotel: true }), 'none');
eq('民宿不判断', level('宽窄巷子民宿', null, { isHotel: true }), 'none');

console.log('\n=== 4. 场馆类（未进白名单）→ likely ===');
eq('小众美术馆', level('蓝顶美术馆'), 'likely');
eq('地方博物馆', level('建川博物馆聚落'), 'likely');
eq('科技馆', level('四川科技馆'), 'likely');
eq('用 type 识别', level('某某展馆', { type: '科教文化服务;博物馆;博物馆' }), 'likely');

console.log('\n=== 5. 开放式街区/公园 → free ===');
eq('宽窄巷子', level('宽窄巷子'), 'free');
eq('春熙路步行街', level('春熙路步行街'), 'free');
eq('人民公园', level('人民公园'), 'free');
eq('锦里古街', level('锦里古街'), 'free');
eq('太古里', level('成都远洋太古里'), 'none'); // 商业综合体，不属任何一类，不判断

console.log('\n=== 6. 高等级景区 → likely ===');
eq('5A 景区', level('某某景区', { keytag: '5A景区' }), 'likely');
eq('4A 景区', level('某某古镇景区', { keytag: '4A景区' }), 'likely');

console.log('\n=== 7. 普通餐厅不判断 ===');
eq('龙抄手', level('龙抄手春熙路店'), 'none');
eq('火锅店', level('小龙坎火锅'), 'none');

console.log('\n=== 8. 电话与官网透传 ===');
{
  const d = reserve.decide('陕西历史博物馆', {
    tel: '4000293806;029-85253806',
    website: 'www.sxhm.com',
    type: '科教文化服务;博物馆;博物馆'
  });
  eq('保留原始电话', d.tel, '4000293806;029-85253806');
  eq('拨号取第一个', reserve.firstTel(d.tel), '4000293806');
  eq('官网透传', d.website, 'www.sxhm.com');
  eq('白名单说明非空', d.note.length > 0, true);
}

console.log('\n=== 9. 无数据时不崩、不乱判 ===');
{
  eq('空名字', level(''), 'none');
  eq('空 poi', level('某某地方', null), 'none');
  eq('poi 为空对象', level('某某地方', {}), 'none');
  const withNull = reserve.decide('成都博物馆', null);
  eq('电话为空串', withNull.tel, '');
  eq('官网为空串', withNull.website, '');
}

console.log('\n=== 10. 一个真实行程的口径 ===');
{
  // 成都 2 天行程，按实际场景核对：该提醒的提醒，不该提醒的闭嘴
  const trip = [
    ['成都博物馆', 'must'],
    ['成都大熊猫繁育研究基地', 'must'],
    ['宽窄巷子', 'free'],
    ['人民公园', 'free'],
    ['锦里古街', 'free'],
    ['龙抄手春熙路店', 'none'],
    ['东郊记忆', 'none'],
    ['九眼桥', 'none']
  ];
  const mustList = [];
  trip.forEach(function (t) {
    const lv = level(t[0]);
    eq(t[0], lv, t[1]);
    if (lv === 'must') mustList.push(t[0]);
  });
  eq('需预约数量', mustList.length, 2);
}

console.log('\n' + (fail === 0 ? '全部通过 ✔' : fail + ' 项失败 ✘') + '  ' + pass + ' 项');
process.exit(fail === 0 ? 0 : 1);
