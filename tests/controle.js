// Contrôle avant publication : des recherches au hasard doivent donner des trajets faisables, conformes aux règles MAX et aux limites demandées.
// Usage : node tests/controle.js dossier_donnees [nombre de recherches] [graine du hasard].
// Code de sortie 1 (rien n'est publié) si les données sont abîmées ou si un trajet proposé est faux.
// Ce qui est seulement inhabituel (grève, vacances, source de secours) est publié, avec un avertissement écrit dans le fichier $AVERTISSEMENTS.
const fs = require('fs'), path = require('path'), Moteur = require('../moteur.js');
const [dir = 'public', nb = 140, graine] = process.argv.slice(2), lit = n => JSON.parse(fs.readFileSync(path.join(dir, n)));
const p = lit('trains.json'), ter = lit('ter.json'), mem = lit('rejeu.json'), NOW = 450, J = 1440, fautes = [], avertissements = [];
const avertis = m => avertissements.push(m);
const M = Moteur(p, () => NOW); M.ajoute(ter); M.ajouteMemoire(mem);
const faute = (quoi, v) => fautes.push(quoi + (v ? ' : ' + v.legs.map(l => `${l.num} ${M.nom(l.o)} ${l.t0} > ${M.nom(l.d)} ${l.t1} [${l.etat}]`).join(', ') : ''));

// 1. Les données elles-mêmes
const libres = p.trains.filter(t => t[5] > 0).length;
(p.dates.length < 7 ? faute : p.dates.length < 28 ? avertis : () => {})(`seulement ${p.dates.length} dates`);
if (p.dates.length > 52 || p.trains.some(t => t[4] >= 2 ** 53 || t[5] >= 2 ** 53) || ter.courses.some(c => c[4] >= 2 ** 53)) faute('trop de dates : les jours ne tiennent plus dans un nombre JavaScript');
(p.trains.length < 2000 ? faute : p.trains.length < 15000 ? avertis : () => {})(`peu de trains (${p.trains.length})`);
if (ter.courses.length < 5000) avertis(`peu de TER (${ter.courses.length})`);
(libres === 0 ? faute : libres < 300 ? avertis : () => {})(`peu de places ouvertes (${libres})`);
if (p.mode === 'secours') avertis('mode secours : horaires complets indisponibles, gares, OUIGO et TER repris du dernier relevé publié');
if (mem.releve !== p.releve) faute('trains.json et rejeu.json ne viennent pas du même relevé');
if ((mem.jours || []).length < 7) avertis(`mémoire des ouvertures courte (${(mem.jours || []).length} jours) : historique perdu ? Les chances affichées sont moins sûres`);
if (p.trains.some(t => !p.trajets[t[1]] || t[3] <= t[2])) faute('train sans trajet ou arrivé avant de partir');

