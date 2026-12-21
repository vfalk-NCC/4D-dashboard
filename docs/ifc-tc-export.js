/* IFC som det ser ut i Trimble Connect (Victor 2026-12-21: "IFC exakt som det ser ut nu i Trimble connect till en ihopslagen IFC").
   1. Vilka objekt som syns just nu (viewer.getObjects med visible) → IFC-GUID per modell.
   2. Färgerna: vyns presentation (viewer.getPresentation: element/elementtyper med färg), annars de färger dashboarden själv satt (model-guard loggar setObjectState).
   3. Varje laddad IFC-modell hämtas från TC i den version som visas, objekten plockas ut med allt de behöver (ifcSubset, samma kod som
      4D-planeringens "exportera markerade"), färgas (IfcStyledItem på geometrin) och slås ihop till en fil: ett projekt, en plats-
      struktur per modell, samma koordinater. Har modellerna olika längdenhet (Revit mm / SketchUp m) räknas längderna om till den största modellens.
   STEP-läsningen och urvalet (ifcParse … ifcSubset) är kopierade från 4D-planering/docs/ifc-subset.js. */
/* ---- STEP-läsning ------------------------------------------------------------------------------ */

/* Bytes -> sträng med ett tecken per byte (latin1-lik, förlustfri åt båda hållen). */
function ifcBytesToStr(bytes) {
  const parts = [], CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CH)));
  return parts.join("");
}
function ifcStrToBytes(s) {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
  return out;
}

