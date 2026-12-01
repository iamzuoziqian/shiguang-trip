/**
 * 把 wx.request 的原始错误翻成人话
 *
 * 用户在小程序里看到的必须是「我能做什么」，而不是 errMsg 原文。
 * 原始串长这样：request:fail getaddrinfo ENOTFOUND xxx.app.workbuddy.host
 */

var RULES = [
  {
    test: /url not in domain list|不在以下 request 合法域名/,
    text: '这个域名还没加到小程序的服务器域名白名单。开发时可在「详情 → 本地设置」勾选不校验合法域名'
  },
  {
    test: /getaddrinfo|ENOTFOUND|ERR_NAME_NOT_RESOLVED|ERR_NAME/,
    text: '连不上服务器（域名解析失败）。可能是服务端在维护，稍后再试一次'
  },
  {
    test: /timeout|ERR_CONNECTION_TIMED_OUT/i,
    text: '请求超时了。换个网络或稍后再试一次'
  },
  {
    test: /ERR_CONNECTION|ECONNREFUSED|ECONNRESET|net::/,
    text: '网络连接被中断了。检查一下网络，再试一次'
  },
  {
    test: /未收到内容/,
    text: '服务器没有返回内容。稍后再试一次'
  }
];

/**
 * @param {string|Error} err 原始错误
 * @return {string} 可以直接展示给用户的文案
 */
function friendly(err) {
  var raw = '';
  if (!err) return '出错了，稍后再试一次';
  if (typeof err === 'string') raw = err;
  else raw = err.errMsg || err.message || '';

  if (!raw) return '出错了，稍后再试一次';

  for (var i = 0; i < RULES.length; i++) {
    if (RULES[i].test.test(raw)) return RULES[i].text;
  }

  // 兜底：原文不直接抛给用户，避免出现 getaddrinfo 这类词
  return '生成失败了，稍后再试一次';
}

module.exports = {
  friendly: friendly
};
