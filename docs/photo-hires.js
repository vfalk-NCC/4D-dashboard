/* Högupplöst foto ur Trimble Connect (Victor 2026-12-21: "ta bilder från Trimble Connect i lika hög upplösning som i SketchUp").
   viewer.getSnapshot() ger bara TC-vyns egen pixelstorlek. Därför tas bilden i rutor och sätts ihop till en bild N gånger större:
   – Perspektiv: kameran står kvar på exakt samma punkt men vrids mot varje ruta, med N gånger smalare synfält. En vridning runt
     kamerans egen punkt är en ren homografi, så varje ruta projiceras exakt tillbaka på den stora bildens plan (inga skarvfel).
   – Parallell (ortho): kameran flyttas i sidled mot varje ruta med orthoSize / N.
   Rutorna överlappar och bara mitten av varje ruta används (TC:s navigeringskub i hörnet kommer inte med).
   TC-bildens geometri (brännvidd i x och y, bildens mitt; ortho: skala i x och y) mäts varje gång med två provbilder.
   Efteråt jämförs den hopsatta bilden (förminskad) med det vanliga fotot – passar den inte används det vanliga fotot. */

const PHR_KEY = "4ddash-phb-res", PHR_MAXPX = 50e6, PHR_VER = "version 2026-12-21 11:30";
const phrSleep = ms => new Promise(r => setTimeout(r, ms));
function phrFactor() { try { const v = Number(localStorage.getItem(PHR_KEY)); return [1, 2, 3, 4].includes(v) ? v : 3; } catch (e) { return 3; } }
function phrSetFactor(v) { try { localStorage.setItem(PHR_KEY, String(v)); } catch (e) { /* ingen lagring */ } }
let phrAbort = false; // Esc avbryter

/* ---- Vektorer ---- */
const phrV = (x, y, z) => ({ x, y, z });
const phrAdd = (a, b) => phrV(a.x + b.x, a.y + b.y, a.z + b.z);
const phrMul = (a, k) => phrV(a.x * k, a.y * k, a.z * k);
const phrSubV = (a, b) => phrV(a.x - b.x, a.y - b.y, a.z - b.z);
const phrDotV = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const phrCrossV = (a, b) => phrV(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const phrLen = a => Math.hypot(a.x, a.y, a.z);
const phrUnit = a => { const l = phrLen(a) || 1; return phrV(a.x / l, a.y / l, a.z / l); };
const phrP3 = p => p && typeof p === "object" && isFinite(+p.x) && isFinite(+p.y) && isFinite(+p.z) ? phrV(+p.x, +p.y, +p.z) : null;
const PHR_Z = phrV(0, 0, 1);

/* Kamerans läge och axlar (meter, Z upp). TC: pitch = vinkel från rakt ner, yaw = atan2(−fx, fy); lookAt ligger 1 m framför. */
function phrFrame(cam) {
  const pos = phrP3(cam && cam.position); if (!pos) return null;
  let f = null; const la = phrP3(cam.lookAt);
  if (la && phrLen(phrSubV(la, pos)) > 1e-9) f = phrUnit(phrSubV(la, pos));
  else if (typeof cam.pitch === "number" && typeof cam.yaw === "number") f = phrV(-Math.sin(cam.pitch) * Math.sin(cam.yaw), Math.sin(cam.pitch) * Math.cos(cam.yaw), -Math.cos(cam.pitch));
  if (!f) return null;
  const up0 = phrP3(cam.upDirection); let r = up0 ? phrCrossV(f, up0) : phrCrossV(f, PHR_Z);
  if (phrLen(r) < 1e-6) r = phrCrossV(f, phrV(0, 1, 0));
  r = phrUnit(r); const u = phrCrossV(r, f);
  const ortho = /ortho|parallel/i.test(String(cam.projectionType || "")), dist = la ? phrLen(phrSubV(la, pos)) || 1 : 1;
  return { pos, f, r, u, ortho, fov: Number(cam.fieldOfView) > 0 ? Number(cam.fieldOfView) : 60, os: Number(cam.orthoSize) > 0 ? Number(cam.orthoSize) : 0, dist };
}
/* Kvaternion med TC:s konvention: lokala X = −höger, Y = upp, Z = framåt. */
function phrQuat(r, u, f, ref) {
  const m00 = -r.x, m01 = u.x, m02 = f.x, m10 = -r.y, m11 = u.y, m12 = f.y, m20 = -r.z, m21 = u.z, m22 = f.z, tr = m00 + m11 + m22; let q;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); q = { w: 0.25 / s, x: (m21 - m12) * s, y: (m02 - m20) * s, z: (m10 - m01) * s }; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); q = { w: (m21 - m12) / s, x: 0.25 * s, y: (m01 + m10) / s, z: (m02 + m20) / s }; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); q = { w: (m02 - m20) / s, x: (m01 + m10) / s, y: 0.25 * s, z: (m12 + m21) / s }; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); q = { w: (m10 - m01) / s, x: (m02 + m20) / s, y: (m12 + m21) / s, z: 0.25 * s }; }
  if (ref && q.x * ref.x + q.y * ref.y + q.z * ref.z + q.w * ref.w < 0) q = { x: -q.x, y: -q.y, z: -q.z, w: -q.w };
  return q;
}
/* En TC-kamera som tittar längs d (utan roll) från pos. Alla fält sätts så att de stämmer med varandra. */
function phrCamFor(cam0, fr, pos, d, extra) {
  let r = phrCrossV(d, PHR_Z); if (phrLen(r) < 1e-6) r = fr.r; r = phrUnit(r); const u = phrCrossV(r, d);
  const yaw0 = Number(cam0.yaw) || 0; let yaw = Math.atan2(-d.x, d.y); yaw = yaw0 + Math.atan2(Math.sin(yaw - yaw0), Math.cos(yaw - yaw0));
  const c = { ...cam0, position: { ...pos }, lookAt: phrAdd(pos, phrMul(d, fr.dist)), upDirection: u, pitch: Math.acos(Math.max(-1, Math.min(1, -d.z))), yaw, ...extra };
  if (cam0.quaternion) c.quaternion = phrQuat(r, u, d, cam0.quaternion);
  return { cam: c, r, u, f: d };
}

