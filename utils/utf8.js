/**
 * 流式 UTF-8 解码器
 *
 * 为什么必须要有这个：wx.request 的 onChunkReceived 回调拿到的是原始 ArrayBuffer，
 * 分块边界可能把一个汉字的 3 字节序列切成两半。直接对每块单独解码会在中文处出现乱码（）。
 * 这里保留未完成的字节尾部，等下一块拼上再解。
 */

function createUtf8Decoder() {
  var pending = [];

  return function decode(arrayBuffer) {
    var bytes = new Uint8Array(arrayBuffer);
    var all;

    if (pending.length) {
      all = new Uint8Array(pending.length + bytes.length);
      all.set(pending, 0);
      all.set(bytes, pending.length);
      pending = [];
    } else {
      all = bytes;
    }

    var out = [];
    var i = 0;
    var n = all.length;

    while (i < n) {
      var b = all[i];
      var need = 0;
      var cp = 0;

      if (b < 0x80) {
        out.push(String.fromCharCode(b));
        i += 1;
        continue;
      } else if ((b & 0xe0) === 0xc0) {
        need = 1;
        cp = b & 0x1f;
      } else if ((b & 0xf0) === 0xe0) {
        need = 2;
        cp = b & 0x0f;
      } else if ((b & 0xf8) === 0xf0) {
        need = 3;
        cp = b & 0x07;
      } else {
        // 非法起始字节，跳过
        i += 1;
        continue;
      }

      // 尾部字节不够，整段留到下一块
      if (i + need >= n) {
        pending = Array.prototype.slice.call(all.subarray(i));
        break;
      }

      var ok = true;
      for (var k = 1; k <= need; k++) {
        var cb = all[i + k];
        if ((cb & 0xc0) !== 0x80) {
          ok = false;
          break;
        }
        cp = (cp << 6) | (cb & 0x3f);
      }

      if (!ok) {
        i += 1;
        continue;
      }

      if (cp > 0xffff) {
        cp -= 0x10000;
        out.push(String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff)));
      } else {
        out.push(String.fromCharCode(cp));
      }

      i += need + 1;
    }

    return out.join('');
  };
}

module.exports = { createUtf8Decoder: createUtf8Decoder };
