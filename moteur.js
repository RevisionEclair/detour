// Moteur de Détour : réseau routier, plus courts chemins, invention de boucles.
// Unité des coordonnées : pixel Web Mercator au zoom 16 (2^24 unités pour le tour du monde).
(function (root) {
'use strict';
const S = 16777216, T = 8192;
const metre = y => { const n = Math.PI * (1 - 2 * y / S); return 40075016.7 / S / Math.cosh(n); };
const versLL = (x, y) => [Math.atan(Math.sinh(Math.PI * (1 - 2 * y / S))) * 180 / Math.PI, x / S * 360 - 180];

function lecteur(b, p, fin) {
  return { get fini() { return p >= fin; }, oct() { return b[p++]; },
    u() { let r = 0, s = 1, c; do { c = b[p++]; r += (c & 127) * s; s *= 128; } while (c > 127); return r; },
    z() { const n = this.u(); return n % 2 ? -(n + 1) / 2 : n / 2; } };
}
function sections(buf) {
  const b = new Uint8Array(buf), n = new DataView(b.buffer, b.byteOffset).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))), o = {}; let p = 4 + n;
  for (const [k, l] of h) { o[k] = lecteur(b, p, p + l); p += l; }
  return o;
}
function aretes(sec) {
  const n = sec.A.u(), a1 = new Uint8Array(n), a2 = new Uint8Array(n), deb = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) a1[i] = sec.A.oct();
  for (let i = 0; i < n; i++) a2[i] = sec.A.oct();
  for (let i = 0; i < n; i++) deb[i + 1] = deb[i] + sec.N.u() + 2;
  const m = deb[n], px = new Int32Array(m), py = new Int32Array(m), ph = new Int16Array(m);
  let fx = 0, fy = 0, fh = 0;
  for (let i = 0; i < n; i++) {
    let x = fx += sec.P.z(), y = fy += sec.P.z(), h = fh += sec.H.z(), j = deb[i];
    px[j] = x; py[j] = y; ph[j] = h;
    while (++j < deb[i + 1]) { px[j] = x += sec.P.z(); py[j] = y += sec.P.z(); ph[j] = h += sec.H.z(); }
  }
  return { n, a1, a2, deb, px, py, ph };
}

