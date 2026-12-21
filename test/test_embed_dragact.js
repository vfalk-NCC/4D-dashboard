// Gantten i 3D-editorn: lapparna har en greppknapp "3D" som drar aktiviteten till ett 3D-objekt (Victor 2026-12-21). Dragningen bär aktivitetens id
// (application/x-nsv-plan) och Gantten meddelar 3D-editorn när den börjar och slutar. Radnamnen i stapelvyn går också att dra.
const { chromium } = require('playwright'), path = require('path'), http = require('http'), fs = require('fs');
const DOCS = path.join(__dirname, '..', 'docs'), PORT = 8951, MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json' };
const EXE = ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium'].find(p => fs.existsSync(p));
const HOST = `<!doctype html><body style="margin:0"><iframe id="f" src="/index.html?embed=gantt" style="width:1400px;height:800px;border:0"></iframe><script>
window.msgs = []; addEventListener('message', ev => { const m = ev.data || {}; msgs.push(m); if (m.t === 'ready') document.getElementById('f').contentWindow.postMessage({ t: 'init', project: 'p1', token: 't', planSource: 'pp' }, '*'); });</script></body>`;
(async () => {
  const server = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/host.html') { r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end(HOST); } const f = path.join(DOCS, u === '/' ? 'index.html' : u); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); }).listen(PORT);
  const browser = await chromium.launch(EXE ? { executablePath: EXE } : {}), ctx = await browser.newContext({ viewport: { width: 1400, height: 800 } }), pg = await ctx.newPage(), errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  await ctx.addInitScript(() => { localStorage.setItem('4ddash-unlocked', '1'); });
  await pg.route('https://components.connect.trimble.com/**', r => r.fulfill({ contentType: 'application/javascript', body: '' }));
  const today = new Date(), d = n => new Date(today.getTime() + n * 864e5).toISOString().slice(0, 10);
  const rows = [{ id: 'r1', activity: 'Bjälklagsmontage Prefab', object_name: 'SF2, nivå 2', area: '741 Sektionsfickor', contractor: 'AWM', start_date: d(0), end_date: d(8), status: 'planerad' }];
  const data = Buffer.from(JSON.stringify(rows)).toString('base64');
  await pg.route('https://api.github.com/**', r => { const u = new URL(r.request().url()); if (/pp\/plan_items\.json$/.test(u.pathname)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: data, sha: 's1', size: 20 }) }); r.fulfill({ status: 404, body: '{}' }); });
  try {
    await pg.goto(`http://localhost:${PORT}/host.html`);
    await pg.waitForFunction(() => window.msgs.some(m => m.t === 'loaded'), null, { timeout: 20000 });
    const fr = pg.frames().find(f => /embed=gantt/.test(f.url()));
    // Tavlan (lappar)
    await fr.evaluate(() => { const b = document.querySelector('[data-gantt-view="board"]'); if (b) b.click(); });
    await fr.waitForSelector('#ganttChart .pnote[data-item-id]', { timeout: 8000 });
    await fr.hover('#ganttChart .pnote[data-item-id]');
    const g = await fr.$('#ganttChart .pnote .emb-grip'); if (!g) throw new Error('Greppknappen saknas');
    const st = await fr.evaluate(() => { const g = document.querySelector('#ganttChart .pnote .emb-grip'), cs = getComputedStyle(g); return { drag: g.draggable, op: cs.opacity, txt: g.textContent }; });
    if (!st.drag || st.txt !== '3D') throw new Error('Greppknappen: ' + JSON.stringify(st));
    if (process.env.GRIPPNG) { await pg.waitForTimeout(250); const n = await fr.$('#ganttChart .pnote[data-item-id]'); const b = await n.boundingBox(); await pg.screenshot({ path: process.env.GRIPPNG, clip: { x: Math.max(0, b.x - 20), y: Math.max(0, b.y - 30), width: Math.min(1380 - b.x, b.width + 40), height: b.height + 60 } }); }
    const out = await fr.evaluate(() => { const g = document.querySelector('#ganttChart .pnote .emb-grip'), dt = new DataTransfer(); let down = false; const n = g.closest('.pnote'); n.addEventListener('pointerdown', () => { down = true; }, { once: true }); g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); g.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt })); const r = { pay: dt.getData('application/x-nsv-plan'), txt: dt.getData('text/plain'), noteDown: down, cls: n.classList.contains('emb-dragging') }; g.dispatchEvent(new DragEvent('dragend', { bubbles: true })); return r; });
    const pay = JSON.parse(out.pay || '{}');
    if (JSON.stringify(pay.ids) !== '["r1"]' || !/Bjälklagsmontage/.test(pay.name) || out.noteDown || !out.cls) throw new Error('Dragningen: ' + JSON.stringify(out));
    await pg.waitForTimeout(200);
    const msgs = await pg.evaluate(() => window.msgs.filter(m => /^dragAct/.test(m.t)));
    if (msgs.length !== 2 || msgs[0].t !== 'dragAct' || msgs[0].ids[0] !== 'r1' || msgs[1].t !== 'dragActEnd') throw new Error('Meddelandena: ' + JSON.stringify(msgs));
    if (errors.length) throw new Error('Sidfel: ' + errors.join(' | '));
    console.log('OK test_embed_dragact: lappens 3D-grepp drar aktiviteten (id + namn) och meddelar 3D-editorn, lappen flyttas inte');
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
