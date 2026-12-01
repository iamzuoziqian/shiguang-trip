/**
 * 全局配置
 *
 * 敏感配置（服务地址 / ACCESS_KEY / 高德 REST key）不入库。
 * 克隆后：复制 utils/config.example.js 为 utils/config.local.js，填入自己的值。
 * config.local.js 已在 .gitignore 中，不会被提交。
 *
 * - ACCESS_KEY 是云服务的 publishable key，设计上可公开（同 Supabase anon key），
 *   但会消耗模型额度，上线后建议在服务端再加一层限额。
 * - AMAP_REST_KEY 是「Web 服务」类型的 REST key，无法绑定来源，泄漏会被盗刷配额。
 */

var local = require('./config.local');

module.exports = {
  // 以下三项来自 utils/config.local.js（不入库）
  ENDPOINT: local.ENDPOINT,
  ACCESS_KEY: local.ACCESS_KEY,
  AMAP_REST_KEY: local.AMAP_REST_KEY,

  // 默认模型。
  // 实测（2026-10，2 天成都行程）：deepseek-v4-flash 约 6 秒出结果，
  // 而模型列表里第一个非纯推理模型（default）要 176 秒——差 30 倍。
  // 所以这里显式点名，不要靠 onlyReasoning 字段猜速度。
  // 想要更高质量可换 deepseek-v4-pro / kimi-k3-1，但会明显变慢。
  MODEL: 'deepseek-v4-flash',

  // 往返出行方式：从家到目的地、以及返程这一段
  // 去程和返程可以不一致，所以页面分两排选择；最后一项「其他」会展开自定义输入
  ARRIVALS: ['飞机', '高铁动车', '普通火车', '长途大巴', '轮船', '自驾'],

  // 当地出行方式：到了目的地以后，在市区内移动的方式（不含往返那一段）
  TRANSPORTS: ['地铁公交', '打车网约车', '自驾租车', '租电动车', '包车司导'],

  // 行程节奏，从松到紧
  PACES: ['轻松慢游', '适中', '紧凑高效'],

  // 旅行偏好
  PREFS: ['美食', '人文历史', '自然风光', '网红打卡', '亲子休闲', '购物', '摄影', '小众深度'],

  // 预算档位（元/人）
  BUDGET_TIERS: [
    { label: '1000 以内', value: '500 ~ 1000' },
    { label: '1000-2000', value: '1000 ~ 2000' },
    { label: '2000-5000', value: '2000 ~ 5000' },
    { label: '5000-10000', value: '5000 ~ 10000' },
    { label: '10000 以上', value: '10000 ~ 20000' }
  ],

  // 单人单次请求上限保护（防止误触连续生成）
  MAX_DAYS: 30,
  MAX_PEOPLE: 20,

  // 本地历史记录保留条数
  MAX_HISTORY: 20
};
