var llm = require('../../utils/llm');
var prompt = require('../../utils/prompt');
var amap = require('../../utils/amap');
var store = require('../../utils/store');
var planUtil = require('../../utils/plan');
var fallback = require('../../utils/fallback');
var errmsg = require('../../utils/errmsg');

var app = getApp();

// 住宿类地点不标坐标、不进地图（和 Web 版一致）
var HOTEL_RE = /酒店|住宿|客栈|民宿|青旅|宾馆/;

Page({
  data: {
    stage: 'generating', // generating | locating | done | error
    stateTitle: '',
    stateSub: '',
    elapsed: 0,
    locatePct: 0,
    errMsg: '',
    meta: '',
    plan: {
      summary: '',
      budget_estimate: '',
      start_point: '',
      end_point: '',
      days: [],
      hotels: [],
      conflictTotal: 0,
      hasDate: false
    },
    adjustText: '',
    adjusting: false
  },

  onLoad(options) {
    this.alive = true;
    this.rawPlan = null;
    this.request = null;
    this.tripId = '';
    this.elapsedTimer = null;
    this.task = null;

    var mode = (options && options.mode) || 'new';

    // 从「我的行程」打开
    if (app.globalData.pendingPlan) {
      var trip = app.globalData.pendingPlan;
      app.globalData.pendingPlan = null;
      this.request = trip.request;
      this.rawPlan = trip.plan;
      this.tripId = trip.id;
      this.setData({
        stage: 'done',
        meta: trip.meta || '',
        plan: planUtil.normalize(trip.plan, trip.request)
      });
      return;
    }

    if (mode === 'new' && app.globalData.pendingRequest) {
      this.request = app.globalData.pendingRequest;
      this.startGenerate(this.request);
      return;
    }

    this.setData({
      stage: 'error',
      errMsg: '没有可用的行程数据，请返回首页重新生成'
    });
  },

  onUnload() {
    this.alive = false;
    this.stopElapsed();
    if (this.task && this.task.abort) this.task.abort();
    if (this.hotelTask && this.hotelTask.abort) this.hotelTask.abort();
  },

  /* ================= 生成 ================= */

  startGenerate(req) {
    this.setData({
      stage: 'generating',
      stateTitle: 'AI 正在为你规划 ' + req.dest + ' 的 ' + req.days + ' 天行程',
      stateSub: '通常 10~40 秒，天数越多越久，请在当前页面稍候',
      elapsed: 0,
      meta: req.dest + ' · ' + req.days + ' 天行程',
      errMsg: '',
      locatePct: 0
    });
    this.startElapsed();

    var p = prompt.buildPlanPrompt(req);
    var self = this;

    this.runLLM(
      p,
      function (full) {
        self.handlePlanText(full, req);
      },
      function (err) {
        // 详细原因留在控制台，方便在开发者工具里定位；页面上只说人话
        console.error('[生成失败]', err);
        self.fail('生成失败：' + errmsg.friendly(err));
      }
    );
  },

  runLLM(p, onSuccess, onFail) {
    var self = this;

    this.task = llm.streamChat({
      messages: [
        { role: 'system', content: p.system },
        { role: 'user', content: p.user }
      ],
      onDelta: function () {},
      onDone: function (full) {
        if (!self.alive) return;
        onSuccess(full);
      },
      onError: function (err) {
        if (!self.alive) return;
        onFail(err);
      },
      onAbort: function () {}
    });
  },

  // 生成期间只显示"等了多久"，不展示模型原始输出。
  // 原文里有大段 JSON 键名，用户看不懂，还会让人以为程序出错了。
  startElapsed() {
    var self = this;
    this.stopElapsed();
    this.elapsedTimer = setInterval(function () {
      if (!self.alive || self.data.stage !== 'generating') {
        self.stopElapsed();
        return;
      }
      self.setData({ elapsed: self.data.elapsed + 1 });
    }, 1000);
  },

  stopElapsed() {
    if (this.elapsedTimer) {
      clearInterval(this.elapsedTimer);
      this.elapsedTimer = null;
    }
  },

  handlePlanText(full, req) {
    var data = llm.extractJson(full);
    if (!data || !data.days || !data.days.length) {
      console.warn('[解析失败] 收到 ' + full.length + ' 字，开头：' + full.slice(0, 120));
      // 流式偶发截断（实测四次里会有一次返回不完整），自动重试再报错。
      // 让用户盯着错误页点重试，不如自己再跑一遍——反正他这时候也只能等。
      // 提示词变长后截断概率上升，给到 2 次重试（共 3 次机会）。
      if ((this.retryCount || 0) < 2) {
        this.retryCount = (this.retryCount || 0) + 1;
        this.setData({
          stage: 'generating',
          stateTitle: '这次返回的内容不完整',
          stateSub: '正在自动重试（第 ' + this.retryCount + ' 次），稍等'
        });
        this.startGenerate(req);
        return;
      }
      this.retryCount = 0;
      this.fail('AI 返回的行程不完整，重试 2 次仍未成功。稍后再点一次生成');
      return;
    }
    this.retryCount = 0;

    var self = this;
    this.locate(data, req.dest)
      .then(function () {
        if (!self.alive) return;
        return self.ensureHotels(data, req);
      })
      .then(function () {
        if (!self.alive) return;
        self.finish(data, req);
      });
  },

  /**
   * 补齐住宿建议
   * 模型偶尔漏掉 hotels 顶层字段，缺了就单独补问一次，输出很短。
   * 真正的补问逻辑在 utils/fallback.js，那边有测试覆盖，这里只管把它接到界面上。
   */
  ensureHotels(data, req) {
    var self = this;
    if (data.hotels && data.hotels.length) return Promise.resolve();

    this.setData({
      stateTitle: '正在补充住宿建议',
      stateSub: '马上就好',
      locatePct: 96
    });

    return fallback.fillHotels(data, req, function (userPrompt) {
      return new Promise(function (resolve) {
        var done = false;
        function settle(text) {
          if (done) return;
          done = true;
          resolve(text || '');
        }

        self.hotelTask = llm.streamChat({
          messages: [
            { role: 'system', content: '你是旅行规划师，只输出 JSON，不要输出任何其他文字。' },
            { role: 'user', content: userPrompt }
          ],
          onDelta: function () {},
          onDone: settle,
          onError: function () {
            settle('');
          },
          onAbort: function () {
            settle('');
          }
        });
      });
    });
  },

  /* ============ 坐标校准（只信高德） ============ */

  locate(data, dest) {
    var self = this;
    var jobs = [];

    (data.days || []).forEach(function (d) {
      (d.spots || []).forEach(function (sp) {
        if (!sp) return;
        sp.lng = null;
        sp.lat = null;
        sp._located = false;
        sp._isHotel = false;
        if (HOTEL_RE.test(String(sp.name || ''))) {
          sp._isHotel = true;
          return;
        }
        jobs.push(sp);
      });
    });

    if (!jobs.length) return Promise.resolve();

    this.setData({
      stage: 'locating',
      stateTitle: '正在核对地点位置与开放时间',
      stateSub: '0 / ' + jobs.length,
      locatePct: 0
    });

    var i = 0;

    function step() {
      if (!self.alive || i >= jobs.length) return Promise.resolve();
      var sp = jobs[i];
      return amap.searchPoi(sp.name, dest).then(function (loc) {
        if (!self.alive) return Promise.resolve();
        if (loc) {
          sp.lng = loc.lng;
          sp.lat = loc.lat;
          sp._located = true;
          sp._biz = loc.biz || null;
          // 预约判断要用的官方入口，同一次请求带回，不多花配额
          sp._poi = {
            tel: loc.tel || '',
            website: loc.website || '',
            type: loc.type || '',
            keytag: loc.keytag || ''
          };
        } else {
          sp._biz = null;
          sp._poi = null;
        }
        i += 1;
        self.setData({
          stateSub: i + ' / ' + jobs.length,
          locatePct: Math.round((i / jobs.length) * 100)
        });
        return step();
      });
    }

    return step();
  },

  /* ============ 渲染 & 落库 ============ */

  finish(data, req) {
    this.rawPlan = data;
    var meta = req.dest + ' · ' + req.days + ' 天行程';

    this.setData({
      stage: 'done',
      plan: planUtil.normalize(data, req),
      meta: meta,
      locatePct: 100
    });

    var id = this.tripId || store.makeId();
    this.tripId = id;
    store.save({
      id: id,
      dest: req.dest,
      days: req.days,
      meta: meta,
      createdAt: Date.now(),
      request: req,
      plan: data
    });
  },

  fail(msg) {
    // 已有行程时不砸掉当前结果，只做轻提示
    if (this.rawPlan) {
      this.setData({ stage: 'done', adjusting: false });
      wx.showToast({ title: msg, icon: 'none', duration: 2600 });
      return;
    }
    this.setData({ stage: 'error', errMsg: msg, adjusting: false });
  },

  /* ================= 交互 ================= */

  onRetry() {
    if (!this.request) {
      wx.navigateBack();
      return;
    }
    // 手动重试也要给自动重试的机会，否则第二次起就不会自救了
    this.retryCount = 0;
    this.startGenerate(this.request);
  },

  onOpenMap(e) {
    var day = Number(e.currentTarget.dataset.day);
    var d = null;
    var list = (this.rawPlan && this.rawPlan.days) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].day === day) {
        d = list[i];
        break;
      }
    }
    if (!d) return;

    var spots = (d.spots || [])
      .filter(function (sp) {
        return sp && sp._located === true && sp.lng != null && sp.lat != null;
      })
      .map(function (sp) {
        return { name: sp.name, time: sp.time, lng: sp.lng, lat: sp.lat };
      });

    if (spots.length < 2) return;

    app.globalData.mapData = {
      day: day,
      theme: d.theme || '',
      dest: (this.request && this.request.dest) || '',
      spots: spots
    };
    wx.navigateTo({ url: '/pages/map/map?day=' + day });
  },

  /* ============ 官方入口 ============ */

  /**
   * 拨打场馆官方电话
   * 预约规则变得快，问一句最准。这是全链路里唯一不依赖任何第三方摘要的方式
   */
  onCallVenue(e) {
    var tel = e.currentTarget.dataset.tel || '';
    var name = e.currentTarget.dataset.name || '';
    if (!tel) return;

    wx.showModal({
      title: name || '官方电话',
      content: '拨打 ' + tel + ' 确认开放时间和预约要求？\n\n电话来自高德地点库，可能变更。',
      confirmText: '拨打',
      cancelText: '取消',
      success: function (res) {
        if (!res.confirm) return;
        wx.makePhoneCall({
          phoneNumber: tel,
          fail: function () {
            wx.setClipboardData({
              data: tel,
              success: function () {
                wx.showToast({ title: '已复制号码', icon: 'none' });
              }
            });
          }
        });
      }
    });
  },

  /** 复制官网地址。小程序不能直接打开外部网站，只能让用户在浏览器里看 */
  onCopySite(e) {
    var url = e.currentTarget.dataset.url || '';
    if (!url) return;
    var full = /^https?:\/\//.test(url) ? url : 'https://' + url;
    wx.setClipboardData({
      data: full,
      success: function () {
        wx.showToast({ title: '官网已复制，粘贴到浏览器打开', icon: 'none' });
      }
    });
  },

  onCopyKeyword(e) {
    var kw = e.currentTarget.dataset.kw || '';
    if (!kw) return;
    wx.setClipboardData({
      data: kw,
      success: function () {
        wx.showToast({ title: '已复制，去携程/美团搜索', icon: 'none' });
      }
    });
  },

  onAdjustInput(e) {
    this.setData({ adjustText: e.detail.value });
  },

  onAdjust() {
    if (this.data.adjusting) return;

    var text = String(this.data.adjustText || '').trim();
    if (!text) {
      wx.showToast({ title: '说一句你想怎么改', icon: 'none' });
      return;
    }
    if (!this.rawPlan || !this.request) return;

    var p = prompt.buildAdjustPrompt(this.rawPlan, text);
    var self = this;

    this.setData({
      adjusting: true,
      stage: 'generating',
      stateTitle: '正在按你的要求调整行程',
      stateSub: '通常 10~30 秒',
      elapsed: 0,
      adjustText: ''
    });
    this.startElapsed();

    this.runLLM(
      p,
      function (full) {
        var data = llm.extractJson(full);
        if (!data || !data.days || !data.days.length) {
          self.setData({ adjusting: false });
          self.fail('调整后的行程解析失败，请重试');
          return;
        }
        self.locate(data, self.request.dest).then(function () {
          if (!self.alive) return;
          self.setData({ adjusting: false });
          self.finish(data, self.request);
          wx.showToast({ title: '已按要求调整', icon: 'success' });
        });
      },
      function (err) {
        self.fail('调整失败：' + (err && err.message ? err.message : '网络异常'));
      }
    );
  },

  /* ================= 分享 ================= */

  onShareAppMessage() {
    var dest = (this.request && this.request.dest) || '旅行';
    var days = (this.request && this.request.days) || '';
    return {
      title: 'AI 帮我规划的「' + dest + '」' + days + ' 天行程',
      path: '/pages/index/index'
    };
  },

  onShareTimeline() {
    var dest = (this.request && this.request.dest) || '旅行';
    return { title: '拾光旅行 · ' + dest + ' 行程规划' };
  }
});
