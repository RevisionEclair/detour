{
const M = Moteur, $ = i => document.getElementById(i), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const fr = (n, d = 1) => n.toFixed(d).replace('.', ',');
const COUL = ['#c8102e', '#1f5fa8', '#2f7d32'];
const mem = { lire(k, d) { try { const v = localStorage.getItem('detour.' + k); return v ? JSON.parse(v) : d; } catch { return d; } }, ecrire(k, v) { try { localStorage.setItem('detour.' + k, JSON.stringify(v)); } catch {} } };

/* ---------- Réglages ---------- */
const PUBLIC = { nom: 'Pont-Rousseau, Rezé', x: 8316410, y: 5887829 };
const R = Object.assign({ sport: 'velo', km: { velo: 30, course: 10 }, sol: { velo: 1, course: 1 }, relief: 0, axes: true, eau: false, foret: false, paves: false, vent: '', vitesse: 22, allure: 350, depart: null, via: [] }, mem.lire('reglages', {}));
if (R.depart && R.depart.nom === 'Ma position') R.depart = null;
let maison = mem.lire('maison', null), graine = 0, res = [], sel = 0, cour = null, retour = '#explorer', idx = null, noms = [];
const sauver = () => mem.ecrire('reglages', R), dep = () => R.depart || maison || PUBLIC;
const minutes = km => R.sport === 'velo' ? km / R.vitesse * 60 : km * R.allure / 60;
const minutesDe = b => b.sport === 'velo' ? b.km / R.vitesse * 60 : b.km * R.allure / 60;
const duree = m => { m = Math.round(m); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
const allureTxt = s => s === 'velo' ? 'à ' + String(R.vitesse).replace('.', ',') + ' km/h' : 'à ' + Math.floor(R.allure / 60) + ':' + String(R.allure % 60).padStart(2, '0') + ' /km';

/* ---------- Données ---------- */
const brut = async n => { const r = await fetch('d/' + n + '.json'); if (!r.ok) throw new Error('Une partie de la carte ne se charge pas. Vérifie ta connexion.'); return r.json(); };
const octets = t => { const s = atob(t), a = new Uint8Array(s.length); for (let i = 0; i < a.length; i++) a[i] = s.charCodeAt(i); return a; };
const degonfler = t => new Response(new Blob([octets(t)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
const charge = async n => degonfler(await brut(n));
const paquets = new Map();
async function chargeTuile(k) { await index(); const n = idx.tuiles[k]; let p = paquets.get(n); if (!p) { p = brut('r' + n); p.catch(() => paquets.delete(n)); paquets.set(n, p); if (paquets.size > 24) paquets.delete(paquets.keys().next().value); } return degonfler((await p)[k]); }
const tuiles = new Map();
function tuile(k) { let p = tuiles.get(k); if (p) { tuiles.delete(k); tuiles.set(k, p); return p; } p = chargeTuile(k); p.catch(() => tuiles.delete(k)); tuiles.set(k, p); if (tuiles.size > 110) tuiles.delete(tuiles.keys().next().value); return p; }
const uneFois = f => { let p; return () => p || (p = f().catch(e => { p = null; throw e; })); };
const index = uneFois(async () => idx = await (await fetch('d/index.json')).json());
const texte = n => uneFois(async () => new TextDecoder().decode(await charge(n)));
const nomsF = texte('noms'), lieuxF = texte('lieux'), ruesF = texte('rues'), poiF = texte('poi');
const lireLieux = t => t.split('\n').map(l => { const c = l.split('\t'); return [c[0], c[1], +c[2], +c[3], +c[4], +c[5]]; });
const chargeNoms = uneFois(async () => noms = lireLieux(await nomsF()));
const poisF = uneFois(async () => (await poiF()).split('\n').map(l => { const c = l.split('\t'); return { t: c[0], nom: c[1], x: +c[2], y: +c[3] }; }));

/* ---------- Moteur en arrière-plan ---------- */
let ouvrier = null, connues = new Set(), suite = 0; const att = new Map();
const demarre = uneFois(async () => {
  const src = await (await fetch('moteur.js')).text(); ouvrier = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  ouvrier.onmessage = ({ data: m }) => { const a = att.get(m.id); if (!a) return; if (m.avance != null) { a.av && a.av(.4 + .6 * m.avance); return; } connues = new Set(m.tuiles); att.delete(m.id); a.ok(m.r); };
  ouvrier.onerror = e => { for (const a of att.values()) a.ko(new Error(e.message || 'moteur')); att.clear(); };
});
let file = Promise.resolve();
function demander(fait, o, cles, av) {
  const f = async () => { await Promise.all([index(), demarre()]); cles = cles.filter(k => k in idx.tuiles); if (!cles.length) return { erreur: 'zone' }; let n = 0; const manque = cles.filter(k => !connues.has(k)), t = await Promise.all(manque.map(async k => { const b = await tuile(k); av && av(.4 * ++n / manque.length); return [k, b]; }));
    return new Promise((ok, ko) => { const id = ++suite; att.set(id, { ok, ko, av }); ouvrier.postMessage({ id, fait, o, tuiles: t, garder: cles }); }); };
  const p = file.then(f, f); file = p.catch(() => {}); return p;
}
const ERR = { depart: 'Aucune route accessible près de ce départ. Déplace-le un peu.', via: "Un des lieux de passage n'est pas accessible. Déplace-le un peu.", rien: 'Pas de boucle correcte avec ces réglages. Change un peu la distance ou le type de sol.', zone: "Ce départ est hors zone. Détour couvre 100 km autour de Rezé.", hors: 'Aucune route accessible à cet endroit.', panne: 'Le calcul a échoué. Réessaie.' };
async function inventer(o, av) { await chargeNoms(); const r = await demander('boucles', o, M.tuilesAutour(o.x, o.y, M.rayonPour(o)), av); if (r.boucles) { r.boucles = r.boucles.map(b => habiller(b, o.sport)); const vus = new Set(); for (const b of r.boucles) { if (vus.has(b.nom)) { const autres = new Set(r.boucles.filter(c => c !== b).flatMap(c => c.par)), q = b.par.find(n => !autres.has(n) && !b.nom.includes(n)) || b.par.find(n => !b.nom.includes(n)); if (q) b.nom = b.titre + ' par ' + q; } vus.add(b.nom); } } return r; }
function habiller(t, sport) { const n = M.nommer(t, noms, sport === 'course'); return { ...t, sport, nom: n.nom, titre: n.titre, par: n.par }; }
const voeux = () => ({ sport: R.sport, km: R.km[R.sport], sol: R.sol[R.sport], relief: R.relief, axes: R.axes, eau: R.eau, foret: R.foret, paves: R.paves, vent: R.vent === '' ? null : +R.vent, x: dep().x, y: dep().y, via: R.via.map(v => ({ x: v.x, y: v.y })), graine });

/* ---------- Carte ---------- */
const crs = (x, y) => { const [a, b] = M.versLL(x, y); return L.latLng(a, b); }, versU = ll => { const p = L.CRS.EPSG3857.latLngToPoint(ll, 16); return { x: Math.round(p.x), y: Math.round(p.y) }; };
const carte = L.map('carte', { zoomControl: false, minZoom: 8, maxZoom: 18, attributionControl: true, zoomSnap: .5, wheelPxPerZoomLevel: 90 });
L.control.zoom({ position: 'topright', zoomInTitle: 'Zoomer', zoomOutTitle: 'Dézoomer' }).addTo(carte);
carte.attributionControl.setPrefix(false).addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, relief SRTM');
const C = { fond: '#f3f5f1', W: '#9fd0ee', F: '#cde2bd', U: '#e8ebe5' };
function anneaux(s, p, ox = 0, oy = 0, q = 1) { let n = s.u(); while (n--) { let k = s.u(), x = 0, y = 0; for (let i = 0; i < k; i++) { x += s.z(); y += s.z(); i ? p.lineTo(ox + x * q, oy + y * q) : p.moveTo(ox + x * q, oy + y * q); } p.closePath(); } return p; }
const dessins = new Map();
async function dessin(k) {
  if (dessins.has(k)) return dessins.get(k); const s = M.sections(await tuile(k)), d = { W: anneaux(s.W, new Path2D()), F: anneaux(s.F, new Path2D()), U: anneaux(s.U, new Path2D()), r: [], v: [new Path2D(), new Path2D(), new Path2D()], t: new Path2D() };
  for (const [sec, dst] of [[s.R, d.v], [s.T, null]]) { let n = sec.u(); while (n--) { let q = sec.u(), c = sec.u(), x = 0, y = 0; const p = dst ? dst[c] : d.t; for (let i = 0; i < q; i++) { x += sec.z(); y += sec.z(); i ? p.lineTo(x, y) : p.moveTo(x, y); } } }
  const e = M.aretes(s); for (let i = 0; i < e.n; i++) { const c = e.a1[i] & 31, a = e.deb[i], b = e.deb[i + 1], p = d.r[c] || (d.r[c] = new Path2D()); p.moveTo(e.px[a], e.py[a]); for (let j = a + 1; j < b; j++) p.lineTo(e.px[j], e.py[j]); }
  dessins.set(k, d); if (dessins.size > 30) dessins.delete(dessins.keys().next().value); return d;
}
const cellules = new Map(); let base = null;
const chargeBase = uneFois(async () => {
  await index(); const s = M.sections(await charge('base')), T9 = 32768; base = { W: [], F: [], U: [], R: [], m: [], p: [], s: [], t: [] };
  for (const k in base) { const poly = 'WFU'.includes(k), sec = s[k]; let n = sec.u(); while (n--) { const q = sec.u(); if (!poly) sec.u(); const a = new Int32Array(2 * q); let x = 0, y = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < q; i++) { x += sec.z(); y += sec.z(); const u = a[2 * i] = idx.ox + x * 8, v = a[2 * i + 1] = idx.oy + y * 8; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; }
    base[k].push(a); for (let X = Math.floor(x0 / T9); X <= Math.floor(x1 / T9); X++) for (let Y = Math.floor(y0 / T9); Y <= Math.floor(y1 / T9); Y++) { const c = X + '_' + Y; let g = cellules.get(c); if (!g) cellules.set(c, g = { l: {} }); (g.l[k] || (g.l[k] = [])).push(a); } } }
});
function cellule(c) { const g = cellules.get(c); if (!g) return null; if (!g.p) { g.p = {}; const [X, Y] = c.split('_').map(Number), ox = X * 32768, oy = Y * 32768; for (const k in g.l) { const p = g.p[k] = new Path2D(); for (const a of g.l[k]) { for (let i = 0; i < a.length; i += 2) i ? p.lineTo(a[i] - ox, a[i + 1] - oy) : p.moveTo(a[i] - ox, a[i + 1] - oy); if ('WFU'.includes(k)) p.closePath(); } } } return g.p; }
const trait = (g, p, c, w, u, cas, dash) => { if (!p) return; g.lineCap = dash ? 'butt' : 'round'; g.lineJoin = 'round'; g.setLineDash(dash ? dash.map(v => v / u) : []); if (cas) { g.strokeStyle = cas; g.lineWidth = (w + 2) / u; g.stroke(p); } g.strokeStyle = c; g.lineWidth = w / u; g.stroke(p); };
function peindreBase(g, u, x0, y0, taille) { // u : pixels par unité
  const T9 = 32768, x1 = x0 + taille / u, y1 = y0 + taille / u, cs = []; for (let X = Math.floor(x0 / T9); X * T9 < x1; X++) for (let Y = Math.floor(y0 / T9); Y * T9 < y1; Y++) { const p = cellule(X + '_' + Y); if (p) cs.push([p, X * T9, Y * T9]); }
  const z = Math.log2(u) + 16; const tour = f => { for (const [p, a, b] of cs) { g.save(); g.scale(u, u); g.translate(a - x0, b - y0); g.beginPath(); g.rect(0, 0, T9, T9); g.clip(); f(p); g.restore(); } };
  tour(p => { for (const k of 'UFW') if (p[k]) { g.fillStyle = C[k]; g.fill(p[k], 'evenodd'); } if (p.R) trait(g, p.R, C.W, z > 10 ? 1.6 : 1, u); });
  if (z >= 9.5) tour(p => trait(g, p.t, '#fff', z > 10.4 ? 1.7 : 1, u)); tour(p => trait(g, p.s, '#f3dc84', z > 10.4 ? 2 : 1.1, u)); tour(p => trait(g, p.p, '#f1c232', z > 10.4 ? 2.4 : 1.5, u)); tour(p => trait(g, p.m, '#e39a86', z > 10.4 ? 2.8 : 1.8, u));
}
function peindreFin(g, d, u, z) {
  for (const k of 'UFW') { g.fillStyle = C[k]; g.fill(d[k], 'evenodd'); } if (z >= 14) trait(g, d.v[1], C.W, z >= 16 ? 2 : 1.2, u); trait(g, d.v[2], C.W, [1.6, 2, 3, 4, 6, 8, 12][Math.min(6, z - 12)], u); trait(g, d.t, '#a9b0ac', 1.2, u);
  const i = Math.min(6, z - 12), w = t => t[i], r = d.r, g1 = '#cfd5ce';
  const sen = [0, .9, 1.2, 1.5, 2, 2.6, 3]; if (z >= 13) { trait(g, r[7], '#b98f5e', w(sen), u, 0, [5, 3]); trait(g, r[8], '#b98f5e', w(sen), u, 0, [3, 3]); trait(g, r[9], '#c98d6b', w(sen), u, 0, [2, 2.5]); trait(g, r[10], '#8d5f43', w(sen) + 1, u, 0, [1, 1.5]); }
  const pt = z >= 14 ? g1 : 0; trait(g, r[5], '#fff', w([.6, .9, 1.4, 2.4, 4, 7, 10]), u, z >= 15 ? g1 : 0); trait(g, r[4], '#fff', w([1, 1.4, 2.4, 4, 7, 11, 17]), u, pt); trait(g, r[3], '#fff', w([1.4, 1.9, 3, 4.4, 7, 11, 17]), u, pt);
  trait(g, r[6], '#4f9a52', w([.8, 1.1, 1.6, 2, 2.6, 3.4, 4.4]), u); trait(g, r[2], '#fff', w([2, 2.8, 4, 6, 9, 13, 20]), u, g1); trait(g, r[1], '#f6e08d', w([2.4, 3.2, 4.6, 6.6, 10, 14, 21]), u, z >= 13 ? '#d9bf55' : 0); trait(g, r[0], '#f1c232', w([2.8, 3.8, 5.2, 7.4, 11, 15, 22]), u, z >= 13 ? '#c99b14' : 0); trait(g, r[21], '#e39a86', w([3, 4, 6, 8, 12, 16, 23]), u, '#c27a66'); trait(g, r[20], '#e39a86', w([3, 4.2, 6, 8.5, 12, 17, 24]), u, '#c27a66');
}
const Fond = L.GridLayer.extend({ createTile(c, ok) {
  const k = Math.min(2, Math.max(1, window.devicePixelRatio || 1)), t = el('canvas'); t.width = t.height = 256 * k; const g = t.getContext('2d'); g.fillStyle = C.fond; g.fillRect(0, 0, t.width, t.height); g.scale(k, k);
  (async () => { const u = 2 ** (c.z - 16); if (c.z < 12) { await chargeBase(); peindreBase(g, u, c.x * 256 / u, c.y * 256 / u, 256); } else { await index(); const f = 2 ** (c.z - 11), X = Math.floor(c.x / f), Y = Math.floor(c.y / f), cle = X + '_' + Y; if (cle in idx.tuiles) { const d = await dessin(cle); g.scale(u, u); g.translate(X * 8192 - c.x * 256 / u, Y * 8192 - c.y * 256 / u); peindreFin(g, d, u, c.z); } else { await chargeBase(); peindreBase(g, u, c.x * 256 / u, c.y * 256 / u, 256); } } ok(null, t); })().catch(e => ok(e, t)); return t; } });
new Fond({ keepBuffer: 2, updateWhenZooming: false }).addTo(carte);
const cEtiq = L.layerGroup().addTo(carte), cTrace = L.layerGroup().addTo(carte), cPoi = L.layerGroup().addTo(carte), cDep = L.layerGroup().addTo(carte);
const visible = () => $('carte').offsetHeight > 20;
async function etiquettes() {
  await chargeNoms(); if (!visible()) return; const z = carte.getZoom(), b = carte.getPixelBounds(), f = 2 ** (z - 16), pris = [], max = z < 9 ? 1 : z < 12 ? 2 : z < 13 ? 2 : z < 14 ? 3 : 5, pop = z < 9 ? 14000 : z < 10 ? 6000 : z < 11 ? 3500 : z < 12 ? 1200 : 0; cEtiq.clearLayers();
  for (const [n, , x, y, t, p] of noms) { if (t > max || p < pop && t > 0 && t < 3) continue; const X = x * f, Y = y * f; if (X < b.min.x || X > b.max.x || Y < b.min.y || Y > b.max.y) continue; const w = n.length * (t ? 3.6 : 5) + 8, h = 11; if (pris.some(q => Math.abs(q[0] - X) < q[2] + w && Math.abs(q[1] - Y) < q[3] + h)) continue; pris.push([X, Y, w, h]); cEtiq.addLayer(L.marker(crs(x, y), { interactive: false, keyboard: false, icon: L.divIcon({ className: 'lieu ' + (t === 0 ? 'g' : t > 2 ? 'p' : ''), html: ech(n), iconSize: null }) })); }
}
const ech = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
carte.on('moveend', () => etiquettes().catch(() => {}));
const pts = t => { const o = []; for (let i = 0; i < t.p.length; i += 3) o.push(crs(t.p[i], t.p[i + 1])); return o; };
const rond = (x, y, c = '', d = 20) => L.marker(crs(x, y), { interactive: false, keyboard: false, zIndexOffset: 500, icon: L.divIcon({ className: 'pt ' + c, iconSize: [d, d] }) });
const ligne = (t, c, w) => { const p = t._pts || (t._pts = pts(t)); return [L.polyline(p, { color: '#fff', weight: w + 5, interactive: false }), L.polyline(p, { color: c, weight: w, interactive: false })]; };
function fleches(t, c) { const n = t._pts.length, o = [], nb = Math.min(9, Math.max(3, Math.round(t.km / 4))); for (let i = 1; i <= nb; i++) { const j = Math.min(n - 2, Math.floor(i * n / (nb + 1))), dx = t.p[3 * j + 3] - t.p[3 * j], dy = t.p[3 * j + 4] - t.p[3 * j + 1], a = Math.round(Math.atan2(dy, dx) * 180 / Math.PI); o.push(L.marker(t._pts[j], { interactive: false, keyboard: false, icon: L.divIcon({ className: '', iconSize: [18, 18], html: `<svg width="18" height="18" viewBox="-9 -9 18 18" style="transform:rotate(${a}deg)" aria-hidden="true"><path d="M-5-6 6 0-5 6Z" fill="${c}" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/></svg>` }) })); } return o; }
const cadrer = ts => { if (!ts.length || !visible()) return; const b = L.latLngBounds([]); ts.forEach(t => (t._pts || (t._pts = pts(t))).forEach(p => b.extend(p))); carte.fitBounds(b, { padding: [28, 28], animate: false }); };
function montrer() {
  cTrace.clearLayers(); cPoi.clearLayers(); cDep.clearLayers(); const v = $('app').dataset.vue; if (v !== 'boucle') poserPoi = null;
  if (v === 'resultats') { res.forEach((t, i) => i !== sel && ligne(t, COUL[i], 3.5).forEach(l => cTrace.addLayer(l))); if (res[sel]) { ligne(res[sel], COUL[sel], 6).forEach(l => cTrace.addLayer(l)); cDep.addLayer(rond(res[sel].p[0], res[sel].p[1])); } }
  else if ((v === 'boucle' || v === 'guide') && cour) { [...ligne(cour, COUL[0], 5.5), ...fleches(cour, COUL[0])].forEach(l => cTrace.addLayer(l)); cDep.addLayer(rond(cour.p[0], cour.p[1])); }
  else if (v === 'tracer') { if (trace.t) ligne(trace.t, COUL[0], 5.5).forEach(l => cTrace.addLayer(l)); trace.pts.forEach((p, i) => cDep.addLayer(rond(p.x, p.y, i ? 'v' : '', i ? 15 : 20))); }
  else if (v !== 'placer') { cDep.addLayer(rond(dep().x, dep().y)); R.via.forEach(p => cDep.addLayer(rond(p.x, p.y, 'v', 16))); }
}

/* ---------- Vues ---------- */
const VUES = ['explorer', 'creer', 'resultats', 'boucle', 'tracer', 'placer', 'mes', 'guide'];
function aller(h) { if (location.hash === h) voir(); else location.hash = h; }
function voir() {
  let v = location.hash.slice(1); if (!VUES.includes(v) || v === 'resultats' && !res.length || ['boucle', 'guide'].includes(v) && !cour || v === 'placer' && !enPose) v = 'explorer'; const app = $('app'), av = app.dataset.vue; app.dataset.vue = v; $('panneau').scrollTop = 0;
  $$('#nav a').forEach(a => { const h = a.hash.slice(1), on = h === v || h === 'creer' && ['resultats', 'tracer', 'placer'].includes(v); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  carte.invalidateSize({ animate: false }); if (v === 'explorer') explorer(); if (v === 'resultats') resultats(); if (v === 'boucle') boucle(); if (v === 'mes') { mes(); horsEtat(); } if (v === 'guide') guideVue(); else guideStop(); if (v === 'tracer') tracerVue(); montrer();
  if (v === 'resultats') cadrer(res); else if (v === 'boucle' || v === 'guide') cadrer([cour]); else if (v === 'tracer' && trace.t) cadrer([trace.t]); else if (visible() && (av !== v || !carte._ok)) carte.setView(crs(dep().x, dep().y), v === 'placer' ? 13 : v === 'tracer' ? 14 : 11, { animate: false }); carte._ok = 1; etiquettes().catch(() => {});
}
addEventListener('hashchange', voir); new ResizeObserver(() => carte.invalidateSize({ animate: false })).observe($('carte'));

/* ---------- Affiches ---------- */
const PAL = [['#ff7a45', '#ff9b70', '#1a3a9c', '#ffffff', '#1b1230'], ['#0f7a5a', '#2b9272', '#0a3f4a', '#ffe08a', '#ffffff'], ['#f6c832', '#fadb79', '#2a6fb0', '#1b1230', '#1b1230'], ['#2447b8', '#4767cd', '#0d1f5c', '#ffa274', '#ffffff'], ['#f2a0b5', '#f8c0ce', '#2b4a8b', '#7a0f2b', '#3b0a1c'], ['#c8102e', '#db4a60', '#4a0713', '#ffd9a0', '#ffffff']];
function peindreAffiche(c, t, pal, marges, fondNoir) {
  const w = c.width, h = c.height, g = c.getContext('2d'), p = t.p; let a = Infinity, b = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i < p.length; i += 3) { a = Math.min(a, p[i]); x1 = Math.max(x1, p[i]); b = Math.min(b, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  const [mt, mr, mb, ml] = marges, u = Math.min((w - ml - mr) / (x1 - a), (h - mt - mb) / (y1 - b)), x0 = (a + x1) / 2 - (ml + (w - ml - mr) / 2) / u, y0 = (b + y1) / 2 - (mt + (h - mt - mb) / 2) / u; g.fillStyle = pal[0]; g.fillRect(0, 0, w, h); if (!fondNoir) { g.save(); g.beginPath(); g.rect(0, mt - 50, w, h); g.clip(); }
  const T9 = 32768; for (let X = Math.floor(x0 / T9); X * T9 < x0 + w / u; X++) for (let Y = Math.floor(y0 / T9); Y * T9 < y0 + h / u; Y++) { const q = cellule(X + '_' + Y); if (!q) continue; g.save(); g.scale(u, u); g.translate(X * T9 - x0, Y * T9 - y0); g.beginPath(); g.rect(0, 0, T9 + 1 / u, T9 + 1 / u); g.clip(); for (const [k, l] of [['t', 1.2], ['s', 1.8], ['p', 2.4], ['m', 3]]) trait(g, q[k], pal[1], l, u); if (q.W) { g.fillStyle = pal[2]; g.fill(q.W, 'evenodd'); } trait(g, q.R, pal[2], 2.4, u); g.restore(); }
  if (!fondNoir) g.restore(); g.lineJoin = g.lineCap = 'round'; g.beginPath(); for (let i = 0; i < p.length; i += 3) { const X = (p[i] - x0) * u, Y = (p[i + 1] - y0) * u; i ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.strokeStyle = pal[3]; g.lineWidth = fondNoir ? 8 : 11; g.stroke(); g.beginPath(); g.arc((p[0] - x0) * u, (p[1] - y0) * u, 12, 0, 7); g.fillStyle = pal[2]; g.fill(); g.lineWidth = 6; g.stroke();
}
function affiche(t, n, titre, sur) {
  const pal = PAL[n % PAL.length], b = el('button', 'affiche'); b.type = 'button'; b.style.setProperty('--fond', pal[0]); b.style.setProperty('--texte', pal[4]); const c = el('canvas'); c.width = 544; c.height = 800; const ti = el('span', 'titre', titre), l = Math.max(...titre.split(/[- ]/).map(m => m.length)); ti.style.fontSize = Math.min(titre.length > 18 ? 42 : 66, Math.floor(470 / Math.max(4, l))) + 'px';
  const s = el('span', 'sous', fr(t.km) + ' km, ' + duree(minutesDe(t))); s.append(el('small', '', t.up + ' m de montée' + (sur ? ', ' + sur : ''))); b.append(c, ti, s); chargeBase().then(() => peindreAffiche(c, t, pal, [270, 60, 190, 60])).catch(() => {});
  b.onclick = () => ouvrir(t, '#explorer'); return b;
}
const voisins = uneFois(async () => (await fetch('d/proposees.json')).json()); let cleIci = '';
const DIST = { velo: [25, 40, 60], course: [6, 10, 15] };
async function explorer() {
  const loin = $('aff-loin'), sport = R.sport; if (loin.dataset.s !== sport) { loin.dataset.s = sport; loin.replaceChildren(); voisins().then(l => { if (loin.dataset.s !== sport) return; loin.replaceChildren(...l.filter(b => b.sport === sport).map((b, i) => affiche(b, i + 2, b.titre, b.lieu))); }).catch(() => { loin.dataset.s = ''; loin.replaceChildren(el('p', 'note', 'Ces boucles ne se chargent pas. Recharge la page.')); }); }
  const d = dep(), cle = sport + '|' + d.x + '|' + d.y; if (cleIci === cle) return; cleIci = cle; const zone = $('aff-ici'), garde = mem.lire('ici', {}), boites = DIST[sport].map((km, i) => { const a = el('div', 'affiche attente'); a.append('Je cherche ' + km + ' km', el('i')); return a; }); zone.replaceChildren(...boites); zone.scrollLeft = 0;
  for (let i = 0; i < 3; i++) {
    let t = garde[cle] && garde[cle][i];
    try { if (!t) { const r = await inventer({ sport, km: DIST[sport][i], sol: 1, relief: 0, axes: true, eau: sport === 'course', foret: false, paves: false, x: d.x, y: d.y, via: [], graine: i, combien: 1 }, v => boites[i].style.setProperty('--p', Math.round(v * 100) + '%')); if (r.erreur) throw new Error(ERR[r.erreur]); t = r.boucles[0]; const g = mem.lire('ici', {}); (g[cle] || (g[cle] = []))[i] = leger(t); const ks = Object.keys(g); if (ks.length > 4) delete g[ks[0]]; mem.ecrire('ici', g); } if (cleIci !== cle) return; boites[i].replaceWith(affiche(t, i, t.titre, 'boucle')); }
    catch (e) { if (cleIci !== cle) return; boites[i].replaceChildren(e.message || ERR.panne); }
  }
}
const leger = t => ({ sport: t.sport, nom: t.nom, titre: t.titre, par: t.par, km: t.km, up: t.up, profil: t.profil, voies: t.voies, seg: t.seg, p: t.p });

/* ---------- Créer ---------- */
const SOL = ['Route seulement', 'Plutôt route', 'Moitié-moitié', 'Plutôt chemin', 'Chemin au maximum'], REL = ['Le plus plat possible', 'Peu importe', 'Je veux grimper'], ENV = [['axes', 'Éviter les grands axes'], ['eau', "Bord de l'eau"], ['foret', 'Forêt'], ['paves', 'Pas de pavés']];
function peindreReglages() {
  const v = R.sport === 'velo', k = R.km[R.sport]; $$('[data-sport]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sport === R.sport)); $$('.nom-depart').forEach(b => b.textContent = dep().nom); $('def-maison').hidden = !!maison;
  const i = $('km'); i.min = v ? 10 : 3; i.max = v ? 150 : 42; i.value = k; $('km-val').replaceChildren(String(k), ' ', el('small', '', 'km')); $('km-duree').replaceChildren(duree(minutes(k)), el('br'), allureTxt(R.sport)); $('sol').value = R.sol[R.sport]; $('sol-val').textContent = SOL[R.sol[R.sport]]; $('relief').value = R.relief; $('relief-val').textContent = REL[R.relief]; $('vent').value = R.vent;
  $('allure-nom').textContent = v ? 'Ta vitesse (km/h)' : 'Ton allure (min/km)'; if (document.activeElement !== $('allure')) $('allure').value = v ? String(R.vitesse).replace('.', ',') : Math.floor(R.allure / 60) + ':' + String(R.allure % 60).padStart(2, '0');
  $('envies').replaceChildren(...ENV.map(([c, n]) => { const b = el('button', '', n); b.type = 'button'; b.setAttribute('aria-pressed', !!R[c]); b.onclick = () => { R[c] = !R[c]; b.setAttribute('aria-pressed', R[c]); sauver(); }; return b; }));
  $('vias').replaceChildren(...R.via.map((p, n) => { const b = el('button', '', p.nom + '  ×'); b.type = 'button'; b.setAttribute('aria-label', 'Retirer ' + p.nom); b.onclick = () => { R.via.splice(n, 1); sauver(); peindreReglages(); montrer(); }; return b; }));
}
$$('[data-sport]').forEach(b => b.onclick = () => { if (R.sport === b.dataset.sport) return; R.sport = b.dataset.sport; sauver(); peindreReglages(); const v = $('app').dataset.vue; if (v === 'explorer') explorer(); if (v === 'tracer') recalculer(); });
$('km').oninput = e => { R.km[R.sport] = +e.target.value; sauver(); peindreReglages(); }; $('sol').oninput = e => { R.sol[R.sport] = +e.target.value; sauver(); $('sol-val').textContent = SOL[+e.target.value]; }; $('relief').oninput = e => { R.relief = +e.target.value; sauver(); $('relief-val').textContent = REL[R.relief]; }; $('vent').onchange = e => { R.vent = e.target.value; sauver(); };
$('allure').onchange = e => { const t = e.target.value.trim(); if (R.sport === 'velo') { const n = parseFloat(t.replace(',', '.')); if (n >= 8 && n <= 50) R.vitesse = n; } else { const m = t.match(/^(\d{1,2})(?:[:.,'h](\d{1,2}))?$/); if (m) { const s = +m[1] * 60 + (+m[2] || 0); if (s >= 150 && s <= 720) R.allure = s; } } sauver(); e.target.blur(); peindreReglages(); cleIci = ''; };
let calcul = false;
async function trouver(b) {
  if (calcul) return; calcul = true; const t = b.textContent; b.disabled = true; $('res-note').textContent = ''; try { const r = await inventer(voeux(), v => b.textContent = 'Je cherche… ' + Math.round(v * 100) + ' %'); if (r.erreur) throw new Error(ERR[r.erreur] || ERR.panne); res = r.boucles; sel = 0; aller('#resultats'); }
  catch (e) { const m = e.message || ERR.panne; if ($('app').dataset.vue === 'resultats') $('res-note').textContent = m; else { let n = $('creer-err'); if (!n) { n = el('p', 'note'); n.id = 'creer-err'; n.setAttribute('role', 'alert'); b.after(n); } n.textContent = m; } }
  finally { calcul = false; b.disabled = false; b.textContent = t; if (res.length && $('creer-err')) $('creer-err').remove(); }
}
$('trouver').onclick = e => { graine = 0; trouver(e.currentTarget); }; $('autres').onclick = e => { graine++; trouver(e.currentTarget); };

/* ---------- Résultats ---------- */
function borne(km, c) { const b = el('span', 'borne', fr(km)); b.style.setProperty('--c', c); b.append(el('i', '', 'km')); return b; }
function rang(t, c) { const b = el('button', 'rang'); b.type = 'button'; const s = el('span'), mou = t.voies.reduce((a, v) => a + v, 0); s.append(el('b', '', t.nom), el('small', '', t.up + ' m de montée, ' + duree(minutesDe(t))), el('small', '', Math.round(100 * (1 - t.voies[3] / mou)) + ' % de sol lisse, ' + (t.voies[2] < .1 ? 'sans grand axe' : fr(t.voies[2]) + ' km de grands axes'))); b.append(borne(t.km, c), s); return b; }
function resultats() {
  const n = res.length; $('res-titre').textContent = ['', 'Une boucle', 'Deux boucles', 'Trois boucles'][n] + ' depuis ' + (dep().nom === (maison || {}).nom ? 'chez toi' : dep().nom === 'Ma position' ? 'ta position' : dep().nom.split(',')[0]); const k = R.km[R.sport]; if (R.via.length && res.every(b => b.km > k * 1.12)) $('res-note').textContent = 'Passer par ce lieu rallonge : la distance dépasse tes ' + k + ' km.'; else if (n < 3) $('res-note').textContent = "Je n'ai pas trouvé trois boucles assez différentes.";
  $('res-liste').replaceChildren(...res.map((t, i) => { const b = rang(t, COUL[i]); b.setAttribute('role', 'option'); b.setAttribute('aria-selected', i === sel); b.onclick = () => { if (sel === i) return ouvrir(t, '#resultats'); sel = i; $$('#res-liste .rang').forEach((r, j) => r.setAttribute('aria-selected', j === i)); montrer(); }; return b; }));
}
$('voir').onclick = () => res[sel] && ouvrir(res[sel], '#resultats');

/* ---------- Une boucle ---------- */
function ouvrir(t, d) { cour = { ...t, _pts: null }; retour = d; $('b-etat').textContent = ''; aller('#boucle'); }
$('b-retour').onclick = () => aller(retour); $('b-nom').onchange = e => { const n = e.target.value.trim(); if (n) cour.nom = n; else e.target.value = cour.nom; if (cour.id) garder(true); };
const VOIES = [['Petites routes', '#16181a'], ['Voies calmes', '#2f7d32'], ['Grands axes', '#e0ac12'], ['Chemin', '#a9784b']];
const POIS = { eau: ["Points d'eau", '#0b5cad', '<svg width="12" height="14" viewBox="0 0 12 14"><path d="M6 0C9 4 11 6.500 11 9A5 5 0 0 1 1 9C1 6.500 3 4 6 0Z" fill="#fff"/></svg>'], wc: ['Toilettes', '#5b4a9c', 'WC'], pain: ['Boulangeries', '#9a5a12', 'B'], velo: ['Magasins de vélo', '#c8102e', 'V'], repar: ['Réparation', '#c8102e', 'R'], vue: ['Points de vue', '#2f7d32', 'P'] }; let poiOn = new Set(['eau']);
let curseur = null, poserPoi = null; carte.on('zoomend', () => $('app').dataset.vue === 'boucle' && poserPoi && poserPoi());
function boucle() {
  const t = cour; $('b-nom').value = t.nom; $('b-km').textContent = fr(t.km); $('b-duree').textContent = duree(minutesDe(t)); $('b-allure').textContent = allureTxt(t.sport); $('b-up').textContent = t.up + ' m'; $('garder').textContent = t.id ? 'Gardée' : 'Garder'; profil(t);
  const S = t.voies.reduce((a, b) => a + b, 0), ba = el('div', 'barre'), cl = el('div', 'cles'); t.voies.forEach((v, i) => { if (v < .05) return; const s = el('span'); s.style.cssText = `flex:${v / S * 100};background:${VOIES[i][1]}`; ba.append(s); const c = el('span'), p = el('i'); p.style.background = VOIES[i][1]; c.append(p, fr(v) + ' km ' + VOIES[i][0].toLowerCase()); cl.append(c); }); $('voies').replaceChildren(ba, cl);
  $('b-par').textContent = t.par && t.par.length ? 'Passe par ' + t.par.slice(0, 7).join(', ') + '.' : ''; $('pois').replaceChildren(); poisF().then(l => { if (cour !== t) return; const m = M.metre(t.p[1]), d = 160 / m, ok = l.filter(q => { for (let i = 0; i < t.p.length; i += 3) if (Math.abs(t.p[i] - q.x) < d && Math.abs(t.p[i + 1] - q.y) < d) return true; return false; });
    $('pois').replaceChildren(...Object.entries(POIS).map(([k, [n]]) => { const q = ok.filter(o => o.t === k); if (!q.length || k === 'velo' && t.sport !== 'velo' || k === 'repar' && t.sport !== 'velo') return ''; const b = el('button', '', n + ' ' + q.length); b.type = 'button'; b.setAttribute('aria-pressed', poiOn.has(k)); b.onclick = () => { poiOn.has(k) ? poiOn.delete(k) : poiOn.add(k); b.setAttribute('aria-pressed', poiOn.has(k)); poserPoi(); }; return b; }).filter(Boolean));
    poserPoi = () => { if (cour !== t) return; const pris = []; cPoi.clearLayers(); ok.filter(o => { if (!poiOn.has(o.t)) return false; const q = carte.latLngToLayerPoint(crs(o.x, o.y)); if (pris.some(r => r.distanceTo(q) < 24)) return false; pris.push(q); return true; }).forEach(o => cPoi.addLayer(L.marker(crs(o.x, o.y), { title: o.nom || POIS[o.t][0], alt: o.nom || POIS[o.t][0], icon: L.divIcon({ className: 'poi', html: `<span>${POIS[o.t][2]}</span>`, iconSize: [24, 24] }) }).bindTooltip(ech(o.nom || POIS[o.t][0])).on('add', e => { e.target.getElement().style.background = POIS[o.t][1]; }))); }; poserPoi(); }).catch(() => {});
}
function profil(t) {
  const h = t.profil, w = 360, H = 104, lo = Math.min(...h), hi = Math.max(lo + 12, ...h), X = i => i / (h.length - 1) * w, Y = v => 80 - (v - lo) / (hi - lo) * 58, im = h.indexOf(Math.max(...h)), pas = [1, 2, 5, 10, 20, 25, 50].find(p => t.km / p <= 5) || 50; let s = '', a = ''; h.forEach((v, i) => s += (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)); for (let k = 0; k < t.km - pas * .3; k += pas) a += `<text x="${(k / t.km * w).toFixed(0)}" y="99" text-anchor="${k ? 'middle' : 'start'}">${k}${k ? '' : ' km'}</text>`;
  const z = $('profil'); z.innerHTML = `<svg viewBox="0 0 ${w} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Profil : de ${Math.round(lo)} à ${Math.round(Math.max(...h))} m d'altitude"><path d="${s}L${w} 82L0 82Z" fill="#dfe6e2"/><path d="${s}" fill="none" stroke="#16181a" stroke-width="2.2" stroke-linejoin="round"/><text id="pf-t" x="${Math.min(w - 20, Math.max(18, X(im))).toFixed(0)}" y="${(Y(h[im]) - 7).toFixed(0)}" text-anchor="middle">${Math.round(h[im])} m</text>${a}<line id="pf-l" y1="14" y2="82" stroke="#c8102e" stroke-width="2" visibility="hidden"/></svg>`;
  const cum = [0]; for (let i = 3; i < t.p.length; i += 3) cum.push(cum[cum.length - 1] + Math.hypot(t.p[i] - t.p[i - 3], t.p[i + 1] - t.p[i - 2])); const tot = cum[cum.length - 1];
  const bouge = e => { const r = z.firstChild.getBoundingClientRect(), f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), i = Math.round(f * (h.length - 1)); $('pf-l').setAttribute('x1', f * w); $('pf-l').setAttribute('x2', f * w); $('pf-l').setAttribute('visibility', 'visible'); const q = $('pf-t'); q.setAttribute('x', Math.min(w - 52, Math.max(52, f * w))); q.setAttribute('y', 10); q.textContent = 'km ' + fr(f * t.km) + ', ' + Math.round(h[i]) + ' m'; let j = 0; while (j < cum.length - 1 && cum[j] < f * tot) j++; if (curseur) curseur.remove(); curseur = rond(t.p[3 * j], t.p[3 * j + 1], 'cur', 18).addTo(cTrace); };
  z.onpointermove = bouge; z.onpointerdown = bouge;
}
$('inverser').onclick = () => { const i = M.inverser(cour); cour = { ...cour, ...i, par: [...(cour.par || [])].reverse(), _pts: null }; boucle(); montrer(); $('b-etat').textContent = 'Sens inversé.'; };

/* ---------- Export ---------- */
const xml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
function alleger(p, tol) { const n = p.length / 3, g = new Uint8Array(n), f = [[0, Math.floor(n / 2)], [Math.floor(n / 2), n - 1]]; g[0] = g[n - 1] = g[Math.floor(n / 2)] = 1; while (f.length) { const [a, b] = f.pop(); let m = 0, k = -1; const ax = p[3 * a], ay = p[3 * a + 1], dx = p[3 * b] - ax, dy = p[3 * b + 1] - ay, l = dx * dx + dy * dy; for (let i = a + 1; i < b; i++) { const X = p[3 * i] - ax, Y = p[3 * i + 1] - ay, t = l ? Math.max(0, Math.min(1, (X * dx + Y * dy) / l)) : 0, d = Math.hypot(X - t * dx, Y - t * dy); if (d > m) { m = d; k = i; } } if (m > tol) { g[k] = 1; f.push([a, k], [k, b]); } } const o = []; let der = 0; for (let i = 0; i < n; i++) if (g[i] || Math.hypot(p[3 * i] - p[3 * der], p[3 * i + 1] - p[3 * der + 1]) > 180) { o.push(i); der = i; } return o; }
function gpx(t) { const m = M.metre(t.p[1]), l = alleger(t.p, 3 / m).map(i => { const [a, b] = M.versLL(t.p[3 * i], t.p[3 * i + 1]); return `<trkpt lat="${a.toFixed(6)}" lon="${b.toFixed(6)}"><ele>${(t.p[3 * i + 2] / 2).toFixed(1)}</ele></trkpt>`; }); return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Détour" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${xml(t.nom)}</name></metadata><trk><name>${xml(t.nom)}</name><trkseg>\n${l.join('\n')}\n</trkseg></trk></gpx>\n`; }
const fichier = t => (t.nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'boucle') + '-' + Math.round(t.km) + 'km.gpx';
const capa = () => Promise.resolve(null);
async function partager() {
  const t = cour, e = $('b-etat'), nom = fichier(t), txt = gpx(t); e.textContent = '';
  const f = new File([txt], nom, { type: 'application/gpx+xml' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); e.textContent = "Dans l'app Coros, enregistre l'itinéraire puis synchronise-le avec ta montre."; return; } catch (x) { if (x && x.name === 'AbortError') return; } }
  const u = URL.createObjectURL(f), a = el('a'); a.href = u; a.download = nom; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4);
  e.textContent = "Fichier GPX enregistré. Ouvre-le avec l'app Coros.";
}
$('coros').onclick = partager;
/* ---------- Mes boucles, départ habituel (espace privé) ---------- */
let miennes = mem.lire('miennes', []), col = null, docMaison = null;
(async () => { const [db, u] = await Promise.all([capa('db'), capa('user')]); if (!db || !u) return; const id = await u.id(); if (!id) return; const p = 'data/users/' + id;
  docMaison = db.doc(p + '/reglages'); docMaison.onSnapshot(s => { if (!s.exists) return; const d = s.data(); if (!d.maison || maison && maison.x === d.maison.x && maison.y === d.maison.y && maison.nom === d.maison.nom) return; maison = { ...d.maison }; mem.ecrire('maison', maison); rafraichirDepart(); });
  col = db.collection(p + '/lists/boucles'); col.onSnapshot(s => { const l = s.docs.map(d => { const v = d.data(); return { ...v, id: d.id, p: [...v.p], seg: JSON.parse(v.seg) }; }).sort((a, b) => b.le - a.le); if (!l.length && s.metadata && s.metadata.fromCache) return; miennes = l; mem.ecrire('miennes', miennes); if ($('app').dataset.vue === 'mes') mes(); }); })().catch(e => console.warn('espace privé', e));
async function garder(maj) { const id = cour.id || 'b' + Date.now().toString(36), le = maj && cour.le || Date.now(), t = { ...leger(cour), le }; cour.id = id; cour.le = le; miennes = [{ ...t, id }, ...miennes.filter(m => m.id !== id)].sort((a, b) => b.le - a.le); mem.ecrire('miennes', miennes); $('garder').textContent = 'Gardée'; if (col) await col.doc(id).set({ ...t, par: t.par || [], seg: JSON.stringify(t.seg) }); }
$('garder').onclick = async () => { const e = $('b-etat'); if (cour.id) { e.textContent = 'Déjà dans Mes boucles.'; return; } try { await garder(); e.textContent = 'Gardée dans Mes boucles.'; } catch { e.textContent = 'Gardée sur cet appareil seulement.'; } };
function mes() {
  const z = $('mes-liste'); if (!miennes.length) { const v = el('div', 'vide'); v.append(el('p', '', 'Rien ici pour le moment. Ouvre une boucle et touche « Garder ».')); const a = el('a', 'gros rouge', 'Créer ma première boucle'); a.href = '#creer'; v.append(a); z.replaceChildren(v); return; }
  z.replaceChildren(...miennes.map(t => { const d = el('div', 'mienne'), b = rang(t, t.sport === 'velo' ? COUL[0] : COUL[1]), x = el('button', '', 'Retirer'); x.type = 'button'; x.setAttribute('aria-label', 'Retirer ' + t.nom); b.onclick = () => ouvrir(t, '#mes'); x.onclick = async () => { miennes = miennes.filter(m => m.id !== t.id); mem.ecrire('miennes', miennes); mes(); if (col) await col.doc(t.id).delete().catch(() => {}); }; d.append(b, x); return d; }));
}
function rafraichirDepart() { peindreReglages(); if ($('app').dataset.vue === 'explorer') explorer(); montrer(); if (visible() && ['explorer', 'creer'].includes($('app').dataset.vue)) carte.setView(crs(dep().x, dep().y), 11, { animate: false }); }

/* ---------- Recherche de lieu ---------- */
let but = 'depart', enPose = null, baseCh = null; const plat = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-'’]/g, ' ');
const chargeCh = uneFois(async () => { const [a, b] = await Promise.all([lieuxF(), ruesF(), index()]), l = []; for (const p of lireLieux(a)) l.push([p[0], p[1], p[2], p[3], p[4], plat(p[0] + ' ' + p[1])]); let c = ''; for (const r of b.split('\n')) { if (r[0] === '#') { c = r.slice(1); continue; } const [n, x, y] = r.split('\t'); l.push([n, c, idx.ox + +x, idx.oy + +y, 4.5, plat(n + ' ' + c)]); } return baseCh = l; });
$$('[data-cherche]').forEach(b => b.onclick = () => { but = b.dataset.cherche; $('ch-err').textContent = ''; $('ch-titre').textContent = but === 'depart' ? "D'où tu pars ?" : but === 'maison' ? "D'où tu pars d'habitude ?" : 'Passer par où ?'; $('ch-mot').value = ''; $('cherche').showModal(); suggestions(); chargeCh().then(suggestions).catch(() => {}); });
function choisir(p) { $('cherche').close(); if (but === 'maison') { maison = p; R.depart = null; mem.ecrire('maison', p); } else if (but === 'depart') { R.depart = maison && maison.x === p.x && maison.y === p.y ? null : p; const re = mem.lire('recents', []).filter(q => q.nom !== p.nom); if (!maison || p.nom !== maison.nom) mem.ecrire('recents', [p, ...re].slice(0, 5)); } else if (R.via.length < 4) R.via.push(p); sauver(); rafraichirDepart(); }
function suggestions() {
  const z = $('ch-liste'), brut = $('ch-mot').value.trim(), q = plat(brut).replace(/^\d+\s*(bis|ter)?\s+/, '').split(/[\s,]+/).filter(Boolean); let l = [];
  if (!q.length) { if (maison) l.push({ ...maison, info: 'Ton départ habituel' }); l.push(...mem.lire('recents', []).map(p => ({ ...p, info: 'Utilisé récemment', rec: 1 })), { ...PUBLIC, info: 'Départ proposé' }); }
  else if (!baseCh) { z.replaceChildren(el('p', '', 'Chargement des rues…')); return; }
  else { const o = [], e = q.join(' '); for (const r of baseCh) { let ok = true; for (const m of q) if (!r[5].includes(m)) { ok = false; break; } if (!ok) continue; const n = plat(r[0]), d = Math.hypot(r[2] - dep().x, r[3] - dep().y) / 3e5; o.push([r[4] + (n === e ? -6 : n.startsWith(e) ? -3 : 0) + (r[5].startsWith(q[0]) ? -.5 : 0) + d * 3, r]); } o.sort((a, b) => a[0] - b[0]); l = o.slice(0, 40).map(([, r]) => ({ nom: r[1] && r[1] !== r[0] ? r[0] + ', ' + r[1] : r[0], x: r[2], y: r[3], info: r[4] === 4.5 ? 'Rue' : 'Lieu' })); }
  if (!l.length) { z.replaceChildren(el('p', '', 'Rien trouvé dans la zone. Essaie sans le numéro, ou choisis sur la carte.')); return; }
  z.replaceChildren(...l.map(p => { const d = el('div'), b = el('button', 'choix', p.nom); b.type = 'button'; b.append(el('small', '', p.info)); b.onclick = () => choisir({ nom: p.nom, x: p.x, y: p.y }); d.append(b); if (but === 'depart' && p.rec) { const h = el('button', 'hab', 'Par défaut'); h.type = 'button'; h.setAttribute('aria-label', 'Partir de ' + p.nom + ' par défaut'); h.onclick = () => { maison = { nom: p.nom, x: p.x, y: p.y }; R.depart = null; mem.ecrire('maison', maison); mem.ecrire('recents', mem.lire('recents', []).filter(r => r.nom !== p.nom)); sauver(); if (docMaison) docMaison.set({ maison }).catch(() => {}); rafraichirDepart(); suggestions(); }; d.append(h); } return d; }));
}
$('ch-mot').oninput = suggestions; $('ch-fermer').onclick = () => $('cherche').close();
$('ch-carte').onclick = () => { $('cherche').close(); enPose = $('app').dataset.vue; aller('#placer'); }; $('p-annuler').onclick = () => { const v = enPose; enPose = null; aller('#' + (v || 'creer')); };

/* ---------- Tracer à la main ---------- */
const trace = { pts: [], t: null, n: 0 };
carte.on('click', async e => { const p = versU(e.latlng), v = $('app').dataset.vue; if (v === 'placer' && enPose) { await chargeNoms().catch(() => {}); let b = null, bd = 1e9; for (const q of noms) if (q[4] < 4) { const d = Math.hypot(q[2] - p.x, q[3] - p.y); if (d < bd) { bd = d; b = q[0]; } } const r = enPose; enPose = null; choisir({ nom: b ? 'Point près de ' + b : 'Point choisi', ...p }); aller('#' + r); } else if (v === 'tracer') { trace.pts.push(p); recalculer(); } });
async function recalculer() {
  const n = ++trace.n, P = trace.pts.slice(); if (P.length < 2) { trace.t = null; tracerVue(); montrer(); return; } $('t-note').textContent = 'Calcul…'; const m = M.metre(P[0].y), ks = new Set(); for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], d = Math.hypot(a.x - b.x, a.y - b.y) * m; M.tuilesAutour((a.x + b.x) / 2, (a.y + b.y) / 2, d / 2 * 1.25 + 1500).forEach(k => ks.add(k)); }
  let r; try { await chargeNoms(); r = await demander('relier', { sport: R.sport, sol: R.sol[R.sport], relief: 1, axes: R.axes, eau: false, foret: false, paves: R.paves, pts: P }, [...ks]); } catch { r = { erreur: 'panne' }; } if (n !== trace.n) return;
  if (r.erreur) { trace.pts.pop(); tracerVue(); $('t-note').textContent = ERR[r.erreur]; montrer(); return; } trace.t = r.trace || null; tracerVue(); montrer();
}
function tracerVue() { const t = trace.t; $('t-km').textContent = t ? fr(t.km) : '0'; $('t-up').textContent = (t ? t.up : 0) + ' m'; $('t-duree').textContent = t ? duree(minutes(t.km)) : '0 min'; $('t-allure').textContent = allureTxt(R.sport); $('t-note').textContent = trace.pts.length === 1 ? 'Touche un deuxième point.' : t ? 'Continue, ou termine quand ça te plaît.' : 'Touche la carte pour poser tes points. Le tracé suit les vraies routes.'; $('t-finir').disabled = !t; $('t-boucler').disabled = trace.pts.length < 2; $('t-annuler').disabled = $('t-effacer').disabled = !trace.pts.length; }
$('t-annuler').onclick = () => { trace.pts.pop(); recalculer(); }; $('t-effacer').onclick = () => { trace.pts = []; recalculer(); }; $('t-boucler').onclick = () => { trace.pts.push({ ...trace.pts[0] }); recalculer(); }; $('t-finir').onclick = () => trace.t && ouvrir(habiller(trace.t, R.sport), '#tracer');

/* ---------- Position GPS ---------- */
const GEO = { 1: "La position est refusée. Autorise-la dans les réglages de ton téléphone.", 2: 'Position introuvable. Va dans un endroit dégagé et réessaie.', 3: 'Le GPS met trop de temps. Réessaie dehors.' };
const oui = p => ({ ...versU(L.latLng(p.coords.latitude, p.coords.longitude)), prec: p.coords.accuracy, v: p.coords.speed, t: p.timestamp });
const ici = () => new Promise((ok, ko) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok(oui(p)), e => ko(new Error(GEO[e.code] || GEO[2])), { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }) : ko(new Error(GEO[2])));
const cMoi = L.layerGroup().addTo(carte); let moi = null;
function poserMoi(q) { const ll = crs(q.x, q.y); if (!moi) { moi = [L.circle(ll, { radius: q.prec, stroke: false, fillColor: '#1f5fa8', fillOpacity: .15, interactive: false }), L.marker(ll, { interactive: false, keyboard: false, zIndexOffset: 900, icon: L.divIcon({ className: 'moi', iconSize: [22, 22] }) })]; moi.forEach(m => cMoi.addLayer(m)); } moi[0].setLatLng(ll).setRadius(Math.min(q.prec, 200)); moi[1].setLatLng(ll); }
const Loc = L.Control.extend({ options: { position: 'topright' }, onAdd() { const d = el('div', 'leaflet-bar'), b = el('button', 'loc'); b.type = 'button'; b.setAttribute('aria-label', 'Voir ma position'); b.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>'; d.append(b); L.DomEvent.disableClickPropagation(d); b.onclick = async () => { b.classList.add('cherche'); try { const q = await ici(); poserMoi(q); carte.setView(crs(q.x, q.y), Math.max(14, carte.getZoom())); } catch (e) { dire(e.message); } b.classList.remove('cherche'); }; return d; } });
new Loc().addTo(carte);
let direT; function dire(m) { let d = $('dire'); if (!d) { d = el('div'); d.id = 'dire'; d.setAttribute('role', 'alert'); document.body.append(d); } d.textContent = m; d.hidden = false; clearTimeout(direT); direT = setTimeout(() => d.hidden = true, 6000); }
$('ch-ici').onclick = async e => { const b = e.currentTarget; b.disabled = true; b.textContent = 'Je te cherche…'; $('ch-err').textContent = ''; try { const q = await ici(); await index(); if (!((q.x >> 13) + '_' + (q.y >> 13) in idx.tuiles)) throw new Error('Tu es hors zone. Détour couvre 100 km autour de Rezé.'); choisir({ nom: but === 'maison' ? 'Chez moi' : 'Ma position', x: q.x, y: q.y }); } catch (x) { $('ch-err').textContent = x.message; } b.disabled = false; b.textContent = 'Ma position'; };

/* ---------- Suivi en direct ---------- */
let g = null;
function guideVue() {
  if (g) return; const p = cour.p, m = M.metre(p[1]), n = p.length / 3, cum = new Float64Array(n); for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(p[3 * i] - p[3 * i - 3], p[3 * i + 1] - p[3 * i - 2]) * m;
  g = { p, m, n, cum, tot: cum[n - 1], fait: 0, vu: false, suit: true, hors: 0, der: null, ecran: null }; $('g-titre').textContent = cour.nom; $('g-unite').textContent = cour.sport === 'velo' ? 'km/h' : 'min/km'; $('g-fait').textContent = '0,0'; $('g-reste').textContent = fr(cour.km); $('g-vit').textContent = '–'; etatG('Je cherche ta position…', '');
  if (!navigator.geolocation) { etatG(GEO[2], 'non'); return; }
  g.id = navigator.geolocation.watchPosition(q => avancer(oui(q)), e => g && etatG(GEO[e.code] || GEO[2], 'non'), { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 }); veiller();
}
const etatG = (t, c) => { const e = $('g-etat'); if (e.textContent !== t) e.textContent = t; e.className = 'etat ' + c; };
async function veiller() { try { if (g && navigator.wakeLock && document.visibilityState === 'visible') { const w = await navigator.wakeLock.request('screen'); if (g) g.ecran = w; else w.release(); } } catch {} }
document.addEventListener('visibilitychange', veiller);
function guideStop() { if (!g) return; if (g.id != null) navigator.geolocation.clearWatch(g.id); if (g.ecran) g.ecran.release().catch(() => {}); g = null; if (moi) { cMoi.clearLayers(); moi = null; } }
function situer(x, y) { // point du tracé le plus plausible : proche de moi, et proche de là où j'en étais
  const { p, n, cum, m } = g; let best = null, bs = Infinity;
  for (let i = 1; i < n; i++) { const ax = p[3 * i - 3], ay = p[3 * i - 2], dx = p[3 * i] - ax, dy = p[3 * i + 1] - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0, d = Math.hypot(x - ax - t * dx, y - ay - t * dy) * m, k = cum[i - 1] + t * (cum[i] - cum[i - 1]), e = k - g.fait, s = d + (e < -30 ? 25 - e * .02 : e > 400 ? 15 + e * .01 : 0); if (s < bs) { bs = s; best = { d, k, x: ax + t * dx, y: ay + t * dy }; } }
  return best;
}
function avancer(q) {
  if (!g) return; poserMoi(q); if (g.suit) carte.setView(crs(q.x, q.y), Math.max(15, carte.getZoom()), { animate: false }); let v = q.v; if ((v == null || v < 0) && g.der && q.t > g.der.t) v = Math.hypot(q.x - g.der.x, q.y - g.der.y) * g.m / (q.t - g.der.t) * 1000; g.der = q;
  if (cour.sport === 'velo') $('g-vit').textContent = v > .5 ? fr(v * 3.6, 0) : '0'; else { const s = v > .8 ? Math.round(1000 / v) : 0; $('g-vit').textContent = s ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : '–'; }
  if (q.prec > 80) { etatG('Signal GPS faible, je précise ta position…', ''); return; }
  const s = situer(q.x, q.y), lim = Math.max(35, q.prec * 1.3); if (s.d > lim) { g.hors++; if (g.hors > 1 || !g.vu) etatG((g.vu ? 'Tu es sorti du tracé, il est à ' : 'Rejoins le tracé, il est à ') + (s.d < 1000 ? Math.round(s.d / 10) * 10 + ' m ' : fr(s.d / 1000) + ' km ') + cap(s.x - q.x, s.y - q.y) + '.', 'non'); return; }
  g.hors = 0; g.vu = true; g.fait = s.k; $('g-fait').textContent = fr(s.k / g.tot * cour.km); const r = (g.tot - s.k) / g.tot * cour.km; $('g-reste').textContent = fr(r); etatG(r < .06 ? 'Boucle terminée, bien joué.' : 'Tu es sur le tracé.', 'oui');
}
const cap = (dx, dy) => ["à l'est", 'au sud-est', 'au sud', 'au sud-ouest', "à l'ouest", 'au nord-ouest', 'au nord', 'au nord-est'][(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8];
$('suivre').onclick = () => aller('#guide'); $('g-fin').onclick = () => aller('#boucle'); $('g-centre').onclick = () => { if (!g) return; g.suit = true; if (g.der) carte.setView(crs(g.der.x, g.der.y), 16); }; carte.on('dragstart', () => { if (g) g.suit = false; });

/* ---------- Hors connexion et installation ---------- */
const listeH = uneFois(async () => (await fetch('d/liste.json')).json()); let hTele = false;
async function horsCompte() { const l = await listeH(), c = await caches.open(l.cache), ks = new Set((await c.keys()).map(r => new URL(r.url).pathname)); return { l, c, manque: l.fichiers.filter(f => !ks.has(new URL(f, location.href.split('#')[0]).pathname)) }; }
async function horsEtat() { const t = $('hors-txt'), b = $('hors-btn'); if (hTele) return; if (!('caches' in window)) { t.textContent = "Ton navigateur ne permet pas l'usage hors connexion."; b.hidden = true; return; } try { const { manque } = await horsCompte(); b.hidden = !manque.length; t.textContent = manque.length ? 'Télécharge-la une fois en Wi-Fi : Détour marchera ensuite sans réseau, même au milieu des vignes.' : 'Toute la carte est sur ton téléphone. Détour marche sans réseau.'; } catch { t.textContent = 'Connecte-toi à internet pour télécharger la carte.'; } }
$('hors-btn').onclick = async () => { const b = $('hors-btn'), t = $('hors-txt'); hTele = true; b.disabled = true; try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); const { l, c, manque } = await horsCompte(); let n = l.fichiers.length - manque.length; const q = [...manque], un = async () => { while (q.length) { const f = q.shift(), r = await fetch(f); if (!r.ok) throw new Error(); await c.put(f, r); t.textContent = 'Téléchargement : ' + Math.round(100 * ++n / l.fichiers.length) + ' %'; } }; await Promise.all([un(), un(), un(), un()]); hTele = false; await horsEtat(); } catch { hTele = false; t.textContent = "Le téléchargement s'est arrêté. Relance-le, il reprendra où il en était."; } b.disabled = false; };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
{
  const pose = matchMedia('(display-mode: standalone)').matches || navigator.standalone, ios = /iPhone|iPad|iPod/.test(navigator.userAgent); let inv = null; const z = $('installer');
  if (!pose && !mem.lire('plusTard', 0)) { if (ios) { $('ins-txt').textContent = "Touche Partager, puis « Sur l'écran d'accueil »."; z.hidden = false; } addEventListener('beforeinstallprompt', e => { e.preventDefault(); inv = e; const b = el('button', '', 'Installer'); b.type = 'button'; b.onclick = () => { inv.prompt(); z.hidden = true; }; $('ins-txt').replaceChildren(); $('ins-fermer').before(b); z.hidden = false; }, { once: true }); }
  $('ins-fermer').onclick = () => { z.hidden = true; mem.ecrire('plusTard', 1); };
}
/* ---------- Départ ---------- */
peindreReglages(); voir();
}