class Reseau {
  constructor() { this.t = new Map(); this.sale = true; }
  ajouter(cle, buf) { if (this.t.has(cle)) return; const [X, Y] = cle.split('_').map(Number); this.t.set(cle, { X, Y, e: aretes(sections(buf)) }); this.sale = true; }
  garder(cles) { if (this.t.size < 90) return; const g = new Set(cles); for (const k of this.t.keys()) if (!g.has(k)) { this.t.delete(k); this.sale = true; } }
  construire() {
    if (!this.sale) return; this.sale = false;
    let ne = 0, np = 0; for (const { e } of this.t.values()) { ne += e.n; np += e.px.length; }
    const id = new Map(), nx = [], ny = [];
    const nd = (x, y) => { const k = x * 16777216 + y; let i = id.get(k); if (i === undefined) { i = nx.length; id.set(k, i); nx.push(x); ny.push(y); } return i; };
    const A = this.A = new Int32Array(ne), B = this.B = new Int32Array(ne), L = this.L = new Float32Array(ne), up = this.up = new Float32Array(ne), dn = this.dn = new Float32Array(ne);
    const c = this.c = new Uint8Array(ne), s = this.s = new Uint8Array(ne), f = this.f = new Uint8Array(ne), d = this.d = new Uint32Array(ne + 1);
    const X = this.X = new Int32Array(np), Y = this.Y = new Int32Array(np), H = this.H = new Int16Array(np);
    let q = 0, w = 0;
    for (const { X: tx, Y: ty, e } of this.t.values()) for (let i = 0; i < e.n; i++) {
      const cl = e.a1[i] & 31, a = e.deb[i], b = e.deb[i + 1], x0 = e.px[a], y0 = e.py[a];
      if (cl > 19 || !(e.a2[i] & 3) || x0 < 0 || y0 < 0 || x0 >= T || y0 >= T) continue;
      const ox = tx * T, oy = ty * T, m = metre(oy + y0); let l = 0, u = 0, v = 0; d[q] = w;
      for (let j = a; j < b; j++) {
        X[w] = ox + e.px[j]; Y[w] = oy + e.py[j]; H[w] = e.ph[j];
        if (j > a) { l += Math.hypot(X[w] - X[w - 1], Y[w] - Y[w - 1]); const g = (H[w] - H[w - 1]) / 2; if (g > 0) u += g; else v -= g; } w++;
      }
      A[q] = nd(X[d[q]], Y[d[q]]); B[q] = nd(X[w - 1], Y[w - 1]); L[q] = l * m; up[q] = u; dn[q] = v; c[q] = cl; s[q] = e.a1[i] >> 5; f[q] = e.a2[i]; q++;
    }
    d[q] = w; const N = this.N = nx.length; this.ne = q; this.nx = Int32Array.from(nx); this.ny = Int32Array.from(ny);
    const dg = this.dg = new Uint32Array(N + 1); for (let i = 0; i < q; i++) { dg[A[i] + 1]++; dg[B[i] + 1]++; }
    for (let i = 0; i < N; i++) dg[i + 1] += dg[i];
    const po = dg.slice(), adj = this.adj = new Uint32Array(2 * q); for (let i = 0; i < q; i++) { adj[po[A[i]]++] = i; adj[po[B[i]]++] = i; }
    this.g = new Float32Array(N); this.pr = new Int32Array(N); this.st = new Uint32Array(N); this.fe = new Uint32Array(N); this.tour = 0;
    this.hk = new Float32Array(1 << 16); this.hv = new Int32Array(1 << 16); this.util = new Uint8Array(q); this.sel = null;
    // grille des noeuds pour l'accrochage
    this.gr = new Map(); for (let i = 0; i < N; i++) { const k = (this.nx[i] >> 8) * 65536 + (this.ny[i] >> 8); const l = this.gr.get(k); if (l) l.push(i); else this.gr.set(k, [i]); }
  }
  preparer(o) {
    this.construire(); const cle = JSON.stringify([o.sport, o.sol, o.relief, o.axes, o.eau, o.foret, o.paves]);
    if (this.sel === cle) return; this.sel = cle; const v = o.sport === 'velo', n = this.ne, F = this.F = new Float32Array(n), R = this.R = new Float32Array(n);
    const cl = v ? [o.axes ? 7 : 3, o.axes ? 2.3 : 1.45, 1.08, .92, 1.08, 1.25, .78, 1.1, 1.2, 1.7, 9] : [o.axes ? 4.5 : 2.6, o.axes ? 2.6 : 1.8, 1.45, 1.1, 1.02, 1, .85, .9, .85, .82, 2.6];
    const su = (v ? [[1, 1.7, 9, 25], [1, 1.5, 2.3, 7], [1.05, 1.3, .95, 1.5], [1.45, 1.4, .85, .95], [2.1, 1.7, .8, .75]] : [[1, 1.05, 1.7, 5], [1, 1.05, 1.1, 2], [1.05, 1.1, .9, 1], [1.35, 1.3, .8, .8], [1.9, 1.7, .75, .7]])[o.sol];
    const bit = v ? 1 : 2, mt = [v ? 14 : 9, 4, 0][o.relief];
    for (let i = 0; i < n; i++) {
      const f = this.f[i]; if (!(f & bit)) { F[i] = R[i] = Infinity; continue; }
      let k = cl[this.c[i]] * su[this.s[i]]; if (o.paves && this.s[i] === 1) k *= 3;
      if (f & 16) k *= .8; if (o.eau) k *= f & 32 ? .6 : 1.15; if (o.foret) k *= f & 64 ? .6 : 1.12; if (v && f & 128) k *= 1.25;
      const l = this.L[i]; let a = l * k + this.up[i] * mt, b = l * k + this.dn[i] * mt;
      if (o.relief === 2) { a *= 1 - Math.min(.4, this.up[i] / l * 9); b *= 1 - Math.min(.4, this.dn[i] / l * 9); }
      F[i] = a; R[i] = v && f & 4 ? Infinity : b;
    }
    // un noeud n'est accrochable que si l'on peut y passer
    const ok = this.ok = new Uint8Array(this.N); for (let i = 0; i < n; i++) if (F[i] < Infinity) { const b = this.c[i] < 2 ? 1 : 2; if (ok[this.A[i]] < b) ok[this.A[i]] = b; if (ok[this.B[i]] < b) ok[this.B[i]] = b; }
  }
  accrocher(x, y, rayon, calme) {
    const m = metre(y), r = rayon / m, k0 = Math.ceil(r / 256); let best = -1, bd = Infinity;
    for (let c = 0; c <= k0; c++) {
      if (best >= 0 && (c - 1) * 256 > bd) break;
      for (let i = -c; i <= c; i++) for (let j = -c; j <= c; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== c) continue; const l = this.gr.get(((x >> 8) + i) * 65536 + (y >> 8) + j); if (!l) continue;
        for (const n of l) { if (!this.ok[n]) continue; let d = Math.hypot(this.nx[n] - x, this.ny[n] - y); if (calme && (this.ok[n] < 2 || this.dg[n + 1] - this.dg[n] < 3)) d = d * 1.6 + 60; if (d < bd) { bd = d; best = n; } }
      }
    }
    return bd * m <= rayon ? best : -1;
  }
  chemin(a, b, evite) {
    if (a === b) return []; if (++this.tour > 4e9) { this.st.fill(0); this.fe.fill(0); this.tour = 1; }
    const { g, pr, st, fe, tour, nx, ny, dg, adj, A, B, F, R, util } = this, bx = nx[b], by = ny[b], mu = metre(by) * .55; let hk = this.hk, hv = this.hv, n = 0;
    const push = (k, v) => { if (n === hk.length) { const a = new Float32Array(2 * n), c = new Int32Array(2 * n); a.set(hk); c.set(hv); hk = this.hk = a; hv = this.hv = c; } let i = n++; while (i) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
    g[a] = 0; st[a] = tour; pr[a] = -1; push(0, a);
    while (n) {
      const u = hv[0], k = hk[--n], v = hv[n]; let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = v;
      if (fe[u] === tour) continue; fe[u] = tour; if (u === b) break;
      for (let q = dg[u]; q < dg[u + 1]; q++) {
        const e = adj[q], av = A[e] === u, w = av ? B[e] : A[e]; if (fe[w] === tour) continue; let c = av ? F[e] : R[e]; if (c === Infinity) continue; if (evite && util[e]) c *= 1 + 3.5 * util[e];
        const t = g[u] + c; if (st[w] !== tour || t < g[w]) { st[w] = tour; g[w] = t; pr[w] = e; push(t + Math.hypot(nx[w] - bx, ny[w] - by) * mu, w); }
      }
    }
    if (fe[b] !== tour) return null; const r = []; let u = b; while (u !== a) { const e = pr[u]; r.push(e); u = A[e] === u ? B[e] : A[e]; } return r.reverse();
  }
  champ(dep) { // distance réelle depuis le départ vers tous les noeuds
    const r = new Float32Array(this.N).fill(Infinity), pas = 40, b = []; r[dep] = 0; b[0] = [dep];
    for (let i = 0; i < b.length; i++) { const l = b[i]; if (!l) continue; for (let h = 0; h < l.length; h++) { const u = l[h]; if (Math.floor(r[u] / pas) < i) continue; for (let k = this.dg[u]; k < this.dg[u + 1]; k++) { const e = this.adj[k], av = this.A[e] === u; if ((av ? this.F[e] : this.R[e]) === Infinity) continue; const w = av ? this.B[e] : this.A[e], t = r[u] + this.L[e]; if (t < r[w]) { r[w] = t; const z = Math.floor(t / pas); (b[z] || (b[z] = [])).push(w); } } } b[i] = null; }
    return r;
  }
  enchainer(pts, evite) {
    const s = [], tous = []; this.util.fill(0); let u = pts[0];
    for (let i = 1; i < pts.length; i++) { const c = this.chemin(pts[i - 1], pts[i], evite); if (!c) return null; for (const e of c) { if (this.util[e] < 3) this.util[e]++; tous.push(e); } }
    // supprime les aller-retour : une arête suivie d'elle-même s'annule
    if (evite) { for (const e of tous) { if (s.length && s[s.length - 1] === e) s.pop(); else s.push(e); } return s; } return tous;
  }
  mesurer(dep, es) {
    let L = 0, up = 0, dur = 0, dbl = 0, axe = 0, eau = 0, bois = 0, k = 0, urb = 0; const vu = new Map();
    let u = dep; for (const e of es) { const av = this.A[e] === u, l = this.L[e]; L += l; up += av ? this.up[e] : this.dn[e]; if (this.s[e] < 2) dur += l; if (this.c[e] < 2) axe += l; if (this.f[e] & 32) eau += l; if (this.f[e] & 64) bois += l; if (this.f[e] & 128) urb += l; if (vu.has(e)) dbl += l; vu.set(e, 1); k += av ? this.F[e] : this.R[e]; u = av ? this.B[e] : this.A[e]; }
    return { L, up, dur: dur / L, dbl: dbl / L, axe: axe / L, eau: eau / L, bois: bois / L, urb: urb / L, k: k / L, set: vu };
  }
  // Part du parcours qui repasse à moins de 90 m d'elle-même (rive d'en face, piste le long de la route…)
  serre(dep, es) {
    const m = metre(this.ny[dep]), c = 90 / m, vu = new Map(); let u = dep, L = 0, tot = 0, dbl = 0; const x0 = this.nx[dep], y0 = this.ny[dep];
    for (const e of es) { const av = this.A[e] === u, a = this.d[e], b = this.d[e + 1]; for (let i = 0; i < b - a; i++) { const j = av ? a + i : b - 1 - i; if (i) { const pj = av ? j - 1 : j + 1, dx = this.X[j] - this.X[pj], dy = this.Y[j] - this.Y[pj], l = Math.hypot(dx, dy) * m, n = Math.max(1, Math.round(l / 50)); for (let q = 1; q <= n; q++) { L += l / n; const X = this.X[pj] + dx * q / n, Y = this.Y[pj] + dy * q / n; if (Math.hypot(X - x0, Y - y0) * m < 700) continue; tot += l / n; const gx = Math.floor(X / c), gy = Math.floor(Y / c); let t = false; for (let k = -1; k <= 1 && !t; k++) for (let h = -1; h <= 1; h++) { const o = vu.get((gx + k) * 4194304 + gy + h); if (o !== undefined && L - o > 500) { t = true; break; } } if (t) dbl += l / n; const z = gx * 4194304 + gy; if (!vu.has(z)) vu.set(z, L); } } } u = av ? this.B[e] : this.A[e]; }
    return tot ? dbl / tot : 0;
  }
  tracer(dep, es) {
    const p = [], seg = []; let u = dep;
    for (const e of es) {
      const av = this.A[e] === u, a = this.d[e], b = this.d[e + 1], c = this.c[e], s = this.s[e], t = s >= 2 ? 3 : c < 2 ? 2 : (c === 6 || c === 7 || c === 8 || c === 9 || c === 10) ? 1 : 0;
      if (!seg.length || seg[seg.length - 1][1] !== t) seg.push([Math.max(0, p.length / 3 - 1), t]);
      for (let i = p.length ? 1 : 0; i < b - a; i++) { const j = av ? a + i : b - 1 - i; p.push(this.X[j], this.Y[j], this.H[j]); } u = av ? this.B[e] : this.A[e];
    }
    return resumer({ p, seg });
  }
  boucles(o, avance) {
    this.preparer(o); const m = metre(o.y), D = o.km * 1000, dep = this.accrocher(o.x, o.y, 1500); if (dep < 0) return { erreur: 'depart' };
    const x0 = this.nx[dep], y0 = this.ny[dep], via = (o.via || []).map(v => this.accrocher(v.x, v.y, 2500)); if (via.includes(-1)) return { erreur: 'via' };
    const fin = o.fin ? this.accrocher(o.fin.x, o.fin.y, 1500) : dep; if (fin < 0) return { erreur: 'fin' }; const xf = this.nx[fin], yf = this.ny[fin], dAB = Math.hypot(xf - x0, yf - y0) * m, tol = o.fin ? .16 : via.length ? 1.5 : .22;
    const nd = D > 70000 ? 12 : 18, cands = [], alea = o.graine || 0; let vent = null; if (o.vent != null && o.vent !== '') { const a = o.vent * Math.PI / 180; vent = [Math.sin(a), -Math.cos(a)]; }
    for (let q = 0; q < nd; q++) {
      if (avance) avance(q / nd); const th = (q + (alea * .37) % 1) * 2 * Math.PI / nd; let r = (o.fin ? Math.max(300, (D / 1.27 - dAB) / 2.6) : D / (2 * Math.PI * 1.27)) / m, best = null;
      const sens = (q + alea) % 2 ? 1 : -1, qd = (q + alea) % 3 ? 3 : 2;
      for (let it = 0; it < 4; it++) {
        let pts = [dep], bad = false;
        if (o.fin) { // d'un point à un autre : on s'écarte du même côté au départ et à l'arrivée
          const e = sens * (q % 3 ? .75 : .3), l = [[x0, y0, th - e], [xf, yf, th + e]].map(([a, b, t]) => this.accrocher(Math.round(a + r * Math.cos(t)), Math.round(b + r * Math.sin(t)), Math.max(600, r * m * .4), true)); if (l.includes(-1)) { bad = true; } else pts.push(l[0], ...via, l[1]);
        } else if (via.length) {
          const l = [x0, y0], v = via[via.length - 1], mx = (l[0] + this.nx[v]) / 2, my = (l[1] + this.ny[v]) / 2;
          const w = r > 250 / m ? this.accrocher(Math.round(mx + r * 1.3 * Math.cos(th)), Math.round(my + r * 1.3 * Math.sin(th)), Math.max(700, r * m * .4), true) : -1;
          pts.push(...via); if (w >= 0) { q % 2 ? pts.push(w) : pts.splice(1, 0, w); }
        } else {
          const cx = x0 + r * Math.cos(th), cy = y0 + r * Math.sin(th);
          for (let i = 1; i <= qd; i++) { const a = th + Math.PI + sens * i * 2 * Math.PI / (qd + 1), n = this.accrocher(Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a)), Math.max(500, r * m * .35), true); if (n < 0) { bad = true; break; } pts.push(n); }
        }
        if (bad) break; pts.push(fin); const es = this.enchainer(pts, true); if (!es || !es.length) break; const M = this.mesurer(dep, es); const ec = Math.abs(M.L - D) / D;
        if (!best || ec < best.ec) { best = M; best.ec = ec; best.es = es; } if (ec < .045) break; r *= Math.min(1.7, Math.max(.45, Math.pow(D / M.L, o.fin ? 1.5 : via.length ? 1.6 : .95)));
      }
      if (!best || best.ec > tol) continue; best.se = this.serre(dep, best.es); let sc = best.ec * 5 + best.dbl * 3 + best.se * 5 + best.k * .9 + (o.sport === 'velo' ? best.urb * 1.2 : 0) + best.up / best.L * [40, 8, -45][o.relief]; if (o.eau) sc -= best.eau * 1.2; if (o.foret) sc -= best.bois * 1.2;
      if (vent) { // face au vent d'abord : on compare la direction du premier et du dernier tiers
        const t = this.tracer(dep, best.es), n = t.p.length / 3, P = i => [t.p[3 * i], t.p[3 * i + 1]], a = P(0), b = P(Math.floor(n / 2)), dx = b[0] - a[0], dy = b[1] - a[1], h = Math.hypot(dx, dy) || 1; sc -= (dx * vent[0] + dy * vent[1]) / h * .7;
      }
      cands.push({ ...best, sc });
    }
    // Terrain étroit (île, bord de mer) : on part des lieux réellement atteignables plutôt que d'un cercle.
    if (cands.length < 3 && !via.length && !o.fin) {
      const ch = this.champ(dep), pr = [], lo = []; let g = 1234567 + alea * 7919; const al = () => (g = (g * 1103515245 + 12345) % 2147483648) / 2147483648;
      for (let i = 0; i < this.N; i++) { if (this.ok[i] < 2 || this.dg[i + 1] - this.dg[i] < 3) continue; const c = ch[i]; if (c > D * .2 && c < D * .36) pr.push(i); if (c > D * .3 && c < D * .52) lo.push(i); }
      for (let q = 0; q < 60 && pr.length && lo.length; q++) {
        if (avance) avance(q / 60); const a = pr[Math.floor(al() * pr.length)], b = lo[Math.floor(al() * lo.length)]; if (Math.hypot(this.nx[a] - this.nx[b], this.ny[a] - this.ny[b]) * m < D * .06) continue;
        const es = this.enchainer([dep, a, b, dep], true); if (!es || !es.length) continue; const M = this.mesurer(dep, es), ec = Math.abs(M.L - D) / D; if (ec > .16 || M.dbl > .6) continue; cands.push({ ...M, es, sc: ec * 5 + M.dbl * 3 + this.serre(dep, es) * 5 + M.k * .9 });
      }
    }
    if (avance) avance(1); if (!cands.length) return { erreur: 'rien' };
    cands.sort((a, b) => a.sc - b.sc); const res = [];
    for (const lim of [.45, .7, .92]) for (const c of cands) { if (res.length >= (o.combien || 3) || res.includes(c)) continue; if (res.every(r => { let k = 0; for (const e of c.set.keys()) if (r.set.has(e)) k += this.L[e]; return k / Math.min(c.L, r.L) < lim; })) res.push(c); }
    return { boucles: res.map(c => this.tracer(dep, c.es)) };
  }
  relier(o) { this.preparer(o); const pts = o.pts.map(p => this.accrocher(p.x, p.y, o.large || 500)); if (pts.includes(-1)) return { erreur: 'hors' }; if (pts.length < 2) return { p: [this.nx[pts[0]], this.ny[pts[0]], 0] }; const es = this.enchainer(pts, false); return es && es.length ? { trace: this.tracer(pts[0], es) } : { erreur: 'rien' }; }
}

