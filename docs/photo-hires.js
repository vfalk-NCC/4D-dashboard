/* Högupplöst foto ur Trimble Connect (Victor 2026-12-21: "ta bilder från Trimble Connect i lika hög upplösning som i SketchUp").
   viewer.getSnapshot() ger bara TC-vyns egen pixelstorlek. Därför tas bilden i rutor och sätts ihop till en bild N gånger större:
   – Perspektiv: kameran står kvar på exakt samma punkt men vrids mot varje ruta, med N gånger smalare synfält. En vridning runt
     kamerans egen punkt är en ren homografi, så varje ruta projiceras exakt tillbaka på den stora bildens plan (inga skarvfel).
   – Parallell (ortho): kameran flyttas i sidled mot varje ruta med orthoSize / N.
   Rutorna överlappar och bara mitten av varje ruta används (TC:s navigeringskub i hörnet kommer inte med).
   Om fieldOfView gäller lodrätt eller vågrätt (och ortho-skalan) mäts en gång med en provbild och sparas i webbläsaren.
   Efteråt jämförs den hopsatta bilden (förminskad) med det vanliga fotot – passar den inte används det vanliga fotot. */

const PHR_KEY = "4ddash-phb-res", PHR_CAL = "4ddash-phb-hrcal", PHR_MAXPX = 50e6;
const phrSleep = ms => new Promise(r => setTimeout(r, ms));
function phrFactor() { try { const v = Number(localStorage.getItem(PHR_KEY)); return [1, 2, 3, 4].includes(v) ? v : 3; } catch (e) { return 3; } }
function phrSetFactor(v) { try { localStorage.setItem(PHR_KEY, String(v)); } catch (e) { /* ingen lagring */ } }
function phrCal() { try { return JSON.parse(localStorage.getItem(PHR_CAL) || "{}") || {}; } catch (e) { return {}; } }
function phrCalSet(o) { try { localStorage.setItem(PHR_CAL, JSON.stringify({ ...phrCal(), ...o })); } catch (e) { /* ingen lagring */ } }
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
async function phrGo(cam) {
  const V = API.viewer; await V.setCamera(cam, { animationTime: 0 });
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

/* ---- Mätning: brännvidd (perspektiv) och pixlar per meter (ortho) ---- */
/* Hur väl provbilden T stämmer med grundbilden B om brännvidden (i miniatyrpixlar) är F. Ren vridning → exakt avbildning. */
function phrPerspErr(B, T, fr, tf, F) {
  const w = B.w, h = B.h, cx = w / 2, cy = h / 2; let s = 0, n = 0;
  for (let y = Math.round(h * 0.15); y < h * 0.85; y += 2) for (let x = Math.round(w * 0.15); x < w * 0.85; x += 2) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, ray = phrAdd(phrAdd(phrMul(tf.r, dx), phrMul(tf.u, -dy)), phrMul(tf.f, F));
    const z = phrDotV(ray, fr.f); if (z <= 0) continue;
    const X = cx + F * phrDotV(ray, fr.r) / z - 0.5, Y = cy - F * phrDotV(ray, fr.u) / z - 0.5;
    if (X < 0 || Y < 0 || X >= w - 1 || Y >= h - 1) continue;
    const xi = X | 0, yi = Y | 0, ax = X - xi, ay = Y - yi, i = yi * w + xi, g = B.g;
    const v = (g[i] * (1 - ax) + g[i + 1] * ax) * (1 - ay) + (g[i + w] * (1 - ax) + g[i + w + 1] * ax) * ay;
    s += Math.abs(v - T.g[y * w + x]); n++;
  }
  return n > 50 ? s / n : Infinity;
}
function phrOrthoErr(B, T, kx) { // T är flyttad kx miniatyrpixlar åt höger
  const w = B.w, h = B.h; let s = 0, n = 0;
  for (let y = Math.round(h * 0.15); y < h * 0.85; y += 2) for (let x = Math.round(w * 0.15); x < w * 0.85; x += 2) {
    const X = x + kx; if (X < 0 || X >= w - 1) continue; const xi = X | 0, ax = X - xi, i = y * w + xi;
    s += Math.abs(B.g[i] * (1 - ax) + B.g[i + 1] * ax - T.g[y * w + x]); n++;
  }
  return n > 50 ? s / n : Infinity;
}
/* Söker faktorn k (grovt, sedan fint) där err(k) är minst. */
function phrSearch(err, lo, hi) {
  let best = lo, be = Infinity;
  for (let k = lo; k <= hi; k *= 1.02) { const e = err(k); if (e < be) { be = e; best = k; } }
  for (let k = best / 1.025; k <= best * 1.025; k *= 1.002) { const e = err(k); if (e < be) { be = e; best = k; } }
  return { k: best, e: be };
}
const phrSnapTo = (k, opts) => { let b = null; opts.forEach(o => { const d = Math.abs(k / o.k - 1); if (d < 0.05 && (!b || d < b.d)) b = { ...o, d }; }); return b; };

