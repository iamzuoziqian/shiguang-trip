/**
 * 流式解析离线测试
 *
 * 目标：验证 llm.js + utf8.js 在小程序 onChunkReceived 的分块回调下不丢字、不乱码。
 * 关键风险是中文 UTF-8 三字节序列被 chunk 边界切断。
 *
 * 跑法：node test/stream.test.js
 */

const fs = require('fs');
const path = require('path');

const SSE = fs.readFileSync(path.join(__dirname, 'fixtures/sse_sample.txt'), 'utf8');

/** 从 SSE 文本里按协议取出期望的完整内容 */
function expectedText(sseText) {
  let out = '';
  for (const rawLine of sseText.split('\n')) {
    const line = rawLine.replace(/\r$/, '').trim();
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (payload === '[DONE]') break;
    try {
      const json = JSON.parse(payload);
      const d = json.choices && json.choices[0] && json.choices[0].delta;
      if (d && d.content) out += d.content;
    } catch (e) {}
  }
  return out;
}

/** 把字符串按指定字节数切块，模拟网络分块 */
function chunkBytes(text, size) {
  const buf = Buffer.from(text, 'utf8');
  const chunks = [];
  for (let i = 0; i < buf.length; i += size) {
    const slice = buf.subarray(i, Math.min(i + size, buf.length));
    // 转成真正的 ArrayBuffer（小程序 res.data 的类型）
    chunks.push(slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength));
  }
  return chunks;
}

const EXPECTED = expectedText(SSE);

function installWx(chunkSize) {
  global.wx = {
    request(opt) {
      let chunkCb = null;

      const task = {
        onChunkReceived(cb) {
          chunkCb = cb;
        },
        abort() {}
      };

      if (String(opt.url).endsWith('/models')) {
        setTimeout(() => {
          opt.success && opt.success({ statusCode: 200, data: [{ id: 'test-model', disabled: false }] });
        }, 0);
        return task;
      }

      setTimeout(() => {
        const chunks = chunkBytes(SSE, chunkSize);
        for (const c of chunks) {
          if (chunkCb) chunkCb({ data: c });
        }
        // 真实环境里 success 也会在流结束后触发
        opt.success && opt.success({ statusCode: 200, data: '' });
      }, 5);

      return task;
    }
  };
}

function run(chunkSize) {
  return new Promise((resolve, reject) => {
    installWx(chunkSize);
    // config 里缓存的 model 会跨用例复用，先清掉
    delete require.cache[require.resolve('../utils/llm')];
    delete require.cache[require.resolve('../utils/utf8')];
    delete require.cache[require.resolve('../utils/config')];
    const llm = require('../utils/llm');

    llm.streamChat({
      messages: [{ role: 'user', content: 'test' }],
      onDelta() {},
      onDone(text) {
        resolve(text);
      },
      onError(err) {
        reject(err);
      }
    });
  });
}

(async () => {
  const sizes = [1, 2, 3, 5, 7, 13, 64, 512, 100000];
  let failed = 0;

  console.log('期望内容：' + EXPECTED);
  console.log('长度：' + EXPECTED.length + ' 字\n');

  for (const size of sizes) {
    try {
      const got = await run(size);
      const ok = got === EXPECTED;
      if (!ok) failed++;
      console.log(
        (ok ? '  PASS' : '  FAIL') +
          '  chunk=' +
          String(size).padStart(6) +
          ' 字节  → 得到 ' +
          got.length +
          ' 字' +
          (ok ? '' : '\n      实际：' + JSON.stringify(got))
      );
    } catch (e) {
      failed++;
      console.log('  FAIL  chunk=' + size + '  异常：' + e.message);
    }
  }

  // 额外校验：解析出的 JSON 能正常还原中文
  try {
    const llmMod = require('../utils/llm');
    const obj = llmMod.extractJson(EXPECTED);
    const cityOk = obj && obj.city === '成都';
    const spotOk = obj && obj.days && obj.days[0].spots[0] === '宽窄巷子';
    console.log('\nJSON 解析：city=' + (obj && obj.city) + '  spot0=' + (obj && obj.days && obj.days[0].spots[0]));
    if (!cityOk || !spotOk) {
      failed++;
      console.log('  FAIL 中文还原不正确');
    } else {
      console.log('  PASS 中文还原正确');
    }
  } catch (e) {
    failed++;
    console.log('  FAIL JSON 解析异常：' + e.message);
  }

  console.log('\n' + (failed === 0 ? '全部通过 ✔' : failed + ' 项失败 ✘'));
  process.exit(failed === 0 ? 0 : 1);
})();