/* Delar upp DATA-sektionen i poster: id, typ och var argumenten "(...)" ligger i texten. */
function ifcParse(text) {
  const m = /(^|[\s;])DATA\s*;/i.exec(text);
  if (!m) throw new Error("Filen ser inte ut som en IFC-fil (ingen DATA-sektion).");
  const dataStart = m.index + m[0].length;
  const ids = [], types = [], starts = [], ends = [];
  const index = new Map();
  let i = dataStart, tail = text.length;
  const n = text.length;
  while (i < n) {
    let c = text.charCodeAt(i);
    if (c === 32 || c === 10 || c === 13 || c === 9) { i++; continue; }
    if (c === 47 && text.charCodeAt(i + 1) === 42) { const e = text.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; } // /* kommentar */
    if (c !== 35) { tail = i; break; } // ENDSEC;
    let j = i + 1, id = 0;
    while ((c = text.charCodeAt(j)) >= 48 && c <= 57) { id = id * 10 + (c - 48); j++; }
    while (text.charCodeAt(j) !== 61) j++; // =
    j++;
    while ((c = text.charCodeAt(j)) === 32 || c === 10 || c === 13 || c === 9) j++;
    const t0 = j;
    while ((c = text.charCodeAt(j)) !== 40 && c !== 32 && c !== 10 && c !== 13) j++;
    const type = text.slice(t0, j).toUpperCase();
    while (text.charCodeAt(j) !== 40) j++; // (
    const a = j;
    let inStr = false;
    for (; j < n; j++) {
      c = text.charCodeAt(j);
      if (c === 39) inStr = !inStr;          // ' (två '' i rad = ett ' i texten, växlar fram och tillbaka)
      else if (c === 59 && !inStr) break;    // ;
    }
    index.set(id, ids.length);
    ids.push(id); types.push(type); starts.push(a); ends.push(j);
    i = j + 1;
  }
  return { text, header: text.slice(0, dataStart), tailStart: tail, ids, types, starts, ends, index };
}
/* #-referenserna i en argumentsträng (inte i textsträngar). */
function ifcRefs(s) {
  const out = [];
  let inStr = false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 39) inStr = !inStr;
    else if (c === 35 && !inStr) {
      let j = i + 1, v = 0, d;
      while ((d = s.charCodeAt(j)) >= 48 && d <= 57) { v = v * 10 + (d - 48); j++; }
      if (j > i + 1) out.push(v);
      i = j - 1;
    }
  }
  return out;
}
/* "(a,(b,c),'x,y')" -> ["a", "(b,c)", "'x,y'"]. */
function ifcSplitArgs(content) {
  const s = content.trim().replace(/^\(/, "").replace(/\)$/, "");
  const out = [];
  let depth = 0, inStr = false, from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'") inStr = !inStr;
    else if (inStr) continue;
    else if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "," && depth === 0) { out.push(s.slice(from, i)); from = i + 1; }
  }
  out.push(s.slice(from));
  return out.map(x => x.trim());
}
const ifcRef1 = a => { const m = /^#(\d+)$/.exec(a || ""); return m ? Number(m[1]) : null; };

/* ---- Urvalet ------------------------------------------------------------------------------------ */

/**
 * Plockar ut objekten med GUID:erna i guids ur IFC-texten.
 * Returnerar { text, found: [guid], missing: [guid], openings } – text = den nya IFC-filen.
 */
function ifcSubset(text, guids, opts = {}) {
  const P = typeof text === "string" ? ifcParse(text) : text;
  const T = P.text;
  const want = new Set(guids.map(String));
  const content = k => T.slice(P.starts[k], P.ends[k]);
  const argsOf = k => ifcSplitArgs(content(k));
  const typeOfId = id => { const k = P.index.get(id); return k === undefined ? null : P.types[k]; };

  // De markerade: poster vars första argument är en av GUID:erna.
  const sel = new Set(), found = new Set();
  let project = null;
  for (let k = 0; k < P.ids.length; k++) {
    if (P.types[k] === "IFCPROJECT") project = P.ids[k];
    const a = P.starts[k];
    if (T.charCodeAt(a + 1) !== 39) continue;
    const q = T.indexOf("'", a + 2);
    if (q - a - 2 !== 22) continue;
    const g = T.slice(a + 2, q);
    if (want.has(g) && !found.has(g)) { sel.add(P.ids[k]); found.add(g); }
  }
  const missing = [...want].filter(g => !found.has(g));
  if (!sel.size) return { text: null, found: [], missing, openings: 0 };

  // Relationerna (bara de som behövs tolkas).
  const contained = new Map();  // element -> våning (IfcRelContainedInSpatialStructure)
  const aggParent = new Map();  // del -> helhet (IfcRelAggregates)
  const rels = [];
  for (let k = 0; k < P.ids.length; k++) {
    const t = P.types[k];
    if (!t.startsWith("IFCREL")) continue;
    rels.push(k);
    if (t === "IFCRELCONTAINEDINSPATIALSTRUCTURE") {
      const a = argsOf(k), s = ifcRef1(a[5]);
      ifcRefs(a[4]).forEach(e => { if (!contained.has(e)) contained.set(e, s); });
    } else if (t === "IFCRELAGGREGATES") {
      const a = argsOf(k), p = ifcRef1(a[4]);
      ifcRefs(a[5]).forEach(e => { if (!aggParent.has(e)) aggParent.set(e, p); });
    }
  }

  const O = new Set(sel);           // objekt som ska med
  const rewritten = new Map();      // post-index -> ny argumentsträng
  const keptRels = new Set();
  let openings = 0;

  // Öppningar i de markerade (hålen i en vägg eller platta).
  rels.forEach(k => {
    if (P.types[k] !== "IFCRELVOIDSELEMENT") return;
    const a = argsOf(k), el = ifcRef1(a[4]), op = ifcRef1(a[5]);
    if (sel.has(el) && op !== null) { O.add(op); keptRels.add(k); openings++; }
  });

  // Våningen för varje markerat objekt – för en del i en sammansättning: sammansättningens våning.
  const extraContain = new Map();   // våning -> [element] som behöver en ny "ligger i"-relation
  const spatialChain = new Set();
  const isSpatial = id => /^IFC(SITE|BUILDING|BUILDINGSTOREY|SPACE|FACILITY|FACILITYPART|BRIDGE|BRIDGEPART|ROAD|ROADPART|RAILWAY|RAILWAYPART|MARINEFACILITY|SPATIALZONE)$/.test(typeOfId(id) || "");
  const addExtra = (s, e) => { if (!extraContain.has(s)) extraContain.set(s, []); extraContain.get(s).push(e); spatialChain.add(s); };
  sel.forEach(e => {
    if (contained.has(e)) { spatialChain.add(contained.get(e)); return; }
    let p = e, guard = 0;
    while (aggParent.has(p) && guard++ < 50) {
      p = aggParent.get(p);
      if (isSpatial(p)) { if (p === aggParent.get(e)) spatialChain.add(p); else addExtra(p, e); return; }
      if (contained.has(p)) { addExtra(contained.get(p), e); return; }
    }
    // Fristående: bara projektet.
  });
  // Uppåt: våning -> byggnad -> plats -> projekt.
  [...spatialChain].forEach(s => {
    let p = s, guard = 0;
    while (p !== undefined && p !== null && guard++ < 50) { O.add(p); p = aggParent.get(p); }
  });
  if (project !== null) O.add(project);

  // Relationer: behåll dem som rör det som ska med, med listorna rensade från allt annat.
  const keepList = (k, listIdx, otherIdx, filterSet) => {
    const a = argsOf(k), other = ifcRef1(a[otherIdx]);
    const list = ifcRefs(a[listIdx]).filter(id => filterSet.has(id));
    if (!list.length) return false;
    a[listIdx] = `(${list.map(x => "#" + x).join(",")})`;
    rewritten.set(k, `(${a.join(",")})`);
    keptRels.add(k);
    return other;
  };
  rels.forEach(k => {
    const t = P.types[k];
    if (t === "IFCRELCONTAINEDINSPATIALSTRUCTURE") { const a = argsOf(k); if (O.has(ifcRef1(a[5]))) keepList(k, 4, 5, O); }
    else if (t === "IFCRELAGGREGATES") { const a = argsOf(k); if (O.has(ifcRef1(a[4]))) keepList(k, 5, 4, O); }
  });
  // Typer först (deras egenskaper och material ska också med).
  const types = new Set();
  rels.forEach(k => { if (P.types[k] === "IFCRELDEFINESBYTYPE") { const t = keepList(k, 4, 5, O); if (t) types.add(t); } });
  const objOrType = new Set([...O, ...types]);
  rels.forEach(k => {
    const t = P.types[k];
    if (t === "IFCRELDEFINESBYPROPERTIES" || t.startsWith("IFCRELASSOCIATES")) keepList(k, 4, 5, objOrType);
  });

  // Allt de behållna posterna pekar på (geometri, placering, egenskaper …).
  const K = new Set();
  const stack = [];
  const push = id => { if (id === null || id === undefined || K.has(id) || !P.index.has(id)) return; K.add(id); stack.push(id); };
  O.forEach(push); types.forEach(push);
  keptRels.forEach(k => push(P.ids[k]));
  const drain = () => {
    while (stack.length) {
      const id = stack.pop(), k = P.index.get(id);
      const t = P.types[k];
      if (t.startsWith("IFCREL") && !keptRels.has(k)) continue; // en relation följer bara med om den valts ovan
      const c = rewritten.has(k) ? rewritten.get(k) : content(k);
      ifcRefs(c).forEach(r => {
        const rk = P.index.get(r);
        if (rk === undefined) return;
        if (P.types[rk].startsWith("IFCREL") && !keptRels.has(rk)) return;
        push(r);
      });
    }
  };
  drain();
  // Färger (IfcStyledItem pekar på geometrin), materialens färger och lager.
  for (let k = 0; k < P.ids.length; k++) {
    const t = P.types[k];
    if (t === "IFCSTYLEDITEM") { const a = argsOf(k); if (K.has(ifcRef1(a[0]))) push(P.ids[k]); }
    else if (t === "IFCMATERIALDEFINITIONREPRESENTATION") { const a = argsOf(k); if (K.has(ifcRef1(a[3]))) push(P.ids[k]); }
  }
  drain();
  for (let k = 0; k < P.ids.length; k++) {
    const t = P.types[k];
    if (t !== "IFCPRESENTATIONLAYERASSIGNMENT" && t !== "IFCPRESENTATIONLAYERWITHSTYLE") continue;
    const a = argsOf(k), list = ifcRefs(a[2]).filter(id => K.has(id));
    if (!list.length) continue;
    a[2] = `(${list.map(x => "#" + x).join(",")})`;
    rewritten.set(k, `(${a.join(",")})`);
    keptRels.add(k);
    push(P.ids[k]);
  }
  drain();

  // Nya "ligger i våningen"-relationer för delar som lyfts ur sin sammansättning.
  let nextId = P.ids.reduce((m, x) => (x > m ? x : m), 0) + 1;
  const extra = [];
  const owner = (() => { if (project === null) return "$"; const a = argsOf(P.index.get(project)); return /^#\d+$/.test(a[1] || "") ? a[1] : "$"; })();
  const guid = typeof ifcGuid === "function" ? ifcGuid : () => Array.from({ length: 22 }, (_, i) => "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$"[Math.floor(Math.random() * (i ? 64 : 4))]).join("");
  extraContain.forEach((els, s) => {
    if (!K.has(s)) return;
    extra.push(`#${nextId++}=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid()}',${owner},'4D-planering urval',$,(${els.map(e => "#" + e).join(",")}),#${s});`);
  });

  // Ny fil: huvudet (med nytt filnamn/beskrivning), posterna i originalordning, sedan de nya.
  let header = P.header;
  if (opts.fileName) header = header.replace(/FILE_NAME\s*\(\s*'(?:[^']|'')*'/i, `FILE_NAME('${String(opts.fileName).replace(/'/g, "''").replace(/[^\x20-\x7e]/g, "_")}'`);
  const out = [header, "\n"];
  for (let k = 0; k < P.ids.length; k++) {
    if (!K.has(P.ids[k])) continue;
    out.push(`#${P.ids[k]}=${P.types[k]}${rewritten.has(k) ? rewritten.get(k) : content(k)};\n`);
  }
  extra.forEach(x => out.push(x + "\n"));
  out.push("ENDSEC;\nEND-ISO-10303-21;\n");
  return { text: out.join(""), found: [...found], missing, openings, entities: K.size + extra.length };
}


/* ---- Enhet och schema ---------------------------------------------------------------------------- */
/* Längdenheten som "enheter per meter" (mm = 1000, m = 1, fot ≈ 3.2808). */
function ifcTcInfo(P) {
  const sch = /FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i.exec(P.header), schema = sch ? sch[1].toUpperCase() : "";
  let unit = null, project = null;
  for (let k = 0; k < P.ids.length; k++) {
    const t = P.types[k];
    if (t === "IFCPROJECT" && project === null) project = P.ids[k];
    if (unit === null && t === "IFCSIUNIT") { const a = ifcSplitArgs(P.text.slice(P.starts[k], P.ends[k])); if (a[1] === ".LENGTHUNIT." && /METRE/.test(a[3] || "")) unit = a[2] === "$" ? 1 : ({ ".MILLI.": 1000, ".CENTI.": 100, ".DECI.": 10, ".KILO.": 0.001 })[a[2]] || null; }
    if (unit === null && t === "IFCCONVERSIONBASEDUNIT") { const a = ifcSplitArgs(P.text.slice(P.starts[k], P.ends[k])); if (a[1] === ".LENGTHUNIT." && /FOOT/i.test(a[2] || "")) unit = 1 / 0.3048; else if (a[1] === ".LENGTHUNIT." && /INCH/i.test(a[2] || "")) unit = 1 / 0.0254; }
  }
  return { schema, unit, project };
}

/* ---- Färger ------------------------------------------------------------------------------------- */
/* colors: Map(GUID -> {r,g,b,a} 0–255). Geometrin (Body) i varje färgat objekt får en egen IfcStyledItem; gamla stilar på samma geometri tas bort. */
function ifcColorize(text, colors) {
  if (!colors || !colors.size) return { text, n: 0 };
  const P = ifcParse(text), T = P.text, { schema } = ifcTcInfo(P), v2x3 = /^IFC2X3/.test(schema);
  const args = k => ifcSplitArgs(T.slice(P.starts[k], P.ends[k]));
  const itemCol = new Map();   // geometri-id -> färgnyckel
  let n = 0;
  for (let k = 0; k < P.ids.length; k++) {
    const a = P.starts[k]; if (T.charCodeAt(a + 1) !== 39) continue;
    const q = T.indexOf("'", a + 2); if (q - a - 2 !== 22) continue;
    const c = colors.get(T.slice(a + 2, q)); if (!c) continue;
    const ar = args(k), shape = P.index.get(ifcRef1(ar[6])); if (shape === undefined || P.types[shape] !== "IFCPRODUCTDEFINITIONSHAPE") continue;
    const key = `${c.r},${c.g},${c.b},${c.a == null ? 255 : c.a}`; let any = false;
    ifcRefs(args(shape)[2] || "").forEach(rid => {
      const rk = P.index.get(rid); if (rk === undefined || !/^IFC(SHAPE|)REPRESENTATION$/.test(P.types[rk])) return;
      const ra = args(rk); if (/^'(Axis|Box|FootPrint|Annotation|Profile|Clearance|Reference|Lighting|CoG|SurveyPoints)'$/i.test(ra[1] || "")) return;
      ifcRefs(ra[3] || "").forEach(it => { itemCol.set(it, key); any = true; });
    });
    if (any) n++;
  }
  if (!itemCol.size) return { text, n: 0 };
  let next = P.ids.reduce((m, x) => (x > m ? x : m), 0);
  const lines = [], styleOf = new Map(), f = v => { const t = String(Math.round(v * 10000) / 10000); return /[.eE]/.test(t) ? t : t + "."; };
  const style = key => {
    if (styleOf.has(key)) return styleOf.get(key);
    const [r, g, b, al] = key.split(",").map(Number);
    const col = ++next; lines.push(`#${col}=IFCCOLOURRGB($,${f(r / 255)},${f(g / 255)},${f(b / 255)});`);
    const ren = ++next; lines.push(`#${ren}=IFCSURFACESTYLERENDERING(#${col},${f(1 - al / 255)},$,$,$,$,$,$,.NOTDEFINED.);`);
    const ss = ++next; lines.push(`#${ss}=IFCSURFACESTYLE('Trimble Connect ${key}',.BOTH.,(#${ren}));`);
    let ref = ss; if (v2x3) { ref = ++next; lines.push(`#${ref}=IFCPRESENTATIONSTYLEASSIGNMENT((#${ss}));`); }
    styleOf.set(key, ref); return ref;
  };
  itemCol.forEach((key, it) => { const s = style(key), id = ++next; lines.push(`#${id}=IFCSTYLEDITEM(#${it},(#${s}),$);`); });
  // Gamla stilar på samma geometri bort (de pekas inte på av något annat än materialens IfcStyledRepresentation, som får sin lista rensad).
  const drop = new Set();
  for (let k = 0; k < P.ids.length; k++) if (P.types[k] === "IFCSTYLEDITEM") { const a = args(k); if (itemCol.has(ifcRef1(a[0]))) drop.add(P.ids[k]); }
  const out = [P.header, "\n"];
  for (let k = 0; k < P.ids.length; k++) {
    if (drop.has(P.ids[k])) continue;
    let c = T.slice(P.starts[k], P.ends[k]);
    if (drop.size && (P.types[k] === "IFCSTYLEDREPRESENTATION" || P.types[k] === "IFCPRESENTATIONLAYERWITHSTYLE")) {
      const a = ifcSplitArgs(c), li = P.types[k] === "IFCSTYLEDREPRESENTATION" ? 3 : 2, list = ifcRefs(a[li]).filter(x => !drop.has(x)); a[li] = `(${list.map(x => "#" + x).join(",")})`; c = `(${a.join(",")})`;
    }
    out.push(`#${P.ids[k]}=${P.types[k]}${c};\n`);
  }
  lines.forEach(l => out.push(l + "\n"));
  out.push("ENDSEC;\nEND-ISO-10303-21;\n");
  return { text: out.join(""), n };
}

/* ---- Skala längder (olika längdenhet i modellerna) --------------------------------------------- */
/* Argument (index) som är längder, per geometrityp. Allt annat med decimaltal i geometrin rapporteras. */
const IFC_LEN = {
  IFCCARTESIANPOINT: [0], IFCCARTESIANPOINTLIST3D: [0], IFCCARTESIANPOINTLIST2D: [0],
  IFCEXTRUDEDAREASOLID: [3], IFCEXTRUDEDAREASOLIDTAPERED: [3],
  IFCRECTANGLEPROFILEDEF: [3, 4], IFCROUNDEDRECTANGLEPROFILEDEF: [3, 4, 5], IFCRECTANGLEHOLLOWPROFILEDEF: [3, 4, 5, 6, 7],
  IFCCIRCLEPROFILEDEF: [3], IFCCIRCLEHOLLOWPROFILEDEF: [3, 4], IFCELLIPSEPROFILEDEF: [3, 4],
  IFCISHAPEPROFILEDEF: [3, 4, 5, 6, 7, 8], IFCASYMMETRICISHAPEPROFILEDEF: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  IFCLSHAPEPROFILEDEF: [3, 4, 5, 6, 7, 9, 10], IFCTSHAPEPROFILEDEF: [3, 4, 5, 6, 7, 8, 9, 12], IFCUSHAPEPROFILEDEF: [3, 4, 5, 6, 7, 9],
  IFCCSHAPEPROFILEDEF: [3, 4, 5, 6, 7, 8], IFCZSHAPEPROFILEDEF: [3, 4, 5, 6, 7], IFCTRAPEZIUMPROFILEDEF: [3, 4, 5, 6],
  IFCCIRCLE: [1], IFCELLIPSE: [1, 2], IFCVECTOR: [1], IFCOFFSETCURVE2D: [1], IFCOFFSETCURVE3D: [1],
  IFCSWEPTDISKSOLID: [1, 2], IFCBLOCK: [1, 2, 3], IFCRIGHTCIRCULARCYLINDER: [1, 2], IFCRIGHTCIRCULARCONE: [1, 2], IFCSPHERE: [1], IFCRECTANGULARPYRAMID: [1, 2, 3],
  IFCBOUNDINGBOX: [1, 2, 3], IFCPOLYGONALFACESET: [], IFCTRIANGULATEDFACESET: []
};
/* Typer med decimaltal som inte är längder (eller inte är geometri) – rörs inte och rapporteras inte. */
const IFC_NOLEN = /^IFC(DIRECTION|COLOURRGB|SURFACESTYLE|STYLEDITEM|PRESENTATIONSTYLE|CARTESIANTRANSFORMATIONOPERATOR|PROPERTY|QUANTITY|ELEMENTQUANTITY|SIUNIT|MEASUREWITHUNIT|CONVERSIONBASEDUNIT|DERIVEDUNIT|DIMENSIONALEXPONENTS|GEOMETRICREPRESENTATION|OWNERHISTORY|PERSON|ORGANIZATION|APPLICATION|COMPLEXPROPERTY|MATERIAL|REL|REVOLVEDAREASOLID|INDEXEDPOLYCURVE|TEXTSTYLE|CURVESTYLE|FILLAREASTYLE|BSPLINE|RATIONALBSPLINE|CALENDARDATE|LOCALTIME|DATEANDTIME|COORDINATEDUNIVERSALTIMEOFFSET|POSTALADDRESS|TELECOMADDRESS|TABLE|COSTVALUE|TASK|WORKTIME|LAGTIME|SCHEDULETIMECONTROL|DOOR|WINDOW|SITE|BUILDING|SPACE|STAIRFLIGHT|COVERING|CLASSIFICATION|EXTERNALREFERENCE|LIBRARY|DOCUMENT|SURFACESTYLE)/;
function ifcScaleArgs(type, content, f, unknown) {
  const idx = IFC_LEN[type];
  const fmt = v => { const r = Math.round(v * 1e6) / 1e6, t = String(r); return /[.eE]/.test(t) ? t : t + "."; };
  const sc = s => s.replace(/(^|[(,\s])(-?\d+\.\d*(?:E[+-]?\d+)?|-?\d+E[+-]?\d+)(?=[,)\s]|$)/gi, (m, p, x) => p + fmt(parseFloat(x) * f));
  if (idx) { if (!idx.length) return content; const a = ifcSplitArgs(content); idx.forEach(i => { if (a[i] !== undefined && a[i] !== "$") a[i] = sc(a[i]); }); return `(${a.join(",")})`; }
  if (type === "IFCTRIMMEDCURVE" && /IFCPARAMETERVALUE/i.test(content)) unknown.add("IFCTRIMMEDCURVE (parametrar)");
  else if (!IFC_NOLEN.test(type) && /[(,]-?\d+\.\d*(?:E[+-]?\d+)?[,)]/i.test(content.replace(/'(?:[^']|'')*'/g, "''"))) unknown.add(type);
  return content;
}

/* ---- Slå ihop --------------------------------------------------------------------------------- */
/* files: [{ text, name }] med samma schema. Den första (största) är basen: dess projekt, enheter och geometrikontext.
   De andra får nya id:n efter basens, sitt projekt utbytt mot basens (platserna läggs i basens projektrelation),
   sina geometrikontexter utbytta mot basens med samma identifierare, och längderna omräknade till basens enhet. */
function ifcMerge(files, opts = {}) {
  const parsed = files.map(f => { const P = ifcParse(f.text); return Object.assign({ P, name: f.name }, ifcTcInfo(P)); });
  const base = parsed[0], BP = base.P, BT = BP.text;
  const argsOf = (P, k) => ifcSplitArgs(P.text.slice(P.starts[k], P.ends[k]));
  // Basens kontexter (modell + delkontexter per identifierare) och projektrelation.
  let baseCtx = null; const baseSub = new Map(); let baseAgg = null, baseAggArgs = null; const extraSites = [];
  for (let k = 0; k < BP.ids.length; k++) {
    const t = BP.types[k];
    if (t === "IFCGEOMETRICREPRESENTATIONCONTEXT" && baseCtx === null) baseCtx = BP.ids[k];
    else if (t === "IFCGEOMETRICREPRESENTATIONSUBCONTEXT") { const a = argsOf(BP, k); baseSub.set(`${a[0]}|${a[1]}`.toUpperCase(), BP.ids[k]); }
    else if (t === "IFCRELAGGREGATES" && baseAgg === null) { const a = argsOf(BP, k); if (ifcRef1(a[4]) === base.project) { baseAgg = k; baseAggArgs = a; } }
  }
  let maxId = BP.ids.reduce((m, x) => (x > m ? x : m), 0);
  const out = [], unknown = new Set(), notes = [];
  let header = BP.header;
  if (opts.fileName) header = header.replace(/FILE_NAME\s*\(\s*'(?:[^']|'')*'/i, `FILE_NAME('${String(opts.fileName).replace(/'/g, "''").replace(/[^\x20-\x7e]/g, "_")}'`);
  const bodyLines = [];
  for (const F of parsed.slice(1)) {
    const P = F.P, T = P.text, off = maxId;
    const f = base.unit && F.unit && Math.abs(base.unit / F.unit - 1) > 1e-9 ? base.unit / F.unit : 1;
    if (f !== 1) notes.push(`${F.name}: längder × ${Math.round(f * 1e6) / 1e6}`);
    const map = new Map(), skip = new Set();
    if (F.project !== null) { map.set(F.project, base.project); skip.add(F.project); }
    for (let k = 0; k < P.ids.length; k++) {
      const t = P.types[k];
      if (t === "IFCGEOMETRICREPRESENTATIONCONTEXT" && baseCtx !== null) { map.set(P.ids[k], baseCtx); skip.add(P.ids[k]); }
      else if (t === "IFCGEOMETRICREPRESENTATIONSUBCONTEXT") { const a = argsOf(P, k), hit = baseSub.get(`${a[0]}|${a[1]}`.toUpperCase()); if (hit) { map.set(P.ids[k], hit); skip.add(P.ids[k]); } }
      else if (t === "IFCUNITASSIGNMENT") skip.add(P.ids[k]);
      else if (t === "IFCRELAGGREGATES" && baseAgg !== null) { const a = argsOf(P, k); if (ifcRef1(a[4]) === F.project) { skip.add(P.ids[k]); ifcRefs(a[5]).forEach(s => extraSites.push(s + off)); } }
    }
    const remap = s => {
      let o = "", inStr = false;
      for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if (c === 39) inStr = !inStr;
        if (!inStr && c === 35) { let j = i + 1, v = 0, d; while ((d = s.charCodeAt(j)) >= 48 && d <= 57) { v = v * 10 + (d - 48); j++; } o += "#" + (map.has(v) ? map.get(v) : v + off); i = j - 1; continue; }
        o += s[i];
      }
      return o;
    };
    let mx = 0;
    for (let k = 0; k < P.ids.length; k++) {
      const id = P.ids[k]; if (id > mx) mx = id; if (skip.has(id)) continue;
      let c = T.slice(P.starts[k], P.ends[k]);
      if (f !== 1) c = ifcScaleArgs(P.types[k], c, f, unknown);
      bodyLines.push(`#${id + off}=${P.types[k]}${remap(c)};\n`);
    }
    maxId = off + mx;
  }
  out.push(header, "\n");
  for (let k = 0; k < BP.ids.length; k++) {
    let c = BT.slice(BP.starts[k], BP.ends[k]);
    if (k === baseAgg && extraSites.length) { const a = baseAggArgs.slice(); a[5] = `(${[...ifcRefs(a[5]), ...extraSites].map(x => "#" + x).join(",")})`; c = `(${a.join(",")})`; }
    out.push(`#${BP.ids[k]}=${BP.types[k]}${c};\n`);
  }
  out.push(...bodyLines, "ENDSEC;\nEND-ISO-10303-21;\n");
  if (unknown.size) notes.push(`okänd längdomräkning för ${[...unknown].slice(0, 6).join(", ")}`);
  return { text: out.join(""), notes };
}

/* ---- Trimble Connect ----------------------------------------------------------------------------- */
const ifcTcViewer = () => (typeof mgReal !== "undefined" && mgReal.viewer) || (API && API.viewer);
/* Färger som dashboarden satt (model-guard.js anropar ifcTcLogState vid setObjectState). Nyckel: modelId|runtimeId. */
const ifcTcColorLog = { all: null, by: new Map() };
function ifcTcLogState(sel, state) {
  if (!state || state.color === undefined) return;
  const col = state.color === "reset" ? null : ifcTcColor(state.color);
  const groups = sel && sel.modelObjectIds;
  if (!groups) { ifcTcColorLog.by.clear(); ifcTcColorLog.all = col; return; }
  groups.forEach(g => { const rids = g.objectRuntimeIds; if (!rids) { [...ifcTcColorLog.by.keys()].forEach(key => { if (key.startsWith(g.modelId + "|")) ifcTcColorLog.by.delete(key); }); if (col) ifcTcColorLog.by.set(g.modelId + "|*", col); return; } rids.forEach(r => { if (col) ifcTcColorLog.by.set(g.modelId + "|" + r, col); else ifcTcColorLog.by.delete(g.modelId + "|" + r); }); });
}
function ifcTcColor(c) {
  if (!c) return null;
  if (typeof c === "string") { const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c.trim()); if (!m) return null; const n = parseInt(m[1], 16); return { r: n >> 16, g: (n >> 8) & 255, b: n & 255, a: m[2] ? parseInt(m[2], 16) : 255 }; }
  if (typeof c === "object" && c.r != null) { const a = c.a == null ? 255 : (c.a <= 1 && !Number.isInteger(c.a) ? Math.round(c.a * 255) : c.a); return { r: Math.round(c.r), g: Math.round(c.g), b: Math.round(c.b), a }; }
  return null;
}
/* Behörighet till TC:s REST-API (samma sätt som 4D-planering): tillägget ber om en åtkomsttoken, användaren godkänner en gång i TC. */
let ifcTcTok = null, ifcTcTokAt = 0;
async function ifcTcToken() {
  if (ifcTcTok && Date.now() - ifcTcTokAt < 50 * 60 * 1000) return ifcTcTok;
  const t0 = Date.now();
  while (Date.now() - t0 < 120000) {
    const r = await API.extension.requestPermission("accesstoken");
    if (typeof r === "string" && r.split(".").length === 3) { ifcTcTok = r; ifcTcTokAt = Date.now(); return r; }
    if (r === "denied") throw new Error("tillägget fick inte behörighet till Trimble Connect (nekad)");
    await new Promise(res => setTimeout(res, 2000));   // väntar på godkännandet i Trimble Connect
  }
  throw new Error("inget godkännande från Trimble Connect inom 2 minuter");
}
async function ifcTcApiBase(tokenVal, project) {
  const byLocation = { europe: "https://app21.connect.trimble.com/tc/api/2.0", asia: "https://app31.connect.trimble.com/tc/api/2.0", australia: "https://app32.connect.trimble.com/tc/api/2.0" };
  try {
    const res = await fetch("https://app.connect.trimble.com/tc/api/2.0/regions", { headers: { Authorization: `Bearer ${tokenVal}` } });
    if (res.ok) { const regions = await res.json(), loc = String(project.location || "").toLowerCase(), hit = (regions || []).find(r => String(r.location || r.region || "").toLowerCase() === loc), uri = hit && (hit["tc-api"] || hit.tcApi || hit.serviceUri || (hit.origin ? `https://${hit.origin}/tc/api/2.0` : "")); if (uri) return uri.replace(/\/$/, ""); }
  } catch (e) { /* kända adresser */ }
  return byLocation[String(project.location || "").toLowerCase()] || "https://app.connect.trimble.com/tc/api/2.0";
}
async function ifcTcDownload(spec) {
  const tokenVal = await ifcTcToken(), base = await ifcTcApiBase(tokenVal, await API.project.getProject()), H = { Authorization: `Bearer ${tokenVal}` };
  const F = encodeURIComponent(spec.id), ver = spec.versionId && spec.versionId !== spec.id ? encodeURIComponent(spec.versionId) : null;
  const paths = ver ? [`files/fs/${F}/downloadurl?versionId=${ver}`, `files/${F}/downloadurl?versionId=${ver}`, `files/fs/${ver}/downloadurl`] : [`files/fs/${F}/downloadurl`, `files/${F}/downloadurl`];
  let lastErr = "";
  for (const path of paths) {
    try {
      const r0 = await fetch(`${base}/${path}`, { headers: H }); if (!r0.ok) { lastErr = String(r0.status); continue; }
      const body = await r0.text(); let d = body; try { d = JSON.parse(body); } catch (e) { /* ren text */ }
      const url = typeof d === "string" ? d.replace(/^"|"$/g, "") : (d && (d.url || d.downloadUrl || d.downloadURL)) || null; if (!url) continue;
      let r = await fetch(url); if (r.status === 401 || r.status === 403) r = await fetch(url, { headers: H });
      if (!r.ok) { lastErr = String(r.status); continue; }
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) { lastErr = e.message; }
  }
  throw new Error(`kunde inte hämta ${spec.name || spec.id} från Trimble Connect (${lastErr || "ingen länk"})`);
}
async function ifcTcUnzip(bytes) {
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) return bytes;
  if (typeof JSZip === "undefined") await new Promise((ok, fail) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"; s.onload = ok; s.onerror = () => fail(new Error("kunde inte läsa in zip-stödet")); document.head.appendChild(s); });
  const zip = await JSZip.loadAsync(bytes), f = Object.values(zip.files).find(x => !x.dir && /\.ifc$/i.test(x.name));
  if (!f) throw new Error("zip-filen innehåller ingen IFC-fil"); return new Uint8Array(await f.async("uint8array"));
}
/* Det som syns i TC: [{ spec, guids:Set, colors:Map(guid -> rgba) }] per laddad modell. */
async function ifcTcVisible(say) {
  const V = ifcTcViewer(); if (!V || typeof V.getObjects !== "function") throw new Error("3D-vyn i Trimble Connect är inte ansluten");
  let specs = []; try { specs = (await V.getModels("loaded")) || []; } catch (e) { specs = (await V.getModels()) || []; }
  say("Läser vilka objekt som syns …");
  const vis = (await V.getObjects(undefined, { visible: true })) || [];
  let pres = null; try { pres = typeof V.getPresentation === "function" ? await V.getPresentation() : null; } catch (e) { pres = null; }
  const presCol = new Map(); ((pres && pres.elements) || []).forEach(e => { const c = ifcTcColor(e.color); if (c && e.sourceId) presCol.set(String(e.sourceId), c); });
  const out = [];
  for (const m of vis) {
    const rids = (m.objects || []).map(o => (typeof o === "object" ? o.id : o)).filter(x => x != null); if (!rids.length) continue;
    const spec = specs.find(s => s.id === m.modelId || s.versionId === m.modelId) || { id: m.modelId, name: m.modelId };
    const guids = new Set(), colors = new Map();
    for (let i = 0; i < rids.length; i += 5000) {
      const part = rids.slice(i, i + 5000), ext = (await V.convertToObjectIds(m.modelId, part)) || [];
      part.forEach((rid, j) => {
        const g = ext[j]; if (!g) return; guids.add(String(g));
        const c = presCol.get(String(g)) || ifcTcColorLog.by.get(m.modelId + "|" + rid) || ifcTcColorLog.by.get(m.modelId + "|*") || ifcTcColorLog.all;
        if (c) colors.set(String(g), c);
      });
    }
    out.push({ spec, guids, colors, n: rids.length });
  }
  return out;
}
const ifcTcBytesName = s => String(s || "").replace(/\.ifc(zip)?$/i, "");
/* Hela flödet → { bytes, name, notes }. */
async function ifcTcExport(say = () => {}) {
  const vis = await ifcTcVisible(say);
  if (!vis.length) throw new Error("inga synliga objekt i 3D-vyn");
  const files = [], notes = [];
  for (const v of vis) {
    const nm = v.spec.name || v.spec.id;
    if (v.spec.name && !/\.ifc(zip)?$/i.test(v.spec.name)) { notes.push(`${nm}: inte IFC, kom inte med`); continue; }
    say(`Hämtar ${nm} från Trimble Connect …`);
    const text = ifcBytesToStr(await ifcTcUnzip(await ifcTcDownload(v.spec)));
    say(`Plockar ut ${v.guids.size} synliga objekt ur ${nm} …`); await new Promise(r => setTimeout(r, 20));
    const sub = ifcSubset(text, [...v.guids]);
    if (!sub.text) { notes.push(`${nm}: objekten finns inte i filen`); continue; }
    if (sub.missing.length) notes.push(`${nm}: ${sub.missing.length} av ${v.guids.size} hittades inte i filen`);
    const col = ifcColorize(sub.text, v.colors);
    files.push({ text: col.text, name: nm, n: sub.found.length, colored: col.n, size: col.text.length });
  }
  if (!files.length) throw new Error(notes.join(" · ") || "inget att exportera");
  // Basen: den största filen. Olika schema (IFC2X3/IFC4) slås ihop var för sig.
  const groups = new Map();
  files.forEach(f => { const s = (/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i.exec(f.text.slice(0, 4000)) || [])[1] || "?"; const k = /^IFC2X3/i.test(s) ? "IFC2X3" : s.toUpperCase().slice(0, 4); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{8})(\d{4})$/, "$1-$2");
  const result = [];
  for (const [schema, list] of groups) {
    list.sort((a, b) => b.size - a.size);
    say(`Slår ihop ${list.length} ${list.length === 1 ? "modell" : "modeller"} …`); await new Promise(r => setTimeout(r, 20));
    const name = `Som i TC ${stamp}${groups.size > 1 ? " " + schema : ""}.ifc`;
    const m = list.length === 1 ? { text: list[0].text, notes: [] } : ifcMerge(list, { fileName: name });
    result.push({ name, bytes: ifcStrToBytes(m.text), models: list.map(f => `${ifcTcBytesName(f.name)} (${f.n} objekt, ${f.colored} färgade)`), notes: m.notes });
  }
  if (groups.size > 1) notes.push("modellerna har olika IFC-schema och blev en fil per schema");
  return { files: result, notes };
}
function ifcTcSave(bytes, name, doc = document) {
  const win = doc.defaultView || window, url = win.URL.createObjectURL(new Blob([bytes], { type: "application/x-step" })), a = doc.createElement("a");
  a.href = url; a.download = name; doc.body.appendChild(a); a.click(); a.remove(); setTimeout(() => win.URL.revokeObjectURL(url), 30000);
}
/* Knappen (sidhuvudet och lägesbilden). */
async function ifcTcExportUi(say, doc) {
  if (ifcTcExportUi.busy) return; ifcTcExportUi.busy = true;
  const tell = say || (t => modelToast(t));
  try {
    const r = await ifcTcExport(tell);
    r.files.forEach(f => ifcTcSave(f.bytes, f.name, doc));
    const msg = r.files.map(f => `${f.name}: ${f.models.join(", ")}${f.notes.length ? " – " + f.notes.join("; ") : ""}`).join(" · ") + (r.notes.length ? " · " + r.notes.join(" · ") : "");
    tell(`Sparad i Hämtade filer: ${msg}`);
    return r;
  } catch (e) { console.warn("IFC som i TC", e); tell("Kunde inte skapa IFC: " + ((e && e.message) || e)); return null; }
  finally { ifcTcExportUi.busy = false; }
}
if (typeof document !== "undefined") document.addEventListener("DOMContentLoaded", () => { const b = document.getElementById("btnExportIfcTc"); if (b) b.onclick = () => ifcTcExportUi(); });
if (typeof module !== "undefined") module.exports = { ifcParse, ifcSubset, ifcSplitArgs, ifcRefs, ifcColorize, ifcMerge, ifcTcInfo, ifcScaleArgs, ifcBytesToStr, ifcStrToBytes };
