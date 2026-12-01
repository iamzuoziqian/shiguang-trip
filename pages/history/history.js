var store = require('../../utils/store');

var app = getApp();

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function timeText(ts) {
  if (!ts) return '';
  var d = new Date(ts);
  var now = new Date();
  var sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  if (sameDay) return '今天 ' + pad(d.getHours()) + ':' + pad(d.getMinutes());

  var sameYear = d.getFullYear() === now.getFullYear();
  var md = d.getMonth() + 1 + '月' + d.getDate() + '日';
  return sameYear ? md : d.getFullYear() + '年' + md;
}

Page({
  data: {
    trips: []
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    var trips = store.list().map(function (t) {
      return {
        id: t.id,
        dest: t.dest || '未命名行程',
        days: t.days || '',
        summary: (t.plan && t.plan.summary) || '',
        timeText: timeText(t.createdAt)
      };
    });
    this.setData({ trips: trips });
  },

  onOpen(e) {
    var id = e.currentTarget.dataset.id;
    var trip = store.get(id);
    if (!trip) {
      wx.showToast({ title: '行程已不存在', icon: 'none' });
      this.refresh();
      return;
    }
    app.globalData.pendingPlan = trip;
    app.globalData.pendingRequest = null;
    wx.navigateTo({ url: '/pages/result/result?mode=saved' });
  },

  onLongPress(e) {
    var id = e.currentTarget.dataset.id;
    var self = this;
    wx.showModal({
      title: '删除这份行程？',
      content: '删除后无法恢复',
      confirmText: '删除',
      confirmColor: '#c0392b',
      success: function (res) {
        if (!res.confirm) return;
        store.remove(id);
        self.refresh();
        wx.showToast({ title: '已删除', icon: 'none' });
      }
    });
  },

  onGoPlan() {
    wx.switchTab({ url: '/pages/index/index' });
  }
});
