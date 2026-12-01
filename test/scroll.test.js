/**
 * 键盘遮挡计算的边界测试
 * 数据取自 iPhone 13（windowHeight 730，键盘 291）与 iPhone SE（windowHeight 555，键盘 216）两种典型值
 */
const { scrollDelta } = require('../utils/scroll');

let pass = 0;
let fail = 0;

function eq(name, actual, expect) {
  if (actual === expect) {
    pass += 1;
    console.log('  PASS  ' + name + '  (' + actual + ')');
  } else {
    fail += 1;
    console.log('  FAIL  ' + name + '  实际=' + actual + ' 期望=' + expect);
  }
}

const WIN = 730;
const KB = 291;
const VISIBLE = WIN - KB; // 439

console.log('=== 1. 输入框在键盘下方 → 必须往下滚 ===');
eq('底边 600，可见 439', scrollDelta(600, WIN, KB, 24), 185);
eq('底边刚好贴着键盘', scrollDelta(439, WIN, KB, 0), 0);
eq('底边超出 1px', scrollDelta(440, WIN, KB, 0), 1);

console.log('\n=== 2. 输入框已经在键盘上方 → 不要动 ===');
eq('底边 300', scrollDelta(300, WIN, KB, 24), 0);
eq('底边 100', scrollDelta(100, WIN, KB, 24), 0);

console.log('\n=== 3. 留白生效 ===');
eq('底边 439 留 24', scrollDelta(439, WIN, KB, 24), 24);
eq('底边 439 留 0', scrollDelta(439, WIN, KB, 0), 0);

console.log('\n=== 4. 异常输入 → 不滚，绝不产生负位移 ===');
eq('键盘高度 0（取不到）', scrollDelta(600, WIN, 0, 24), 0);
eq('键盘高度 undefined', scrollDelta(600, WIN, undefined, 24), 0);
eq('窗口高度 0', scrollDelta(600, 0, KB, 24), 0);
eq('bottom 为 NaN', scrollDelta(NaN, WIN, KB, 24), 0);
eq('bottom 为负', scrollDelta(-10, WIN, KB, 24), 0);
eq('margin 省略', scrollDelta(600, WIN, KB), 161);

console.log('\n=== 5. 小屏机型 ===');
eq('SE 底边 500，可见 339', scrollDelta(500, 555, 216, 24), 185);
eq('SE 底边 200，不动', scrollDelta(200, 555, 216, 24), 0);

console.log('\n' + (fail === 0 ? '全部通过 ✔  ' + pass + ' 项' : fail + ' 项失败 ✘  ' + pass + ' 项通过'));
process.exit(fail === 0 ? 0 : 1);
