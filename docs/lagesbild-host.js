/* Lägesbild med SketchUp-design ur Trimble Connect (Victor 2026-12-21: "bygga in Sketchup-lägesbildens design och verktyg").
   Sidan docs/lagesbild/lagesbild.html är SketchUp-tilläggets egen lägesbild (hämtas med tools/lagesbild_fran_sketchup.py), så
   bubblornas design, listan, färgförklaringen, titeln, loggor, QR, beroenden, milstolpar, egna bubblor, låsta lägen, SVG m.m. är
   exakt desamma. Här ersätts SketchUps callbacks (window.sketchup.*): fotot kommer ur TC (högupplöst via photo-hires.js), vyerna
   sparas med TC-kameran, och Spara PNG/SVG laddas ner (PNG förlustfritt komprimerad med png-compact.js).
   Sidan öppnas i en egen flik; tillåter inte webbläsaren det visas den över dashboarden. */
const LB_VER = "2026-12-21 12:30";
const LB_PW = 2400;                                    // förhandsbildens bredd (som i SketchUp); "Hög" upplösning använder hela TC-fotot
const LB_FARG_STALL = "#6eaae6";
const lbKey = k => `4ddash-lb-${k}-${(typeof projectId !== "undefined" && projectId) || "x"}`;
const lbGet = (k, def) => { try { const v = localStorage.getItem(lbKey(k)); return v ? JSON.parse(v) : def; } catch (e) { return def; } };
const lbSet = (k, v) => { try { localStorage.setItem(lbKey(k), JSON.stringify(v)); return true; } catch (e) { return false; } };
const lbVyer = () => lbGet("vyer", {});
const lbVyNamn = () => Object.keys(lbVyer()).sort((a, b) => a.localeCompare(b, "sv"));
const lbVecka = iso => { const d = new Date(iso + "T00:00:00Z"), dn = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dn + 3); const f = new Date(Date.UTC(d.getUTCFullYear(), 0, 4)); return 1 + Math.round(((d - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7); };
const lbSvDatum = iso => { const d = new Date(iso + "T00:00:00Z"); return `${d.getUTCDate()} ${["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"][d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

const LB = { win: null, frame: null, wrap: null, foto: null, vy: null, inst: null, osparat: false, ut: null, tmpl: null, busy: false };

/* Aktiviteterna i tidplanen i SketchUps format. */
function lbAkt(a, at) {
  const ph = typeof ganttPhaseAt === "function" ? ganttPhaseAt(a, at) : "planerad";
  const stall = /^st[äa]llning/i.test(itemLabel(a));
  return { id: phbKey(a), aid: String(a.activityId || a.activity || ""), namn: itemLabel(a), status: stall ? "stallning" : ph,
    start: a.startDate || "", slut: a.endDate || a.startDate || "", progress: Math.round(+a.progress || 0), omrade: a.area || "",
    kritisk: !!(a.critical || a.isCritical), bl: [a.baselineStartDate || null, a.baselineEndDate || null], n: (a.members || [a]).length };
}
function lbFore(acts) {
  const keyOfItem = new Map(); acts.forEach(a => (a.members || [a]).forEach(m => keyOfItem.set(String(m.id), phbKey(a))));
  const ut = {};
  acts.forEach(a => { const k = phbKey(a), f = new Set(); (a.members || [a]).forEach(m => (m.dependsOn || []).forEach(pid => { const pk = keyOfItem.get(String(pid)); if (pk && pk !== k) f.add(pk); })); if (f.size) ut[k] = [...f]; });
  return ut;
}

/* Fotot kan vara en bild (ImageBitmap/canvas) från photo-hires.js – blob-adresser kräver en Blob. */
async function lbBlob(img) {
  if (img instanceof Blob) return img;
  const w = img.width, h = img.height, c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(img, 0, 0);
  const b = await new Promise(r => c.toBlob(r, "image/png")); if (!b) throw new Error("kunde inte göra om fotot till en bild"); return b;
}
/* Fotot → data till sidan: alla aktiviteter som syns i bilden får en punkt (som när SketchUp tar en lägesbild). */
async function lbData(foto, inst, vy) {
  const at = (typeof ganttAsOf !== "undefined" && ganttAsOf) || todayISO();
  const st = await phbBuild(foto.blob, foto.cam, "all");
  const bw = st.bmp.width, bh = st.bmp.height, PW = Math.min(LB_PW, bw), PH = Math.round(PW * bh / bw), f = PW / st.W;
  const c = document.createElement("canvas"); c.width = PW; c.height = PH; const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(st.bmp, 0, 0, PW, PH);
  const prev = await new Promise(r => c.toBlob(r, "image/png"));

  foto.blob = await lbBlob(foto.blob);
  /* Blob-adresserna skapas i sidans eget fönster (lbUrl): tillägget ligger i en ram i TC, och webbläsaren delar inte dess blob-adresser
     med en egen flik (Victor 12-21: "bilden blev vit" i egen flik). */
  foto.prevBlob = prev; foto.w = bw; foto.h = bh; foto.pw = PW;
  const placed = st.placed;
  const poster = st.cards.filter(cd => !cd.a.__free).map(cd => Object.assign(lbAkt(cd.a, at), placed ? { x: cd.ax * f, y: cd.ay * f } : { x: null, y: null }));
  const all = mergeActivityGroups((typeof ganttShownItems !== "undefined" ? ganttShownItems : []).filter(i => i.startDate)).filter(a => !(a.temporary && a.bubbleOff));
  const alla = all.map(a => { const p = lbAkt(a, at); return [p.id, p.namn, p.start, p.slut, p.progress, p.omrade, p.status, p.aid, p.kritisk, p.bl]; });
  const pnamn = (typeof projectName !== "undefined" && projectName) || "";
  const vyer = lbVyer();
  return {
    alla, ljus: lbGet("ljus", false), bild: "__BILD__", w: PW, h: PH, per: at, vecka: lbVecka(at), titel: `v.${lbVecka(at)} · ${lbSvDatum(at)}`,
    kalla: pnamn ? `Trimble Connect – ${pnamn}` : "Trimble Connect",
    blNamn: (typeof planBaselineMeta !== "undefined" && planBaselineMeta && (planBaselineMeta.name || planBaselineMeta.namn)) || (all.some(a => a.baselineStartDate) ? "Baslinje" : ""),
    farger: Object.assign({}, PHB_COL, { stallning: LB_FARG_STALL }), poster, loggor: lbGet("loggor", []),
    vyer: lbVyNamn(), vy: vy || null, inst: inst || lbGet("stil", {}), senast: vy && vyer[vy] ? vyer[vy].senast || "" : "",
    fore: lbFore(all), jmf: [], kallaFil: "", hinder: {}, skala: null, version: "TC " + LB_VER,
    __info: placed ? "" : (st.note || "Kunde inte räkna ut var objekten ligger i bilden.")
  };
}

/* ----- Sidan: mall + data skrivs in i en flik (eller en ram över dashboarden) ----- */
async function lbMall() {
  if (LB.tmpl) return LB.tmpl;
  const r = await fetch("lagesbild/lagesbild.html?v=" + encodeURIComponent(LB_VER)); if (!r.ok) throw new Error("kunde inte läsa lagesbild.html (" + r.status + ")");
  return (LB.tmpl = await r.text());
}
const lbOpen = () => { try { return !!(LB.win && !LB.win.closed); } catch (e) { return false; } };
const lbPage = () => (lbOpen() ? LB.win : LB.frame && LB.frame.contentWindow) || null;
const LB_URL = "lagesbild/index.html";
/* Laddaren (lagesbild/index.html) hämtar sidan härifrån: lbHtml() → färdig HTML, lbKlar(fönster) när den är inskriven. */
const lbUrl = (w, blob) => (w && w.URL ? w.URL : URL).createObjectURL(blob);
window.lbHtml = w => (LB.html ? LB.html.replace('"__BILD__"', () => JSON.stringify(lbUrl(w, LB.foto.prevBlob))) : null);
window.lbKlar = w => { try { lbAnpassa(w, LB.data); } catch (e) { console.warn("Lägesbild", e); } lbKollaBild(w); };
/* Felsökning (Victor 12-21: vit bild i egen flik): läser fliken fotot, och är fotot självt tomt/vitt? Svaret står på statusraden. */
function lbKollaBild(w) {
  try {
    const im = new w.Image(), u = lbUrl(w, LB.foto.prevBlob), say = t => { try { w.status(t); } catch (e) { /* */ } };
    im.onerror = () => say("Fliken kunde inte läsa fotot – öppna lägesbilden utan egen flik (Stäng och tryck på kameran igen) och berätta gärna för Claude.");
    im.onload = () => {
      const c = w.document.createElement("canvas"); c.width = 64; c.height = 40; const x = c.getContext("2d"); x.drawImage(im, 0, 0, 64, 40);
      const d = x.getImageData(0, 0, 64, 40).data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (hi - lo < 6) say(`Fotot från Trimble Connect är tomt (${hi > 200 ? "vitt" : "enfärgat"}). TC-fliken måste synas på skärmen medan fotot tas – ta om fotot med "Ny bild från TC-kameran" när TC syns.`);
    };
    im.src = u;
  } catch (e) { /* */ }
}
async function lbVisa(inst, vy, flik) {
  const mall = await lbMall();
  const data = await lbData(LB.foto, inst, vy);
  LB.vy = vy || null; LB.inst = data.inst; LB.osparat = false; LB.data = data;
  const vard = `<script>window.sketchup = (window.opener && window.opener.lbHost ? window.opener : window.parent).lbHost(window);</script>`;
  LB.html = mall.replace("<!--VARD-->", vard).replace("__DATA__", () => JSON.stringify(data).replace(/<\//g, "<\\/")).replace("__BW__", String(data.w))
    .replace(/Tar bilden i hög upplösning i SketchUp…/g, "Hämtar hela TC-fotot …").replace(/Skickar bilden till SketchUp…/g, "Sparar …");
  const ram = () => {
    if (lbOpen()) { try { LB.win.close(); } catch (e) { /* */ } LB.win = null; }
    if (!LB.wrap) { LB.wrap = document.createElement("div"); LB.wrap.className = "lb-wrap"; (document.fullscreenElement || document.body).appendChild(LB.wrap); }
    if (LB.frame) LB.frame.remove();
    LB.frame = document.createElement("iframe"); LB.frame.className = "lb-frame"; LB.frame.title = "Lägesbild"; LB.frame.src = LB_URL + "?t=" + Date.now(); LB.wrap.appendChild(LB.frame);
  };
  const viaFlik = flik === true || (flik !== false && !LB.frame);
  if (!viaFlik) { ram(); return; }
  let w = null; try { w = window.open(LB_URL + "?t=" + Date.now(), "dash-lagesbild"); } catch (e) { w = null; }
  if (!w) { if (flik === true) { modelToast("Webbläsaren eller Trimble Connect tillät inte en ny flik – tillåt popup-fönster för tillägget."); return; } ram(); return; }
  LB.win = w; if (LB.wrap) { LB.wrap.remove(); LB.wrap = LB.frame = null; }
  try { w.focus(); } catch (e) { /* */ }
}
/* Efter laddning: TC-anpassningar av panelen (SketchUp-texter, sådant som bara finns i SketchUp). */
function lbAnpassa(w, data) {
  const doc = w.document, $ = id => doc.getElementById(id);
  doc.title = "Lägesbild – Trimble Connect";
  doc.querySelectorAll("button").forEach(b => {
    const t = b.textContent.trim();
    if (t.startsWith("Ny bild från SketchUp")) { b.textContent = "Ny bild från TC-kameran"; b.title = "Tar ett nytt (högupplöst) foto med kameran som den står i Trimble Connect just nu"; }
    if (t.startsWith("IFC till TC")) { b.textContent = "IFC som i TC…"; b.title = "Allt som syns i 3D-vyn i Trimble Connect just nu, med färgerna, som en sammanslagen IFC-fil"; b.onclick = () => { if (typeof ifcTcExportUi === "function") ifcTcExportUi(txt => { try { w.status(txt); } catch (e) { /* */ } }, doc); }; return; }
    if (/^Ritningslayout/.test(t)) { b.disabled = true; b.title = "Finns bara i SketchUp än så länge"; b.style.opacity = ".45"; }
    if (t.startsWith("Importera tidplan")) b.style.display = "none";
  });
  const ifc = doc.querySelector('button[onclick^="ifcExport"]'); if (ifc && ifc.parentElement) ifc.parentElement.querySelectorAll("label,select,a").forEach(e => { e.style.display = "none"; });
  doc.querySelectorAll(".hint").forEach(h => { if (/^En vy minns kamera/.test(h.textContent)) h.textContent = "En vy minns TC-kameran, period, val, skala och var bubblorna, listan och förklaringen ligger. Vyerna sparas i den här webbläsaren."; });
  // Upplösning: förhandsbilden är högst LB_PW bred, TC-fotot kan vara upp till 8000 px.
  const up = $("upplos"), F = LB.foto;
  if (up && F) {
    const full = F.w / F.pw, opt = [[1, `Standard (${F.pw} px bred)`]];
    [2, 3].forEach(k => { if (k < full - 0.05) opt.push([k, `${k}× (${Math.round(F.pw * k)} px)`]); });
    if (full > 1.05) opt.push([Math.round(full * 1000) / 1000, `Hela TC-fotot (${F.w}×${F.h} px)`]);
    up.innerHTML = opt.map(([v, t]) => `<option value="${v}">${t}</option>`).join(""); up.value = String(opt[opt.length - 1][0]);
  }
  // Interaktiv HTML: ny fil, eller lägg till vyn som flik i en befintlig interaktiv lägesbild (väljs först, medan klicket gäller)
  const ih = doc.querySelector('button[onclick="tillHtml()"]');
  if (ih) {
    ih.onclick = () => { LB.htmlBas = null; w.tillHtml(); };
    const t = doc.createElement("button"); t.style.flex = "0 0 auto"; t.textContent = "+ flik"; t.title = "Lägg till den här vyn som en ny flik i en befintlig interaktiv lägesbild (välj filen)";
    t.onclick = () => {
      const inp = doc.createElement("input"); inp.type = "file"; inp.accept = ".html,.htm,text/html";
      inp.onchange = () => { const f = inp.files && inp.files[0]; if (!f) return; f.text().then(txt => {
        const m = /<script type="application\/json" id="nsvvyer">([\s\S]*?)<\/script>/.exec(txt); let v = null; try { v = m && JSON.parse(m[1]); } catch (e) { v = null; }
        if (!Array.isArray(v)) { w.status("Filen är inte en interaktiv lägesbild."); return; }
        LB.htmlBas = { vyer: v, namn: f.name }; w.tillHtml(); }); };
      inp.click();
    };
    ih.after(t);
  }
  // Spara JPG: samma bild som PNG, men ca en sjättedel så stor (Victor: "under 10 MB?")
  const png = doc.querySelector('button[onclick="spara(\'png\')"]');
  if (png) { const j = doc.createElement("button"); j.className = "pri"; j.style.flex = "1"; j.textContent = "Spara JPG"; j.title = "JPG i mycket hög kvalitet (95 %) – ser likadan ut som PNG men blir ca en sjättedel så stor"; j.onclick = () => { LB.jpg = true; w.spara("png"); }; png.after(j); png.title = "Förlustfri PNG – exakt samma pixlar (stor fil)"; }
  const topp = doc.querySelector(".topp");
  if (topp) {
    const h1 = doc.createElement("div"); h1.className = "rad lb-tc"; h1.style.flexWrap = "wrap"; topp.appendChild(h1);
    const mk = (txt, tit, fn) => { const b = doc.createElement("button"); b.className = "liten"; b.textContent = txt; b.title = tit; b.onclick = fn; h1.appendChild(b); return b; };
    if (!lbOpen()) mk("⧉ Egen flik", "Öppna lägesbilden i en egen flik i webbläsaren", () => lbVisa(LB.inst, LB.vy, true));
    mk("Gamla redigeraren", "Öppna fotot i den tidigare bildredigeraren i dashboarden (Foto med bubblor)", () => { lbStang(); if (typeof phbOldEditor === "function") phbOldEditor(); });
    mk("Stäng", "Stäng lägesbilden", () => lbStang());
  }
  const info = [data && data.__info, LB.foto && LB.foto.note ? "Foto: " + LB.foto.note : ""].filter(Boolean).join(" · ");
  if (info && typeof w.status === "function") w.status(info);
}
function lbStang(fraga = true) {
  const w = lbPage();
  if (fraga && LB.osparat && w && !w.confirm("Stänga lägesbilden?\n\nÄndringar som inte är sparade i en vy försvinner.")) return;
  if (lbOpen()) { try { LB.win.close(); } catch (e) { /* */ } }
  LB.win = null; if (LB.wrap) LB.wrap.remove(); LB.wrap = LB.frame = null;
}
/* Starta från fotodialogen (eller utan foto: ta ett nytt). */
async function lbStart(st) {
  if (LB.busy) return;
  LB.busy = true;
  try {
    if (!phbLast || !phbLast.blob) { modelToast("Ta ett foto först (kameraknappen i Gantt)"); return; }
    LB.foto = { blob: phbLast.blob, cam: phbLast.cam, note: phbLast.note || "" };
    modelToast("Öppnar lägesbilden …");
    await lbVisa(null, null);
  } catch (e) { console.warn("Lägesbild", e); modelToast("Kunde inte öppna lägesbilden: " + ((e && e.message) || e)); }
  finally { LB.busy = false; }
}
/* Nytt foto ur TC (valfri kamera) → sidan laddas om med samma inställningar. */
async function lbNyttFoto(cam, inst, vy, page) {
  const say = t => { try { page && page.status && page.status(t); } catch (e) { /* */ } };
  try {
    if (cam) { say("Ställer TC-kameran …"); const V = typeof phrViewer === "function" ? phrViewer() : API.viewer; await V.setCamera(cam, { animationTime: 0 }); await new Promise(r => setTimeout(r, 900)); }
    const V = typeof phrViewer === "function" ? phrViewer() : API.viewer;
    const now = await V.getCamera().catch(() => null) || cam;
    const shot = await phbTake(now, t => say("Tar foto i Trimble Connect: " + t));
    LB.foto = { blob: shot.img, cam: now, note: shot.note || "" }; phbLast = { blob: shot.img, cam: now, note: shot.note || "" };
    if (shot.note) modelToast("Foto: " + shot.note);
    await lbVisa(inst, vy, !!lbOpen());
  } catch (e) { console.warn("Lägesbild foto", e); say("Kunde inte ta fotot: " + ((e && e.message) || e)); }
}

/* ----- window.sketchup i sidan ----- */
window.lbHost = function (pw) {
  const say = t => { try { pw.status(t); } catch (e) { /* */ } };
  const parse = j => { try { return JSON.parse(j); } catch (e) { return {}; } };
  const dl = (blob, ext) => { const url = pw.URL.createObjectURL(blob), a = pw.document.createElement("a"), stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{8})(\d{4})$/, "$1-$2"); a.href = url; a.download = `Lägesbild-${LB.vy ? LB.vy.replace(/[\\/:*?"<>|]/g, "_") + "-" : ""}${stamp}.${ext}`; pw.document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => pw.URL.revokeObjectURL(url), 8000); };
  const sparaVy = (namn, inst) => {
    const vyer = lbVyer(), gammal = vyer[namn] || {};
    vyer[namn] = { kamera: LB.foto && LB.foto.cam, inst, skapad: gammal.skapad || todayISO(), senast: `v.${lbVecka(todayISO())} (${todayISO()})` };
    if (!lbSet("vyer", vyer)) { say("Kunde inte spara vyn (webbläsarens lagring är full?)"); return; }
    LB.vy = namn; LB.inst = inst; LB.osparat = false; pw.vySparad(namn, lbVyNamn());
  };
  return {
    stil: j => { const i = parse(j); LB.inst = i; lbSet("stil", i); },
    lbLage: (j, osparat) => { LB.inst = parse(j); LB.osparat = !!osparat; },
    ljus: pa => { lbSet("ljus", !!pa); pw.satLjus(!!pa); },
    sparaVyFraga: j => { const namn = (pw.prompt("Namn på lägesbildsvyn", LB.vy || "") || "").trim(); if (!namn) return; if (lbVyer()[namn] && namn !== LB.vy && !pw.confirm(`Vyn ”${namn}” finns redan. Skriva över den?`)) return; sparaVy(namn, parse(j)); },
    sparaVy: (namn, j) => sparaVy(String(namn), parse(j)),
    taBortVy: namn => { const vyer = lbVyer(); if (!vyer[namn] || !pw.confirm(`Ta bort lägesbildsvyn ”${namn}”?`)) return; delete vyer[namn]; lbSet("vyer", vyer); LB.vy = null; pw.vyBorttagen(lbVyNamn()); },
    bytVy: namn => {
      if (LB.osparat && !pw.confirm("Bubblornas lägen eller val är ändrade men inte sparade i vyn. Byta vy ändå?")) { pw.document.getElementById("vyVal").value = LB.vy || ""; return; }
      if (!namn) { lbVisa(lbGet("stil", {}), null, !!lbOpen()); return; }
      const v = lbVyer()[namn]; if (!v) return;
      lbNyttFoto(v.kamera, v.inst, namn, pw);
    },
    nyBild: j => { const inst = parse(j); if (LB.vy) { const vyer = lbVyer(); if (vyer[LB.vy]) { vyer[LB.vy].inst = inst; lbSet("vyer", vyer); } } lbNyttFoto(null, inst, LB.vy, pw).then(() => { if (LB.vy) { const vyer = lbVyer(); if (vyer[LB.vy]) { vyer[LB.vy].kamera = LB.foto.cam; lbSet("vyer", vyer); } } }); },
    hogBild: k => { pw.hogDel(lbUrl(pw, LB.foto.blob)); pw.hogKlar(k); },
    sparaStart: (fmt, n) => { LB.ut = { fmt, n: +n, delar: [] }; },
    sparaDel: async (i, text) => {
      const ut = LB.ut; if (!ut) return; ut.delar[+i] = text; if (ut.delar.filter(x => x != null).length < ut.n) return;
      LB.ut = null; const url = ut.delar.join("");
      try {
        let blob = await (await fetch(url)).blob();
        const jpg = ut.fmt === "png" && LB.jpg; LB.jpg = false;
        if (jpg) {
          const bm = await createImageBitmap(blob), c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height; c.getContext("2d").drawImage(bm, 0, 0); bm.close && bm.close();
          say("Sparar JPG …"); blob = await new Promise(r => c.toBlob(r, "image/jpeg", typeof PHB_JPG_Q !== "undefined" ? PHB_JPG_Q : 0.95));
          dl(blob, "jpg"); say(`Sparad: ${(blob.size / 1e6).toFixed(1)} MB (JPG 95 %) – i Hämtade filer.`); return;
        }
        if (ut.fmt === "png" && typeof pngCompact === "function") {
          const bm = await createImageBitmap(blob), c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height; c.getContext("2d").drawImage(bm, 0, 0); bm.close && bm.close();
          blob = await pngCompact(c, f => say(`Sparar PNG (förlustfritt komprimerad) … ${Math.round(f * 100)} %`));
        }
        dl(blob, ut.fmt === "svg" ? "svg" : "png"); say(`Sparad: ${(blob.size / 1e6).toFixed(1)} MB${ut.fmt === "png" ? " (förlustfri PNG)" : ""} – i Hämtade filer.`);
      } catch (e) { say("Kunde inte spara: " + ((e && e.message) || e)); }
    },
    logga: () => {
      const inp = pw.document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
      inp.onchange = () => { const f = inp.files && inp.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { const l = lbGet("loggor", []); l.push(r.result); if (!lbSet("loggor", l)) say("Loggan är för stor för att sparas till nästa gång"); pw.laggTillLogga(r.result); }; r.readAsDataURL(f); };
      inp.click();
    },
    rensaLoggor: () => lbSet("loggor", []),
    lbTillGantt: () => say("Datumen skrivs till tidplanen från Gantten i dashboarden (inte härifrån än)."),
    jmfImport: () => say("Jämförelse mot tidigare tidplan finns bara i SketchUp än."),
    statusStart: (titel, text) => say(text || titel || ""),
    statusUpd: (a, text) => say(text || ""),
    statusSlut: () => {},
    htmlStart: (n, meta) => { LB.hin = { n: +n, delar: [], meta: parse(meta) }; },
    htmlDel: async (i, text) => {
      const hi = LB.hin; if (!hi) return; hi.delar[+i] = text; if (hi.delar.filter(x => x != null).length < hi.n) return;
      LB.hin = null; const meta = hi.meta, bas = LB.htmlBas; LB.htmlBas = null;
      try {
        const r = await fetch("lagesbild/interaktiv.html?v=" + encodeURIComponent(LB_VER)); if (!r.ok) throw new Error("kunde inte läsa interaktiv.html");
        const mall = await r.text();
        const vy = { namn: LB.vy || meta.titel || "Lägesbild", titel: meta.titel || "", W: meta.W, H: meta.H, farger: meta.farger, txt: meta.txt, poster: meta.poster || [], bild: hi.delar.join(""),
          akt: meta.akt || [], per: meta.per, hinder: meta.hinder || {}, qrUrl: meta.qrUrl };
        let vyer = [vy];
        if (bas) vyer = bas.vyer.filter(v => !(v.namn === vy.namn && v.titel === vy.titel)).concat([vy]);
        const html = mall.replace("__VYER__", () => JSON.stringify(vyer).replace(/<\//g, "<\\/"));
        const td = (meta.inst && meta.inst.titelDatum) || meta.per || todayISO(), vk = iso => String(lbVecka(iso)).padStart(2, "0") + iso.slice(2, 4);
        const forra = new Date(new Date(td + "T00:00:00Z").getTime() - 7 * 864e5).toISOString().slice(0, 10);
        const namn = bas ? bas.namn.replace(/\.html?$/i, "") : `NSV - Lägesbild interaktiv - v${vk(forra)} ↔ v${vk(td)}`;
        const blob = new Blob([html], { type: "text/html" }), url = pw.URL.createObjectURL(blob), a = pw.document.createElement("a");
        a.href = url; a.download = namn + ".html"; pw.document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => pw.URL.revokeObjectURL(url), 8000);
        say(`Sparad: ${namn}.html (${vyer.length} ${vyer.length === 1 ? "vy" : "vyer"}, ${(blob.size / 1e6).toFixed(1)} MB) – i Hämtade filer.`);
      } catch (e) { say("Kunde inte spara den interaktiva sidan: " + ((e && e.message) || e)); }
    },
    ritStart: () => say("Ritningslayouten finns bara i SketchUp än."), ritDel: () => {},
    lbIfc: () => say("IFC till TC finns bara i SketchUp."), lbIfcDel: () => {},
    oppna: () => {}
  };
};
