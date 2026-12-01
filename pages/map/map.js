var amap = require('../../utils/amap');

var app = getApp();

Page({
  data: {
    day: 1,
    theme: '',
    spots: [],
    center: { latitude: 39.90923, longitude: 116.397428 },
    scale: 12,
    markers: [],
    polyline: [],
    includePoints: [],
    routeState: 'idle' // idle | loading | done
  },

  onLoad(options) {
    this.alive = true;
    var data = app.globalData.mapData;
    if (!data || !data.spots || data.spots.length < 2) {
      wx.showToast({ title: '路线数据缺失', icon: 'none' });
      setTimeout(function () {
        wx.navigateBack();
      }, 800);
      return;
    }

    this.spots = data.spots;

    var markers = this.buildMarkers(data.spots);
    var includePoints = data.spots.map(function (sp) {
      return { latitude: sp.lat, longitude: sp.lng };
    });

    this.setData(
      {
        day: data.day || 1,
        theme: data.theme || '',
        spots: data.spots,
        center: { latitude: data.spots[0].lat, longitude: data.spots[0].lng },
        markers: markers,
        includePoints: includePoints,
        // 先给一条直线兜底，步行路线回来后替换
        polyline: this.straightLine(data.spots)
      },
      function () {
        this.mapCtx = wx.createMapContext('tripMap', this);
      }
    );

    this.buildWalkingRoute(data.spots);
  },

  onUnload() {
    this.alive = false;
  },

  /* ---------- marker ---------- */

  buildMarkers(spots) {
    return spots.map(function (sp, i) {
      return {
        id: i + 1,
        latitude: sp.lat,
        longitude: sp.lng,
        label: {
          content: String(i + 1),
          color: '#ffffff',
          fontSize: 11,
          bgColor: '#2f6fed',
          padding: 4,
          borderRadius: 10,
          textAlign: 'center',
          anchorX: -13,
          anchorY: -32
        },
        callout: {
          content: (sp.time ? sp.time + ' ' : '') + sp.name,
          color: '#1f2329',
          fontSize: 12,
          borderRadius: 6,
          padding: 8,
          bgColor: '#ffffff',
          display: i === 0 ? 'ALWAYS' : 'BYCLICK'
        }
      };
    });
  },

  /* ---------- 路线 ---------- */

  straightLine(spots) {
    return [
      {
        points: spots.map(function (sp) {
          return { latitude: sp.lat, longitude: sp.lng };
        }),
        color: '#2f6fedcc',
        width: 5,
        arrowLine: true,
        borderColor: '#ffffff',
        borderWidth: 1
      }
    ];
  },

  buildWalkingRoute(spots) {
    var self = this;
    var merged = [];

    this.setData({ routeState: 'loading' });

    function seg(k) {
      if (!self.alive || k >= spots.length - 1) {
        self.setData({ routeState: 'done' });
        return;
      }

      amap.walkingPoints(spots[k], spots[k + 1]).then(function (pts) {
        if (!self.alive) return;

        if (pts && pts.length) {
          merged = merged.concat(pts);
        } else {
          // 两段兜底：直接两点连线
          merged.push({ latitude: spots[k].lat, longitude: spots[k].lng });
          merged.push({ latitude: spots[k + 1].lat, longitude: spots[k + 1].lng });
        }

        self.setData({
          polyline: [
            {
              points: merged.slice(),
              color: '#2f6fed',
              width: 5,
              arrowLine: true,
              borderColor: '#ffffff',
              borderWidth: 1
            }
          ]
        });

        seg(k + 1);
      });
    }

    seg(0);
  },

  /* ---------- 交互 ---------- */

  onMarkerTap(e) {
    var idx = Number(e.detail.markerId) - 1;
    this.focusSpot(idx);
  },

  onTapSpot(e) {
    var idx = Number(e.currentTarget.dataset.idx);
    this.focusSpot(idx);
  },

  focusSpot(idx) {
    var sp = this.spots[idx];
    if (!sp) return;

    // include-points 会强制把视野拉回全景，跳转前必须清掉
    this.setData({
      includePoints: [],
      center: { latitude: sp.lat, longitude: sp.lng },
      scale: 15,
      markers: this.buildMarkers(this.spots).map(function (m, i) {
        if (i === idx) {
          m.callout = Object.assign({}, m.callout, { display: 'ALWAYS' });
        }
        return m;
      })
    });

    if (this.mapCtx && this.mapCtx.moveToLocation) {
      try {
        this.mapCtx.moveToLocation({
          latitude: sp.lat,
          longitude: sp.lng
        });
      } catch (err) {}
    }
  }
});
