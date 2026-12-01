/**
 * 高德 Web 服务封装
 *
 * 两个用途：
 * 1) 地名检索取真实坐标（AI 直接背经纬度不可靠，会飘到海里）
 * 2) 步行路径规划，给地图页画出贴合道路的路线（失败则回退直线）
 *
 * 坐标系：高德返回 GCJ-02，小程序 <map> 组件同样用 GCJ-02，可以直接用，不需要纠偏。
 */

var config = require('./config');

var POI_HOST = 'https://restapi.amap.com/v3/place/text';
var WALKING_HOST = 'https://restapi.amap.com/v3/direction/walking';

// 串行节流：免费配额 QPS 有限，连发会被限流
// 实测：120ms（≈8 QPS）连查 15 个点会被高德判 CUQPS_HAS_EXCEEDED_THE_LIMIT，
// 一天 7-10 个点里能有一半静默变成「未定位」。个人 key 通常只给 3 QPS，
// 所以压到 350ms（≈2.8 QPS）。多花两三秒，换坐标和营业时间全部拿到。
var lastCallAt = 0;
var MIN_GAP = 350;
var MAX_RETRY = 2;

function throttle() {
  var now = Date.now();
  var wait = Math.max(0, MIN_GAP - (now - lastCallAt));
  lastCallAt = now + wait;
  return wait > 0
    ? new Promise(function (r) {
        setTimeout(r, wait);
      })
    : Promise.resolve();
}

// 高德在 QPS 超限时返回 status=0 + infocode=10021，这是「等一下再来」而不是「没这个地方」。
// 不重试的话会被上层当成查不到，用户看到的就是地点缺坐标、缺营业时间。
function isRateLimited(body) {
  return !!body && body.status === '0' && String(body.infocode) === '10021';
}

function request(url, data, retry) {
  retry = retry || 0;

  return new Promise(function (resolve) {
    wx.request({
      url: url,
      method: 'GET',
      data: data,
      timeout: 10000,
      success: function (res) {
        var body = res.data || null;

        if (isRateLimited(body) && retry < MAX_RETRY) {
          setTimeout(function () {
            resolve(request(url, data, retry + 1));
          }, 800 * (retry + 1));
          return;
        }
        resolve(body);
      },
      fail: function () {
        // 网络抖动同样重试，弱网下这一条能救回不少点
        if (retry < MAX_RETRY) {
          setTimeout(function () {
            resolve(request(url, data, retry + 1));
          }, 600 * (retry + 1));
          return;
        }
        resolve(null);
      }
    });
  });
}

/**
 * 按地名检索一个点的 GCJ-02 坐标 + 营业时间
 * @return {Promise<{lng:number, lat:number, biz:Object|null, poiName:string}|null>} 查不到返回 null，绝不猜
 */
function searchPoi(name, city) {
  if (!name) return Promise.resolve(null);

  return throttle()
    .then(function () {
      return request(POI_HOST, {
        keywords: name,
        city: city || '',
        citylimit: 'false',
        key: config.AMAP_REST_KEY,
        offset: 5,
        page: 1,
        // 关键：extensions=all 才保证返回 biz_ext（含 opentime2 完整排班）
        extensions: 'all'
      });
    })
    .then(function (json) {
      if (!json || json.status !== '1' || !json.pois || !json.pois.length) return null;
      for (var i = 0; i < json.pois.length; i++) {
        var poi = json.pois[i];
        if (!poi || !poi.location) continue;
        var parts = String(poi.location).split(',');
        if (parts.length !== 2) continue;
        var lng = parseFloat(parts[0]);
        var lat = parseFloat(parts[1]);
        if (isNaN(lng) || isNaN(lat)) continue;
        return {
          lng: lng,
          lat: lat,
          biz: pickBiz(poi.biz_ext),
          poiName: poi.name || '',
          // 预约判断用：官方电话是最终真相来源，官网是权威入口
          tel: pickStr(poi.tel),
          website: pickStr(poi.website),
          type: pickStr(poi.type),
          keytag: pickStr(poi.keytag)
        };
      }
      return null;
    });
}

/**
 * 只留营业时间相关的两个字段
 * 高德 biz_ext 里还有 cost/rating/photos 等，全带进本地缓存会把存储撑大
 */
function pickBiz(bizExt) {
  if (!bizExt) return null;
  var full = pickStr(bizExt.opentime2);
  var short = pickStr(bizExt.open_time);
  if (!full && !short) return null;
  return { opentime2: full, open_time: short };
}

function pickStr(v) {
  if (Array.isArray(v)) return v.length ? String(v[0]) : '';
  return v == null ? '' : String(v);
}

/**
 * 步行路径规划，返回 polyline 点数组
 * @return {Promise<Array<{latitude,longitude}>>} 失败返回空数组
 */
function walkingPoints(from, to) {
  if (!from || !to) return Promise.resolve([]);

  return throttle()
    .then(function () {
      return request(WALKING_HOST, {
        origin: from.lng + ',' + from.lat,
        destination: to.lng + ',' + to.lat,
        key: config.AMAP_REST_KEY
      });
    })
    .then(function (json) {
      if (!json || json.status !== '1' || !json.route || !json.route.paths || !json.route.paths.length) {
        return [];
      }
      var steps = json.route.paths[0].steps || [];
      var points = [];
      for (var i = 0; i < steps.length; i++) {
        var poly = steps[i] && steps[i].polyline;
        if (!poly) continue;
        var segs = String(poly).split(';');
        for (var k = 0; k < segs.length; k++) {
          var ll = segs[k].split(',');
          if (ll.length !== 2) continue;
          var lng = parseFloat(ll[0]);
          var lat = parseFloat(ll[1]);
          if (isNaN(lng) || isNaN(lat)) continue;
          points.push({ longitude: lng, latitude: lat });
        }
      }
      return points;
    });
}

module.exports = {
  searchPoi: searchPoi,
  walkingPoints: walkingPoints
};
