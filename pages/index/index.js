var config = require('../../utils/config');
var dateUtil = require('../../utils/date');
var scrollUtil = require('../../utils/scroll');

var app = getApp();

// 「其他」选项会展开自定义输入框；「同去程」表示返程沿用去程方式
var OTHER = '其他';
var SAME = '同去程';

Page({
  data: {
    dest: '',
    days: 3,
    people: 2,

    startDate: '',
    startDateText: '',
    todayYmd: dateUtil.formatYmd(new Date()),

    tiers: config.BUDGET_TIERS,
    budgetTier: 2,
    customBudget: false,
    budgetLow: '2000',
    budgetHigh: '5000',

    flightCost: '',
    hotelCost: '',

    // 去程 / 返程分开选，返程默认「同去程」
    depOptions: config.ARRIVALS.concat([OTHER]),
    dep: '高铁动车',
    depCustom: false,
    depOther: '',

    retOptions: [SAME].concat(config.ARRIVALS, [OTHER]),
    ret: SAME,
    retCustom: false,
    retOther: '',

    localOptions: config.TRANSPORTS.concat([OTHER]),
    local: config.TRANSPORTS[0],
    localCustom: false,
    localOther: '',

    paces: config.PACES,
    pace: '适中',

    prefList: config.PREFS.map(function (n) {
      return { name: n, on: false };
    }),

    xhs: '',
    extra: '',

    // 键盘弹起时为 true，用来给页面补一段底部空档
    kbOpen: false,

    submitting: false
  },

  onShow() {
    // 从结果页返回后解除按钮锁
    if (this.data.submitting) {
      this.setData({ submitting: false });
    }

    this.hidden = false;

    // 切走再切回来时，页面会被重置到顶部。这里恢复离开时的位置。
    if (this.savedScroll > 0) {
      var y = this.savedScroll;
      this.savedScroll = 0;
      setTimeout(function () {
        wx.pageScrollTo({ scrollTop: y, duration: 0 });
      }, 30);
    }
  },

  onHide() {
    // 记下当前滚动位置。注意不要在这里清掉键盘底垫，
    // 否则页面高度变矮，滚动位置会被夹紧，回来时就跳回顶部了。
    this.hidden = true;
    var self = this;
    wx.createSelectorQuery()
      .selectViewport()
      .scrollOffset()
      .exec(function (res) {
        if (res && res[0]) self.savedScroll = res[0].scrollTop;
      });
  },

  onDestInput(e) {
    this.setData({ dest: e.detail.value });
  },

  /* ---------- 出发日期 ---------- */
  onPickDate(e) {
    var v = e.detail.value;
    var info = dateUtil.dayInfo(v, 1);
    this.setData({
      startDate: v,
      startDateText: info ? v.replace(/-/g, '/') + ' ' + info.weekdayName : v
    });
  },

  onClearDate() {
    this.setData({ startDate: '', startDateText: '' });
  },

  /* ---------- 天数 / 人数 ---------- */
  clampDays(v) {
    v = parseInt(v, 10);
    if (isNaN(v) || v < 1) v = 1;
    if (v > config.MAX_DAYS) v = config.MAX_DAYS;
    return v;
  },

  clampPeople(v) {
    v = parseInt(v, 10);
    if (isNaN(v) || v < 1) v = 1;
    if (v > config.MAX_PEOPLE) v = config.MAX_PEOPLE;
    return v;
  },

  decDays() {
    this.setData({ days: this.clampDays(this.data.days - 1) });
  },
  incDays() {
    this.setData({ days: this.clampDays(this.data.days + 1) });
  },
  onDaysInput(e) {
    this.setData({ days: e.detail.value });
  },
  onDaysBlur(e) {
    this.setData({ days: this.clampDays(e.detail.value) });
  },

  decPeople() {
    this.setData({ people: this.clampPeople(this.data.people - 1) });
  },
  incPeople() {
    this.setData({ people: this.clampPeople(this.data.people + 1) });
  },
  onPeopleInput(e) {
    this.setData({ people: e.detail.value });
  },
  onPeopleBlur(e) {
    this.setData({ people: this.clampPeople(e.detail.value) });
  },

  /* ---------- 预算 ---------- */
  onPickTier(e) {
    var idx = Number(e.currentTarget.dataset.index);
    var tier = this.data.tiers[idx];
    var parts = String(tier.value).split('~');
    this.setData({
      budgetTier: idx,
      customBudget: false,
      budgetLow: (parts[0] || '').trim(),
      budgetHigh: (parts[1] || '').trim()
    });
  },

  onPickCustom() {
    this.setData({ customBudget: true });
  },

  onBudgetLow(e) {
    this.setData({ budgetLow: e.detail.value });
  },

  onBudgetHigh(e) {
    this.setData({ budgetHigh: e.detail.value });
  },

  /* ---------- 机酒拆分 ---------- */
  onFlightInput(e) {
    this.setData({ flightCost: e.detail.value });
  },

  onHotelInput(e) {
    this.setData({ hotelCost: e.detail.value });
  },

  /* ---------- 去程 / 返程 / 当地 ---------- */
  onPickDep(e) {
    var v = e.currentTarget.dataset.v;
    if (v === OTHER) {
      this.setData({ depCustom: true });
      return;
    }
    this.setData({ dep: v, depCustom: false });
  },

  onDepOther(e) {
    this.setData({ depOther: e.detail.value });
  },

  onPickRet(e) {
    var v = e.currentTarget.dataset.v;
    if (v === OTHER) {
      this.setData({ retCustom: true });
      return;
    }
    this.setData({ ret: v, retCustom: false });
  },

  onRetOther(e) {
    this.setData({ retOther: e.detail.value });
  },

  onPickLocal(e) {
    var v = e.currentTarget.dataset.v;
    if (v === OTHER) {
      this.setData({ localCustom: true });
      return;
    }
    this.setData({ local: v, localCustom: false });
  },

  onLocalOther(e) {
    this.setData({ localOther: e.detail.value });
  },

  onPickPace(e) {
    this.setData({ pace: e.currentTarget.dataset.v });
  },

  /* ---------- 多选偏好 ---------- */
  onTogglePref(e) {
    var idx = Number(e.currentTarget.dataset.index);
    var list = this.data.prefList;
    list[idx].on = !list[idx].on;
    this.setData({ prefList: list });
  },

  onXhsInput(e) {
    this.setData({ xhs: e.detail.value });
  },

  onExtraInput(e) {
    this.setData({ extra: e.detail.value });
  },

  /* ---------- 取值 ---------- */
  // 选「其他」且没填内容时不编造，统一记作「其他方式」
  pick(custom, other, fallback) {
    if (!custom) return fallback;
    var t = String(other || '').trim();
    return t || '其他方式';
  },

  /* ---------- 键盘 ---------- */
  /*
   * tabBar 页面在键盘弹起时，页面区域被压成「窗口高度 − 键盘高度」，
   * 但 tabBar 本身还钉在屏幕底部，于是它盖住页面最下面一截。
   * 微信默认的 adjust-position 只保证光标在键盘上方，并不知道 tabBar 还压在上面，
   * 表现出来就是输入框被 tabBar 挡住：看不见输入的内容，也点不到。
   * 所以这里关掉自动调整，自己算：先给页面补足底部空档，再把目标输入框滚到键盘上方。
   */
  onFieldFocus(e) {
    var id = e.currentTarget.dataset.id;
    var kb = (e.detail && e.detail.height) || 0;

    this.focusAt = Date.now();
    this.setData({ kbOpen: true });
    if (!kb) return;

    // 等一帧，让补出来的底部空档先生效，再量位置
    setTimeout(function () {
      wx.createSelectorQuery()
        .select('#' + id)
        .boundingClientRect()
        .selectViewport()
        .scrollOffset()
        .exec(function (res) {
          var rect = res && res[0];
          var scroll = res && res[1];
          if (!rect || !scroll) return;

          var sys = wx.getSystemInfoSync();
          var delta = scrollUtil.scrollDelta(rect.bottom, sys.windowHeight, kb, 24);
          if (delta > 0) {
            wx.pageScrollTo({ scrollTop: scroll.scrollTop + delta, duration: 200 });
          }
        });
    }, 60);
  },

  onFieldBlur() {
    var self = this;
    var at = Date.now();
    // 两个输入框之间切换时是先失焦再聚焦，延迟一点避免底部空档反复抖动
    setTimeout(function () {
      // 页面被切走时不收底垫：一旦收起，页面变矮，回来就跳回顶部了
      if (self.hidden) return;
      if ((self.focusAt || 0) <= at) self.setData({ kbOpen: false });
    }, 150);
  },

  /* ---------- 提交 ---------- */
  onSubmit() {
    if (this.data.submitting) return;

    var dest = String(this.data.dest || '').trim();
    if (!dest) {
      wx.showToast({ title: '请先填写目的地', icon: 'none' });
      return;
    }

    var low = parseFloat(this.data.budgetLow);
    var high = parseFloat(this.data.budgetHigh);
    if (isNaN(low) || isNaN(high) || low <= 0 || high <= 0) {
      wx.showToast({ title: '请填写有效预算', icon: 'none' });
      return;
    }
    if (low > high) {
      var t = low;
      low = high;
      high = t;
    }

    var dep = this.pick(this.data.depCustom, this.data.depOther, this.data.dep);
    var ret = this.data.ret === SAME
      ? dep
      : this.pick(this.data.retCustom, this.data.retOther, this.data.ret);
    var local = this.pick(this.data.localCustom, this.data.localOther, this.data.local);

    var prefs = this.data.prefList
      .filter(function (p) {
        return p.on;
      })
      .map(function (p) {
        return p.name;
      });

    app.globalData.pendingRequest = {
      dest: dest,
      days: this.clampDays(this.data.days),
      people: this.clampPeople(this.data.people),
      startDate: this.data.startDate || '',
      budgetLow: String(Math.round(low)),
      budgetHigh: String(Math.round(high)),
      flightCost: String(this.data.flightCost || '').trim(),
      hotelCost: String(this.data.hotelCost || '').trim(),
      arrivalOut: dep,
      arrivalBack: ret,
      transport: local,
      pace: this.data.pace,
      prefs: prefs,
      xhs: String(this.data.xhs || '').trim(),
      extra: String(this.data.extra || '').trim()
    };
    app.globalData.pendingPlan = null;

    this.setData({ submitting: true });
    wx.navigateTo({ url: '/pages/result/result?mode=new' });
  }
});
