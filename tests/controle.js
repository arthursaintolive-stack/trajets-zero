// Contrôle avant publication : des recherches au hasard doivent donner des trajets faisables et conformes aux règles MAX.
// Usage : node tests/controle.js dossier_donnees [nombre de recherches]. Code de sortie 1 si quelque chose cloche.
const fs = require('fs'), path = require('path'), Moteur = require('../moteur.js');
const [dir = 'public', nb = 150] = process.argv.slice(2), lit = n => JSON.parse(fs.readFileSync(path.join(dir, n)));
const p = lit('trains.json'), ter = lit('ter.json'), mem = lit('rejeu.json'), NOW = 450, J = 1440, fautes = [];
const faute = (quoi, v) => fautes.push(quoi + (v ? ' : ' + v.legs.map(l => `${l.num} ${M.nom(l.o)} ${l.t0} > ${M.nom(l.d)} ${l.t1} [${l.etat}]`).join(', ') : ''));

// 1. Les données elles-mêmes
const libres = p.trains.filter(t => t[5] > 0).length;
if (p.dates.length < 28) faute(`seulement ${p.dates.length} dates`);
if (p.trains.length < 15000 || ter.courses.length < 5000) faute(`trop peu de trains (${p.trains.length}, TER ${ter.courses.length})`);
if (libres < 300) faute(`trop peu de places ouvertes (${libres})`);
if (mem.releve !== p.releve) faute('trains.json et rejeu.json ne viennent pas du même relevé');
if (p.trains.some(t => !p.trajets[t[1]] || t[3] <= t[2])) faute('train sans trajet ou arrivé avant de partir');

