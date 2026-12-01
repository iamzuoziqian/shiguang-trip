/**
 * 行程数据 → 页面渲染数据
 *
 * 抽成纯函数的原因：这里要判断「行程时间和真实营业时间是否对得上」，
 * 判定错了用户会白跑一趟（说开放其实闭馆）。必须能单测，不能埋在页面里。
 */

var hours = require('./hours');
var dateUtil = require('./date');
var reserve = require('./reserve');

/**
 * 算一个地点的营业状态
 * 数据只认高德 biz_ext，拿不到就 unknown，不猜
 */
function buildHoursView(sp, dayDate) {
  var biz = sp && sp._biz;
  if (!biz) return { text: '', status: 'unknown', label: '', level: 'mute', detail: '' };

  var raw = biz.opentime2 || biz.open_time || '';
  var parsed = hours.parseHours(raw);
  var decided = hours.decide(parsed, {
    month: dayDate ? dayDate.month : null,
    day: dayDate ? dayDate.day : null,
    weekday: dayDate ? dayDate.weekday : null,
    minutes: dateUtil.toMinutes(sp.time)
  });

  return {
    text: hours.summarize(biz),
    status: decided.status,
    label: decided.label,
    level: decided.level,
    detail: decided.detail
  };
}

/**
 * @param {Object} data AI 返回的原始行程（含 _located / _biz / _isHotel）
 * @param {Object} req  { dest, startDate }
 * @return {Object} 渲染用的 plan
 */
function normalize(data, req) {
  data = data || {};
  req = req || {};

  var dest = req.dest || '';
  var startDate = req.startDate || '';
  var conflictTotal = 0;
  var reserveTotal = 0;

  var days = (data.days || []).map(function (d) {
    var dayDate = startDate ? dateUtil.dayInfo(startDate, d.day) : null;

    var spots = (d.spots || []).map(function (sp) {
      var hv = buildHoursView(sp, dayDate);
      if (hv.level === 'bad' || hv.level === 'warn') conflictTotal += 1;

      var rv = reserve.decide(sp.name, sp._poi, { isHotel: sp._isHotel === true });
      if (rv.level === 'must') reserveTotal += 1;

      return {
        time: sp.time || '',
        name: sp.name || '',
        desc: sp.desc || '',
        tag: sp.tag || '',
        located: sp._located === true,
        isHotel: sp._isHotel === true,
        hoursText: hv.text,
        hoursStatus: hv.status,
        hoursLabel: hv.label,
        hoursLevel: hv.level,
        hoursDetail: hv.detail,
        reserveLevel: rv.level,
        reserveLabel: rv.label,
        reserveNote: rv.note,
        tel: rv.tel,
        telDial: reserve.firstTel(rv.tel),
        website: rv.website
      };
    });

    var locatedCount = (d.spots || []).filter(function (sp) {
      return sp && sp._located === true;
    }).length;

    return {
      day: d.day,
      theme: d.theme || '',
      dateText: dayDate ? dayDate.text : '',
      weekdayName: dayDate ? dayDate.weekdayName : '',
      spots: spots,
      locatedCount: locatedCount,
      canMap: locatedCount >= 2
    };
  });

  var hotels = (data.hotels || []).map(function (h) {
    return {
      area: h.area || '',
      reason: h.reason || '',
      price: h.price || '',
      tip: h.tip || '',
      keyword: (dest + ' ' + (h.area || '')).trim()
    };
  });

  return {
    summary: data.summary || '',
    budget_estimate: data.budget_estimate || '',
    start_point: data.start_point || '',
    end_point: data.end_point || '',
    days: days,
    hotels: hotels,
    hotelsMissing: hotels.length === 0,
    conflictTotal: conflictTotal,
    reserveTotal: reserveTotal,
    hasDate: !!startDate
  };
}

module.exports = {
  normalize: normalize,
  buildHoursView: buildHoursView
};
