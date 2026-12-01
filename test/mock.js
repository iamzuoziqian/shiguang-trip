// 把 WXSS 转成浏览器可用的 CSS，并按 WXML 结构拼一个静态快照页，用于截图核对视觉。
// 只用于本地看效果，不参与小程序运行（project.config.json 已忽略 test 目录）。
// 用法：node test/mock.js [--custom] → 生成 test/mock.html 或 test/mock-custom.html
const fs = require('fs');
const path = require('path');

const ROOT = 'D:/shiguang-trip';
const OPEN = process.argv.includes('--custom');
const OUT = 'D:/shiguang-trip/test/mock' + (OPEN ? '-custom' : '') + '.html';

function toCss(file) {
  let s = fs.readFileSync(path.join(ROOT, file), 'utf8');
  // 750rpx = 375px
  s = s.replace(/(-?\d*\.?\d+)rpx/g, (_, n) => parseFloat(n) / 2 + 'px');
  s = s.replace(/(^|\n)page\s*\{/g, '$1body {');
  return s;
}

const chips = (list, on) =>
  list.map((t) => `<view class="chip${t === on ? ' on' : ''}">${t}</view>`).join('');

const customRow = (ph) =>
  OPEN ? `<view class="inline-row"><input class="fill-input" placeholder="${ph}"></view>` : '';

const ARRIVALS = ['飞机', '高铁动车', '普通火车', '长途大巴', '轮船', '自驾', '其他'];
const LOCAL = ['地铁公交', '打车网约车', '自驾租车', '租电动车', '包车司导', '其他'];

const prefs = ['美食', '人文历史', '自然风光', '网红打卡', '亲子休闲', '购物', '摄影', '小众深度']
  .map((t, i) => `<view class="chip${i < 2 ? ' on' : ''}">${t}</view>`)
  .join('');

const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
* { margin:0; padding:0; box-sizing:border-box; }
body { width: 375px; }
view, text { display: block; }
input, textarea { font-family: inherit; outline: none; border: none; background: transparent; }
${toCss('app.wxss')}
${toCss('pages/index/index.wxss')}
</style></head><body>
<div class="page">
  <view class="hdr">
    <view class="hdr-title">拾光旅行</view>
    <view class="hdr-sub">说个想去的地方，剩下的交给我</view>
  </view>

  <view class="group">
    <view class="card">
      <view class="row"><text class="row-label">目的地</text><input class="row-input" value="成都"></view>
      <view class="row"><text class="row-label">天数</text>
        <view class="stepper"><view class="step-btn">−</view><input class="step-val" value="3"><view class="step-btn">+</view></view>
      </view>
      <view class="row"><text class="row-label">人数</text>
        <view class="stepper"><view class="step-btn">−</view><input class="step-val" value="2"><view class="step-btn">+</view></view>
      </view>
      <view class="row"><text class="row-label">出发日期</text>
        <view class="row-picker"><view class="row-value on">2026/11/08 周日</view></view>
        <view class="row-clear">清除</view>
      </view>
    </view>
    <view class="group-foot">选填，会按每天的星期安排行程</view>
  </view>

  <view class="group">
    <view class="card">
      <view class="block">
        <view class="block-label">人均预算</view>
        <view class="chip-group">
          ${chips(['1000 以内', '1000-2000', '2000-5000', '5000-10000', '10000 以上'], '2000-5000')}
          <view class="chip">自定义</view>
        </view>
      </view>
      <view class="row"><text class="row-label">往返交通费</text><input class="row-input" placeholder="元/人，可留空"></view>
      <view class="row"><text class="row-label">住宿预算</text><input class="row-input" placeholder="元/人，可留空"></view>
    </view>
    <view class="group-foot">人均预算含往返交通与住宿</view>
  </view>

  <view class="group">
    <view class="card">
      <view class="block">
        <view class="block-label">去程</view>
        <view class="chip-group">${chips(ARRIVALS, OPEN ? '其他' : '高铁动车')}</view>
        ${customRow('例如：先飞再转高铁')}
      </view>
      <view class="block">
        <view class="block-label">返程</view>
        <view class="chip-group">${chips(['同去程'].concat(ARRIVALS), OPEN ? '飞机' : '同去程')}</view>
      </view>
      <view class="block">
        <view class="block-label">当地出行</view>
        <view class="chip-group">${chips(LOCAL, OPEN ? '其他' : '地铁公交')}</view>
        ${customRow('例如：租摩托、包船')}
      </view>
    </view>
    <view class="group-foot">去程和返程可以不一样；当地出行只算到达后的市内移动</view>
  </view>

  <view class="group">
    <view class="card">
      <view class="block">
        <view class="block-label">节奏</view>
        <view class="chip-group">${chips(['轻松慢游', '适中', '紧凑高效'], '适中')}</view>
      </view>
      <view class="block">
        <view class="block-label">偏好</view>
        <view class="chip-group">${prefs}</view>
      </view>
    </view>
  </view>

  <view class="group">
    <view class="card">
      <view class="block">
        <view class="block-label">小红书攻略</view>
        <textarea class="textarea" rows="2" placeholder="贴链接，或把攻略要点摘进来"></textarea>
      </view>
      <view class="block">
        <view class="block-label">补充说明</view>
        <textarea class="textarea" rows="2" placeholder="带老人、想看夜景、不吃辣、第一天下午才到…"></textarea>
      </view>
    </view>
  </view>

  <button class="btn-primary">生成我的行程</button>
  <view class="footnote">行程由 AI 生成，出行前请核对实际交通与开放时间</view>
</div>
</body></html>`;

fs.writeFileSync(OUT, html);
console.log('写好 ' + OUT);
