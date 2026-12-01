/**
 * 日期工具
 *
 * 为什么要自己解析：iOS 上 new Date('2026-11-05') 会失败（不认横杠格式），
 * 必须手动拆年月日再 new Date(y, m-1, d)。
 */

var WEEK_NAME = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function pad2(n) {
  n = String(n);
  return n.length < 2 ? '0' + n : n;
}

/** '2026-11-05' → Date，失败返回 null */
function parseYmd(s) {
  var p = String(s || '').split('-');
  if (p.length !== 3) return null;
  var y = parseInt(p[0], 10);
  var m = parseInt(p[1], 10);
  var d = parseInt(p[2], 10);
  if (!y || !m || !d) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return new Date(y, m - 1, d);
}

function formatYmd(date) {
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
}

/** '2026-11-05' → '11月5日' */
function shortText(date) {
  return date.getMonth() + 1 + '月' + date.getDate() + '日';
}

/**
 * 算出第 n 天的日期信息
 * @param {String} startDate 'YYYY-MM-DD'
 * @param {Number} dayNo 第几天，从 1 开始
 * @return {Object|null} { month, day, weekday, weekdayName, text, ymd }
 */
function dayInfo(startDate, dayNo) {
  var start = parseYmd(startDate);
  if (!start) return null;

  var d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + (dayNo - 1));
  return {
    month: d.getMonth() + 1,
    day: d.getDate(),
    weekday: d.getDay(),
    weekdayName: WEEK_NAME[d.getDay()],
    text: shortText(d),
    ymd: formatYmd(d)
  };
}

/** 生成给 AI 看的日期清单，如「第1天 11月5日 周四」 */
function buildDateLines(startDate, days) {
  if (!parseYmd(startDate)) return '';
  var lines = [];
  for (var i = 1; i <= days; i++) {
    var info = dayInfo(startDate, i);
    if (info) lines.push('第' + i + '天 ' + info.text + ' ' + info.weekdayName);
  }
  return lines.join('；');
}

/** '09:30' → 570（分钟），取不到返回 null */
function toMinutes(t) {
  var m = String(t || '').match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  var h = parseInt(m[1], 10);
  var mi = parseInt(m[2], 10);
  if (h > 24 || mi > 59) return null;
  return h * 60 + mi;
}

module.exports = {
  parseYmd: parseYmd,
  formatYmd: formatYmd,
  dayInfo: dayInfo,
  buildDateLines: buildDateLines,
  toMinutes: toMinutes,
  WEEK_NAME: WEEK_NAME
};