/* ---- Huvudfunktionen ---- */
/* Tar ett foto av TC-vyn i N gångers upplösning. Svarar { img (ImageBitmap), w, h, n, note }. n = 1: vanligt foto (img = blob). */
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
    const B = phrThumb(base.bmp, 400), cal = phrCal(), wait = 250;
    let F = 0, kpx = 0; // F: brännvidd i grundbildens pixlar; kpx: pixlar per meter (ortho)
    if (!fr.ortho) {
      const Fv = (H / 2) / Math.tan(fr.fov * Math.PI / 360), Fh = (W / 2) / Math.tan(fr.fov * Math.PI / 360);
      if (cal.fovAxis === "v") F = Fv; else if (cal.fovAxis === "h") F = Fh;
      else {
        say("Högupplöst foto: mäter TC:s synfält (bara första gången) …");
        const d = phrUnit(phrAdd(phrMul(fr.f, Fv), phrMul(fr.r, 0.16 * W))), tc = phrCamFor(cam0, fr, fr.pos, d);
        await phrGo(tc.cam); const T = phrThumb((await phrStill(wait)).bmp, 400), sc = 400 / W;
        const m = phrSearch(k => phrPerspErr(B, T, fr, tc, Fv * sc * k), 0.5, 2.6), pick = phrSnapTo(m.k, [{ k: 1, a: "v" }, { k: W / H, a: "h" }]);
        console.info("Högupplöst foto: brännviddsfaktor", m.k.toFixed(3), "fel", m.e.toFixed(2), pick && pick.a);
        if (!isFinite(m.e) || m.e > 14) throw new Error("kunde inte mäta synfältet (för lite i bilden?)");
        if (pick) { F = pick.a === "v" ? Fv : Fh; phrCalSet({ fovAxis: pick.a }); } else F = Fv * m.k;
      }
    } else {
      if (!(fr.os > 0)) return plain("parallellvyn saknar orthoSize – vanligt foto");
      const opts = [{ k: H / fr.os, a: "h1" }, { k: H / (2 * fr.os), a: "h2" }, { k: W / fr.os, a: "w1" }, { k: W / (2 * fr.os), a: "w2" }];
      const known = opts.find(o => o.a === cal.ortho); if (known) kpx = known.k;
      else {
        say("Högupplöst foto: mäter TC:s skala (bara första gången) …");
        const k0 = H / fr.os, dm = 0.16 * W / k0, tc = phrCamFor(cam0, fr, phrAdd(fr.pos, phrMul(fr.r, dm)), fr.f);
        await phrGo(tc.cam); const T = phrThumb((await phrStill(wait)).bmp, 400), sc = 400 / W;
        const m = phrSearch(k => phrOrthoErr(B, T, k0 * k * dm * sc), 0.2, 3.2), pick = phrSnapTo(k0 * m.k, opts);
        console.info("Högupplöst foto: ortho-skala", (k0 * m.k).toFixed(4), "fel", m.e.toFixed(2), pick && pick.a);
        if (!isFinite(m.e) || m.e > 14) throw new Error("kunde inte mäta skalan i parallellvyn");
        if (pick) { kpx = pick.k; phrCalSet({ ortho: pick.a }); } else kpx = k0 * m.k;
      }
    }
    /* Rutnätet: M × M rutor (överlapp), var och en täcker sin cell i den N gånger större bilden. */
    const Wo = W * N, Ho = H * N, M = fr.ortho ? N + 1 : Math.ceil(N * 1.2), Fo = F * N;
    const out = document.createElement("canvas"); out.width = Wo; out.height = Ho; const ox = out.getContext("2d");
    const tc = document.createElement("canvas"); tc.width = W; tc.height = H; const tx = tc.getContext("2d", { willReadFrequently: true });
    const cuts = n => Array.from({ length: M + 1 }, (_, i) => Math.round(i * n / M)), xs = cuts(Wo), ys = cuts(Ho);
    const fovT = 2 * Math.atan(Math.tan(fr.fov * Math.PI / 360) / N) * 180 / Math.PI;
    let k = 0;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      if (phrAbort) throw new Error("avbrutet");
      k++; const el = (Date.now() - t0) / 1000, left = k > 1 ? Math.round(el / (k - 1) * (M * M - k + 1)) : 0;
      say(`Högupplöst foto ${N}× (${Wo}×${Ho}): ruta ${k} av ${M * M}${left ? ` · ca ${left} s kvar` : ""} – Esc avbryter`);
      const X0 = xs[i], X1 = xs[i + 1], Y0 = ys[j], Y1 = ys[j + 1], cxo = (X0 + X1) / 2 - Wo / 2, cyo = (Y0 + Y1) / 2 - Ho / 2;
      let t;
      if (fr.ortho) { const pos = phrAdd(fr.pos, phrAdd(phrMul(fr.r, cxo / (kpx * N)), phrMul(fr.u, -cyo / (kpx * N)))); t = phrCamFor(cam0, fr, pos, fr.f, { orthoSize: fr.os / N }); }
      else { const d = phrUnit(phrAdd(phrAdd(phrMul(fr.f, Fo), phrMul(fr.r, cxo)), phrMul(fr.u, -cyo))); t = phrCamFor(cam0, fr, fr.pos, d, { fieldOfView: fovT }); }
      await phrGo(t.cam); const shot = await phrStill(wait);
      if (shot.bmp.width !== W || shot.bmp.height !== H) throw new Error("TC-vyn ändrade storlek under fotot");
      if (fr.ortho) { ox.drawImage(shot.bmp, W / 2 - (X1 - X0) / 2, H / 2 - (Y1 - Y0) / 2, X1 - X0, Y1 - Y0, X0, Y0, X1 - X0, Y1 - Y0); shot.bmp.close && shot.bmp.close(); continue; }
      tx.drawImage(shot.bmp, 0, 0); shot.bmp.close && shot.bmp.close();
      const src = tx.getImageData(0, 0, W, H).data, cw = X1 - X0, ch = Y1 - Y0, dst = ox.createImageData(cw, ch), dd = dst.data;
      const Ft = F * Math.tan(fr.fov * Math.PI / 360) / Math.tan(fovT * Math.PI / 360);
      // stråle(X,Y) = f·Fo + r·(X+½−Wo/2) − u·(Y+½−Ho/2); i rutans axlar: linjärt i X och Y
      const a = v => ({ c: Fo * phrDotV(fr.f, v), x: phrDotV(fr.r, v), y: -phrDotV(fr.u, v) }), pr = a(t.r), pu = a(t.u), pf = a(t.f);
      for (let y = 0; y < ch; y++) {
        const yy = Y0 + y + 0.5 - Ho / 2; let p = 0;
        for (let x = 0; x < cw; x++, p += 4) {
          const xx = X0 + x + 0.5 - Wo / 2, rx = pr.c + pr.x * xx + pr.y * yy, ry = pu.c + pu.x * xx + pu.y * yy, rz = pf.c + pf.x * xx + pf.y * yy;
          let U = W / 2 + Ft * rx / rz - 0.5, Vv = H / 2 - Ft * ry / rz - 0.5;
          if (U < 0) U = 0; else if (U > W - 1.001) U = W - 1.001; if (Vv < 0) Vv = 0; else if (Vv > H - 1.001) Vv = H - 1.001;
          const ui = U | 0, vi = Vv | 0, au = U - ui, av = Vv - vi, q = (vi * W + ui) * 4, q2 = q + W * 4, o = (y * cw) * 4 + p;
          for (let c = 0; c < 3; c++) dd[o + c] = (src[q + c] * (1 - au) + src[q + 4 + c] * au) * (1 - av) + (src[q2 + c] * (1 - au) + src[q2 + 4 + c] * au) * av;
          dd[o + 3] = 255;
        }
      }
      ox.putImageData(dst, X0, Y0);
    }
    /* Kontroll: den hopsatta bilden förminskad ska se ut som grundbilden. */
    const S = phrThumb(out, 400), err = phrMad(B, S), ref = (() => { const sh = { w: B.w, h: B.h, g: new Float32Array(B.g.length) }; for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) sh.g[y * B.w + x] = B.g[y * B.w + Math.min(B.w - 1, x + 2)]; return phrMad(B, sh); })();
    console.info("Högupplöst foto: avvikelse", err.toFixed(2), "(2 px förskjutning ger", ref.toFixed(2) + ")", `${M * M} rutor`, ((Date.now() - t0) / 1000).toFixed(1) + " s");
    if (!(err < Math.max(4, ref * 0.6))) { phrCalSet({ fovAxis: null, ortho: null }); return { img: base.bmp, n: 1, note: `rutorna passade inte ihop (avvikelse ${err.toFixed(1)}) – vanligt foto, mätningen görs om nästa gång` }; }
    return { img: await createImageBitmap(out), n: N, note: `${N}× · ${M * M} rutor · ${Math.round((Date.now() - t0) / 1000)} s` };
  } catch (e) {
    if (base) return { img: base.bmp, n: 1, note: (String(e && e.message || e) === "avbrutet" ? "avbrutet" : "kunde inte ta högupplöst foto: " + (e && e.message || e)) + " – vanligt foto" };
    throw e;
  } finally {
    document.removeEventListener("keydown", onKey, true);
    try { await phrGo(cam0); } catch (e) { /* kameran tillbaka */ }
  }
}
