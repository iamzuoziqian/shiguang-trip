// 用 Playwright 截取静态快照，用于核对首页视觉（不参与小程序运行）
const { chromium } = require('C:/Users/zzq/.workbuddy/binaries/node/workspace/node_modules/playwright');

async function shoot(file, tag, scrolls) {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2 });
  await p.goto('file:///' + file);
  await p.waitForTimeout(400);
  for (const [i, y] of scrolls.entries()) {
    await p.evaluate((v) => window.scrollTo(0, v), y);
    await p.waitForTimeout(200);
    await p.screenshot({ path: 'D:/shiguang-trip/test/shot-' + tag + '-' + i + '.png' });
  }
  await b.close();
}

(async () => {
  await shoot('D:/shiguang-trip/test/mock.html', 'a', [0, 820, 99999]);
  await shoot('D:/shiguang-trip/test/mock-custom.html', 'b', [660]);
  console.log('截图完成');
})();
