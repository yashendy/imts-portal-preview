// مولّد رمز QR مضغوط ومكتفٍ ذاتياً (وضع البايتات، تصحيح أخطاء M، إصدارات 1-10)
// لا يحتاج أي مكتبة خارجية حتى يبقى متوافقاً مع سياسة أمان المحتوى (CSP).
// يدعم النصوص الطويلة مثل روابط المطابقة، ويستخدم قناعاً ثابتاً (0) وهو صالح وفق المواصفة.

const GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
(() => { let x = 1; for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11D; } for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]; })();
const gfMul = (a, b) => (a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0);

function rsGenerator(deg) {
  let poly = [1];
  for (let i = 0; i < deg; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) { next[j] ^= gfMul(poly[j], GF_EXP[i]); next[j + 1] ^= poly[j]; }
    poly = next;
  }
  return poly.reverse(); // ترتيب تنازلي: المعامل القائد 1 أولاً
}
function rsRemainder(data, deg) {
  const gen = rsGenerator(deg), rem = new Array(deg).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem.shift();
    rem.push(0);
    for (let i = 0; i < deg; i++) rem[i] ^= gfMul(gen[i + 1], factor);
  }
  return rem;
}

// [ecCodewordsPerBlock, [[blockCount, dataCodewordsPerBlock], ...]] لكل إصدار (مستوى M)
const VERSIONS = {
  1: [10, [[1, 16]]], 2: [16, [[1, 28]]], 3: [26, [[1, 44]]], 4: [18, [[2, 32]]],
  5: [24, [[2, 43]]], 6: [16, [[4, 27]]], 7: [18, [[4, 31]]], 8: [22, [[2, 38], [2, 39]]],
  9: [22, [[3, 36], [2, 37]]], 10: [26, [[4, 43], [1, 44]]],
};
const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };

export function qrMatrix(text) {
  const bytes = Array.from(new TextEncoder().encode(text));
  let version = 0;
  for (let v = 1; v <= 10; v++) {
    const capacity = VERSIONS[v][1].reduce((n, [c, d]) => n + c * d, 0);
    if (4 + 8 + bytes.length * 8 <= capacity * 8) { version = v; break; }
  }
  if (!version) throw new Error('النص أطول من سعة رمز QR المدعومة.');

  // ترميز البيانات
  const [ecLen, groups] = VERSIONS[version];
  const capacity = groups.reduce((n, [c, d]) => n + c * d, 0);
  const bits = [];
  const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  push(4, 4); push(bytes.length, 8);
  for (const b of bytes) push(b, 8);
  const limit = capacity * 8;
  push(0, Math.min(4, limit - bits.length));
  while (bits.length % 8) bits.push(0);
  const dataCws = [];
  for (let i = 0; i < bits.length; i += 8) dataCws.push(bits.slice(i, i + 8).reduce((n, b) => (n << 1) | b, 0));
  for (let pad = 0xEC; dataCws.length < capacity; pad ^= 0xEC ^ 0x11) dataCws.push(pad);

  // تقسيم الكتل وتصحيح الأخطاء ثم التشابك
  const blocks = [];
  let off = 0;
  for (const [count, dcw] of groups) for (let i = 0; i < count; i++) {
    const d = dataCws.slice(off, off + dcw); off += dcw;
    blocks.push({ d, e: rsRemainder(d, ecLen) });
  }
  const maxD = Math.max(...blocks.map(b => b.d.length));
  const cws = [];
  for (let i = 0; i < maxD; i++) for (const b of blocks) if (i < b.d.length) cws.push(b.d[i]);
  for (let i = 0; i < ecLen; i++) for (const b of blocks) cws.push(b.e[i]);

  // المصفوفة وأنماط الوظائف
  const size = version * 4 + 17;
  const mod = Array.from({ length: size }, () => new Array(size).fill(null)); // null=بيانات لاحقاً
  const set = (r, c, v) => { mod[r][c] = v ? 1 : 0; };
  const finder = (r, c) => {
    for (let i = -1; i < 8; i++) for (let j = -1; j < 8; j++) {
      const rr = r + i, cc = c + j;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      const on = i >= 0 && i < 7 && j >= 0 && j < 7 && (i % 6 === 0 || j % 6 === 0 || (i >= 2 && i <= 4 && j >= 2 && j <= 4));
      set(rr, cc, on);
    }
  };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const aligns = ALIGN[version];
  for (let ai = 0; ai < aligns.length; ai++) for (let aj = 0; aj < aligns.length; aj++) {
    // يُستثنى فقط المراكز الثلاثة الواقعة داخل مربعات الكشف في الزوايا
    if ((ai === 0 && aj === 0) || (ai === 0 && aj === aligns.length - 1) || (ai === aligns.length - 1 && aj === 0)) continue;
    const r = aligns[ai], c = aligns[aj];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) set(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
  }
  // وحدات معلومات النسق (تُملأ بعد إخفاء البيانات)
  for (let i = 0; i < 9; i++) { if (mod[8][i] === null) set(8, i, 0); if (mod[i][8] === null) set(i, 8, 0); }
  for (let i = 0; i < 8; i++) { set(8, size - 1 - i, 0); set(size - 1 - i, 8, 0); }
  set(size - 8, 8, 1); // الوحدة الداكنة الثابتة
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1F25);
    const info = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = (info >> i) & 1;
      set(Math.floor(i / 3), size - 11 + (i % 3), bit);
      set(size - 11 + (i % 3), Math.floor(i / 3), bit);
    }
  }

  // وضع البيانات مع قناع 0 ((r+c) زوجي)
  let bitIdx = 0, upward = true;
  const stream = [];
  for (const cw of cws) for (let i = 7; i >= 0; i--) stream.push((cw >>> i) & 1);
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let i = 0; i < size; i++) {
      const r = upward ? size - 1 - i : i;
      for (const c of [col, col - 1]) {
        if (mod[r][c] !== null) continue;
        const bit = bitIdx < stream.length ? stream[bitIdx++] : 0;
        set(r, c, bit ^ (((r + c) % 2 === 0) ? 1 : 0));
      }
    }
    upward = !upward;
  }

  // معلومات النسق: مستوى M (00) + قناع 0، مع بتات BCH (15,5)
  let frem = 0; // بيانات النسق = 0b00000 (مستوى M وقناع 0)
  for (let i = 0; i < 10; i++) frem = (frem << 1) ^ (((frem >> 9) & 1) ? 0x537 : 0);
  const fmt = ((0 << 10) | frem) ^ 0x5412;
  const fmtBits = i => (fmt >>> i) & 1;
  for (let i = 0; i < 6; i++) set(i, 8, fmtBits(i));
  set(7, 8, fmtBits(6)); set(8, 8, fmtBits(7)); set(8, 7, fmtBits(8));
  for (let i = 9; i < 15; i++) set(8, 14 - i, fmtBits(i));
  for (let i = 0; i < 8; i++) set(8, size - 1 - i, fmtBits(i));
  for (let i = 8; i < 15; i++) set(size - 15 + i, 8, fmtBits(i));
  set(size - 8, 8, 1);
  return mod;
}

// يرسم الرمز على canvas ويعيد data URI (PNG)
export function qrDataUri(text, scale = 8, quiet = 4) {
  const m = qrMatrix(text), size = m.length, dim = (size + quiet * 2) * scale;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = dim;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, dim, dim);
  ctx.fillStyle = '#16232e';
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++)
    if (m[r][c]) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
  return canvas.toDataURL('image/png');
}
