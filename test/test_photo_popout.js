// Foto med bubblor i egen flik (Victor 2026-12-21: "frikoppla fönstret och lägga den som en separat flik")
const { chromium } = require('playwright');
const path = require('path'), http = require('http'), fs = require('fs');
const DOCS_DIR = path.join(__dirname, '..', 'docs');
const PORT = 8975;
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
const PID = 'test-project';
const store = new Map(); let n = 0;
const seed = (f, c) => store.set(`projects/${PID}/${f}`, { content: JSON.stringify(c), sha: 's' + (++n) });
const get = f => JSON.parse(store.get(`projects/${PID}/${f}`).content);
const iso = d => d.toISOString().slice(0, 10);
const day = k => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() + k); return iso(d); };
const base = { project_id: PID, model_id: null, actual_start_date: null, actual_end_date: null, estimated_hours: null, updated_at: '2026-01-01T00:00:00Z', depends_on: [] };
let k = 0;
const it = (name, area, activity, s, e, extra = {}) => ({ ...base, id: 'i' + (++k), object_id: 'x' + k, object_name: name, area, activity, contractor: 'NCC', start_date: day(s), end_date: day(e), status: 'planerad', progress: 0, ...extra });
seed('plan_items.json', [
  it('Fundament J', 'PRODUKTION / 742A Krönlinje J', 'Fundament', -3, 6, { model_id: 'M1', object_id: 'o1', progress: 45 }),
  it('Kontrafor M12', 'PRODUKTION / 7421 Förtjockardel', 'Kontrafor', -2, 8, { model_id: 'M1', object_id: 'o2', progress: 50 }),
  it('Stödmur', 'PRODUKTION / 742C Stödmur', 'Stödmur', -4, 12, { model_id: 'M1', object_id: 'o3', progress: 16 }),
  it('Grovbetong gavel', 'PRODUKTION / 742C Stödmur', 'Gavel', -1, 4, { model_id: 'M1', object_id: 'o4', progress: 80 }),
]);
['plan_item_activities.json', 'plan_milestones.json', 'plan_deliveries.json', 'plan_item_baseline_history.json'].forEach(f => seed(f, []));
(async () => {
  const server = http.createServer((req, res) => fs.readFile(path.join(DOCS_DIR, req.url === '/' ? 'index.html' : req.url.split('?')[0]), (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(req.url.split('?')[0])] || 'application/octet-stream' }); res.end(data);
  })).listen(PORT);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  const errors = [], dialogs = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  await page.route('https://components.connect.trimble.com/**', r => r.fulfill({ contentType: 'application/javascript', body: `
    window.TrimbleConnectWorkspace = { connect: () => Promise.resolve({
      project: { getProject: () => Promise.resolve({ id: '${PID}', name: 'Test' }) },
      viewer: { getSelection: () => Promise.resolve(window.__sel || []), convertToObjectIds: () => Promise.resolve([]), convertToObjectRuntimeIds: (m, ids) => Promise.resolve(ids.map((x, i) => i + 1)), getObjectProperties: (m, rids) => Promise.resolve(rids.map(id => ({ id, properties: [{ name: 'Produkt', properties: [{ name: 'Namn', value: 'Vägg ' + id }, { name: 'HPM', value: 'Typ' + id }] }] }))),
        getCamera: () => Promise.resolve(window.__cam || { position: { x: 0, y: -40, z: 20 }, target: { x: 0, y: 0, z: 0 }, fov: 60 }),
        getObjectBoundingBoxes: (m, rids) => Promise.resolve(rids.map(id => ({ id, boundingBox: { min: { x: -20 + id * 10, y: -2, z: 0 }, max: { x: -15 + id * 10, y: 2, z: 3 } } }))),
        getSnapshot: () => { const c = document.createElement('canvas'); c.width = 1200; c.height = 700; const x = c.getContext('2d'); x.fillStyle = '#e9edf0'; x.fillRect(0, 0, 1200, 700); x.fillStyle = '#6fbf73'; x.fillRect(300, 350, 600, 200); return Promise.resolve(c.toDataURL('image/png')); },
        setSelection: () => Promise.resolve(), setCamera: c => { window.__cam = c; window.__setCams = (window.__setCams || 0) + 1; return Promise.resolve(); } },
      markup: { removeMarkups: () => Promise.resolve() }
    }) };` }));
  await page.route('https://api.github.com/repos/vfalk-NCC/4D-data/contents/**', r => {
    const req = r.request(), f = decodeURIComponent(new URL(req.url()).pathname.replace('/repos/vfalk-NCC/4D-data/contents/', ''));
    const e = store.get(f);
    if (req.method() === 'GET') return e ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: Buffer.from(e.content).toString('base64'), sha: e.sha }) }) : r.fulfill({ status: 404, body: '{}' });
    if (req.method() === 'PUT') {
      const b = JSON.parse(req.postData() || '{}');
      if (e && e.sha !== b.sha) return r.fulfill({ status: 409, body: '{}' });
      const sha = 's' + (++n); store.set(f, { content: Buffer.from(b.content, 'base64').toString('utf8'), sha });
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: { sha } }) });
    }
    r.fulfill({ status: 405, body: '' });
  });
  await page.route('https://api.open-meteo.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"current_weather":{},"daily":{}}' }));
  await page.addInitScript(() => { localStorage.setItem('4ddash-settings', JSON.stringify({ githubToken: 't' })); localStorage.setItem('4ddash-unlocked', '1'); localStorage.setItem('4ddash-test-modelctl', '1'); localStorage.setItem('4ddash-phb-ui', 'tc'); });
  await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const fail = m => { throw new Error(m); };
  await page.waitForSelector('#ganttPhotoBtn', { state: 'attached' });
  await page.dispatchEvent('#ganttPhotoBtn', 'click'); await page.waitForSelector('#phbDlg canvas', { timeout: 15000 });
  const n0 = await page.evaluate(() => document.getElementById('phbDlg').querySelector('#phbCv')._state().cards.length);
  if (!n0) fail('inga bubblor');
  // Lyft ut
  const [pop] = await Promise.all([page.context().waitForEvent('page'), page.click('#phbPop')]);
  await pop.waitForSelector('#phbDlg canvas');
  if (await page.$('#phbDlg')) fail('dialogen finns kvar i huvudfönstret');
  const pinfo = await pop.evaluate(() => { const cv = document.getElementById('phbCv'), x = cv.getContext('2d').getImageData(cv.width / 2, cv.height * 0.6, 1, 1).data, r = cv.getBoundingClientRect();
    return { px: [...x], w: r.width, h: r.height, css: document.styleSheets.length, btn: document.getElementById('phbPop').textContent, vw: innerWidth, title: document.title }; });
  console.log('popup', JSON.stringify(pinfo));
  if (pinfo.px[3] === 0 || pinfo.w < 200) fail('canvas syns inte i fliken');
  if (!/Tillbaka/.test(pinfo.btn)) fail('knappen bytte inte text');
  // Redigera i fliken: markera första bubblan via state, Delete tar bort, Ctrl+Z ångrar
  await pop.evaluate(() => { const st = document.getElementById('phbCv')._state(); st.sel = st.cards[0]; });
  await pop.keyboard.press('Delete');
  const n1 = await pop.evaluate(() => document.getElementById('phbCv')._state().cards.length);
  if (n1 !== n0 - 1) fail('Delete i fliken tog inte bort bubblan ' + n0 + '→' + n1);
  await pop.keyboard.press('Control+z');
  const n2 = await pop.evaluate(() => document.getElementById('phbCv')._state().cards.length);
  if (n2 !== n0) fail('Ctrl+Z i fliken ångrade inte');
  // Meddelanden syns i fliken
  await page.evaluate(() => modelToast('hej fliken'));
  if ((await pop.textContent('#modelToast')) !== 'hej fliken') fail('toast syns inte i fliken');
  // Zoom i fliken
  await pop.click('#phbZp'); if (!/125/.test(await pop.textContent('#phbZv'))) fail('zoom');
  // Tillbaka
  await pop.click('#phbPop'); await page.waitForSelector('#phbDlg canvas'); await pop.waitForEvent('close', { timeout: 5000 }).catch(() => {});
  if (!pop.isClosed()) fail('fliken stängdes inte vid Tillbaka');
  if (!/Egen flik/.test(await page.textContent('#phbPop'))) fail('knappen tillbaka');
  if (await page.evaluate(() => /phbPopSaved/.test(String(window.confirm)) )) fail('confirm återställdes inte');
  // Ut igen och stäng fliken → dialogen kommer tillbaka med allt kvar
  const [pop2] = await Promise.all([page.context().waitForEvent('page'), page.click('#phbPop')]);
  await pop2.waitForSelector('#phbDlg canvas');
  await pop2.evaluate(() => { const st = document.getElementById('phbCv')._state(); st.texts = st.texts || []; st.__mark = 42; });
  await pop2.close({ runBeforeUnload: false }); await page.waitForSelector('#phbDlg canvas', { timeout: 5000 });
  if ((await page.evaluate(() => document.getElementById('phbCv')._state().__mark)) !== 42) fail('arbetet försvann när fliken stängdes');
  // Nytt foto när fliken är öppen hamnar i fliken
  const [pop3] = await Promise.all([page.context().waitForEvent('page'), page.click('#phbPop')]);
  await pop3.waitForSelector('#phbDlg canvas');
  await page.evaluate(() => phbShoot()); await page.waitForTimeout(1500);
  if (await page.$('#phbDlg')) fail('nytt foto hamnade i huvudfönstret');
  if ((await pop3.$$('#phbDlg')).length !== 1) fail('fel antal dialoger i fliken');
  // Stäng via Stäng-knappen (confirm i fliken)
  pop3.on('dialog', d => d.accept()); await pop3.click('#phbClose'); await page.waitForTimeout(500);
  if (!pop3.isClosed()) fail('fliken stängdes inte med Stäng');
  if (await page.$('#phbDlg')) fail('dialogen kom tillbaka efter Stäng');
  if (errors.length) fail('sidfel: ' + errors.join(' | '));
  console.log('EGEN FLIK OK');
  await browser.close(); server.close();
})().catch(e => { console.error('FEL:', e.message); process.exit(1); });
