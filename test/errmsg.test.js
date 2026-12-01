/**
 * 错误文案映射测试
 * 样本取自真机上实际出现过的 wx.request errMsg
 */
const { friendly } = require('../utils/errmsg');

let pass = 0;
let fail = 0;

function eq(name, actual, expect) {
  if (actual === expect) {
    pass += 1;
    console.log('  PASS  ' + name);
  } else {
    fail += 1;
    console.log('  FAIL  ' + name + '\n        实际: ' + actual + '\n        期望: ' + expect);
  }
}

console.log('=== 1. 域名没配白名单 ===');
eq(
  '合法域名未配置',
  friendly('request:fail url not in domain list'),
  '这个域名还没加到小程序的服务器域名白名单。开发时可在「详情 → 本地设置」勾选不校验合法域名'
);

console.log('\n=== 2. 域名解析失败（本次真实遇到过） ===');
eq(
  'ENOTFOUND',
  friendly('request:fail getaddrinfo ENOTFOUND ai-trip-planner-71847.app.workbuddy.host'),
  '连不上服务器（域名解析失败）。可能是服务端在维护，稍后再试一次'
);
eq(
  'ERR_NAME_NOT_RESOLVED',
  friendly('request:fail ERR_NAME_NOT_RESOLVED'),
  '连不上服务器（域名解析失败）。可能是服务端在维护，稍后再试一次'
);

console.log('\n=== 3. 超时与断连 ===');
eq('timeout', friendly('request:fail timeout'), '请求超时了。换个网络或稍后再试一次');
eq(
  'ECONNRESET',
  friendly('request:fail ECONNRESET'),
  '网络连接被中断了。检查一下网络，再试一次'
);

console.log('\n=== 4. 服务端返回空 ===');
eq(
  '未收到内容',
  friendly(new Error('未收到内容')),
  '服务器没有返回内容。稍后再试一次'
);

console.log('\n=== 5. 异常兜底：不把原文抛给用户 ===');
eq('null', friendly(null), '出错了，稍后再试一次');
eq('空字符串', friendly(''), '出错了，稍后再试一次');
eq(
  '未知错误',
  friendly('request:fail something-weird-happened'),
  '生成失败了，稍后再试一次'
);

console.log('\n=== 6. 产出文案里不能出现技术词 ===');
const CASES = [
  'request:fail getaddrinfo ENOTFOUND x',
  'request:fail timeout',
  'request:fail ECONNRESET',
  'request:fail url not in domain list',
  'request:fail whatever'
];
let clean = true;
CASES.forEach((c) => {
  const t = friendly(c);
  if (/request|fail|errMsg|ENOTFOUND|getaddrinfo|ECONN|undefined|NaN/i.test(t)) {
    clean = false;
    console.log('  泄漏技术词: ' + t);
  }
});
eq('六种错误都不含技术词', clean ? '干净' : '有泄漏', '干净');

console.log('\n' + (fail === 0 ? '全部通过 ✔  ' + pass + ' 项' : fail + ' 项失败 ✘  ' + pass + ' 项通过'));
process.exit(fail === 0 ? 0 : 1);
