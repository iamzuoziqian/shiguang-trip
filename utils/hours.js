/**
 * 营业时间解析与判定
 *
 * 数据来源：高德 POI 检索返回的 biz_ext.opentime2（完整排班）与 biz_ext.open_time（简短）
 * 目的：回答一个问题——「第 N 天 XX:XX 到这个地点，它开着吗？」
 *
 * 为什么不能靠 AI：模型会编营业时间。这里只信高德给的原文本。
 *
 * 高德返回的真实格式极其不统一，实测样本：
 *   周一至周日 09:00-21:30
 *   周一至周日 00:00-24:00；具体营业状态以当天开放情况为准
 *   周一，周三至周日 00:00-24:00
 *   03-16至10-31 周一至周日 07:30-17:00；11-01至03-15 周一至周日 08:00-16:30
 *   07/04-08/31 周二–周四, 周日 09:00–18:30开放 最晚进入18:00；07/04-08/31 周一 全天不开放；…
 *   每周一闭馆(国家法定节假日除外）
 *
 * 注意：破折号有全角 – 和半角 -，分隔符有 , ， 、 三种，日期范围会跨年。
 *
 * 判断原则：**解析不了就返回 unknown，绝不猜**。
 * 假阳性（说闭馆其实开着）比假阴性（说未知其实开着）危害大得多，所以拿不准一律 unknown。
 */

var WEEK = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
var WEEK_NAME = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function pad2(n) {
  n = String(n);
  return n.length < 2 ? '0' + n : n;
}

/* ---------------- 基础解析 ---------------- */

// "周二–周四, 周日" / "周一，周三至周日" / "周一至周日" → [1,2,3,4]
function parseWeekdays(s) {
  var out = [];
  var parts = String(s).split(/[,，、]/);

  for (var i = 0; i < parts.length; i++) {
    var p = parts[i].trim();
    if (!p) continue;

    // 范围：周二–周四 / 周一至周日
    var range = p.match(/周([一二三四五六日天])\s*[-–—~至]\s*周?([一二三四五六日天])/);
    if (range) {
      var a = WEEK[range[1]];
      var b = WEEK[range[2]];
      var cur = a;
      for (var k = 0; k < 7; k++) {
        out.push(cur);
        if (cur === b) break;
        cur = (cur + 1) % 7;
      }
      continue;
    }

    // 单个：周三
    var single = p.match(/周([一二三四五六日天])/);
    if (single) out.push(WEEK[single[1]]);
  }

  // 去重
  var seen = {};
  return out.filter(function (d) {
    if (seen[d]) return false;
    seen[d] = true;
    return true;
  });
}

// "09:00–18:30" / "07:30-17:00" → { openMin, closeMin }
function parseTimeRange(s) {
  var m = String(s).match(/(\d{1,2}):(\d{2})\s*[-–—~至]\s*(\d{1,2}):(\d{2})/);
  if (!m) return null;

  var oh = parseInt(m[1], 10);
  var om = parseInt(m[2], 10);
  var ch = parseInt(m[3], 10);
  var cm = parseInt(m[4], 10);

  if (oh > 24 || ch > 24 || om > 59 || cm > 59) return null;

  return {
    openMin: oh * 60 + om,
    closeMin: ch * 60 + cm,
    open: pad2(oh) + ':' + pad2(om),
    close: pad2(ch) + ':' + pad2(cm)
  };
}

// "07/04-08/31" / "03-16至10-31" → { from:{m,d}, to:{m,d} }
function parseDateRange(s) {
  var str = String(s);

  var range = str.match(/(\d{1,2})[\/-](\d{1,2})\s*[-–—至]\s*(\d{1,2})[\/-](\d{1,2})/);
  if (range) {
    var from = { m: parseInt(range[1], 10), d: parseInt(range[2], 10) };
    var to = { m: parseInt(range[3], 10), d: parseInt(range[4], 10) };
    if (validMD(from) && validMD(to)) return { from: from, to: to };
  }

  // 单日：05/18 09:00-17:00
  var single = str.match(/^(\d{1,2})[\/-](\d{1,2})(?=\s|$|开)/);
  if (single) {
    var md = { m: parseInt(single[1], 10), d: parseInt(single[2], 10) };
    if (validMD(md)) return { from: md, to: md };
  }

  return null;
}

function validMD(md) {
  return md.m >= 1 && md.m <= 12 && md.d >= 1 && md.d <= 31;
}

function mdValue(md) {
  return md.m * 100 + md.d;
}

// 日期范围是否包含该月日（支持跨年，如 11-01 至 03-15）
function inDateRange(range, month, day) {
  if (!month || !day) return false;
  var v = month * 100 + day;
  var f = mdValue(range.from);
  var t = mdValue(range.to);
  if (f <= t) return v >= f && v <= t;
  return v >= f || v <= t;
}

