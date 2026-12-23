// Mesure honnête du moteur : on se replace à une date passée, avec les places connues ce jour-là,
// puis on compare la chance annoncée à ce qui s'est vraiment ouvert les trois derniers matins avant le départ.
// Usage : node tests/mesure.js dossier_donnees [nombre de trajets par jour] [premier jour] [dernier jour]
const fs = require('fs'), path = require('path'), Moteur = require('../moteur.js');
const [dir = 'public', nb = 40, de = '', a = '9999'] = process.argv.slice(2), lit = n => JSON.parse(fs.readFileSync(path.join(dir, n)));
const p = lit('trains.json'), mem = lit('rejeu.json'), JR = 864e5, J = 1440, num = d => Math.round(Date.parse(d + 'T00:00Z') / JR), iso = n => new Date(n * JR).toISOString().slice(0, 10);
const lignes = new Map(mem.cles.map(([l, m]) => [l, mem.motifs[m]])), passes = mem.jours.map(num), fin = Math.max(...passes);
const etat = (s, e) => s[3 * e] === '-' ? -1 : parseInt(s[3 * e], 32) | parseInt(s[3 * e + 1], 32) << 5 | parseInt(s[3 * e + 2], 32) << 10;

// Les données du site telles qu'elles étaient le jour S.
function donnees(S) {
  const rang = passes.map(d => d - S), anciens = passes.filter(d => d <= S).length, trains = [], cles = [], suite = [], motifs = new Map();
  for (const [l, s] of lignes) {
    const [n, t, dep, arr] = p.trains[l], passe = s.slice(0, 3 * anciens);
    let run = 0, open = 0;
    rang.forEach((k, e) => { const m = k < 0 || k > 14 ? -1 : etat(s, e); if (m >= 0) { run |= 1 << k; if (m >> k & 1) open |= 1 << k; } });
    if (passe.replace(/-/g, '')) { if (!motifs.has(passe)) motifs.set(passe, motifs.size); cles.push([trains.length, motifs.get(passe)]); }
    trains.push([n, t, dep, arr, run, open]); suite.push(s);
  }
  return [{ ...p, releve: iso(S), dates: Array.from({ length: 31 }, (_, k) => iso(S + k)), trains }, { releve: iso(S), jours: mem.jours.slice(0, anciens), affluence: mem.affluence, motifs: [...motifs.keys()], cles }, suite];
}
const base = Moteur(p), noms = ['Paris', 'Lille', 'Lyon', 'Marseille', 'Rennes', 'Nantes', 'Bordeaux', 'Toulouse', 'Strasbourg', 'Nice', 'Montpellier', 'Grenoble', 'Dijon', 'Nancy', 'Metz', 'Le Mans', 'Angers', 'Brest', 'Quimper', 'Vannes', 'La Rochelle', 'Poitiers', 'Bayonne', 'Pau', 'Perpignan', 'Nîmes', 'Avignon', 'Toulon', 'Valence', 'Annecy', 'Chambéry', 'Mulhouse', 'Besançon', 'Saint-Brieuc', 'Limoges', 'Clermont-Ferrand', 'Béziers', 'Arras', 'Agen', 'Reims', 'Tours'].map(n => base.gares(n)).filter(x => x.length);
let g = 7; const al = n => { g = g * 48271 % 2147483647; return g % n; };
const LIMITES = [[24, 1], [8, 2], [12, 4], [24, 4], [48, 6]], R = [];
for (let S = de ? num(de) : passes[0]; S <= Math.min(fin - 1, num(a === '9999' ? iso(fin) : a)); S++) {
  if (passes.filter(d => d <= S && d > S - 14).length < 10) continue; // pas assez de recul
  const [d, m, suite] = donnees(S), M = Moteur(d, () => 440), cle = new Map(d.trains.map((t, i) => [t[0] + '|' + t[1], suite[i]])), rang = new Map(passes.map((x, e) => [x - S, e]));
  M.ajouteMemoire(m);
  const L = []; for (let i = 0; i <= 14; i++) L.push(...M.trains(i));
  L.sort((x, y) => x.t0 - y.t0);
  for (let i = 0; i < nb; i++) {
    const x = noms[al(noms.length)], y = noms[al(noms.length)], k = [1, 2, 3, 5, 7, 10, 13][al(7)];
    if (x === y || S + k > fin) continue;
    // Ce qu'on aurait trouvé : tout de suite, puis en regardant les derniers matins. Le lendemain du départ, on ne compte que ce qui était déjà visible avant de partir.
    const vu = f => M.utiles(M.gratuits(L, x, y, { t0: k * J, t1: k * J + J - 1, temps: 2880 }, i => { const l = L[i], e = rang.get(l.jour), v = e === undefined ? -1 : etat(cle.get(l.num + '|' + l.trajet), e); return v >= 0 && f(v, l.jour, l.jour - k); }));
    const tot = vu((v, j) => v >> j & 1), tard = vu((v, j, q) => v >> j & 1 || v & (1 << Math.min(k, 3)) - 1 << q);
    for (const [T, K] of LIMITES) if (T <= 24 || S + k < fin) {
      const ok = e => e.t - e.s <= T * 60 && e.k <= K, c = M.chances(x, y, k, { temps: T * 60, trains: K });
      R.push({ T, K, D: iso(S + k), p: c ? c.chance : .01, tot: tot.some(ok), tard: tard.some(ok) });
    }
  }
}
const pc = x => (100 * x).toFixed(0) + ' %', moy = (L, f) => L.reduce((s, x) => s + +f(x), 0) / L.length, fort = d => mem.affluence.some(([x, y]) => d >= x && d <= y);
for (const [n, f] of [['Hors vacances', x => !fort(x.D)], ['Vacances', x => fort(x.D)]]) {
  const V = R.filter(f), D = V.map(x => x.D).sort();
  if (!V.length) continue;
  console.log(`\n${n}, départs du ${D[0]} au ${D[D.length - 1]}`);
  for (const [T, K] of LIMITES) {
    const L = V.filter(x => x.T === T && x.K === K), F = L.filter(x => !x.tot);
    if (F.length) console.log(`  ${T} h et ${K - 1} changement(s), ${L.length} trajets : à 0 € tout de suite ${pc(moy(L, x => x.tot))}, en regardant les 3 derniers matins ${pc(moy(L, x => x.tard))}. Sans place au départ : ${pc(moy(F, x => x.p))} annoncé, ${pc(moy(F, x => x.tard))} constaté.`);
  }
}
