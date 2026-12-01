// v7：构图收进内切圆（微信头像按圆形显示），另出圆形预览图验证
const { chromium } = require('C:/Users/zzq/.workbuddy/binaries/node/workspace/node_modules/playwright');
const path = require('path');
const DIR = 'D:/shiguang-trip/brand';

function roundedPath(pts, r) {
  const R = (n) => Math.round(n * 10) / 10;
  let d = `M ${R(pts[0][0])} ${R(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1];
    const [cx, cy] = pts[i];
    const [nx, ny] = pts[i + 1];
    const v1 = [px - cx, py - cy];
    const v2 = [nx - cx, ny - cy];
    const l1 = Math.hypot(...v1) || 1;
    const l2 = Math.hypot(...v2) || 1;
    const cut = Math.min(r, l1 * 0.45, l2 * 0.45);
    const a = [cx + (v1[0] / l1) * cut, cy + (v1[1] / l1) * cut];
    const b = [cx + (v2[0] / l2) * cut, cy + (v2[1] / l2) * cut];
    d += ` L ${R(a[0])} ${R(a[1])} Q ${R(cx)} ${R(cy)} ${R(b[0])} ${R(b[1])}`;
  }
  const last = pts[pts.length - 1];
  return d + ` L ${R(last[0])} ${R(last[1])}`;
}

// 所有主体元素控制在半径 430 以内（内切圆半径 512，留 82 的安全边）
const START = [258, 818];
const ROUTE = roundedPath([START, [420, 706], [600, 662], [730, 420]], 54);

const ART = `
  <rect width="1024" height="1024" fill="#F9F5EA"/>

  <path fill="none" stroke="#9BD3F7" stroke-width="74" stroke-linecap="round"
        d="M -60 700 C 200 748 350 600 560 604 C 740 608 840 496 1084 448"/>

  <rect x="702" y="96" width="176" height="116" rx="26" fill="#C0ECAC"/>
  <rect x="176" y="248" width="140" height="116" rx="26" fill="#C0ECAC"/>
  <rect x="606" y="742" width="118" height="92" rx="24" fill="#C0ECAC"/>
  <rect x="316" y="878" width="96" height="70" rx="20" fill="#C0ECAC"/>
  <circle cx="486" cy="200" r="46" fill="#C0ECAC"/>

  <g stroke="#FFFFFF" stroke-linecap="round" fill="none">
    <path d="M -40 150 C 320 132 700 176 1064 146" stroke-width="16"/>
    <path d="M -40 330 C 320 358 700 302 1064 332" stroke-width="20"/>
    <path d="M -40 494 L 1064 466" stroke-width="14"/>
    <path d="M -40 648 L 1064 606" stroke-width="18"/>
    <path d="M -40 838 C 320 862 700 800 1064 826" stroke-width="16"/>
    <path d="M 168 -40 C 196 320 136 700 176 1064" stroke-width="14"/>
    <path d="M 380 -40 L 348 1064" stroke-width="18"/>
    <path d="M 566 -40 C 586 320 542 700 574 1064" stroke-width="20"/>
    <path d="M 756 -40 L 724 1064" stroke-width="14"/>
    <path d="M 930 -40 C 950 320 908 700 940 1064" stroke-width="16"/>
    <path d="M -40 990 L 1064 636" stroke-width="22"/>
  </g>

  <path fill="none" stroke="#F6E3A6" stroke-width="32" stroke-linecap="round"
        d="M -40 282 C 260 314 420 246 660 274 C 850 296 960 256 1064 240"/>

  <path fill="none" stroke="#0A6BE8" stroke-width="26"
        stroke-linecap="round" stroke-linejoin="round" d="${ROUTE}"/>

  <circle cx="258" cy="818" r="30" fill="#FFFFFF"/>
  <circle cx="258" cy="818" r="17" fill="#0A6BE8"/>

  <path fill="#0A6BE8" fill-rule="evenodd"
        d="M 690 350 A 40 40 0 0 1 770 350 C 770 386 743 402 743 420
           L 717 420 C 717 402 690 386 690 350 Z
           M 730 350 m -16 0 a 16 16 0 1 0 32 0 a 16 16 0 1 0 -32 0 Z"/>`;

const square = (px) => `<!DOCTYPE html><html><head><style>
  html,body{margin:0;padding:0;background:#f2f2f7}svg{display:block;width:${px}px;height:${px}px}
  </style></head><body>
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${ART}</svg>
  </body></html>`;

// 圆形预览：模拟微信头像的圆形遮罩
const circleHtml = (px) => `<!DOCTYPE html><html><head><style>
  html,body{margin:0;padding:0;background:#f2f2f7;display:flex;align-items:center;justify-content:center;height:${px}px}
  .mask{width:${px}px;height:${px}px;border-radius:50%;overflow:hidden}
  svg{display:block;width:${px}px;height:${px}px}
  </style></head><body><div class="mask">
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${ART}</svg>
  </div></body></html>`;

(async () => {
  const b = await chromium.launch();
  for (const [px, tag] of [[40, '40'], [144, '144'], [288, '288'], [512, '512']]) {
    const p = await b.newPage({ viewport: { width: px, height: px }, deviceScaleFactor: 1 });
    await p.setContent(square(px));
    await p.screenshot({ path: path.join(DIR, `avatar-${tag}.png`) });
    await p.close();
  }
  for (const [px, tag] of [[256, 'circle-256'], [144, 'circle-144']]) {
    const p = await b.newPage({ viewport: { width: px, height: px }, deviceScaleFactor: 2 });
    await p.setContent(circleHtml(px));
    await p.screenshot({ path: path.join(DIR, `avatar-${tag}.png`) });
    await p.close();
  }
  await b.close();
  console.log('ok');
})();
