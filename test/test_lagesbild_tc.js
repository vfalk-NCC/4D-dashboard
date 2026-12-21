// Lägesbild med SketchUp-design ur TC-fotot (Victor 2026-12-21)
const { chromium } = require('playwright');
const path = require('path'), http = require('http'), fs = require('fs');
const DOCS_DIR = path.join(__dirname, '..', 'docs');
const PORT = 8976;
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
  await page.addInitScript(() => { localStorage.setItem('4ddash-settings', JSON.stringify({ githubToken: 't' })); localStorage.setItem('4ddash-unlocked', '1'); localStorage.setItem('4ddash-test-modelctl', '1'); });
  await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const fail = m => { throw new Error(m); };
  await page.waitForSelector('#ganttPhotoBtn', { state: 'attached' });
  await page.dispatchEvent('#ganttPhotoBtn', 'click'); await page.waitForSelector('#phbDlg canvas', { timeout: 15000 });
  const [lb] = await Promise.all([page.context().waitForEvent('page'), page.click('#phbLb')]);
  const lbErr = []; lb.on('pageerror', e => { lbErr.push(e.message); console.log('LBERR', e.message); });
  lb.on('dialog', d => d.accept(d.type() === 'prompt' ? 'Testvy' : undefined));
  await lb.waitForFunction(() => document.getElementById('c') && document.getElementById('c').width > 0 && document.querySelector('.topp h1 button:last-child') && /Stäng/.test(document.querySelector('.topp h1 button:last-child').textContent), null, { timeout: 15000 });
  await lb.waitForTimeout(1200);
  const info = await lb.evaluate(() => ({ title: document.title, w: document.getElementById('c').width, radInfo: document.getElementById('radInfo').textContent, kalla: document.getElementById('kallaTxt').textContent,
    up: [...document.getElementById('upplos').options].map(o => o.value + ':' + o.textContent), nyBild: [...document.querySelectorAll('button')].some(b => /TC-kameran/.test(b.textContent)), status: document.getElementById('status').textContent }));
  console.log(JSON.stringify(info));
  await lb.screenshot({ path: '/tmp/lb_tc.png' });
  if (!/bubbl/.test(info.radInfo) || /^0 bubblor/.test(info.radInfo)) fail('inga bubblor i lägesbilden: ' + info.radInfo);
  if (!info.nyBild) fail('knappen Ny bild från TC-kameran saknas');
  // Spara vy
  await lb.evaluate(() => sparaSomVy()); await lb.waitForTimeout(300);
  const vy = await lb.evaluate(() => [document.getElementById('vyVal').value, document.getElementById('status').textContent]);
  if (vy[0] !== 'Testvy') fail('vyn sparades inte: ' + vy);
  const lsv = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem(lbKey('vyer')) || '{}')));
  if (!lsv.includes('Testvy')) fail('vyn finns inte i lagringen');
  // Spara PNG (standard) → nedladdning, förlustfri
  await lb.selectOption('#upplos', '1');
  const [dl] = await Promise.all([lb.waitForEvent('download', { timeout: 30000 }), lb.evaluate(() => spara('png'))]);
  const fp = await dl.path(), buf = fs.readFileSync(fp);
  if (buf.slice(1, 4).toString() !== 'PNG') fail('inte PNG');
  const pw = buf.readUInt32BE(16); console.log('PNG', dl.suggestedFilename(), pw, buf.length);
  if (pw !== info.w) fail('fel bredd ' + pw);
  // JPG i lägesbilden och i fotodialogen
  const [dj] = await Promise.all([lb.waitForEvent('download', { timeout: 30000 }), lb.click('text=Spara JPG')]);
  const jb = fs.readFileSync(await dj.path()); if (jb[0] !== 0xff || jb[1] !== 0xd8) fail('inte JPG från lägesbilden'); console.log('JPG', jb.length);
  const [dj2] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#phbJpg')]);
  const jb2 = fs.readFileSync(await dj2.path()); if (jb2[0] !== 0xff || jb2[1] !== 0xd8) fail('inte JPG från fotodialogen');
  // SVG
  const [dl2] = await Promise.all([lb.waitForEvent('download', { timeout: 30000 }), lb.evaluate(() => spara('svg'))]);
  if (!/<svg/.test(fs.readFileSync(await dl2.path(), 'utf8').slice(0, 500))) fail('inte SVG');
  if (lbErr.length) fail('fel i lägesbilden: ' + lbErr.join(' | '));
  if (errors.length) fail('sidfel: ' + errors.join(' | '));
  // Stäng
  await lb.click('.topp h1 button:last-child'); await page.waitForTimeout(300);
  if (!lb.isClosed()) fail('fliken stängdes inte');
  // Ingen flik tillåten → ram över dashboarden; Ny bild från TC-kameran laddar om med samma inställningar
  await page.evaluate(() => { window.open = () => null; });
  await page.click('#phbLb');
  await page.waitForFunction(() => { const f = document.querySelector('.lb-frame'); return f && f.contentDocument && f.contentDocument.getElementById('c') && f.contentDocument.getElementById('c').width > 0; }, null, { timeout: 15000 });
  const fr = page.frameLocator('.lb-frame');
  await page.waitForTimeout(800);
  const shots0 = await page.evaluate(() => window.__setCams || 0);
  await page.evaluate(() => { const w = document.querySelector('.lb-frame').contentWindow; w.document.getElementById('oTitel').click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const w = document.querySelector('.lb-frame').contentWindow; w.sketchup.nyBild(JSON.stringify(w.inst())); });
  await page.waitForFunction(() => { const w = document.querySelector('.lb-frame').contentWindow; return w.document.getElementById('c') && w.document.getElementById('c').width > 0 && w.document.getElementById('oTitel') && !w.document.getElementById('oTitel').checked; }, null, { timeout: 15000 });
  const knappar = await page.evaluate(() => [...document.querySelector('.lb-frame').contentDocument.querySelectorAll('.topp h1 button')].map(b => b.textContent));
  if (!knappar.includes('⧉ Egen flik')) fail('Egen flik-knappen saknas i ramen: ' + knappar);
  await fr.locator('.topp h1 button:last-child').click(); await page.waitForTimeout(300);
  if (await page.$('.lb-wrap')) fail('ramen stängdes inte');
  if (errors.length) fail('sidfel: ' + errors.join(' | '));
  console.log('LÄGESBILD TC OK');
  await browser.close(); server.close();
})().catch(e => { console.error('FEL:', e.message); process.exit(1); });
