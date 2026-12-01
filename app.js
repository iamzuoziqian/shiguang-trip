App({
  globalData: {
    // 首页提交的表单参数，交给结果页消费
    pendingRequest: null,
    // 从历史记录打开时带过来的行程
    pendingPlan: null,
    // 结果页交给地图页的单日路线数据
    mapData: null,
    // 基础库版本
    sdkVersion: ''
  },

  onLaunch() {
    // 记录基础库版本，低于 2.20.2 时流式请求（enableChunked）不可用
    try {
      var info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : wx.getSystemInfoSync();
      this.globalData.sdkVersion = info.SDKVersion || '';
    } catch (e) {
      this.globalData.sdkVersion = '';
    }
  }
});
