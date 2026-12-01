/**
 * 预约必要性判断
 *
 * 【为什么不联网搜】
 * 实测同一场馆在不同来源上的说法互相矛盾，错误代价是用户白跑一趟：
 *   成都博物馆开放时间 —— 高德：周二至周四/周日 09:00-17:00、周五周六到 20:30；
 *                        同程：09:00-17:00；成博官网 2019 年须知：9:00-20:30
 *   三星堆营业状态 —— 同程写「今日不开放，明年 1 月 1 日开园」，纯错
 *   三星堆放票规则 —— 各攻略机构说法不一，官网只说"延时票 17:00 开始检票"
 * 而且小程序的 web 请求要走域名白名单，搜索结果页基本都进不来；能进的方式只有
 * 自建后端 + 搜索 API 密钥，那是给一个已经有可靠数据源的功能套一层更不可靠的东西。
 *
 * 【这里只做联网搜做不了的事】
 * 判断「这个地点是不是大概率要提前约票」——这是常识级的稳定事实，不需要联网。
 * 然后把权威入口交出去：高德 POI 自带的官方电话和官网（实测重点场馆 5/5 有电话）。
 * 用户拨过去问一句，比任何 AI 摘要都准。
 *
 * 【两条纪律】
 * 1. 只说"要不要预约"，不说"提前几天、几点放票"。后者逐年调整，写进代码就会变成过期信息。
 * 2. 拿不准一律往"建议确认"倒，绝不说"不用预约"。说错方向的代价不对称：
 *    多查一次只损失一分钟，少提醒一次可能白跑半天。
 */

// 全国范围须提前预约的重点场馆。
// 只记"需要预约"这个相对稳定的事实，不记放票时间、提前天数等易变细节。
var MUST_BOOK = [
  { k: ['故宫'], note: '现场不售当日票，须提前实名预约' },
  { k: ['国家博物馆'], note: '免费开放，须提前实名预约入馆' },
  { k: ['三星堆'], note: '须提前在线预约，现场仅办理优惠票' },
  { k: ['陕西历史博物馆', '陕历博'], note: '免费不免票，须提前预约' },
  { k: ['秦始皇帝陵', '兵马俑'], note: '须提前在线购票预约' },
  { k: ['莫高窟'], note: '须提前预约，正常票每日限额' },
  { k: ['布达拉宫'], note: '须提前预约，参观时段严格' },
  { k: ['南京博物院'], note: '免费开放，须提前预约' },
  { k: ['上海博物馆'], note: '免费开放，须提前预约' },
  { k: ['苏州博物馆'], note: '免费开放，须提前预约' },
  { k: ['成都博物馆'], note: '免费不免票，须提前预约' },
  { k: ['大熊猫'], note: '热门时段限流，建议提前购票' },
  { k: ['熊猫谷', '熊猫基地'], note: '热门时段限流，建议提前购票' },
  { k: ['湖南省博物馆', '湖南博物院'], note: '免费开放，须提前预约' },
  { k: ['河南博物院'], note: '免费开放，须提前预约' },
  { k: ['湖北省博物馆', '湖北省博物院'], note: '免费开放，须提前预约' },
  { k: ['广东省博物馆'], note: '免费开放，须提前预约' },
  { k: ['浙江省博物馆'], note: '免费开放，须提前预约' },
  { k: ['中国科学技术馆'], note: '须提前在线购票' },
  { k: ['上海科技馆'], note: '须提前在线购票' },
  { k: ['上海自然博物馆'], note: '须提前预约购票' },
  { k: ['首都博物馆'], note: '免费开放，须提前预约' },
  { k: ['军事博物馆'], note: '免费开放，须提前预约' },
  { k: ['大运河博物馆'], note: '须提前预约' },
  { k: ['南京大屠杀', '遇难同胞纪念馆'], note: '免费开放，须提前预约' },
  { k: ['国家版本馆'], note: '须提前预约' }
];