const M = Moteur(p, () => NOW); M.ajoute(ter); M.ajouteMemoire(mem);
// 2. Chaque voyage proposé
function verifie(v, quoi, h = {}) {
  const L = v.legs, zero = new Set(), departs = new Set();
  if (L.length > 6) faute(quoi + ', plus de 6 trains', v);
  if (L[0].t0 < NOW) faute(quoi + ', déjà parti', v);
  if (h.apres && v.t0 % J < h.apres && v.t0 < h.jour * J + h.apres) faute(quoi + ', part trop tôt', v);
  if (h.avant && v.t1 > h.jour * J + h.avant) faute(quoi + ', arrive trop tard', v);
  L.forEach((l, i) => {
    if (l.t1 <= l.t0) faute(quoi + ', arrivée avant le départ', v);
    if (l.etat === 'libre' || l.etat === 'ouigo') { if (zero.has(l.id)) faute(quoi + ', deux billets à 0 € dans le même train', v); zero.add(l.id); }
    if (l.etat !== 'ter') { const d = M.cleVille(l); if (departs.has(d) && L[i - 1]?.id !== l.id) faute(quoi + ', deux départs de la même ville le même jour', v); departs.add(d); }
    if (!i) return;
    const x = L[i - 1], ici = x.lien ? x.lien.a : x.d, w = l.t0 - x.t1 - (x.lien?.t || 0);
    if (ici !== l.o) faute(quoi + ', changement de gare impossible', v);
    if (x.id !== l.id && w < (x.lien ? 3 : 12)) faute(quoi + ', correspondance trop courte', v);
    if (x.id === l.id && w < 0) faute(quoi + ', même train incohérent', v);
  });
}
const noms = ['Paris', 'Lille', 'Lyon', 'Marseille', 'Rennes', 'Nantes', 'Bordeaux', 'Toulouse', 'Strasbourg', 'Nice', 'Montpellier', 'Grenoble', 'Dijon', 'Nancy', 'Metz', 'Reims', 'Le Mans', 'Brest', 'Quimper', 'Auray', 'La Rochelle', 'Bayonne', 'Pau', 'Perpignan', 'Nîmes', 'Avignon', 'Toulon', 'Annecy', 'Chambéry', 'Mulhouse', 'Besançon', 'Limoges', 'Clermont-Ferrand', 'Albertville', 'Amiens', 'Caen', 'Rouen', 'Orléans', 'Saint-Étienne', 'Tours', 'Dunkerque', 'Gap'].map(n => [n, M.gares(n)]);
for (const [n, g] of noms) if (!g.length) faute('ville inconnue ' + n);
let g = Number(p.releve.replace(/-/g, '')) % 2147483647; const al = n => { g = g * 48271 % 2147483647; return g % n; };
const temps = [], bilan = {}; let sans = 0, faites = 0;
// Aller-retour : repartir après être arrivé, et un seul départ à 0 € par jour depuis une même ville.
function verifieAR(r) {
  const paires = r.combos.map(c => [c.aller.v, c.retour.v]);
  if (r.aller.gratuit.length && r.retour.gratuit.length) paires.push([r.aller.gratuit[0], r.retour.gratuit[0]]);
  for (const [v, w] of paires) {
    if (w.t0 <= v.t1) faute('aller-retour, repart avant d’arriver', w);
    if (v.legs.some(l => w.legs.some(m => M.cleVille(l) === M.cleVille(m)))) faute('aller-retour, deux départs de la même ville le même jour', w);
  }
  for (const v of r.retour.gratuit || []) verifie(v, 'retour gratuit');
}
for (let i = 0; i < +nb; i++) {
  const a = noms[al(noms.length)], b = noms[al(noms.length)], j = al(29), h = al(4) ? {} : al(2) ? { apres: 60 * (8 + al(10)) } : { avant: 60 * (14 + al(9)) };
  if (a === b) continue;
  const t = performance.now(), ar = al(4) ? null : M.allerRetour(a[1], b[1], p.dates[j], p.dates[Math.min(p.dates.length - 1, j + al(3))], h), r = ar ? ar.aller : M.conseil(a[1], b[1], p.dates[j], h);
  temps.push(performance.now() - t); faites++;
  if (ar) verifieAR(ar);
  const c = { ...h, jour: j }, note = k => { bilan[k] = (bilan[k] || 0) + 1; };
  if (r.gratuit.length) note('gratuit');
  for (const v of r.gratuit) { verifie(v, 'gratuit', c); if (v.legs.some(l => l.etat !== 'libre')) faute('gratuit avec un billet payant', v); }
  for (const o of r.options) {
    note(o.type);
    if (o.v) verifie(o.v, o.type, o.type === 'etape' ? {} : c);
    if (o.dates) for (const x of o.dates) { verifie(x.v, 'date', { ...h, jour: x.jour }); if (x.v.legs.some(l => l.etat !== 'libre')) faute('autre date non gratuite', x.v); }
    if (o.voyages) for (const x of o.voyages) verifie(x.v || x, o.type, c);
    if (o.type === 'attendre' && !(o.chance > 0 && o.chance < 1)) faute('chance hors limites');
    if (o.type === 'etape' && o.v.legs.some(l => l.etat !== 'libre')) faute('étape non gratuite', o.v);
  }
  if (!r.gratuit.length && !r.options.length && !h.apres && !h.avant) sans++;
}
if (p.dates.slice(0, 7).reduce((s, d) => s + M.partout(M.gares('Paris'), d).length, 0) < 10) faute('presque aucune destination depuis Paris cette semaine');
if (sans > faites * .1) faute(`${sans} recherches sans aucune solution sur ${faites}`);
temps.sort((x, y) => x - y);
console.log(`${faites} recherches, ${libres} trains avec place. Réponses :`, bilan, `sans solution : ${sans}. Temps médian ${temps[faites >> 1].toFixed(0)} ms, maximum ${temps[faites - 1].toFixed(0)} ms.`);
if (fautes.length) { console.error(`${fautes.length} problème(s) :\n- ` + fautes.slice(0, 12).join('\n- ')); process.exit(1); }
console.log('Aucun problème.');
