/**
 * 键盘遮挡计算
 *
 * 微信在 tabBar 页面里弹键盘时，页面可视区被压成「windowHeight − 键盘高度」，
 * 而 tabBar 还钉在屏幕底部。系统自带的 adjust-position 只保证光标在键盘上方，
 * 不知道 tabBar 还压着一截，所以最后一个输入框经常被挡住。
 *
 * 这里把判断抽成纯函数，方便单独测边界。
 */

/**
 * @param {number} bottom 输入框底边相对视口的位置（boundingClientRect.bottom）
 * @param {number} winH   页面可视高度（wx.getSystemInfoSync().windowHeight）
 * @param {number} kbH    键盘高度；取不到时为 0
 * @param {number} margin 输入框底边与键盘之间想留的空隙，单位 px
 * @return {number} 需要向下滚动的距离；0 表示当前已经看得见，不用滚
 */
function scrollDelta(bottom, winH, kbH, margin) {
  if (!(kbH > 0)) return 0;
  if (!(winH > 0)) return 0;
  if (!(bottom >= 0)) return 0;

  var visible = winH - kbH;
  var delta = bottom + (margin || 0) - visible;
  return delta > 0 ? delta : 0;
}

module.exports = {
  scrollDelta: scrollDelta
};