// 2. Un trajet : horaires possibles, règles MAX, limites. vise : les trains fermés comptent comme des places à 0 € à guetter.
const duree = v => v.t1 - v.t0, zero = v => v.legs.every(l => l.etat === 'libre');
function verifie(v, quoi, o, vise) {
  const L = v.legs, dans = new Map(), departs = new Set();
  if (L.length > 6) faute(quoi + ', plus de 6 trains', v);
  if (v.t0 < NOW || v.t0 < o.jour * J || v.t0 >= (o.jour + 1) * J) faute(quoi + ', ne part pas le jour demandé', v);
  if (o.temps && duree(v) > o.temps) faute(quoi + `, trop long (${duree(v)} min)`, v);
  if (o.trains && L.length > o.trains) faute(quoi + ', trop de changements', v);
  L.forEach((l, i) => {
    if (l.t1 <= l.t0) faute(quoi + ', arrivée avant le départ', v);
    const gratuit = l.etat === 'libre' || l.etat === 'ouigo' || (vise && l.etat !== 'ter');
    if (gratuit) {
      if (dans.has(l.id)) faute(quoi + ', deux billets à 0 € dans le même train', v);
      dans.set(l.id, 1);
      const d = M.cleVille(l);
      if (departs.has(d)) faute(quoi + ', deux départs à 0 € de la même ville le même jour', v);
      departs.add(d);
    }
    if (!i) return;
    const x = L[i - 1], ici = x.lien ? x.lien.a : x.d, h = x.t1 % J, nuit = x.lien && x.lien.type !== 'à pied' && h >= 30 && h < 330 ? 330 - h : 0, w = l.t0 - x.t1 - (x.lien ? x.lien.t + nuit : 0);
    if (ici !== l.o) faute(quoi + ', changement de gare impossible', v);
    if (x.id === l.id ? w < 0 || (x.etat === 'libre') === (l.etat === 'libre') : w < (x.lien ? 3 : 12)) faute(quoi + ', correspondance impossible', v);
  });
}
const noms = ['Paris', 'Lille', 'Lyon', 'Marseille', 'Rennes', 'Nantes', 'Bordeaux', 'Toulouse', 'Strasbourg', 'Nice', 'Montpellier', 'Grenoble', 'Dijon', 'Nancy', 'Metz', 'Reims', 'Le Mans', 'Brest', 'Quimper', 'Auray', 'La Rochelle', 'Bayonne', 'Pau', 'Perpignan', 'Nîmes', 'Avignon', 'Toulon', 'Annecy', 'Chambéry', 'Mulhouse', 'Besançon', 'Limoges', 'Clermont-Ferrand', 'Albertville', 'Amiens', 'Caen', 'Rouen', 'Orléans', 'Saint-Étienne', 'Tours', 'Dunkerque', 'Gap'].map(n => [n, M.gares(n)]);
for (const [n, g] of noms) if (!g.length) avertis('ville inconnue ' + n);
noms.splice(0, noms.length, ...noms.filter(x => x[1].length));
let g = Number(graine || p.releve.replace(/-/g, '')) % 2147483647; const al = n => { g = g * 48271 % 2147483647; return g % n; };
const temps = [], bilan = {}, muettes = []; let faites = 0, directs = 0;
const TYPES = ['limite', 'date', 'budget', 'court', 'guetter', 'ouigo'];
for (let i = 0; i < +nb; i++) {
  const a = noms[al(noms.length)], b = noms[al(noms.length)], jour = al(29), h = { budget: [0, 0, 0, 15, 50, 120][al(6)], temps: [300, 720, 1440, 1440, 2160, 4320][al(6)], trains: [1, 2, 4, 4, 6][al(5)] };
  if (a === b) continue;
  const quoi = `${a[0]} > ${b[0]} ${p.dates[jour]} ${JSON.stringify(h)}`, t = performance.now(), r = M.cherche(a[1], b[1], p.dates[jour], h), o = { ...h, jour };
  temps.push(performance.now() - t); faites++;
  if (r.offres.some(v => !v.cout)) directs++;
  let avant = -1;
  for (const v of r.offres) {
    verifie(v, quoi + ' offre', o);
    const du = v.legs.reduce((s, l) => s + (l.etat === 'libre' ? 0 : 1), 0);
    if (!v.cout !== zero(v)) faute(quoi + ', prix faux', v);
    if (v.cout > h.budget + .01) faute(quoi + `, au-dessus du budget (${v.cout.toFixed(1)} €, ${du} billets)`, v);
    if (v.cout < avant - .01) faute(quoi + ', offres mal rangées', v);
    avant = v.cout;
  }
  for (const x of r.pistes) {
    bilan[x.type] = (bilan[x.type] || 0) + 1;
    const q = `${quoi} piste ${x.type}`;
    if (!TYPES.includes(x.type)) faute(q + ' inconnue');
    if (x.type === 'limite') { verifie(x.v, q, { jour }); if (!zero(x.v)) faute(q + ', pas à 0 €', x.v); if (x.temps !== duree(x.v) > h.temps || x.trains !== x.v.legs.length > h.trains || !(x.temps || x.trains)) faute(q + ', mauvaise limite', x.v); }
    if (x.type === 'date') { verifie(x.v, q, { ...h, jour: p.dates.indexOf(x.date) }); if (!zero(x.v) || x.date === p.dates[jour]) faute(q + ', mauvaise date', x.v); }
    if (x.type === 'budget') { verifie(x.v, q, o); if (!(x.v.cout > h.budget)) faute(q + ', déjà dans le budget', x.v); }
    if (x.type === 'court' && !((x.temps || x.trains) && x.temps === duree(x.v) > h.temps && x.trains === x.v.legs.length > h.trains)) faute(q + ', limite inutile', x.v);
    if (x.type === 'ouigo') { verifie(x.v, q, o); if (x.v.legs.some(l => l.etat === 'ferme') || !x.v.legs.some(l => l.etat === 'ouigo')) faute(q + ', ce n’est pas un OUIGO à vérifier', x.v); }
    if (x.type === 'guetter') { if (!(x.chance > 0 && x.chance < 1) || !x.voyages.length) faute(q + ', chance ou trajet absent'); for (const y of x.voyages) verifie(y.v, q, o, true); }
  }
  if (!r.offres.length && !r.pistes.length) { muettes.push(quoi + (r.ref ? '' : ' (aucun train)')); if (r.ref && h.temps >= 1440 && h.trains >= 4) avertis(quoi + ', aucune réponse'); }
  if (!(i % 9)) { // le calendrier dit la même chose que la recherche, et les villes proposées sont bien atteintes
    const c = M.calendrier(a[1], b[1], h);
    if (!!c[jour].v !== r.offres.some(v => !v.cout)) faute(quoi + ', calendrier et recherche en désaccord');
    for (const y of M.partout(a[1], p.dates[jour], h).slice(0, 3)) if (y.duree > h.temps || y.trains > h.trains) faute(`${quoi}, ${y.nom} hors limites`);
  }
}
if (p.dates.slice(0, 7).reduce((s, d) => s + M.partout(M.gares('Paris'), d).length, 0) < 10) avertis('presque aucune destination depuis Paris cette semaine');
if (muettes.length > 3 + faites * .04) avertis(`${muettes.length} recherches sans réponse sur ${faites} : ${muettes.slice(0, 4).join(' ; ')}`);
temps.sort((x, y) => x - y);
console.log(`${faites} recherches, ${libres} trains avec place, ${directs} avec un trajet à 0 €. Pistes :`, bilan, `sans réponse : ${muettes.length}. Temps médian ${temps[faites >> 1].toFixed(0)} ms, maximum ${temps[faites - 1].toFixed(0)} ms.`);
if (process.env.DETAIL) console.log(muettes.join('\n'));
if (avertissements.length) {
  console.log(`${avertissements.length} avertissement(s) :\n- ` + avertissements.slice(0, 12).join('\n- '));
  if (process.env.AVERTISSEMENTS) fs.appendFileSync(process.env.AVERTISSEMENTS, avertissements.slice(0, 12).map(x => '- ' + x).join('\n') + '\n');
}
if (fautes.length) { console.error(`${fautes.length} problème(s) :\n- ` + fautes.slice(0, 12).join('\n- ')); process.exit(1); }
console.log(avertissements.length ? 'Publiable, avec avertissements.' : 'Aucun problème.');
