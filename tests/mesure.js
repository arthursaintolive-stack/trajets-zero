// Mesure honnête du moteur : on se replace à une date passée, avec les places connues ce jour-là,
// puis on compare ce que le site aurait annoncé à ce qui s'est vraiment ouvert ensuite.
// Usage : node tests/mesure.js dossier_donnees [nombre de trajets par jour] [premier jour] [dernier jour]
const fs = require('fs'), path = require('path'), Moteur = require('../moteur.js');
const [dir = 'public', nb = 40, de = '', a = '9999'] = process.argv.slice(2), lit = n => JSON.parse(fs.readFileSync(path.join(dir, n)));
const p = lit('trains.json'), mem = lit('rejeu.json'), JR = 864e5, num = d => Math.round(Date.parse(d + 'T00:00Z') / JR), iso = n => new Date(n * JR).toISOString().slice(0, 10);
const lignes = new Map(); // une ligne par train et trajet, avec ses ouvertures passées
for (const [l, m] of mem.cles) lignes.set(l, mem.motifs[m]);
const etat = (s, e) => s[3 * e] === '-' ? -1 : parseInt(s[3 * e], 32) | parseInt(s[3 * e + 1], 32) << 5 | parseInt(s[3 * e + 2], 32) << 10;

// Les données du site telles qu'elles étaient le jour S. vu(masque, k) dit si le train compte comme ouvert.
function donnees(S, vu) {
  const dates = Array.from({ length: 31 }, (_, k) => iso(S + k)), rang = mem.jours.map(d => num(d) - S), trains = [], cles = [], anciens = mem.jours.filter(d => num(d) <= S).length;
  const motifs = new Map();
  for (const [l, s] of lignes) {
    const [n, t, dep, arr] = p.trains[l];
    let run = 0, op = 0;
    rang.forEach((k, e) => { if (k < 0 || k > 14) return; const m = etat(s, e); if (m < 0) return; run |= 1 << k; if (vu(m, k)) op |= 1 << k; });
    const passe = s.slice(0, 3 * anciens);
    if (passe.replace(/-/g, '')) { if (!motifs.has(passe)) motifs.set(passe, motifs.size); cles.push([trains.length, motifs.get(passe)]); }
    trains.push([n, t, dep, arr, run, op]);
  }
  return [{ ...p, releve: iso(S), dates, trains }, { releve: iso(S), jours: mem.jours.slice(0, anciens), affluence: mem.affluence, motifs: [...motifs.keys()], cles }];
}
const base = Moteur(p), noms = ['Paris', 'Lille', 'Lyon', 'Marseille', 'Rennes', 'Nantes', 'Bordeaux', 'Toulouse', 'Strasbourg', 'Nice', 'Montpellier', 'Grenoble', 'Dijon', 'Nancy', 'Metz', 'Le Mans', 'Angers', 'Brest', 'Quimper', 'Vannes', 'La Rochelle', 'Poitiers', 'Bayonne', 'Pau', 'Perpignan', 'Nîmes', 'Avignon', 'Toulon', 'Valence', 'Annecy', 'Chambéry', 'Mulhouse', 'Besançon', 'Saint-Brieuc', 'Limoges', 'Clermont-Ferrand', 'Béziers', 'Arras', 'Agen', 'Reims', 'Tours'].map(n => [n, base.gares(n)]).filter(x => x[1].length);
let g = 7; const al = n => { g = g * 48271 % 2147483647; return g % n; };
const R = [], fin = num(mem.jours[mem.jours.length - 1]), matin = () => 440;
for (let S = de ? num(de) : num(mem.jours[0]); S < Math.min(fin, num(a === '9999' ? iso(fin) : a) + 1); S++) {
  if (mem.jours.filter(d => num(d) <= S && num(d) > S - 14).length < 10) continue; // pas assez de recul
  const [d, m] = donnees(S, (x, k) => x >> k & 1), M = Moteur(d, matin); M.ajouteMemoire(m);
  const apres = Moteur(donnees(S, (x, k) => x >> k & 1 || x & (1 << k) - 1)[0], matin); // ouvert un des matins suivants
  const conseille = Moteur(donnees(S, (x, k) => x >> k & 1 || (k && M.memoire().moments(k).some(j => x >> j & 1)))[0], matin); // ouvert aux moments conseillés
  for (let i = 0; i < nb; i++) {
    const x = noms[al(noms.length)], y = noms[al(noms.length)], k = [1, 2, 3, 5, 7, 10, 14][al(7)];
    if (x === y || S + k > fin) continue;
    const c = M.chances(x[1], y[1], k), court = L => Math.min(1e9, ...L.map(v => v.t1 - v.t0));
    if (!c) continue;
    const j = M.journee(x[1], y[1], k, 'gratuit');
    R.push({ S: iso(S), k, D: iso(S + k), p: c.chance, direct: j.some(v => v.legs.length === 1), libre: court(j) <= c.limite, apres: court(apres.journee(x[1], y[1], k, 'gratuit')) <= c.limite, conseil: court(conseille.journee(x[1], y[1], k, 'gratuit')) <= c.limite });
  }
}
const pc = x => (100 * x).toFixed(0) + ' %', moy = (L, f) => L.reduce((s, x) => s + +f(x), 0) / L.length;
const fort = d => mem.affluence.some(([x, y]) => d >= x && d <= y);
for (const [n, f] of [['Tous les départs', () => 1], ['Hors vacances', x => !fort(x.D)], ['Vacances', x => fort(x.D)], ['Hors vacances, 5 jours avant ou plus', x => !fort(x.D) && x.k >= 5]]) {
  const L = R.filter(f), F = L.filter(x => !x.libre);
  if (!F.length) continue;
  const T = L.map(x => x.D).sort();
  console.log(`\n${n} : ${L.length} recherches, départs du ${T[0]} au ${T[T.length - 1]}`);
  console.log(`  train direct à 0 € au moment de la recherche    ${pc(moy(L, x => x.direct))}\n  avec correspondances                            ${pc(moy(L, x => x.libre))}\n  en revenant aux moments conseillés              ${pc(moy(L, x => x.conseil))}\n  en revenant tous les matins                     ${pc(moy(L, x => x.apres))}`);
  console.log(`  chance annoncée quand rien n'est libre : ${pc(moy(F, x => x.p))}, constaté : ${pc(moy(F, x => x.apres))} (aux moments conseillés : ${pc(moy(F, x => x.conseil))})`);
  const tri = [...F].sort((x, y) => x.p - y.p), oui = F.filter(x => x.apres).length;
  let rang = 0, somme = 0; for (const x of tri) { rang++; if (x.apres) somme += rang; }
  console.log(`  qualité du tri (1 = parfait, 0,5 = hasard) : ${((somme - oui * (oui + 1) / 2) / (oui * (F.length - oui))).toFixed(2)}, erreur logarithmique : ${moy(F, x => -Math.log(x.apres ? x.p : 1 - x.p)).toFixed(3)}`);
  console.log('  par tranche : ' + [[0, .2], [.2, .4], [.4, .6], [.6, .8], [.8, 1]].map(([u, v]) => { const Z = F.filter(x => x.p >= u && x.p < v); return Z.length > 14 ? `${pc(moy(Z, x => x.p))} annoncé -> ${pc(moy(Z, x => x.apres))} (${Z.length})` : ''; }).filter(Boolean).join(', '));
}