/* ---- Kamera och stillbilder ---- */
function phrNear(a, b) {
  const fa = phrFrame(a), fb = phrFrame(b); if (!fa || !fb) return true;
  if (phrLen(phrSubV(fa.pos, fb.pos)) > 1e-3) return false;
  if (phrDotV(fa.f, fb.f) < Math.cos(2e-4)) return false;
  if (fb.ortho ? Math.abs(fa.os - fb.os) > 1e-3 * fb.os : Math.abs(fa.fov - fb.fov) > 1e-3) return false;
  return true;
}
/* Kameran styrs förbi huvudbrytaren "3D-styrning" (model-guard.js): fotot flyttar bara den egna kameran en stund och ställer tillbaka den,
   modellen ändras inte. Med brytaren av gjorde TC annars ingenting och mätningen misslyckades (Victor 2026-12-21). */
function phrViewer() { const V = API && API.viewer; return (typeof mgReal !== "undefined" && mgReal.viewer) || V; }
async function phrGo(cam) {
  const V = phrViewer(); await V.setCamera(cam, { animationTime: 0 });
  if (typeof V.getCamera !== "function") return true;
  for (let i = 0; i < 50; i++) {
    try { if (phrNear(await V.getCamera(), cam)) return true; } catch (e) { return true; }
    await phrSleep(40); if (i === 25) { try { await V.setCamera(cam, { animationTime: 0 }); } catch (e) { /* ett försök till */ } }
  }
  return false;
}
function phrThumb(bmp, w) {
  const h = Math.max(1, Math.round(w * bmp.height / bmp.width)), c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingQuality = "high"; x.drawImage(bmp, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return { w, h, g };
}
const phrMad = (a, b) => { let s = 0; for (let i = 0; i < a.g.length; i++) s += Math.abs(a.g[i] - b.g[i]); return s / a.g.length; };
async function phrShot() { const blob = await vidSnapshot(); const bmp = await createImageBitmap(blob); return { bmp, t: phrThumb(bmp, 160) }; }
/* Stillbild när TC har ritat klart (två bilder i rad ska vara lika – TC laddar in detaljer en stund efter flytten). */
async function phrStill(wait) {
  await phrSleep(wait); let a = await phrShot();
  for (let i = 0; i < 8; i++) { await phrSleep(220); const b = await phrShot(); if (b.bmp.width === a.bmp.width && phrMad(a.t, b.t) < 0.35) { a.bmp.close && a.bmp.close(); return b; } a.bmp.close && a.bmp.close(); a = b; }
  return a;
}

/* ---- Mätning: TC-bildens inre geometri ----
   Perspektiv: K = { fx, fy, cx, cy } i grundbildens pixlar – pixel = (cx + fx·x/z, cy − fy·y/z). TC:s stillbild är alltid 2000×1300 medan
   3D-vyn har ett annat format, så brännvidden kan skilja i x och y och mitten behöver inte ligga mitt i bilden. Mäts med två provbilder
   (kameran vriden åt sidan och uppåt) – en ren vridning ger en exakt avbildning, och K är det som får provbilderna att passa grundbilden. */
const phrRay = (fr, K, X, Y) => phrAdd(phrAdd(fr.f, phrMul(fr.r, (X - K.cx) / K.fx)), phrMul(fr.u, -(Y - K.cy) / K.fy));
function phrPerspErr(B, T, fr, tf, K, KT) {
  KT = KT || K;
  const w = B.w, h = B.h, g = B.g; let s = 0, n = 0;
  for (let y = Math.round(h * 0.06); y < h * 0.94; y += 2) for (let x = Math.round(w * 0.06); x < w * 0.94; x += 2) {
    const ray = phrRay(tf, KT, x + 0.5, y + 0.5), z = phrDotV(ray, fr.f); if (z <= 0) continue;
    const X = K.cx + K.fx * phrDotV(ray, fr.r) / z - 0.5, Y = K.cy - K.fy * phrDotV(ray, fr.u) / z - 0.5;
    if (X < 0 || Y < 0 || X >= w - 1 || Y >= h - 1) continue;
    const xi = X | 0, yi = Y | 0, ax = X - xi, ay = Y - yi, i = yi * w + xi;
    s += Math.abs((g[i] * (1 - ax) + g[i + 1] * ax) * (1 - ay) + (g[i + w] * (1 - ax) + g[i + w + 1] * ax) * ay - T.g[y * w + x]); n++;
  }
  return n > 200 ? s / n : Infinity;
}
function phrOrthoErr(B, T, dx, dy) { // T visar det som i B ligger dx, dy miniatyrpixlar bort
  const w = B.w, h = B.h, g = B.g; let s = 0, n = 0;
  for (let y = Math.round(h * 0.06); y < h * 0.94; y += 2) for (let x = Math.round(w * 0.06); x < w * 0.94; x += 2) {
    const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w - 1 || Y >= h - 1) continue;
    const xi = X | 0, yi = Y | 0, ax = X - xi, ay = Y - yi, i = yi * w + xi;
    s += Math.abs((g[i] * (1 - ax) + g[i + 1] * ax) * (1 - ay) + (g[i + w] * (1 - ax) + g[i + w + 1] * ax) * ay - T.g[y * w + x]); n++;
  }
  return n > 200 ? s / n : Infinity;
}
/* Minsta felet: grovt i steg om 2 %, sedan fint. */
function phrSearch(err, lo, hi) {
  let best = lo, be = Infinity;
  for (let k = lo; k <= hi; k *= 1.02) { const e = err(k); if (e < be) { be = e; best = k; } }
  for (let k = best / 1.025; k <= best * 1.025; k *= 1.002) { const e = err(k); if (e < be) { be = e; best = k; } }
  return { k: best, e: be };
}
/* Koordinatvis finjustering av parametrarna (steg som halveras). */
function phrRefine(p, steps, err) {
  let e = err(p);
  for (let round = 0; round < 9; round++) {
    let moved = true;
    for (let it = 0; it < 6 && moved; it++) { moved = false;
      Object.keys(steps).forEach(k => { const d = steps[k] / (1 << round); [d, -d].forEach(dd => { const q = { ...p, [k]: p[k] + dd }, eq = err(q); if (eq < e) { e = eq; p = q; moved = true; } }); }); }
  }
  return { p, e };
}

