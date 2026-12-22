// Moteur de recherche : assemble les trains ayant une place MAX. Aucune dépendance.
function Moteur(data) {
  const DAY = 1440, MAX_TRAINS = 4, ATTENTE = 240, NUIT = 900;
  const jourNum = d => Math.round(Date.parse(d + 'T00:00Z') / 864e5);
  const norme = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\(INTRAMUROS\)/, '')
    .replace(/[^A-Z0-9]+/g, ' ').trim().replace(/\bSAINT\b/g, 'ST').replace(/\bSAINTE\b/g, 'STE');
  const petits = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'en', 'sur', 'et', 'sous']);
  const joli = s => s.replace(/\s*\(INTRAMUROS\)/i, '').toLowerCase().split(/([ -])/)
    .map((m, i) => i && petits.has(m) ? m : /^(tgv|cdg)$/.test(m) ? m.toUpperCase() : m.charAt(0).toUpperCase() + m.slice(1)).join('');
  const cles = data.gares.map(norme), noms = data.gares.map(joli);

  const departs = new Map(); // "date|gare" -> trains
  const dates = new Set();
  for (const [date, num, o, d, dep, arr] of data.trains) {
    const t = jourNum(date) * DAY, l = { date, num, o, d, dep, arr, t0: t + dep, t1: t + arr };
    const k = date + '|' + o;
    departs.has(k) ? departs.get(k).push(l) : departs.set(k, [l]);
    dates.add(date);
  }
  const de = (date, g) => departs.get(date + '|' + g) || [];
  const demain = d => new Date((jourNum(d) + 1) * 864e5).toISOString().slice(0, 10);

  // Même train : on reste assis. Paris et Lyon ont plusieurs gares : marge plus large.
  const marge = (p, l) => p.num === l.num && p.date === l.date ? 0 : cles[l.o] === 'PARIS' ? 75 : cles[l.o] === 'LYON' ? 30 : 15;

  function gares(texte) {
    const n = norme(texte);
    if (!n) return [];
    return cles.flatMap((c, i) => c === n || c.startsWith(n + ' ') ? [i] : []);
  }

  function parcours(departG, date, nuit, visite) {
    const maintenant = Date.now();
    const suite = (ch, vus, nuitPrise) => {
      const p = ch[ch.length - 1];
      visite(ch);
      if (ch.length >= MAX_TRAINS) return;
      const veille = p.t1 >= (jourNum(date) + 1) * DAY;
      const js = nuit || veille ? [date, demain(date)] : [date];
      for (const j of js) for (const l of de(j, p.d)) {
        const w = l.t0 - p.t1, longue = w > ATTENTE;
        if (w < marge(p, l) || vus.has(l.d) || (longue && (!nuit || nuitPrise || w > NUIT || j === p.date))) continue;
        vus.add(l.d);
        suite([...ch, l], vus, nuitPrise || longue);
        vus.delete(l.d);
      }
    };
    for (const g of departG) for (const l of de(date, g)) {
      if (new Date(l.date + 'T00:00').getTime() + l.dep * 6e4 < maintenant) continue; // déjà parti
      suite([l], new Set([...departG, l.d]), false);
    }
  }

  function trajets(a, b, date, nuit = false) {
    const cible = new Set(b), tous = [];
    parcours(a, date, nuit, ch => { if (cible.has(ch[ch.length - 1].d)) tous.push(ch); });
    return meilleurs(tous).sort((x, y) => x[0].t0 - y[0].t0);
  }
  // Retire un trajet s'il en existe un autre qui part aussi tard, arrive aussi tôt et n'a pas plus de trains.
  function meilleurs(tous) {
    const f = c => [c[0].t0, c[c.length - 1].t1, c.length];
    tous.sort((x, y) => { const p = f(x), q = f(y); return p[1] - q[1] || q[0] - p[0] || p[2] - q[2]; });
    const garde = [];
    for (const c of tous) { const [d, r, n] = f(c); if (!garde.some(g => { const [e, s, m] = f(g); return e >= d && s <= r && m <= n; })) garde.push(c); }
    return garde;
  }

  // Recherche complète : tous les enchaînements possibles jusqu'à la fin du relevé, 6 trains maximum
  // (plafond de réservations MAX), sans limite d'attente. Pour chaque départ du jour choisi, on balaie
  // les trains dans l'ordre horaire en gardant l'arrivée la plus tôt dans chaque gare, par nombre de trains.
  const PLAFOND = 6;
  const tousTrains = [...departs.values()].flat().sort((x, y) => x.t0 - y.t0);
  for (const l of tousTrains) l.id = l.date + '|' + l.num;
  const debut = (t, T = tousTrains) => { let i = 0, j = T.length; while (i < j) { const m = (i + j) >> 1; T[m].t0 < t ? i = m + 1 : j = m; } return i; };
  const chaine = e => { const r = []; for (; e; e = e.p) r.unshift(e.l); return r; };
  // Balaye les trains à partir des départs donnés (Set de trains). S'arrête à la date butoir.
  function balaye(depart, t0, cible, origines, butoir, sortie, T = tousTrains) {
    const G = cles.length, tot = [], arr = [], assis = [];
    for (let k = 0; k <= PLAFOND; k++) { tot.push([]); arr.push(new Float64Array(G).fill(Infinity)); assis.push(new Map()); }
    const pose = (k, e) => {
      const l = e.l, c = l.id + '|' + l.d;
      if (!assis[k].has(c)) assis[k].set(c, e);
      if (arr[k][l.d] <= l.t1) return false;
      for (let n = k; n <= PLAFOND && arr[n][l.d] > l.t1; n++) { arr[n][l.d] = l.t1; tot[n][l.d] = e; }
      return true;
    };
    if (sortie) { sortie.tot = tot; sortie.assis = assis; }
    const trouve = [];
    for (let i = debut(t0, T); i < T.length && T[i].t0 <= butoir; i++) {
      const l = T[i];
      if (origines.has(l.d)) continue;
      if (depart.has(l)) { const e = { l, p: null }; if (pose(1, e) && cible.has(l.d)) { trouve.push([l]); butoir = Math.min(butoir, l.t1); } }
      for (let k = 1; k < PLAFOND; k++) {
        const v = tot[k][l.o], e = v && v.l.t1 + marge(v.l, l) <= l.t0 ? v : assis[k].size && assis[k].get(l.id + '|' + l.o);
        if (!e || e.l.t1 > l.t0) continue;
        const n = { l, p: e };
        if (pose(k + 1, n) && cible.has(l.d)) { trouve.push(chaine(n)); butoir = Math.min(butoir, l.t1); }
      }
    }
    return trouve;
  }
  // 1) arrivée la plus tôt possible ; 2) parmi les départs qui y mènent, ceux qui font perdre le moins de temps.
  function solution(a, b, date) {
    const cible = new Set(b), origines = new Set(a), min = Math.max(jourNum(date) * DAY, maintenantT());
    const dep = tousTrains.slice(debut(min)).filter(l => origines.has(l.o) && !origines.has(l.d));
    const r = balaye(new Set(dep), min, cible, origines, Infinity);
    if (!r.length) return [];
    const tot = Math.min(...r.map(c => c[c.length - 1].t1)), butoir = tot + (tot - min > 3 * DAY ? 0 : DAY), tous = [];
    for (const l of dep) if (l.t0 < butoir) tous.push(...balaye(new Set([l]), l.t0, cible, origines, butoir));
    return meilleurs(tous.filter(c => c[c.length - 1].t1 <= butoir));
  }
  // Un seul billet payant, le reste à 0 € : on essaie chaque train payant du jour, du plus court au plus long.
  let grille = null;
  const ajoute = h => { grille = h; };
  function presque(a, b, date) {
    if (!grille) return [];
    const jour = jourNum(date) * DAY, min = Math.max(jour, maintenantT()), fin = jour + 2 * DAY;
    const cible = new Set(b), origines = new Set(a), avant = {};
    balaye(new Set(a.flatMap(g => de(date, g))), min, new Set(), origines, fin, avant);
    const libre = new Set([date, demain(date)].flatMap(d => noms.flatMap((_, g) => de(d, g).map(l => l.id + '|' + l.o + '|' + l.d))));
    const payants = [];
    for (const d of [date, demain(date)]) {
      const i = grille.dates.indexOf(d), t = jourNum(d) * DAY;
      if (i < 0) continue;
      for (const [num, o, x, dep, arr, bits] of grille.trains) {
        if (!(Math.floor(bits / 2 ** i) % 2) || origines.has(x) || t + dep < min) continue;
        const l = { date: d, num, o, d: x, dep, arr, t0: t + dep, t1: t + arr, id: d + '|' + num, payant: true };
        if (!libre.has(l.id + '|' + o + '|' + x)) payants.push(l);
      }
    }
    const direct = Math.min(Infinity, ...payants.filter(l => origines.has(l.o) && cible.has(l.d)).map(l => l.t1 - l.t0));
    payants.sort((x, y) => (x.t1 - x.t0) - (y.t1 - y.t0) || x.t0 - y.t0);
    const echec = new Map(), ok = [];
    for (const l of payants) {
      if (l.t1 - l.t0 > direct || ok.length >= 60) break;
      let debutCh = null;
      if (origines.has(l.o)) { if (l.date !== date) continue; debutCh = []; }
      else for (let k = 1; k < PLAFOND && !debutCh; k++) {
        const v = avant.tot[k][l.o], e = v && v.l.t1 + marge(v.l, l) <= l.t0 ? v : avant.assis[k].get(l.id + '|' + l.o);
        if (e && e.l.t1 <= l.t0) debutCh = chaine(e);
      }
      if (!debutCh) continue;
      if (cible.has(l.d)) { ok.push([...debutCh, l]); continue; }
      if (l.t1 >= (echec.get(l.d) ?? Infinity)) continue;
      const dep = new Set([date, demain(date)].flatMap(d => de(d, l.d)).filter(x => l.t1 + marge(l, x) <= x.t0));
      const r = dep.size ? balaye(dep, l.t1, cible, origines, fin) : [];
      if (!r.length) { echec.set(l.d, l.t1); continue; }
      const c = [...debutCh, l, ...r[r.length - 1]];
      if (c.length <= PLAFOND) ok.push(c);
    }
    // On garde les compromis utiles : moins de train payant, ou trajet total plus court.
    const paye = c => c.reduce((s, l) => s + (l.payant ? l.t1 - l.t0 : 0), 0), duree = c => c[c.length - 1].t1 - c[0].t0;
    ok.sort((x, y) => paye(x) - paye(y) || duree(x) - duree(y));
    const garde = [];
    for (const c of ok) if (!garde.length || duree(c) < duree(garde[garde.length - 1]) - 30) garde.push(c);
    // Un billet à peine plus court ne justifie pas des heures d'attente en plus.
    return garde.filter((c, i) => !garde.slice(i + 1).some(x => paye(c) > .7 * paye(x) && duree(x) < duree(c)));
  }
  // Dernier recours pour le jour choisi : trajet le plus rapide avec tous les trains, payants ou non.
  function rapide(a, b, date) {
    if (!grille) return [];
    const min = Math.max(jourNum(date) * DAY, maintenantT()), fin = (jourNum(date) + 1) * DAY, T = [], cible = new Set(b), origines = new Set(a);
    const libre = new Set(tousTrains.slice(debut(min), debut(fin)).map(l => l.id + '|' + l.o + '|' + l.d)), i = grille.dates.indexOf(date), t = jourNum(date) * DAY;
    if (i < 0) return [];
    for (const [num, o, d, dep, arr, bits] of grille.trains) if (t + dep >= min && Math.floor(bits / 2 ** i) % 2) {
      const id = date + '|' + num; T.push({ date, num, o, d, dep, arr, t0: t + dep, t1: t + arr, id, payant: !libre.has(id + '|' + o + '|' + d) });
    }
    T.sort((x, y) => x.t0 - y.t0);
    const r = T.filter(l => origines.has(l.o) && !origines.has(l.d)).slice(0, 60).flatMap(l => balaye(new Set([l]), l.t0, cible, origines, fin, null, T));
    const prix = c => c.filter(l => l.payant).length, duree = c => c[c.length - 1].t1 - c[0].t0;
    return r.sort((x, y) => prix(x) - prix(y) || x.length - y.length || duree(x) - duree(y)).slice(0, 1);
  }
  const maintenantT = () => { const n = new Date(); return Math.round(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / 6e4) + n.getHours() * 60 + n.getMinutes(); };

  function partout(a, date) {
    const s = new Set();
    parcours(a, date, false, ch => s.add(noms[ch[ch.length - 1].d]));
    return [...s].sort((x, y) => x.localeCompare(y, 'fr'));
  }
  const autour = g => [...new Set(g.flatMap(i => data.voisins[i] || []))].filter(i => !g.includes(i));
  function voisines(a, b, date) {
    const va = autour(a), vb = autour(b);
    return [...(va.length ? trajets(va, b, date) : []), ...(vb.length ? trajets(a, vb, date) : [])];
  }
  const jours = (a, b, date) => [...dates].filter(d => d !== date && d >= [...dates].sort()[0])
    .sort((x, y) => Math.abs(jourNum(x) - jourNum(date)) - Math.abs(jourNum(y) - jourNum(date)))
    .filter(d => trajets(a, b, d).length).slice(0, 3).sort();
  const proches = (a, b, date) => meilleurs([...solution(autour(a), b, date), ...solution(a, autour(b), date)]);
  const VILLES = ['Paris', 'Lyon', 'Rennes', 'Nantes', 'Bordeaux', 'Lille', 'Marseille', 'Strasbourg', 'Toulouse', 'Montpellier'];
  function troncons(a, b, date) {
    const r = [];
    for (const v of VILLES) {
      const h = gares(v).filter(i => !a.includes(i) && !b.includes(i));
      if (!h.length) continue;
      r.push(...trajets(a, h, date).filter(c => c.length === 1).slice(0, 1), ...trajets(h, b, date).filter(c => c.length === 1).slice(0, 1));
    }
    return r.slice(0, 4);
  }
  return { maj: data.maj, villes: [...new Set(noms)].sort((x, y) => x.localeCompare(y, 'fr')), nom: i => noms[i], gares, trajets, ajoute, presque, rapide, solution, proches, partout, voisines, jours, troncons };
}
if (typeof module !== 'undefined') module.exports = Moteur;
