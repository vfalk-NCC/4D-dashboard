// IFC som det ser ut i TC (Victor 2026-12-21): urval + färger + sammanslagning med olika längdenhet. Kör: node test/test_ifc_tc_export.js [4D-data-mapp]
// Med web-ifc installerat (npm i web-ifc) jämförs även geometrin objekt för objekt mot originalfilerna.
const fs = require('fs'), path = require('path');
const X = require('../docs/ifc-tc-export.js');
const dataDir = process.argv[2] || path.join(__dirname, '..', '..', '4D-data', 'projects', 'TlX0-hA7k9o', 'models');
const fail = m => { console.error('FEL:', m); process.exit(1); };
const A0 = fs.readFileSync(path.join(dataDir, '85b171e7-2f17-42fe-b394-46c34faf3c7d.ifc'), 'latin1');
const B0 = fs.readFileSync(path.join(dataDir, 'af5eaef3-82e2-4417-bc46-46a1dcde054b.ifc'), 'latin1');
const prodGuids = T => { const P = X.ifcParse(T), out = []; for (let k = 0; k < P.ids.length; k++) { if (!/^IFC(BUILDINGELEMENTPROXY|BEAM|COLUMN|SLAB|WALL|WALLSTANDARDCASE|MEMBER|PLATE|FOOTING|PILE|RAILING|STAIR|ROOF|COVERING|MECHANICALFASTENER|DISCRETEACCESSORY|ELEMENTASSEMBLY|FURNISHINGELEMENT|BUILDINGELEMENTPART)$/.test(P.types[k])) continue; const a = X.ifcSplitArgs(T.slice(P.starts[k], P.ends[k])); out.push(a[0].replace(/'/g, '')); } return out; };
const gA = prodGuids(A0), gB = prodGuids(B0);
const withShape = T => { const P = X.ifcParse(T), out = new Set(); for (let k = 0; k < P.ids.length; k++) { const a = X.ifcSplitArgs(T.slice(P.starts[k], P.ends[k])); if (/^'[0-9A-Za-z_$]{22}'$/.test(a[0]) && /^#\d+$/.test(a[6] || '') && P.types[P.index.get(+a[6].slice(1))] === 'IFCPRODUCTDEFINITIONSHAPE') out.add(a[0].replace(/'/g, '')); } return out; };
const sA = withShape(A0), sB = withShape(B0);
if (gA.length < 2 || gB.length < 2) fail('för få objekt i testfilerna');
// "Synliga": varannan i A, alla i B
const visA = gA.filter((g, i) => i % 2 === 0), visB = gB;
// B i millimeter: samma modell, längder ×1000
const PB = X.ifcParse(B0); let Bmm = [PB.header, '\n'];
const unk = new Set();
for (let k = 0; k < PB.ids.length; k++) { let c = B0.slice(PB.starts[k], PB.ends[k]); if (PB.types[k] === 'IFCSIUNIT' && /\.LENGTHUNIT\.,\$/.test(c)) c = c.replace('.LENGTHUNIT.,$', '.LENGTHUNIT.,.MILLI.'); else c = X.ifcScaleArgs(PB.types[k], c, 1000, unk); Bmm.push(`#${PB.ids[k]}=${PB.types[k]}${c};\n`); }
Bmm.push('ENDSEC;\nEND-ISO-10303-21;\n'); Bmm = Bmm.join('');
if (X.ifcTcInfo(X.ifcParse(Bmm)).unit !== 1000) fail('mm-versionen fick fel enhet');
console.log('okända längdtyper i B:', [...unk].join(', ') || '–');
const subA = X.ifcSubset(A0, visA), subB = X.ifcSubset(Bmm, visB);
if (subA.found.length !== visA.length) fail(`A: ${subA.found.length} av ${visA.length}`);
const red = { r: 220, g: 40, b: 40, a: 255 }, grey = { r: 160, g: 165, b: 175, a: 153 };
const colA = X.ifcColorize(subA.text, new Map(visA.filter(g => sA.has(g)).slice(0, 3).map(g => [g, red]))), colB = X.ifcColorize(subB.text, new Map([[visB.find(g => sB.has(g)), grey]]));
if (colA.n !== 3 || colB.n !== 1) fail(`färgade ${colA.n}/${colB.n}`);
const m = X.ifcMerge([{ text: colA.text, name: 'A.ifc' }, { text: colB.text, name: 'B.ifc' }], { fileName: 'Som i TC.ifc' });
console.log('anteckningar:', m.notes.join(' · '));
const PM = X.ifcParse(m.text);
// Ett projekt, alla synliga objekt, unika id:n, inga döda referenser
if (PM.types.filter(t => t === 'IFCPROJECT').length !== 1) fail('inte exakt ett projekt');
if (new Set(PM.ids).size !== PM.ids.length) fail('dubbla id:n');
const ids = new Set(PM.ids); let dead = 0;
for (let k = 0; k < PM.ids.length; k++) X.ifcRefs(m.text.slice(PM.starts[k], PM.ends[k])).forEach(r => { if (!ids.has(r)) dead++; });
if (dead) fail(dead + ' referenser pekar på id:n som inte finns');
const gM = new Set(prodGuids(m.text)); if ([...visA, ...visB].some(g => !gM.has(g))) fail('synliga objekt saknas i den sammanslagna filen');
if (gA.filter((g, i) => i % 2 === 1).some(g => gM.has(g))) fail('dolda objekt kom med');
if (!/IFCCOLOURRGB\(\$,0\.8627/.test(m.text)) fail('röda färgen saknas');
fs.writeFileSync('/tmp/som_i_tc.ifc', m.text, 'latin1');
console.log(`sammanslagen: ${PM.ids.length} poster, ${(m.text.length / 1e6).toFixed(2)} MB, objekt ${gM.size}`);
(async () => {
  let WebIFC = null; try { WebIFC = require('web-ifc'); } catch (e) { console.log('web-ifc saknas – geometrin jämförs inte'); console.log('IFC TC EXPORT OK'); return; }
  const api = new WebIFC.IfcAPI(); await api.Init();
  const boxes = txt => { const id = api.OpenModel(new Uint8Array(Buffer.from(txt, 'latin1'))), out = new Map();
    api.StreamAllMeshes(id, mesh => { const line = api.GetLine(id, mesh.expressID); const g = line && line.GlobalId && line.GlobalId.value; if (!g) return; let lo = [1e18, 1e18, 1e18], hi = [-1e18, -1e18, -1e18];
      for (let i = 0; i < mesh.geometries.size(); i++) { const pg = mesh.geometries.get(i), geo = api.GetGeometry(id, pg.geometryExpressID), v = api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize()), M = pg.flatTransformation;
        for (let j = 0; j < v.length; j += 6) { const x = v[j], y = v[j + 1], z = v[j + 2], p = [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]]; for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], p[q]); hi[q] = Math.max(hi[q], p[q]); } } }
      out.set(g, [lo, hi, mesh.geometries.size() ? mesh.geometries.get(0).color : null]); });
    api.CloseModel(id); return out; };
  const oA = boxes(A0), oB = boxes(B0), oM = boxes(m.text);
  let cmp = 0, worst = 0;
  [[oA, visA], [oB, visB]].forEach(([o, vis]) => vis.forEach(g => { if (!o.has(g)) return; if (!oM.has(g)) fail('ingen geometri i sammanslagna filen för ' + g); const a = o.get(g), b = oM.get(g); for (let s = 0; s < 2; s++) for (let q = 0; q < 3; q++) worst = Math.max(worst, Math.abs(a[s][q] - b[s][q])); cmp++; }));
  const redG = visA.filter(g => sA.has(g))[0], rc = oM.get(redG)[2]; console.log('färg i sammanslagna filen:', JSON.stringify(rc));
  if (!rc || Math.abs(rc.x - 220 / 255) > 0.01 || Math.abs(rc.y - 40 / 255) > 0.01) fail('färgen syns inte i geometrin');
  const greyG = visB.find(g => sB.has(g)), gc = oM.get(greyG)[2]; if (!gc || Math.abs(gc.w - 0.6) > 0.02) fail('genomskinligheten följde inte med: ' + JSON.stringify(gc));
  console.log(`geometri: ${cmp} objekt jämförda, största avvikelse ${worst.toExponential(2)} m`);
  if (worst > 1e-3) fail('geometrin flyttade sig');
  console.log('IFC TC EXPORT OK');
})().catch(e => fail(e.message));
