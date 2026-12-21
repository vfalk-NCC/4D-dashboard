// Förlustfri PNG (png-compact.js): samma pixlar som canvasen, mindre fil än canvas.toBlob, RGB utan alfa och RGBA med alfa.
const { chromium } = require('playwright'); const fs = require('fs'), http = require('http'), path = require('path');
const srv = http.createServer((q, r) => { if (q.url === '/p.js') { r.writeHead(200, { 'Content-Type': 'application/javascript' }); return r.end(fs.readFileSync(path.join(__dirname, '..', 'docs', 'png-compact.js'))); } r.writeHead(200, { 'Content-Type': 'text/html' }); r.end('<script src="/p.js"></script>'); }).listen(8982);
(async () => { const b = await chromium.launch(); const p = await b.newPage(); await p.goto('http://localhost:8982/');
  for (const alpha of [false, true]) {
    const r = await p.evaluate(async alpha => { const c = document.createElement('canvas'); c.width = 1501; c.height = 977; const x = c.getContext('2d');
      x.fillStyle = '#eceeef'; if (!alpha) x.fillRect(0, 0, c.width, c.height); let s = 3; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
      for (let i = 0; i < 900; i++) { x.fillStyle = `hsla(${rnd() * 360},60%,50%,${alpha ? 0.6 : 1})`; x.beginPath(); x.moveTo(rnd() * 1501, rnd() * 977); x.lineTo(rnd() * 1501, rnd() * 977); x.lineTo(rnd() * 1501, rnd() * 977); x.fill(); x.stroke(); }
      x.font = '14px sans-serif'; for (let i = 0; i < 200; i++) x.fillText('Lägesbild ' + i, rnd() * 1400, rnd() * 977);
      const std = await new Promise(r => c.toBlob(r, 'image/png')), cp = await pngCompact(c);
      const bm = await createImageBitmap(cp, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), d = new OffscreenCanvas(bm.width, bm.height), y = d.getContext('2d'); y.drawImage(bm, 0, 0);
      const A = x.getImageData(0, 0, c.width, c.height).data, B = y.getImageData(0, 0, c.width, c.height).data; let diff = 0; for (let i = 0; i < A.length; i++) diff = Math.max(diff, Math.abs(A[i] - B[i]));
      const head = new Uint8Array(await cp.slice(0, 32).arrayBuffer()); return { std: std.size, cp: cp.size, diff, w: bm.width, h: bm.height, colorType: head[25] }; }, alpha);
    console.log(alpha ? 'RGBA' : 'RGB', JSON.stringify(r));
    if (r.w !== 1501 || r.h !== 977) throw new Error('storlek'); if (r.diff > (alpha ? 1 : 0)) throw new Error('pixlarna skiljer: ' + r.diff);
    if (r.colorType !== (alpha ? 6 : 2)) throw new Error('färgtyp ' + r.colorType); if (!alpha && !(r.cp < r.std)) throw new Error('inte mindre');
  }
  console.log('OK test_png_compact'); await b.close(); srv.close(); })().catch(e => { console.error('FEL:', e.message); process.exit(1); });
