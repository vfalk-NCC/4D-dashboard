// IFC som i TC: synliga objekt + färger ur TC → hämtade modeller → en sammanslagen IFC (Victor 2026-12-21)
const { chromium } = require('playwright');
const path = require('path'), http = require('http'), fs = require('fs');
const DOCS_DIR = path.join(__dirname, '..', 'docs');
const PORT = 8977;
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
  const MD = process.env.IFC_DATA || path.join(__dirname, '..', '..', '4D-data', 'projects', 'TlX0-hA7k9o', 'models');
  const X = require('../docs/ifc-tc-export.js');
  const files = { A: '85b171e7-2f17-42fe-b394-46c34faf3c7d.ifc', B: 'af5eaef3-82e2-4417-bc46-46a1dcde054b.ifc' };
  const guidsOf = f => { const T = fs.readFileSync(path.join(MD, f), 'latin1'), P = X.ifcParse(T), out = []; for (let k = 0; k < P.ids.length; k++) { const a = X.ifcSplitArgs(T.slice(P.starts[k], P.ends[k])); if (/^'[0-9A-Za-z_$]{22}'$/.test(a[0]) && /^#\d+$/.test(a[6] || '') && P.types[P.index.get(+a[6].slice(1))] === 'IFCPRODUCTDEFINITIONSHAPE') out.push(a[0].slice(1, -1)); } return out; };
  const G = { A: guidsOf(files.A), B: guidsOf(files.B) };
  const VIS = { A: G.A.filter((g, i) => i % 3 !== 0), B: G.B };   // var tredje i A är dold
  await page.route('https://components.connect.trimble.com/**', r => r.fulfill({ contentType: 'application/javascript', body: `
    const G = ${JSON.stringify(G)}, VIS = ${JSON.stringify(VIS)};
    window.TrimbleConnectWorkspace = { connect: () => Promise.resolve({
      project: { getProject: () => Promise.resolve({ id: '${PID}', name: 'Test', location: 'europe' }) },
      extension: { requestPermission: () => Promise.resolve('aa.bb.cc') },
      viewer: { getSelection: () => Promise.resolve([]), getCamera: () => Promise.resolve({ position: { x: 0, y: -40, z: 20 }, target: { x: 0, y: 0, z: 0 }, fov: 60 }),
        getModels: () => Promise.resolve([{ id: 'A', versionId: 'Av1', name: 'Kranar.ifc' }, { id: 'B', versionId: 'Bv1', name: 'Bandkran.ifc' }, { id: 'C', name: 'Plan.pdf' }]),
        getObjects: (sel, st) => Promise.resolve(['A', 'B'].map(m => ({ modelId: m, objects: (st && st.visible ? VIS[m] : G[m]).map(g => ({ id: G[m].indexOf(g) + 1 })) }))),
        convertToObjectIds: (m, rids) => Promise.resolve(rids.map(r => G[m][r - 1])),
        convertToObjectRuntimeIds: (m, ids) => Promise.resolve(ids.map(g => G[m].indexOf(g) + 1)),
        getPresentation: () => Promise.resolve({ elements: [{ sourceId: VIS.A[0], color: { r: 220, g: 40, b: 40, a: 255 } }] }),
        setObjectState: () => Promise.resolve(), setSelection: () => Promise.resolve(), setCamera: () => Promise.resolve() },
      markup: { removeMarkups: () => Promise.resolve() }
    }) };` }));
  await page.route('https://app.connect.trimble.com/tc/api/2.0/regions', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  const dl = [];
  await page.route('https://app21.connect.trimble.com/tc/api/2.0/**', r => { const u = r.request().url(); dl.push(u); const m = /files\/fs\/([AB])\/downloadurl\?versionId=([AB]v1)/.exec(u); if (!m) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ url: 'https://files.test/' + m[1] }) }); });
  await page.route('https://files.test/**', r => { const m = r.request().url().slice(-1); r.fulfill({ status: 200, contentType: 'application/octet-stream', body: fs.readFileSync(path.join(MD, files[m])) }); });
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
  // Dashboarden färgar B:s första objekt grått (via 3D-styrningen) – ska följa med när vyn inte har egen färg för det
  await page.evaluate(g => API.viewer.setObjectState({ modelObjectIds: [{ modelId: 'B', objectRuntimeIds: [1] }] }, { color: '#a0a5af99' }), null);
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#btnExportIfcTc')]);
  const txt = fs.readFileSync(await d.path(), 'latin1');
  const P = X.ifcParse(txt), ids = new Set(P.ids); let dead = 0;
  for (let k = 0; k < P.ids.length; k++) X.ifcRefs(txt.slice(P.starts[k], P.ends[k])).forEach(r => { if (!ids.has(r)) dead++; });
  const has = g => txt.includes(`'${g}'`);
  const hidden = G.A.filter((g, i) => i % 3 === 0);
  console.log(`IFC: ${P.ids.length} poster, ${(txt.length / 1e6).toFixed(2)} MB, nedladdningar ${dl.length}, döda referenser ${dead}`);
  console.log('toast:', await page.textContent('#modelToast'));
  if (dead) fail('döda referenser');
  if (P.types.filter(t => t === 'IFCPROJECT').length !== 1) fail('inte ett projekt');
  if (![...VIS.A, ...VIS.B].every(has)) fail('synliga objekt saknas');
  if (hidden.some(has)) fail('dolda objekt kom med');
  if (!/IFCCOLOURRGB\(\$,0\.8627,0\.1569,0\.1569\)/.test(txt)) fail('vyns röda färg saknas');
  if (!/IFCCOLOURRGB\(\$,0\.6275,0\.6471,0\.6863\)/.test(txt) || !/IFCSURFACESTYLERENDERING\(#\d+,0\.4/.test(txt)) fail('dashboardens grå (genomskinliga) färg saknas');
  if (errors.length) fail('sidfel: ' + errors.join(' | '));
  console.log('IFC SOM I TC OK');
  await browser.close(); server.close();
})().catch(e => { console.error('FEL:', e.message); process.exit(1); });
