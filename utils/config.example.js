/**
 * 配置模板
 *
 * 用法：复制本文件为 utils/config.local.js，把下面三项换成自己的值。
 *
 * - ENDPOINT      推理服务地址。需在小程序后台「开发设置 → 服务器域名」加进 request 合法域名（必须 https）。
 * - ACCESS_KEY    服务的 publishable key。设计上可公开（同 Supabase anon key），
 *                 但会消耗你的模型额度，建议在服务端再加一层限额。
 * - AMAP_REST_KEY 高德「Web 服务」REST key，用于地名检索与步行路径规划。
 *                 该类型 key 无法绑定来源，泄漏会被盗刷配额；额度和安全边界可在高德控制台设置。
 *                 需把 https://restapi.amap.com 加进 request 合法域名。
 */

module.exports = {
  ENDPOINT: 'https://your-service.example.com',
  ACCESS_KEY: 'your_publishable_key',
  AMAP_REST_KEY: 'your_amap_web_service_key'
};
