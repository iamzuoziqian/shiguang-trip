/**
 * 缺字段兜底
 *
 * 模型偶尔会漏掉顶层字段（实测 hotels 漏掉的概率不低），提示词里写「必须全部出现」也未能消除——
 * 提示词是软的约束，超过一定长度后模型对具体某一条的遵守率就下来了。
 *
 * 所以这里用代码兜一层：缺了就单独补问一次。补问的提示词很短，模型几乎不会漏。
 * 抽成独立模块而不是写在页面里，是为了让测试能走同一条路——
 * 页面层的保底逻辑如果只有线上才跑得到，就等于没验证过。
 */

var llm = require('./llm');
var prompt = require('./prompt');

/**
 * 补齐住宿建议
 *
 * @param {Object} data AI 返回的行程对象，会被原地修改
 * @param {Object} req  用户请求参数
 * @param {Function} chat 形如 (userPrompt) => Promise<String> 的对话函数，由调用方注入
 * @return {Promise<Object>} 无论补没补上都会 resolve，不抛错
 */
function fillHotels(data, req, chat) {
  if (!data) return Promise.resolve(data);
  if (data.hotels && data.hotels.length) return Promise.resolve(data);
  if (typeof chat !== 'function') return Promise.resolve(data);

  return Promise.resolve(chat(prompt.buildHotelsPrompt(data, req)))
    .then(function (text) {
      var obj = llm.extractJson(text);
      if (obj && obj.hotels && obj.hotels.length) {
        data.hotels = obj.hotels;
      }
      return data;
    })
    .catch(function () {
      // 补不上就留空，页面会提示用户自己要求补。绝不编造住宿
      return data;
    });
}

module.exports = {
  fillHotels: fillHotels
};
