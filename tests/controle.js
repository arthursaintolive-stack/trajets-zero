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
const temps = [], bilan = {}, reste = []; let sans = 0, faites = 0;
// Chaque solution doit être faisable, conforme au besoin choisi, et le plan « Quoi faire » ne doit jamais être vide.
const zero = v => v.legs.every(l => l.etat === 'libre'), PLAN = ['ouigo', 'reserver', 'finir', 'confirmer', 'tenter', 'partiel', 'securiser', 'filet', 'payer', 'sinon', 'rien'];
function verifieConseil(r, h, j, quoi) {
  const c = { ...h, jour: j };
  for (const v of r.gratuit) { verifie(v, quoi + ' gratuit', c); if (!zero(v)) faute(quoi + ', gratuit avec un billet payant', v); }
  for (const o of r.solutions) {
    bilan[o.type] = (bilan[o.type] || 0) + 1;
    const t = quoi + ' ' + o.type;
    if (o.v) verifie(o.v, t, o.type === 'etape' ? {} : o.jour !== undefined ? { ...h, jour: o.jour } : c);
    if (o.dates) for (const x of o.dates) { verifie(x.v, t, { ...h, jour: x.jour }); if (!zero(x.v)) faute(t + ', autre date non gratuite', x.v); }
    if (o.voyages) for (const x of o.voyages) verifie(x.v || x, t, c);
    if (o.chance !== undefined && !(o.chance > 0 && o.chance < 1)) faute(t + ', chance hors limites');
    if ((o.type === 'etape' || o.type === 'proche') && !zero(o.v)) faute(t + ', non gratuit', o.v);
    if (h.budget === 0 && (o.type === 'payant' || o.type === 'datepaye')) faute(t + ', payant alors que 0 € est obligatoire');
    if (h.budget > 0 && ((o.type === 'payant' && !o.hors && o.voyages[0].cout > h.budget) || (o.type === 'datepaye' && o.v.cout > h.budget))) faute(t + ', hors budget sans le dire');
  }
  if (!r.plan.length) faute(quoi + ', aucun conseil');
  for (const x of r.plan) if (!PLAN.includes(x.quoi)) faute(quoi + ', étape inconnue ' + x.quoi);
  if (!r.solutions.length && !h.apres && !h.avant) { sans++; if (h.budget !== 0) reste.push(quoi); if (process.env.DETAIL) console.log('  sans solution :', quoi, '| plan', r.plan.map(x => x.quoi).join(',')); }
}
// Aller-retour : repartir après être arrivé, et un seul départ à 0 € par jour depuis une même ville.
function verifieAR(r) {
  const paires = r.combos.map(c => [c.aller.v, c.retour.v]);
  if (r.aller.gratuit.length && r.retour.gratuit.length) paires.push([r.aller.gratuit[0], r.retour.gratuit[0]]);
  for (const [v, w] of paires) {
    if (w.t0 <= v.t1) faute('aller-retour, repart avant d’arriver', w);
    if (v.legs.some(l => w.legs.some(m => M.cleVille(l) === M.cleVille(m)))) faute('aller-retour, deux départs de la même ville le même jour', w);
  }
}
const BUDGETS = [null, 0, 50, 100, 150], TEMPS = [null, null, 'presse', 'large'];
for (let i = 0; i < +nb; i++) {
  const a = noms[al(noms.length)], b = noms[al(noms.length)], v = noms[al(noms.length)], j = al(29), h = { budget: BUDGETS[al(5)], temps: TEMPS[al(4)], souple: !al(4), ...(al(5) ? {} : al(2) ? { apres: 60 * (8 + al(10)) } : { avant: 60 * (14 + al(9)) }) };
  if (a === b) continue;
  const sorte = al(6), t = performance.now(), nom = `${a[0]} > ${b[0]} ${p.dates[j]} ${JSON.stringify(h)}`;
  if (sorte === 0) { // aller-retour
    const k = Math.min(p.dates.length - 1, j + al(3)), r = M.allerRetour(a[1], b[1], p.dates[j], p.dates[k], h, { budget: h.budget, temps: h.temps });
    verifieConseil(r.aller, h, j, nom + ', aller'); verifieAR(r);
    for (const w of r.retour.gratuit) verifie(w, nom + ', retour');
    if (!r.retour.plan.length) faute(nom + ', retour sans conseil');
  } else if (sorte === 1 && v !== a && v !== b) { // étape choisie, puis villes proposées
    const r = M.passePar(a[1], v[1], b[1], p.dates[j], null, h, h), x = r.debut.gratuit[0], y = r.fin && r.fin.gratuit[0];
    if (!r.debut.plan.length || !r.fin.plan.length) faute(nom + ' par ' + v[0] + ', étape sans conseil');
    if (x && y && y.t0 < x.t1 + 120) faute(nom + ' par ' + v[0] + ', repart avant d’arriver', y);
    for (const e of M.escales(a[1], b[1], p.dates[j])) if (e.sejour < 180) faute(nom + ', escale trop courte à ' + e.nom);
  } else verifieConseil(M.conseil(a[1], b[1], p.dates[j], h), h, j, nom);
  temps.push(performance.now() - t); faites++;
}
if (p.dates.slice(0, 7).reduce((s, d) => s + M.partout(M.gares('Paris'), d).length, 0) < 10) faute('presque aucune destination depuis Paris cette semaine');
// En « 0 € obligatoire », ne rien trouver est parfois la bonne réponse. Avec un billet payant possible, ce n'est pas normal.
if (reste.length > 1 + faites * .01) faute(`${reste.length} recherches sans aucune solution, même payante : ${reste.slice(0, 3).join(' ; ')}`);
if (sans > 3 + faites * .06) faute(`${sans} recherches sans aucune solution sur ${faites}`);
temps.sort((x, y) => x - y);
console.log(`${faites} recherches, ${libres} trains avec place. Réponses :`, bilan, `sans solution : ${sans}. Temps médian ${temps[faites >> 1].toFixed(0)} ms, maximum ${temps[faites - 1].toFixed(0)} ms.`);
if (fautes.length) { console.error(`${fautes.length} problème(s) :\n- ` + fautes.slice(0, 12).join('\n- ')); process.exit(1); }
console.log('Aucun problème.');