/* ---- Huvudfunktionen ---- */
/* Tar ett foto av TC-vyn i N gångers upplösning. Svarar { img, n, note }. n = 1: vanligt foto. */
async function phrSnapshot(cam0, N, onStep) {
  const V = API && API.viewer, say = t => { if (onStep) onStep(t); else if (typeof modelToast === "function") modelToast(t); };
  const plain = async note => ({ img: await vidSnapshot(), n: 1, note });
  N = Math.round(Number(N) || 1); if (N <= 1) return plain("");
  if (!V || typeof V.setCamera !== "function" || typeof V.getCamera !== "function") return plain("TC-vyn kan inte styras – vanligt foto");
  const fr = phrFrame(cam0); if (!fr) return plain("kamerans format okänt – vanligt foto");
  phrAbort = false; const onKey = e => { if (e.key === "Escape") phrAbort = true; }; document.addEventListener("keydown", onKey, true);
  const t0 = Date.now(); let base = null;
  try {
    say("Högupplöst foto: grundbild …");
    await phrGo(cam0); base = await phrStill(250);
    const W = base.bmp.width, H = base.bmp.height; N = Math.max(1, Math.min(N, Math.floor(Math.sqrt(PHR_MAXPX / (W * H))), Math.floor(16384 / Math.max(W, H))));
    if (N <= 1) return { img: base.bmp, n: 1, note: "TC-vyn är redan så stor som det går" };
    const TW = 480, sc = TW / W, B = phrThumb(base.bmp, TW), wait = 250, diag = [];
    const probe = async t => { const ok = await phrGo(t.cam); let got = null; try { got = phrFrame(await V.getCamera()); } catch (e) { /* */ }
      const sh = await phrStill(wait), T = phrThumb(sh.bmp, TW); sh.bmp.close && sh.bmp.close();
      diag.push(`flytt ${ok ? "ok" : "ej klar"}${got ? ` (${(Math.acos(Math.min(1, phrDotV(got.f, t.f))) * 180 / Math.PI).toFixed(2)}°)` : ""}, ändring ${phrMad(B, T).toFixed(1)}`); return T; };
    let K = null, kx = 0, ky = 0;
    say("Högupplöst foto: mäter TC-bildens geometri …");
    if (!fr.ortho) {
      const F0 = (H / 2) / Math.tan(fr.fov * Math.PI / 360), K0 = { fx: F0, fy: F0, cx: W / 2, cy: H / 2 };
      const t1 = phrCamFor(cam0, fr, fr.pos, phrUnit(phrRay(fr, K0, W * 0.72, H / 2))), T1 = await probe(t1);
      const t2 = phrCamFor(cam0, fr, fr.pos, phrUnit(phrRay(fr, K0, W / 2, H * 0.28))), T2 = await probe(t2);
      const ks = k => ({ fx: k.fx * sc, fy: k.fy * sc, cx: k.cx * sc, cy: k.cy * sc }), err = k => phrPerspErr(B, T1, fr, t1, ks(k)) + phrPerspErr(B, T2, fr, t2, ks(k));
      const m = phrSearch(k => err({ ...K0, fx: F0 * k, fy: F0 * k }), 0.4, 3.2);
      const r = phrRefine({ ...K0, fx: F0 * m.k, fy: F0 * m.k }, { fx: F0 * m.k * 0.04, fy: F0 * m.k * 0.04, cx: W * 0.02, cy: H * 0.02 }, err);
      K = r.p; diag.push(`fx ${K.fx.toFixed(0)} fy ${K.fy.toFixed(0)} mitt ${K.cx.toFixed(0)},${K.cy.toFixed(0)} fel ${(r.e / 2).toFixed(1)}`);
      console.info("Högupplöst foto: mätning", diag.join(" · "));
      if (!(r.e / 2 < 10)) throw new Error("kunde inte mäta bildens geometri (" + diag.join(" · ") + ")");
    } else {
      if (!(fr.os > 0)) return plain("parallellvyn saknar orthoSize – vanligt foto");
      const k0 = H / fr.os, dm = 0.22 * W / k0;
      const t1 = phrCamFor(cam0, fr, phrAdd(fr.pos, phrMul(fr.r, dm)), fr.f), T1 = await probe(t1);
      const t2 = phrCamFor(cam0, fr, phrAdd(fr.pos, phrMul(fr.u, dm)), fr.f), T2 = await probe(t2);
      const m1 = phrSearch(k => phrOrthoErr(B, T1, k0 * k * dm * sc, 0), 0.15, 4), m2 = phrSearch(k => phrOrthoErr(B, T2, 0, -k0 * k * dm * sc), 0.15, 4);
      kx = k0 * m1.k; ky = k0 * m2.k; diag.push(`kx ${kx.toFixed(3)} ky ${ky.toFixed(3)} fel ${m1.e.toFixed(1)}/${m2.e.toFixed(1)}`);
      console.info("Högupplöst foto: mätning", diag.join(" · "));
      if (!(m1.e < 10 && m2.e < 10)) throw new Error("kunde inte mäta skalan i parallellvyn (" + diag.join(" · ") + ")");
    }
    /* Rutnätet: M × M rutor (överlapp). Rutans mitt (huvudpunkt) riktas mot cellens mitt i den N gånger större bilden. */
    const Wo = W * N, Ho = H * N, M = Math.ceil(N * 1.25) + (fr.ortho ? 0 : 0);
    const out = document.createElement("canvas"); out.width = Wo; out.height = Ho; const ox = out.getContext("2d");
    const tcv = document.createElement("canvas"); tcv.width = W; tcv.height = H; const tx = tcv.getContext("2d", { willReadFrequently: true });
    const cuts = n => Array.from({ length: M + 1 }, (_, i) => Math.round(i * n / M)), xs = cuts(Wo), ys = cuts(Ho);
    const fovT = 2 * Math.atan(Math.tan(fr.fov * Math.PI / 360) / N) * 180 / Math.PI, Ko = K && { fx: K.fx * N, fy: K.fy * N, cx: K.cx * N, cy: K.cy * N };
    let k = 0, zs = null; const mid = Math.floor(M / 2), order = [[mid, mid]]; // mittrutan först: där mäts zoomen
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) if (i !== mid || j !== mid) order.push([i, j]);
    for (const [i, j] of order) {
      if (phrAbort) throw new Error("avbrutet");
      k++; const el = (Date.now() - t0) / 1000, left = k > 1 ? Math.round(el / (k - 1 + 2) * (M * M - k + 1)) : 0;
      say(`Högupplöst foto ${N}× (${Wo}×${Ho}): ruta ${k} av ${M * M}${left ? ` · ca ${left} s kvar` : ""} – Esc avbryter`);
      const X0 = xs[i], X1 = xs[i + 1], Y0 = ys[j], Y1 = ys[j + 1], Xc = (X0 + X1) / 2, Yc = (Y0 + Y1) / 2, cw = X1 - X0, ch = Y1 - Y0;
      let t;
      if (fr.ortho) { const pos = phrAdd(fr.pos, phrAdd(phrMul(fr.r, (Xc - Wo / 2) / (kx * N)), phrMul(fr.u, -(Yc - Ho / 2) / (ky * N)))); t = phrCamFor(cam0, fr, pos, fr.f, { orthoSize: fr.os / N }); }
      else t = phrCamFor(cam0, fr, fr.pos, phrUnit(phrRay(fr, Ko, Xc, Yc)), { fieldOfView: fovT });
      await phrGo(t.cam); const shot = await phrStill(wait);
      if (!fr.ortho && zs == null) { // första rutan: hur mycket zoomade TC faktiskt? (fieldOfView kan tolkas annorlunda) – mäts mot grundbilden
        let gf = null; try { gf = await phrViewer().getCamera(); } catch (e) { /* */ }
        // Mäts i större miniatyrer: zoom i x och y var för sig + förskjutning av mitten (TC kan skala höjd och bredd olika för smalt synfält).
        const TW2 = Math.min(W, 1200), s2 = TW2 / W, B2 = phrThumb(base.bmp, TW2), T = phrThumb(shot.bmp, TW2), kb = { fx: K.fx * s2, fy: K.fy * s2, cx: K.cx * s2, cy: K.cy * s2 };
        const kt = q => ({ fx: K.fx * N * q.zx * s2, fy: K.fy * N * q.zy * s2, cx: (K.cx + q.dx) * s2, cy: (K.cy + q.dy) * s2 }), e = q => phrPerspErr(B2, T, fr, t, kb, kt(q));
        const m = phrSearch(z => e({ zx: z, zy: z, dx: 0, dy: 0 }), 0.2, 2.5), r = phrRefine({ zx: m.k, zy: m.k, dx: 0, dy: 0 }, { zx: m.k * 0.02, zy: m.k * 0.02 }, e);
        zs = r.p;
        // Finmätning ruta mot ruta (samma zoom, full upplösning): två provrutor vridna en halv ruta åt sidan och nedåt.
        const Kc = kt(zs), Kc1 = { fx: Kc.fx / s2, fy: Kc.fy / s2, cx: Kc.cx / s2, cy: Kc.cy / s2 }, Tc = T, tcen = t;
        const pr = async (X, Y) => { const tt = phrCamFor(cam0, fr, fr.pos, phrUnit(phrRay(tcen, Kc1, X, Y)), { fieldOfView: fovT }); await phrGo(tt.cam); const sh = await phrStill(wait); const th = phrThumb(sh.bmp, TW2); sh.bmp.close && sh.bmp.close(); return { tt, th }; };
        say(`Högupplöst foto ${N}×: finmäter rutornas geometri …`);
        const p1 = await pr(Kc1.cx + W * 0.45, Kc1.cy), p2 = await pr(Kc1.cx, Kc1.cy + H * 0.42);
        await phrGo(t.cam);
        const ef = q => { const k = { fx: q.fx * s2, fy: q.fy * s2, cx: q.cx * s2, cy: q.cy * s2 }; return phrPerspErr(Tc, p1.th, tcen, p1.tt, k) + phrPerspErr(Tc, p2.th, tcen, p2.tt, k); };
        const rf = phrRefine({ fx: Kc1.fx, fy: Kc1.fy }, { fx: Kc1.fx * 0.01, fy: Kc1.fy * 0.01 }, q => ef({ ...q, cx: K.cx, cy: K.cy }));
        zs = { zx: rf.p.fx / (K.fx * N), zy: rf.p.fy / (K.fy * N), dx: 0, dy: 0 }; // mitten ändras inte med synfältet
        diag.push(`finmätt zoom ${(N * zs.zx).toFixed(3)}/${(N * zs.zy).toFixed(3)}, mitt ${zs.dx.toFixed(1)},${zs.dy.toFixed(1)}, fel ${(rf.e / 2).toFixed(1)}`);
        diag.push(`mittrutan: fov ${gf && gf.fieldOfView != null ? Number(gf.fieldOfView).toFixed(2) : "?"} (begärt ${fovT.toFixed(2)}), zoom ${(N * zs.zx).toFixed(3)}/${(N * zs.zy).toFixed(3)} (väntat ${N}), mitt ${zs.dx.toFixed(1)},${zs.dy.toFixed(1)}, fel ${r.e.toFixed(1)}`);
        console.info("Högupplöst foto:", diag[diag.length - 1]);
      }
      if (shot.bmp.width !== W || shot.bmp.height !== H) throw new Error("TC-vyn ändrade storlek under fotot");
      if (fr.ortho) { ox.drawImage(shot.bmp, W / 2 - cw / 2, H / 2 - ch / 2, cw, ch, X0, Y0, cw, ch); shot.bmp.close && shot.bmp.close(); continue; }
      tx.drawImage(shot.bmp, 0, 0); shot.bmp.close && shot.bmp.close();
      const src = tx.getImageData(0, 0, W, H).data, dst = ox.createImageData(cw, ch), dd = dst.data, Kt = { fx: K.fx * N * zs.zx, fy: K.fy * N * zs.zy, cx: K.cx + zs.dx, cy: K.cy + zs.dy };
      // stråle(X,Y) = f + r·(X−cx)/fx − u·(Y−cy)/fy (stora bilden); mot rutans axlar blir varje komponent linjär i X och Y
      const a = v => { const fv = phrDotV(fr.f, v), rv = phrDotV(fr.r, v) / Ko.fx, uv = -phrDotV(fr.u, v) / Ko.fy; return { c: fv - rv * Ko.cx - uv * Ko.cy, x: rv, y: uv }; };
      const pr = a(t.r), pu = a(t.u), pf = a(t.f);
      for (let y = 0; y < ch; y++) {
        const yy = Y0 + y + 0.5; let p = (y * cw) * 4;
        for (let x = 0; x < cw; x++, p += 4) {
          const xx = X0 + x + 0.5, rx = pr.c + pr.x * xx + pr.y * yy, ry = pu.c + pu.x * xx + pu.y * yy, rz = pf.c + pf.x * xx + pf.y * yy;
          let U = Kt.cx + Kt.fx * rx / rz - 0.5, Vv = Kt.cy - Kt.fy * ry / rz - 0.5;
          if (U < 0) U = 0; else if (U > W - 1.001) U = W - 1.001; if (Vv < 0) Vv = 0; else if (Vv > H - 1.001) Vv = H - 1.001;
          const ui = U | 0, vi = Vv | 0, au = U - ui, av = Vv - vi, q = (vi * W + ui) * 4, q2 = q + W * 4;
          for (let c = 0; c < 3; c++) dd[p + c] = (src[q + c] * (1 - au) + src[q + 4 + c] * au) * (1 - av) + (src[q2 + c] * (1 - au) + src[q2 + 4 + c] * au) * av;
          dd[p + 3] = 255;
        }
      }
      ox.putImageData(dst, X0, Y0);
    }
    /* Kontroll: den hopsatta bilden förminskad ska se ut som grundbilden. */
    const S = phrThumb(out, TW), err = phrMad(B, S), ref = (() => { const sh = { w: B.w, h: B.h, g: new Float32Array(B.g.length) }; for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) sh.g[y * B.w + x] = B.g[y * B.w + Math.min(B.w - 1, x + 2)]; return phrMad(B, sh); })();
    console.info("Högupplöst foto: avvikelse", err.toFixed(2), "(2 px förskjutning ger", ref.toFixed(2) + ")", `${M * M} rutor`, ((Date.now() - t0) / 1000).toFixed(1) + " s");
    if (!(err < Math.max(4, ref * 0.6))) return { img: await createImageBitmap(out), n: N, note: `⚠ kontrollera skarvarna – avvikelse ${err.toFixed(1)} (2 px förskjutning ger ${ref.toFixed(1)}); ${diag.join(" · ")}` };
    return { img: await createImageBitmap(out), n: N, note: `${N}× · ${M * M} rutor · ${Math.round((Date.now() - t0) / 1000)} s` };
  } catch (e) {
    if (base) return { img: base.bmp, n: 1, note: (String(e && e.message || e) === "avbrutet" ? "avbrutet" : "kunde inte ta högupplöst foto: " + (e && e.message || e)) + " – vanligt foto" };
    throw e;
  } finally {
    document.removeEventListener("keydown", onKey, true);
    try { await phrGo(cam0); } catch (e) { /* kameran tillbaka */ }
  }
}
