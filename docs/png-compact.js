/* Förlustfri, mindre PNG (Victor 2026-12-21: "komprimera bilden vid nedsparning utan avkall på upplösning och kvalitet").
   canvas.toBlob("image/png") sparar alltid RGBA med enkel filtrering. Här: RGB när bilden saknar genomskinlighet (en fjärdedel mindre data),
   bästa radfilter per rad (PNG:s None/Sub/Up/Average/Paeth, minsta summa) och webbläsarens egen zlib (CompressionStream "deflate").
   Pixlarna blir exakt desamma – bara filen blir mindre (typiskt 40–60 % mindre för lägesbilder). */
const PNGC_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function pngcCrc(parts) { let c = 0xffffffff; parts.forEach(u => { for (let i = 0; i < u.length; i++) c = PNGC_CRC[(c ^ u[i]) & 0xff] ^ (c >>> 8); }); return (c ^ 0xffffffff) >>> 0; }
function pngcChunk(type, data) {
  const head = new Uint8Array(8), tb = new TextEncoder().encode(type); new DataView(head.buffer).setUint32(0, data.length); head.set(tb, 4);
  const crc = new Uint8Array(4); new DataView(crc.buffer).setUint32(0, pngcCrc([tb, data])); return [head, data, crc];
}
/* canvas → Blob (image/png). onStep(andel 0–1) för förlopp. */
async function pngCompact(canvas, onStep) {
  if (typeof CompressionStream === "undefined") return await new Promise(r => canvas.toBlob(r, "image/png"));
  const W = canvas.width, H = canvas.height, ctx = canvas.getContext("2d", { willReadFrequently: true });
  const band = Math.max(1, Math.floor(4e6 / W)); // rader per läsning (~16 MB åt gången)
  let alpha = false;
  for (let y0 = 0; y0 < H && !alpha; y0 += band) { const d = ctx.getImageData(0, y0, W, Math.min(band, H - y0)).data; for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) { alpha = true; break; } }
  const bpp = alpha ? 4 : 3, rl = W * bpp, cs = new CompressionStream("deflate"), wr = cs.writable.getWriter(), out = [];
  const reading = (async () => { const rd = cs.readable.getReader(); for (;;) { const { value, done } = await rd.read(); if (done) break; out.push(value); } })();
  let prev = new Uint8Array(rl), cur = new Uint8Array(rl); const cand = [0, 1, 2, 3, 4].map(() => new Uint8Array(rl + 1));
  for (let y0 = 0; y0 < H; y0 += band) {
    const h = Math.min(band, H - y0), d = ctx.getImageData(0, y0, W, h).data, buf = new Uint8Array(h * (rl + 1));
    for (let y = 0; y < h; y++) {
      const s = y * W * 4; if (alpha) cur.set(d.subarray(s, s + rl)); else for (let x = 0, i = s, j = 0; x < W; x++, i += 4, j += 3) { cur[j] = d[i]; cur[j + 1] = d[i + 1]; cur[j + 2] = d[i + 2]; }
      let best = 0, bs = Infinity;
      for (let f = 0; f < 5; f++) {
        const o = cand[f]; o[0] = f; let sum = 0;
        for (let i = 0; i < rl; i++) {
          const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
          let p; if (f === 0) p = 0; else if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1; else { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
          const v = (cur[i] - p) & 0xff; o[i + 1] = v; sum += v < 128 ? v : 256 - v; if (sum >= bs) break;
        }
        if (sum < bs) { bs = sum; best = f; }
      }
      buf.set(cand[best], y * (rl + 1)); const t = prev; prev = cur; cur = t;
    }
    await wr.write(buf); if (onStep) onStep(Math.min(1, (y0 + h) / H)); await new Promise(r => setTimeout(r, 0));
  }
  await wr.close(); await reading;
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer); dv.setUint32(0, W); dv.setUint32(4, H); ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2;
  let n = 0; out.forEach(u => { n += u.length; }); const z = new Uint8Array(n); n = 0; out.forEach(u => { z.set(u, n); n += u.length; });
  return new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ...pngcChunk("IHDR", ihdr), ...pngcChunk("IDAT", z), ...pngcChunk("IEND", new Uint8Array(0))], { type: "image/png" });
}