// 这些后缀命中的是场馆的配套设施，本身不需要预约，误报会让提示失去可信度
var NOISE = /咖啡|餐|茶|商店|文创|书店|停车|纪念品|出口|入口|售票|寄存|洗手间|卫生间|服务台|服务中心|游客中心|游客服务|咨询|导览|租借|医务|母婴|地铁|公交|车站$|机场$|酒店|宾馆|民宿/;

// 街区、公园、开放式景区：不设门禁或现场买票即可，可以明确提示无需预约
var OPEN_AREA = /步行街|老街|古街|巷|胡同|街区|广场$|公园$|湿地|湖$|海滩|海滨|沙滩|夜市|美食街|花海|草原|山区|古城$|古镇$|村落|村$|码头|观景台|栈道|步道|江边|河畔/;

// 场馆类：即使不在白名单，博物馆/美术馆免费实名预约也已是全国惯例
var VENUE = /博物馆|博物院|美术馆|展览馆|纪念馆|科技馆|陈列馆|艺术馆|图书馆|大剧院|音乐厅|剧院/;

/**
 * 判断一个地点要不要提前预约
 *
 * @param {String} name 地点名
 * @param {Object} poi  高德返回的原始 POI 摘要（type / keytag / tel / website），可为空
 * @param {Object} opts { isHotel:Boolean } 住宿类不参与判断
 * @return {Object} {
 *   level:   'must' | 'likely' | 'free' | 'none'   none 表示不作判断、不展示
 *   label:   展示用短标签
 *   note:    一句稳定事实说明
 *   tel:     官方电话（高德返回，可能带分号分隔多个）
 *   website: 官网（高德返回）
 * }
 */
function decide(name, poi, opts) {
  name = String(name || '');
  poi = poi || {};
  opts = opts || {};

  var tel = pickStr(poi.tel);
  var website = pickStr(poi.website);
  var base = { tel: tel, website: website };

  // 住宿类走订房，不是预约
  if (opts.isHotel) return out('none', '', '', base);

  // 配套设施不判断
  if (!name || NOISE.test(name)) return out('none', '', '', base);

  // 1) 白名单：强提示
  for (var i = 0; i < MUST_BOOK.length; i++) {
    var item = MUST_BOOK[i];
    for (var j = 0; j < item.k.length; j++) {
      if (name.indexOf(item.k[j]) >= 0) {
        return out('must', '需提前预约', item.note, base);
      }
    }
  }

  var type = pickStr(poi.type);
  var keytag = pickStr(poi.keytag);

  // 2) 场馆类：实名预约制是全国惯例，提示确认而不是给结论
  if (VENUE.test(name) || VENUE.test(type)) {
    return out('likely', '多数需预约', '此类场馆普遍实行实名预约，出发前请查官方渠道', base);
  }

  // 3) 开放式街区/公园：可以明确说不用预约
  if (OPEN_AREA.test(name) || OPEN_AREA.test(type)) {
    return out('free', '', '', base);
  }

  // 4) 高等级景区：旺季常需分时预约
  if (/5A|4A/.test(keytag) || /国家级景点|风景名胜/.test(type)) {
    return out('likely', '旺季或需预约', '热门景区旺季常实行分时预约，建议提前查看官方渠道', base);
  }

  // 5) 其余不作判断。宁可不说，也不要说错方向
  return out('none', '', '', base);
}

function out(level, label, note, base) {
  return {
    level: level,
    label: label,
    note: note,
    tel: base.tel || '',
    website: base.website || ''
  };
}

function pickStr(v) {
  if (Array.isArray(v)) return v.length ? String(v[0]) : '';
  return v == null ? '' : String(v).trim();
}

/** 电话号码可能形如 "4000293806;029-85253806"，取第一个用于拨号 */
function firstTel(tel) {
  var s = String(tel || '').split(/[;；,，\/]/)[0];
  return s.replace(/[^\d\-\+]/g, '').trim();
}

module.exports = {
  decide: decide,
  firstTel: firstTel,
  MUST_BOOK: MUST_BOOK
};