// "最晚进入18:00" / "最晚入馆16:30" / "停止入场17:00"
function parseLastEntry(s) {
  var m = String(s).match(/(?:最晚进入|最晚入馆|最晚入场|停止入场|停止入馆)\s*[:：]?\s*(\d{1,2}):(\d{2})/);
  if (!m) return null;
  var h = parseInt(m[1], 10);
  var mi = parseInt(m[2], 10);
  if (h > 24 || mi > 59) return null;
  return { lastEntryMin: h * 60 + mi, lastEntry: pad2(h) + ':' + pad2(mi) };
}

/* ---------------- 主解析 ---------------- */

var CLOSED_RE = /(全天不开放|全天关闭|全周不开放|暂停开放|闭馆|不对外开放)/;
var ALWAYS_RE = /(24\s*小时|00:00\s*[-–—~至]\s*24:00|全天开放)/;

/**
 * @param {String} text 高德 opentime2 或 open_time
 * @return {Object} parsed
 */
function parseHours(text) {
  var result = {
    raw: String(text || '').trim(),
    parsable: false,
    always: false,
    rules: [],
    weeklyClosed: [],
    note: ''
  };

  if (!result.raw) return result;

  if (ALWAYS_RE.test(result.raw)) {
    result.parsable = true;
    result.always = true;
  }

  // 按分号切规则段（全角；与半角;都有）
  var segs = result.raw.split(/[；;]/);

  for (var i = 0; i < segs.length; i++) {
    var seg = segs[i].trim();
    if (!seg) continue;

    var dateRange = parseDateRange(seg);
    var days = parseWeekdays(seg);
    var timeRange = parseTimeRange(seg);
    var lastEntry = parseLastEntry(seg);
    var isClosed = CLOSED_RE.test(seg);

    // "具体营业状态以当天开放情况为准" 之类的说明，不构成规则
    if (!dateRange && !days.length && !timeRange && !isClosed) continue;

    var rule = {
      from: dateRange ? dateRange.from : null,
      to: dateRange ? dateRange.to : null,
      days: days.length ? days : null,
      allDayClosed: isClosed && !timeRange,
      openMin: timeRange ? timeRange.openMin : null,
      closeMin: timeRange ? timeRange.closeMin : null,
      open: timeRange ? timeRange.open : '',
      close: timeRange ? timeRange.close : '',
      lastEntryMin: lastEntry ? lastEntry.lastEntryMin : null,
      lastEntry: lastEntry ? lastEntry.lastEntry : '',
      text: seg
    };

    // 「每周一闭馆」这类无时间的闭馆段，单独记一份周几闭馆
    if (rule.allDayClosed && days.length && !dateRange) {
      for (var k = 0; k < days.length; k++) {
        if (result.weeklyClosed.indexOf(days[k]) < 0) result.weeklyClosed.push(days[k]);
      }
    }

    result.rules.push(rule);
    result.parsable = true;
  }

  // 只有 "24小时营业" 一类短文本时，parsable 已置真
  if (result.always && !result.rules.length) {
    result.parsable = true;
  }

  return result;
}

/**
 * 判断某天某时刻是否可进入
 *
 * @param {Object} parsed parseHours 的返回值
 * @param {Object} ctx { month, day, weekday, minutes }  weekday: 0=周日
 * @return {Object} { status, label, level, detail }
 *   status: open | not-yet | closed-time | closed-day | open-hours-only | unknown
 *   level:  ok | warn | bad | mute
 */
