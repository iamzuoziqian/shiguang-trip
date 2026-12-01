/**
 * 本地行程存储
 * 用小程序本地缓存，一台设备一份，不做云同步（要跨设备再上云数据库）
 */

var config = require('./config');

var KEY = 'sg_trips_v1';

function list() {
  try {
    var arr = wx.getStorageSync(KEY);
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function save(trip) {
  var arr = list();
  // 同 id 覆盖，新记录放最前
  arr = arr.filter(function (t) {
    return t.id !== trip.id;
  });
  arr.unshift(trip);
  if (arr.length > config.MAX_HISTORY) arr = arr.slice(0, config.MAX_HISTORY);
  try {
    wx.setStorageSync(KEY, arr);
  } catch (e) {}
  return arr;
}

function remove(id) {
  var arr = list().filter(function (t) {
    return t.id !== id;
  });
  try {
    wx.setStorageSync(KEY, arr);
  } catch (e) {}
  return arr;
}

function get(id) {
  var arr = list();
  for (var i = 0; i < arr.length; i++) {
    if (arr[i].id === id) return arr[i];
  }
  return null;
}

function makeId() {
  return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

module.exports = {
  list: list,
  save: save,
  remove: remove,
  get: get,
  makeId: makeId
};