// Distance, montée (relief lissé, bosses de moins de 3 m ignorées), profil, répartition des voies.
function resumer(t) {
  const { p, seg } = t, n = p.length / 3, d = new Float64Array(n); for (let i = 1; i < n; i++) d[i] = d[i - 1] + Math.hypot(p[3 * i] - p[3 * i - 3], p[3 * i + 1] - p[3 * i - 2]) * metre(p[3 * i + 1]);
  const L = d[n - 1], pas = Math.max(40, L / 400), pr = []; let j = 0;
  for (let q = 0; q <= L + 1; q += pas) { while (j < n - 2 && d[j + 1] < q) j++; const f = d[j + 1] > d[j] ? Math.min(1, (q - d[j]) / (d[j + 1] - d[j])) : 0; pr.push((p[3 * j + 2] + f * (p[3 * j + 5] - p[3 * j + 2])) / 2); }
  const w = Math.max(1, Math.round(90 / pas)), li = pr.map((_, i) => { let s = 0, k = 0; for (let a = Math.max(0, i - w); a <= Math.min(pr.length - 1, i + w); a++) { s += pr[a]; k++; } return s / k; });
  let up = 0, bas = li[0], haut = li[0], mont = false; for (const h of li) { if (mont) { if (h > haut) haut = h; else if (haut - h > 3) { up += haut - bas; bas = h; mont = false; } } else { if (h < bas) bas = h; else if (h - bas > 3) { mont = true; haut = h; } } } if (mont) up += haut - bas;
  const voies = [0, 0, 0, 0]; seg.forEach(([a, k], i) => { voies[k] += d[i + 1 < seg.length ? seg[i + 1][0] : n - 1] - d[a]; });
  return { p, seg, km: L / 1000, up: Math.round(up), profil: li.map(h => Math.round(h * 10) / 10), voies: voies.map(v => v / 1000) };
}
function inverser(t) { const n = t.p.length / 3, p = []; for (let i = n - 1; i >= 0; i--) p.push(t.p[3 * i], t.p[3 * i + 1], t.p[3 * i + 2]); const seg = []; for (let i = t.seg.length - 1; i >= 0; i--) { const fin = i + 1 < t.seg.length ? t.seg[i + 1][0] : n - 1; seg.push([n - 1 - fin, t.seg[i][1]]); } return resumer({ p, seg }); }
function tuilesAutour(x, y, rayon) { const r = rayon / metre(y), o = []; for (let X = Math.floor((x - r) / T); X <= Math.floor((x + r) / T); X++) for (let Y = Math.floor((y - r) / T); Y <= Math.floor((y + r) / T); Y++) { const dx = Math.max(X * T - x, x - X * T - T, 0), dy = Math.max(Y * T - y, y - Y * T - T, 0); if (Math.hypot(dx, dy) <= r) o.push(X + '_' + Y); } return o; }
const rayonPour = (o) => { let r = o.km * 1000 * .31 + 2500; for (const v of o.via || []) r = Math.max(r, Math.hypot(v.x - o.x, v.y - o.y) * metre(o.y) + 6000); return r; };
// Nomme une boucle d'après les lieux qu'elle traverse. noms : [nom, commune, x, y, type]
function nommer(t, noms, course) {
  const p = t.p, n = p.length / 3, m = metre(p[1]), max = (course ? 450 : 900) / m, x0 = p[0], y0 = p[1]; let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = 0; i < n; i++) { a = Math.min(a, p[3 * i]); c = Math.max(c, p[3 * i]); b = Math.min(b, p[3 * i + 1]); d = Math.max(d, p[3 * i + 1]); }
  const pas = Math.max(1, Math.floor(n / 300)), l = [];
  for (const q of noms) { if (q[4] > 2 && !course || q[2] < a - max || q[2] > c + max || q[3] < b - max || q[3] > d + max) continue; let r = Infinity, o = 0; for (let i = 0; i < n; i += pas) { const e = Math.hypot(p[3 * i] - q[2], p[3 * i + 1] - q[3]); if (e < r) { r = e; o = i; } } if (r > max) continue; const f = Math.hypot(q[2] - x0, q[3] - y0) * m; l.push({ nom: q[0], f, o: o / n, s: f * [1.25, 1.2, 1, .8, .6, .62][q[4]] - r * m * 1.5, g: Math.atan2(q[3] - y0, q[2] - x0) }); }
  const loin = l.filter(q => q.f > t.km * (course ? 60 : 75)).sort((u, v) => v.s - u.s); const un = loin[0] || l.sort((u, v) => v.s - u.s)[0]; if (!un) return { titre: 'Boucle', nom: 'Boucle de ' + Math.round(t.km) + ' km', par: [] };
  const deux = loin.find(q => { let e = Math.abs(q.g - un.g); if (e > Math.PI) e = 2 * Math.PI - e; return q.nom !== un.nom && e > .5 && q.f > un.f * .4; });
  const vus = new Set(), par = l.sort((u, v) => u.o - v.o).filter(q => q.s > 0 && !vus.has(q.nom) && vus.add(q.nom)).map(q => q.nom);
  return { titre: un.nom, nom: deux && (un.nom + deux.nom).length < 30 ? un.nom + ' et ' + deux.nom : un.nom, par };
}
root.Moteur = { nommer, S, T, metre, versLL, sections, aretes, Reseau, resumer, inverser, tuilesAutour, rayonPour };

if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
  const R = new Reseau();
  root.onmessage = ({ data: m }) => {
    try {
      if (m.tuiles) for (const [k, b] of m.tuiles) R.ajouter(k, b); if (m.garder) R.garder(m.garder);
      const r = m.fait === 'boucles' ? R.boucles(m.o, a => root.postMessage({ id: m.id, avance: a })) : m.fait === 'relier' ? R.relier(m.o) : {};
      root.postMessage({ id: m.id, r, tuiles: [...R.t.keys()] });
    } catch (e) { root.postMessage({ id: m.id, r: { erreur: 'panne', detail: String(e && e.stack || e) }, tuiles: [...R.t.keys()] }); }
  };
}
})(typeof self !== 'undefined' ? self : globalThis);