function decide(parsed, ctx) {
  function out(status, label, level, detail) {
    return { status: status, label: label, level: level, detail: detail || '' };
  }

  if (!parsed || !parsed.raw) return out('unknown', '', 'mute', '');

  if (!parsed.parsable) {
    return out('unknown', '', 'mute', parsed.raw);
  }

  ctx = ctx || {};
  var weekday = ctx.weekday;
  var minutes = ctx.minutes;

  // 「24 小时」也要先看有没有星期限制。
  // 反例：宽窄巷子的数据是「周一，周三至周日 00:00-24:00」，周二并不在列表里，
  // 直接当成全天开放会把「周二不开放」这个信息吃掉。
  if (parsed.always) {
    var hasDayLimit = false;
    for (var a = 0; a < parsed.rules.length; a++) {
      if (parsed.rules[a].days && parsed.rules[a].days.length < 7) hasDayLimit = true;
    }
    if (!hasDayLimit) return out('open', '24 小时开放', 'ok', '');
  }

  // 1) 先看有日期范围的规则是否命中当天
  var candidates = [];
  if (ctx.month && ctx.day) {
    for (var i = 0; i < parsed.rules.length; i++) {
      var r = parsed.rules[i];
      if (r.from && inDateRange({ from: r.from, to: r.to }, ctx.month, ctx.day)) {
        candidates.push(r);
      }
    }
  }

  // 2) 没有日期命中，退回通用规则（无日期范围的）
  if (!candidates.length) {
    for (var j = 0; j < parsed.rules.length; j++) {
      if (!parsed.rules[j].from) candidates.push(parsed.rules[j]);
    }
  }

  if (!candidates.length) {
    return out('unknown', '', 'mute', parsed.raw);
  }

  // 3) 按星期筛选
  var dayRules = [];
  for (var k = 0; k < candidates.length; k++) {
    var rr = candidates[k];
    if (weekday == null || !rr.days || rr.days.indexOf(weekday) >= 0) {
      dayRules.push(rr);
    }
  }

  if (!dayRules.length) {
    // 有规则但都不覆盖这一天 → 该日不开放
    var wname = weekday != null ? WEEK_NAME[weekday] : '该日';
    return out('closed-day', wname + '不开放', 'bad', '高德数据显示' + wname + '不开放，出行前请核实');
  }

  // 没有日期时，若存在多条开放时段不同的规则，无法确定该套用哪一条 → 只报区间，不下结论
  if (!ctx.month) {
    var openRules = [];
    for (var o = 0; o < dayRules.length; o++) {
      if (dayRules[o].openMin != null && !dayRules[o].allDayClosed) openRules.push(dayRules[o]);
    }
    if (openRules.length > 1) {
      var span0 = openRules[0].open + '-' + openRules[0].close;
      var mixed = false;
      for (var o2 = 1; o2 < openRules.length; o2++) {
        if (openRules[o2].open + '-' + openRules[o2].close !== span0) mixed = true;
      }
      if (mixed) return out('open-hours-only', '营业时间随季节调整', 'mute', parsed.raw);
    }
  }

  // 4) 找开放时段
  var openRule = null;
  for (var n = 0; n < dayRules.length; n++) {
    if (!dayRules[n].allDayClosed && dayRules[n].openMin != null) {
      openRule = dayRules[n];
      break;
    }
  }

  if (openRule) {
    var span = openRule.open + '-' + openRule.close;
    // 有「最晚进入」时，实际能进场的时间以它为准（博物馆常见：17:00 闭馆但 16:30 就停止入场）
    var entryLimit = openRule.lastEntryMin != null ? openRule.lastEntryMin : openRule.closeMin;
    var entryNote = openRule.lastEntry ? '，最晚进入 ' + openRule.lastEntry : '';

    if (minutes == null) {
      return out('open-hours-only', '开放 ' + span + entryNote, 'mute', '');
    }
    if (minutes < openRule.openMin) {
      return out('not-yet', '尚未开门（' + openRule.open + ' 开）', 'warn', '行程安排早于开门时间');
    }
    if (minutes >= entryLimit) {
      if (openRule.lastEntryMin != null && minutes < openRule.closeMin) {
        return out(
          'closed-time',
          '已停止入场（最晚 ' + openRule.lastEntry + '）',
          'bad',
          '馆还开着但停止入场，这个时间到进不去'
        );
      }
      return out('closed-time', '已闭馆（' + openRule.close + ' 闭）', 'bad', '行程安排晚于闭馆时间');
    }
    return out('open', '开放中 ' + span, 'ok', '');
  }

  // 5) 落在全周闭馆规则里
  for (var q = 0; q < dayRules.length; q++) {
    if (dayRules[q].allDayClosed) {
      var w = weekday != null ? WEEK_NAME[weekday] : '该日';
      return out('closed-day', w + '闭馆', 'bad', '高德数据显示' + w + '闭馆');
    }
  }

  return out('unknown', '', 'mute', parsed.raw);
}

/**
 * 生成一句简短展示文本（卡片上用）
 * 优先用高德的 open_time（短），没有就从原始文本里提炼
 */
function summarize(bizExt) {
  if (!bizExt) return '';
  var short = String(bizExt.open_time || '').trim();
  if (short && short.length <= 40) return short;

  var raw = String(bizExt.opentime2 || '').trim();
  if (!raw) return '';

  // 单段且够短就直接用
  var segs = raw.split(/[；;]/).filter(function (s) {
    return s.trim();
  });
  if (segs.length === 1 && segs[0].length <= 40) return segs[0].trim();

  // 多段：取第一段的时间范围拼一个概览
  var m = raw.match(/(\d{1,2}:\d{2})\s*[-–—~]\s*(\d{1,2}:\d{2})/);
  if (m) return '约 ' + m[1] + '-' + m[2] + '（有季节/日期调整）';

  if (raw.length <= 40) return raw;
  return '营业时间以官方公告为准';
}

module.exports = {
  parseHours: parseHours,
  decide: decide,
  summarize: summarize,
  parseWeekdays: parseWeekdays,
  parseTimeRange: parseTimeRange,
  inDateRange: inDateRange
};
