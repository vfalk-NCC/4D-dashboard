// Högupplöst foto ur TC (Victor 2026-12-21): rutor med vriden kamera / smalare synfält sätts ihop till N× bild.
// En låtsas-TC ritar en riktig 3D-scen (lådor) med TC:s kamerakonvention (kvaternion: X = −höger, Y = upp, Z = framåt).
// Den hopsatta bilden jämförs med facit: samma scen ritad direkt i N× storlek.
const { chromium } = require('playwright');
const path = require('path'), http = require('http'), fs = require('fs');
const DOCS = path.join(__dirname, '..', 'docs'), PORT = 8977;
const fail = m => { throw new Error(m); };
const HOST = `<!doctype html><meta charset="utf-8"><body><script>
// Scen: 120 lådor i SWEREF-liknande koordinater, olika färger
const O = { x: 169200, y: 7456780, z: 480 }, boxes = []; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < 120; i++) { const x = O.x - 60 + rnd() * 120, y = O.y - 60 + rnd() * 120, w = 2 + rnd() * 8, d = 2 + rnd() * 8, h = 2 + rnd() * 25; boxes.push({ x, y, w, d, h, c: 'hsl(' + Math.floor(rnd() * 360) + ',70%,' + Math.floor(35 + rnd() * 35) + '%)' }); }
const qrot = (q, v) => { const { x, y, z, w } = q, ix = w * v.x + y * v.z - z * v.y, iy = w * v.y + z * v.x - x * v.z, iz = w * v.z + x * v.y - y * v.x, iw = -x * v.x - y * v.y - z * v.z; return { x: ix * w + iw * -x + iy * -z - iz * -y, y: iy * w + iw * -y + iz * -x - ix * -z, z: iz * w + iw * -z + ix * -y - iy * -x }; };
window.__axis = 'h'; window.__orthoMode = 'h2';
function render(cam, W, H) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H); x.fillStyle = '#e8ecef'; x.fillRect(0, 0, W, H);
  const q = cam.quaternion, X = qrot(q, { x: 1, y: 0, z: 0 }), r = { x: -X.x, y: -X.y, z: -X.z }, u = qrot(q, { x: 0, y: 1, z: 0 }), f = qrot(q, { x: 0, y: 0, z: 1 }), p = cam.position;
  const ortho = cam.projectionType === 'ortho', F = window.__axis === 'h' ? (W / 2) / Math.tan(cam.fieldOfView * Math.PI / 360) : (H / 2) / Math.tan(cam.fieldOfView * Math.PI / 360);
  const kpx = window.__orthoMode === 'h2' ? H / (2 * cam.orthoSize) : W / cam.orthoSize;
  const proj = P => { const d = { x: P.x - p.x, y: P.y - p.y, z: P.z - p.z }, zz = d.x * f.x + d.y * f.y + d.z * f.z, xr = d.x * r.x + d.y * r.y + d.z * r.z, yu = d.x * u.x + d.y * u.y + d.z * u.z; return ortho ? [W / 2 + xr * kpx, H / 2 - yu * kpx, zz] : [W / 2 + F * xr / zz, H / 2 - F * yu / zz, zz]; };
  const faces = [];
  boxes.forEach(b => { const v = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]].map(([a, bb, cc]) => ({ x: b.x + a * b.w, y: b.y + bb * b.d, z: O.z + cc * b.h }));
    [[0,1,5,4,0.85],[1,2,6,5,0.7],[2,3,7,6,0.6],[3,0,4,7,0.75],[4,5,6,7,1]].forEach(([a, bb, cc, dd, sh]) => { const pts = [a, bb, cc, dd].map(i => proj(v[i])); if (pts.some(t => t[2] <= 0.1)) return; faces.push({ pts, z: pts.reduce((s, t) => s + t[2], 0) / 4, c: b.c, sh }); }); });
  faces.sort((a, b) => b.z - a.z).forEach(fc => { x.beginPath(); fc.pts.forEach((t, i) => i ? x.lineTo(t[0], t[1]) : x.moveTo(t[0], t[1])); x.closePath(); x.fillStyle = fc.c; x.fill(); x.globalAlpha = 1 - fc.sh; x.fillStyle = '#000'; x.fill(); x.globalAlpha = 1; x.strokeStyle = '#222'; x.lineWidth = 1; x.stroke(); });
  if (window.__gizmo !== false) { x.fillStyle = '#f00'; x.fillRect(W - 40, H - 40, 34, 34); }
  return c;
}
let CUR = null; window.__sets = 0;
window.API = { viewer: {
  getCamera: async () => JSON.parse(JSON.stringify(CUR)),
  setCamera: async c => { window.__sets++; CUR = JSON.parse(JSON.stringify(c)); },
  getSnapshot: async () => render(CUR, window.__W || 900, window.__H || 560).toDataURL('image/png') } };
window.__setCur = c => { CUR = c; }; window.__render = render;
window.modelToast = t => { window.__toast = t; };
async function vidSnapshot() { let s = await API.viewer.getSnapshot(); return await (await fetch(s)).blob(); }
</script><script src="/photo-bubbles.js"></script><script src="/photo-hires.js"></script>`;
(async () => {
  const server = http.createServer((q, r) => { const u = q.url.split('?')[0]; if (u === '/host.html') { r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end(HOST); }
    fs.readFile(path.join(DOCS, u), (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': 'application/javascript' }); r.end(d); } }); }).listen(PORT);
  const browser = await chromium.launch();
  const page = await browser.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Högupplöst/.test(m.text())) console.log('  [sida]', m.text()); });
  await page.goto(`http://localhost:${PORT}/host.html`);
  // Riktig TC-kamera (Victors vy v.46), flyttad till scenen
  const cam = { position: { x: 169228.38389365745, y: 7456779.607330848, z: 520.7592345321386 }, lookAt: { x: 169227.47890610452, y: 7456779.365031773, z: 520.4095365379242 }, upDirection: { x: -0.33780019763103153, y: -0.09044176932188774, z: 0.9368624834213201 }, quaternion: { x: -0.651683969079864, y: 0.5001569769098098, z: 0.34717270789228055, w: -0.4523517589083703 }, pitch: 1.2135476012654187, yaw: 1.8323981617781617, projectionType: 'perspective', fieldOfView: 60, orthoSize: 130.2 };
  const run = (c, N, opts) => page.evaluate(async ([c, N, o]) => {
    Object.assign(window, o); if (o.clearCal) localStorage.removeItem('4ddash-phb-hrcal'); window.__setCur(JSON.parse(JSON.stringify(c)));
    const t0 = performance.now(), r = await phrSnapshot(c, N); const ms = performance.now() - t0;
    const W = window.__W || 900, H = window.__H || 560, img = r.img instanceof Blob ? await createImageBitmap(r.img) : r.img;
    const a = document.createElement('canvas'); a.width = img.width; a.height = img.height; a.getContext('2d').drawImage(img, 0, 0);
    window.__gizmo = false; const ref = window.__render(c, img.width, img.height); window.__gizmo = true;
    const A = a.getContext('2d').getImageData(0, 0, a.width, a.height).data, B = ref.getContext('2d').getImageData(0, 0, a.width, a.height).data; let s = 0, n = 0, big = 0;
    for (let i = 0; i < A.length; i += 4 * 7) { const d = (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2])) / 3; s += d; n++; if (d > 60) big++; }
    // TC-kameran ska stå där den stod
    const back = await API.viewer.getCamera(); const camBack = Math.abs(back.position.x - c.position.x) < 1e-6 && Math.abs((back.fieldOfView || 0) - (c.fieldOfView || 0)) < 1e-9 && (back.orthoSize || 0) === (c.orthoSize || 0);
    // gizmo (röd ruta) får inte finnas i bilden
    let red = 0; for (let i = 0; i < A.length; i += 4 * 3) if (A[i] > 230 && A[i + 1] < 30 && A[i + 2] < 30) red++;
    return { n: r.n, note: r.note, w: img.width, h: img.height, mad: s / n, bigFrac: big / n, red, camBack, ms: Math.round(ms), cal: localStorage.getItem('4ddash-phb-hrcal'), sets: window.__sets };
  }, [c, N, opts || {}]);
  const check = (name, r, N, W, H) => { console.log(name, JSON.stringify(r));
    if (r.n !== N) fail(name + ': fick ' + r.n + '× ' + r.note); if (r.w !== W * N || r.h !== H * N) fail(name + ': storlek');
    if (!(r.mad < 3.5) || !(r.bigFrac < 0.02)) fail(name + ': stämmer inte med facit'); if (r.red) fail(name + ': navigeringskuben kom med'); if (!r.camBack) fail(name + ': kameran kom inte tillbaka'); };
  check('persp 3× vågrätt fov (mäts)', await run(cam, 3, { __axis: 'h', clearCal: true }), 3, 900, 560);
  check('persp 2× (sparad mätning)', await run(cam, 2, { __axis: 'h' }), 2, 900, 560);
  check('persp 4× lodrätt fov (mäts)', await run(cam, 4, { __axis: 'v', clearCal: true }), 4, 900, 560);
  const camO = { ...cam, projectionType: 'ortho', orthoSize: 70 };
  check('ortho 3× (mäts)', await run(camO, 3, { __orthoMode: 'h2', clearCal: true }), 3, 900, 560);
  check('ortho 2× annan skala', await run(camO, 2, { __orthoMode: 'w1', clearCal: true }), 2, 900, 560);
  // Fel mätning i minnet → hopsättningen underkänns, vanligt foto, mätningen nollställs
  await page.evaluate(() => localStorage.setItem('4ddash-phb-hrcal', JSON.stringify({ fovAxis: 'v' })));
  const bad2 = await run(cam, 3, { __axis: 'h' }); console.log('fel mätning', JSON.stringify(bad2));
  if (bad2.n !== 1 || !/passade inte/.test(bad2.note) || !bad2.camBack) fail('fel mätning ska ge vanligt foto');
  const again = await run(cam, 2, { __axis: 'h' }); if (again.n !== 2) fail('ny mätning efter fel: ' + again.note);
  // N = 1 och okänd kamera
  const one = await run(cam, 1, {}); if (one.n !== 1) fail('1×');
  const unk = await page.evaluate(async c => { const r = await phrSnapshot({ foo: 1, position: { x: 0, y: 0, z: 0 } }, 3); return { n: r.n, note: r.note }; }, cam); if (unk.n !== 1 || !/okänt/.test(unk.note)) fail('okänd kamera: ' + unk.note);
  if (errors.length) fail('sidfel: ' + errors.join(' | '));
  console.log('OK'); await browser.close(); server.close();
})().catch(e => { console.error('FEL:', e.message); process.exit(1); });
