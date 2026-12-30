// Moteur de recherche. Fonctionne entièrement dans le navigateur, sans dépendance ni serveur.
// But : voyager à 0 €, quitte à perdre du temps et à faire de gros détours, dans les limites choisies (budget, temps, nombre de trains).
// Temps : minutes depuis minuit du premier jour du relevé. Argent : euros.
// Règles MAX JEUNE respectées partout : 6 réservations au plus, jamais deux billets à 0 € dans le même train,
// un seul départ à 0 € par jour depuis une même ville.
function Moteur(p, horloge) {
  const J = 1440, TRAINS_MAX = 6, TEMPS_MAX = 3 * J, REDUCTION = .7; // -30 % MAX JEUNE sur TGV INOUI et Intercités
  const G = p.gares, N = G.length, T = p.trajets, dates = p.dates, INF = Infinity, JOUR0 = Date.parse(dates[0] + 'T00:00Z');
  const uic = new Map(G.map((g, i) => [g[4], i]));
  // Heure de Paris, même si l'appareil est réglé sur un autre fuseau : les horaires des trains sont à l'heure de Paris.
  const maintenant = horloge || (() => {
    const n = new Date();
    try {
      const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(n), v = t => +f.find(x => x.type === t).value;
      return (Date.UTC(v('year'), v('month') - 1, v('day')) - JOUR0) / 6e4 + v('hour') * 60 + v('minute');
    } catch { return (Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - JOUR0) / 6e4 + n.getHours() * 60 + n.getMinutes(); }
  });
  const iso = i => new Date(JOUR0 + i * 864e5).toISOString().slice(0, 10), semaine = i => new Date(JOUR0 + i * 864e5).getUTCDay();
  const aujourdhui = () => Math.floor(maintenant() / J);

  // ---------- Gares ----------
  const norme = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()
    .replace(/\bSAINT\b/g, 'ST').replace(/\bSAINTE\b/g, 'STE');
  const cles = G.map(g => norme(g[0]));
  // Distance à vol d'oiseau : projection conique de la France, bien plus rapide qu'un calcul sur la sphère.
  const X = new Float64Array(N), Y = new Float64Array(N);
  {
    const r = Math.PI / 180, t = l => Math.tan(Math.PI / 4 + l * r / 2), n = Math.log(Math.cos(44 * r) / Math.cos(49 * r)) / Math.log(t(49) / t(44)), F = 6371 * Math.cos(44 * r) * t(44) ** n / n;
    G.forEach((g, i) => { const d = F / t(g[1]) ** n, o = n * (g[2] - 3) * r; X[i] = d * Math.sin(o); Y[i] = -d * Math.cos(o); });
  }
  const km = (a, b) => Math.sqrt((X[a] - X[b]) ** 2 + (Y[a] - Y[b]) ** 2);
  // Toutes les gares d'une ville : même début de nom, à moins de 15 km de la gare principale.
  function gares(texte) {
    const n = norme(texte);
    if (!n) return [];
    const c = cles.flatMap((k, i) => k === n || k.startsWith(n + ' ') ? [i] : []);
    if (!c.length) return [];
    const chef = c.find(i => cles[i] === n) ?? c.find(i => G[i][3]) ?? c[0];
    return c.filter(i => km(i, chef) < 15);
  }
  function proches(texte) { // orthographe voisine
    const n = norme(texte), d = (a, b) => {
      let v = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i++) { const w = [i]; for (let j = 1; j <= b.length; j++) w[j] = Math.min(v[j] + 1, w[j - 1] + 1, v[j - 1] + (a[i - 1] !== b[j - 1])); v = w; }
      return v[b.length];
    };
    return cles.map((k, i) => [Math.min(d(n, k), d(n, k.slice(0, n.length)) + .5) - .2 * Math.log10(1 + poids[i]), i]).sort((x, y) => x[0] - y[0]).filter(x => x[0] <= Math.max(2, n.length / 3)).map(x => ville[x[1]] || G[x[1]][0]).filter((x, i, L) => L.indexOf(x) === i).slice(0, 4);
  }

  // ---------- Liaisons entre gares d'une même agglomération ----------
  // Durée avec une marge. Un ticket de métro, tram ou bus n'est pas compté dans le prix ; seul le RER de Roissy l'est.
  const liens = Array.from({ length: N }, () => []);
  const lie = (a, b, t, type, prix = 0) => { if (a !== undefined && b !== undefined && a !== b && !liens[a].some(x => x.a === b)) { liens[a].push({ a: b, t, type, prix }); liens[b].push({ a, t, type, prix }); } };
  for (const [a, b, t] of p.pieds) lie(a, b, Math.max(t, 15), 'à pied');
  const paris = ['87271007', '87113001', '87686006', '87391003', '87391102', '87547000', '87384008', '87686667'].map(u => uic.get(u));
  for (const a of paris) {
    for (const b of paris) lie(a, b, 60, 'en métro');
    for (const [u, prix] of [['87111849', 0], ['87393702', 0], ['87271494', 14]]) lie(a, uic.get(u), 85, 'en RER', prix); // Marne-la-Vallée, Massy, Roissy
  }
  const gare = n => { const i = G.findIndex(g => g[0] === n); return i < 0 ? undefined : i; };
  for (const [a, b, t, type] of [
    ['Lyon Part-Dieu', 'Lyon Perrache', 40, 'en métro'], ['Montpellier Saint-Roch', 'Montpellier Sud de France', 50, 'en tram'],
    ['Tours', 'Saint-Pierre-des-Corps', 30, 'en navette'], ['Orléans', 'Les Aubrais', 30, 'en tram'],
    ['Reims', 'Champagne-Ardenne TGV', 50, 'en tram'], ['Avignon Centre', 'Avignon TGV', 45, 'en navette'],
  ]) lie(gare(a), gare(b), t, type);
  // Heure d'arrivée dans l'autre gare : hors marche à pied, rien ne circule entre 0 h 30 et 5 h 30.
  const rejoint = (t, l) => { const h = t % J; return (l.type === 'à pied' || h < 30 || h >= 330 ? t : t - h + 330) + l.t; };
  const masque = s => { const m = new Uint8Array(N); for (const i of s) m[i] = 1; return m; };
  // Minutes pour rejoindre chaque gare de départ possible : 0 dans la ville, davantage pour une gare voisine.
  const approche = a => {
    const m = new Array(N).fill(null);
    for (const i of a) for (const l of liens[i]) if (!m[l.a] || l.t < m[l.a].t) m[l.a] = l;
    for (const i of a) m[i] = { a: i, t: 0, prix: 0 };
    return m;
  };

  // ---------- Trains ----------
  const bit = (b, i) => Math.floor(b / 2 ** i) % 2 === 1;
  // Trains MAX d'un jour, triés par heure. etat : 'libre' (place à 0 € vue), 'ouigo' (places non publiées), 'ferme'.
  const cacheM = new Map();
  function trains(i) {
    if (i < 0 || i >= dates.length) return [];
    if (!cacheM.has(i)) {
      const r = [];
      for (const [num, t, dep, arr, run, open] of p.trains) if (bit(run, i)) {
        const [o, d, pmin, pmax] = T[t];
        r.push({ num, trajet: t, o, d, t0: i * J + dep, t1: i * J + arr, jour: i, id: i + '|' + num, etat: open < 0 ? 'ouigo' : bit(open, i) ? 'libre' : 'ferme', pmin, pmax });
      }
      cacheM.set(i, r.sort((x, y) => x.t0 - y.t0));
    }
    return cacheM.get(i);
  }
  // Trains d'un jour et du lendemain, à la suite.
  const cacheS = new Map();
  const suite = i => { if (!cacheS.has(i)) { if (cacheS.size > 4) cacheS.clear(); cacheS.set(i, [...trains(i), ...trains(i + 1)].sort((x, y) => x.t0 - y.t0)); } return cacheS.get(i); };
  let libres = null;
  const tousLibres = () => libres || (libres = dates.flatMap((_, i) => trains(i).filter(l => l.etat === 'libre')).sort((x, y) => x.t0 - y.t0));
  const premier = (L, t) => { let i = 0, j = L.length; while (i < j) { const m = (i + j) >> 1; L[m].t0 < t ? i = m + 1 : j = m; } return i; };
  const poids = new Float64Array(N); // nombre de trains MAX au départ de chaque gare
  for (const [, t, , , run] of p.trains) for (let b = run; b; b = Math.floor(b / 2)) if (b % 2) poids[T[t][1]]++;
  // TER : départs (heure, course, position) triés par heure.
  let ter = null, noeud = null;
  function ajoute(r) {
    ter = r; cacheD.clear();
    const V = Array.from({ length: N }, () => new Set()); // gares où changer de TER a un sens : au moins trois directions, ou un train MAX
    for (const S of r.suites) S.forEach((g, i) => { if (i) { V[g].add(S[i - 1]); V[S[i - 1]].add(g); } });
    noeud = Uint8Array.from(V, (v, g) => v.size > 2 || poids[g] > 0 ? 1 : 0);
  }
  function departsTer(i) {
    const ev = [];
    if (ter && i >= 0 && i < dates.length) for (const [num, car, pr, dep0, bits] of ter.courses) if (bit(bits, i + (p.ecoules || 0))) {
      const P = ter.profils[pr], S = ter.suites[P[0]], n = S.length, arr = new Array(n), dep = new Array(n);
      arr[0] = dep[0] = i * J + dep0;
      for (let k = 1; k < n; k++) { arr[k] = dep[k - 1] + P[2 * k - 1]; dep[k] = arr[k] + P[2 * k]; }
      const c = { num, car, S, arr, dep, jour: i, id: i + '|T' + num };
      for (let k = 0; k < n - 1; k++) ev.push({ t0: dep[k], c, k });
    }
    return ev;
  }
  // Tous les départs d'un jour, trains MAX et TER, dans l'ordre des heures.
  const cacheD = new Map();
  function departs(i) {
    if (!cacheD.has(i)) {
      const l = [...trains(i), ...departsTer(i)].sort((x, y) => x.t0 - y.t0);
      if (cacheD.size > 4) cacheD.delete(cacheD.keys().next().value);
      cacheD.set(i, { l, t0: Int32Array.from(l, x => x.t0), g: Uint16Array.from(l, x => x.c ? x.c.S[x.k] : x.o) });
    }
    return cacheD.get(i);
  }

  // ---------- Prix ----------
  // Prix du jour inconnu : on se place entre le minimum et le maximum publiés, plus haut quand le départ approche.
  const part = dates.map((_, i) => { const r = i - maintenant() / J; return r <= 3 ? .6 : r <= 10 ? .4 : .25; });
  const prixTrain = l => { const a = l.pmin ?? 20, b = l.pmax ?? 90; return (a + (b - a) * part[l.jour]) * (l.etat === 'ouigo' ? 1 : REDUCTION); };
  const prixTer0 = d => 1.5 + d * .21, prixTer = (a, b) => prixTer0(km(a, b)); // estimation, proche des anciens tarifs kilométriques

  // Heures et gares d'une liste de trains, rangées en colonnes : la parcourir devient bien plus rapide.
  const colonnes = L => L.col || (L.col = { o: Uint16Array.from(L, l => l.o), d: Uint16Array.from(L, l => l.d), t0: Int32Array.from(L, l => l.t0), t1: Int32Array.from(L, l => l.t1) });

  // Étiquettes d'une gare, de plus en plus tard et de mieux en mieux : la dernière prête à l'heure t est la meilleure.
  const range = (f, e, v) => {
    const L = f.L;
    let j = L.length;
    while (j > 0 && L[j - 1].pret > e.pret) j--;
    if (j > 0 && L[j - 1][v] >= e[v]) return; // une autre fait au moins aussi bien, plus tôt
    let q = j;
    while (q < L.length && L[q][v] <= e[v]) q++;
    if (q === j && j === L.length) L.push(e); else L.splice(j, q - j, e);
  };
  const prete = (f, t) => { const L = f.L; while (f.i + 1 < L.length && L[f.i + 1].pret <= t) f.i++; return f.i < 0 ? null : L[f.i]; };

  // ---------- Trajets à 0 €, sur un ou plusieurs jours ----------
  // Suit les trains de L dans l'ordre des départs. Dans chaque gare, pour chaque nombre de trains, garde le départ le plus tardif :
  // attendre longtemps, dormir en route ou repartir en arrière est permis, seul compte le temps total.
  // o : { t0, t1 } bornes du départ, temps maximum, trains maximum. partout : garde aussi ce qu'on atteint dans chaque gare.
  function gratuits(L, a, b, o, ok, partout) {
    const temps = o.temps || TEMPS_MAX, K = o.trains || TRAINS_MAX, fin = o.t1 + temps, pres = approche(a), origine = masque(a), cible = masque(b);
    const F = new Array(N), but = [], c = colonnes(L), actif = new Uint8Array(N); // actif : gares d'où l'on peut partir
    for (let g = 0; g < N; g++) if (pres[g] && !pres[g].prix) actif[g] = 1;
    const pose = (g, e) => {
      if (origine[g]) return;
      if (partout) { const x = partout[g]; if (!x || e.t - e.s < x.t - x.s) partout[g] = e; }
      const f = F[g] || (F[g] = new Array(K + 1));
      range(f[e.k] || (f[e.k] = { L: [], i: -1 }), e, 's'); actif[g] = 1;
    };
    for (let i = premier(L, o.t0), n = L.length; i < n; i++) {
      const t = c.t0[i], g = c.o[i], d = c.d[i];
      if (t > fin) break;
      if (!actif[g] || origine[d] || cible[g] || (ok && !ok(i))) continue;
      const m = pres[g], direct = m && !m.prix && t - m.t >= o.t0 && t - m.t <= o.t1, f = origine[g] ? null : F[g], t1 = c.t1[i];
      let s = -1;
      for (let k = 1; k <= K; k++) {
        const y = k > 1 && f && f[k - 1] ? prete(f[k - 1], t) : null, s2 = k === 1 ? (direct ? t - m.t : -1) : y && y.leg.id !== L[i].id ? y.s : -1;
        if (s2 <= s || t1 - s2 > temps) continue;
        s = s2;
        const l = L[i], e = { t: t1, pret: t1 + 15, s, c: 0, k, leg: k === 1 && m.t ? { ...l, avant: m } : l, p: k === 1 ? null : y, lien: null };
        if (cible[d]) { but.push(e); continue; }
        pose(d, e);
        for (const q of liens[d]) if (!q.prix && (poids[q.a] || cible[q.a] || partout)) { const u = rejoint(t1, q), x = { t: u, pret: u + 3, s, c: 0, k, leg: e.leg, p: e.p, lien: q }; if (!cible[q.a]) pose(q.a, x); else if (u - s <= temps) but.push(x); }
      }
    }
    return but;
  }
  const voyage = e => {
    const legs = [], cout = e.c;
    for (; e; e = e.p) { const { m, ...l } = e.leg; legs.unshift({ ...l, lien: e.lien || null }); }
    const a = legs[0], z = legs[legs.length - 1];
    return { legs, t0: a.t0 - (a.avant?.t || 0), t1: z.lien ? rejoint(z.t1, z.lien) : z.t1, cout };
  };
  const duree = v => v.t1 - v.t0;
  // Garde les étiquettes qu'aucune autre ne bat à la fois sur le départ, l'arrivée et le nombre de trains.
  function utiles(L) {
    const r = [];
    for (const e of [...L].sort((x, y) => x.t - y.t || y.s - x.s || x.k - y.k)) if (!r.some(x => x.t <= e.t && x.s >= e.s && x.k <= e.k)) r.push(e);
    return r;
  }

  // ---------- Trajets pas chers : trains à 0 € complétés par des TER ou des billets payants ----------
  // Même principe, avec en plus le prix, rangé par tranches du budget. Renvoie les meilleurs compromis prix / temps.
  const GAMMA = 6; // minutes qu'on accepte de perdre pour gagner un euro, à tranche de prix égale
  function echelle(a, b, o, maxTer = 2) {
    const { t0, t1, temps, trains: K, budget } = o, W = 7, B = W + 1, pas = budget / W, fin = t1 + temps;
    const pres = approche(a), origine = masque(a), cible = masque(b), S = new Array(N), front = [];
    const reste = new Float64Array(N); for (let g = 0; g < N; g++) reste[g] = Math.min(...b.map(i => km(g, i))) / 5; // au mieux 300 km/h
    const seau = c => c <= .01 ? 0 : Math.min(W, Math.ceil(c / pas));
    const inutile = (g, e) => { const d = e.t - e.s + reste[g]; if (d > temps) return true; for (const f of front) if (f.c <= e.c + .01 && f.d <= d && f.k <= e.k) return true; return false; };
    const arrive = e => {
      const d = e.t - e.s;
      if (d > temps) return;
      for (const f of front) if (f.c <= e.c + .01 && f.d <= d && f.k <= e.k) return;
      let n = 0; for (const f of front) if (!(e.c <= f.c + .01 && d <= f.d && e.k <= f.k)) front[n++] = f;
      front.length = n; front.push({ c: e.c, d, k: e.k, e });
    };
    const pose = (g, e) => {
      if (origine[g] || inutile(g, e)) return;
      const f = S[g] || (S[g] = new Array(K * B)), i = (e.k - 1) * B + e.b;
      range(f[i] || (f[i] = { L: [], i: -1 }), e, 'v'); actif[g] = 1;
    };
    // Descend du train à la gare g : arrivée, attente sur place, ou gare voisine.
    const descend = (g, e, marge) => {
      if (cible[g]) return arrive(e);
      if (inutile(g, e) && !liens[g].length) return;
      e.pret = e.t + marge;
      pose(g, e);
      for (const l of liens[g]) {
        const u = rejoint(e.t, l), c = e.c + l.prix;
        if (origine[l.a] || c > budget) continue;
        const f = { ...e, t: u, pret: u + 3, c, v: e.v - GAMMA * l.prix, b: seau(c), lien: l };
        cible[l.a] ? arrive(f) : pose(l.a, f);
      }
    };
    // Étiquettes utilisables au départ de g, sans celles qu'une autre bat. etat : on peut aussi rester dans le même train, avec un second billet.
    const mieux = new Float64Array(B);
    const choix = (g, t, id, etat) => {
      const r = [], f = S[g];
      mieux.fill(-INF);
      for (let k = 1, i = 0; k < K; k++) for (let q = 0, haut = -INF; q < B; q++, i++) {
        if (mieux[q] > haut) haut = mieux[q];
        const x = f[i];
        if (!x) continue;
        const e = prete(x, t);
        if (e && e.v > haut && e.leg.id !== id) { r.push(e); mieux[q] = haut = e.v; }
        if (etat) for (let j = x.i + 1; j < x.L.length && x.L[j].pret <= t + 15; j++) { const y = x.L[j]; if (y.leg.id === id && !y.lien && y.t <= t && (y.leg.etat === 'libre') !== (etat === 'libre') && y.p?.leg.id !== id) r.push(y); }
      }
      return r;
    };
    const actif = new Uint8Array(N), F = []; // actif : gares d'où l'on peut partir
    for (let g = 0; g < N; g++) if (pres[g]) actif[g] = 1;
    for (let j = Math.floor(t0 / J); j * J <= fin && j < dates.length; j++) F.push(departs(j));
    const pos = F.map(x => { let i = 0, j = x.t0.length; while (i < j) { const m = (i + j) >> 1; x.t0[m] < t0 ? i = m + 1 : j = m; } return i; });
    for (;;) {
      let f = -1, t = INF;
      for (let i = 0; i < F.length; i++) { const e = F[i].t0[pos[i]]; if (e < t) { t = e; f = i; } }
      if (f < 0 || t > fin) break;
      const i = pos[f]++;
      if (!actif[F[f].g[i]]) continue;
      const l = F[f].l[i];
      if (l.c) {
        const { c, k } = l, g = c.S[k], depart = origine[g] && t <= t1;
        if (cible[g] || (!depart && (origine[g] || !S[g]))) continue;
        const L = depart ? [null] : choix(g, t, c.id).filter(x => x.r < maxTer);
        if (L.length) for (let j = k + 1; j < c.S.length; j++) {
          const d = c.S[j];
          if (origine[d]) break;
          if (!noeud[d] && !cible[d] && !liens[d].length) continue;
          const q = prixTer(g, d);
          let leg = null;
          for (const x of L) {
            const s = x ? x.s : t, cout = (x ? x.c : 0) + q;
            if (cout > budget || c.arr[j] - s > temps) continue;
            leg ||= { num: c.num, o: g, d, t0: t, t1: c.arr[j], jour: c.jour, id: c.id, etat: 'ter', car: c.car };
            descend(d, { t: c.arr[j], s, c: cout, v: s - GAMMA * cout, b: seau(cout), k: x ? x.k + 1 : 1, r: (x ? x.r : 0) + 1, leg, p: x, lien: null }, 12);
          }
          if (cible[d]) break;
        }
        continue;
      }
      if (origine[l.d] || cible[l.o] || l.etat === 'ouigo') continue;
      const q = l.etat === 'libre' ? 0 : prixTrain(l), m = pres[l.o];
      if (q > budget) continue;
      if (m && t - m.t >= t0 && t - m.t <= t1 && l.t1 - t + m.t <= temps && q + m.prix <= budget) { const s = t - m.t, c = q + m.prix; descend(l.d, { t: l.t1, s, c, v: s - GAMMA * c, b: seau(c), k: 1, r: 0, leg: m.t ? { ...l, avant: m } : l, p: null, lien: null }, 15); }
      if (origine[l.o] || !S[l.o]) continue;
      for (const x of choix(l.o, t, l.id, l.etat)) {
        const c = x.c + q;
        if (c > budget || l.t1 - x.s > temps) continue;
        descend(l.d, { t: l.t1, s: x.s, c, v: x.s - GAMMA * c, b: seau(c), k: x.k + 1, r: x.r, leg: l, p: x, lien: null }, 15);
      }
    }
    return front.sort((x, y) => x.c - y.c).map(f => voyage(f.e));
  }

  // ---------- Mémoire des ouvertures : on rejoue les journées passées ----------
  // Réglages choisis sur les départs de novembre et décembre 2026 (voir tests/mesure.js).
  const DEMI_VIE = 6, HORS_PERIODE = .05, PENTE = 2, BASE = .5, DOUTE = 4, OUBLI = 15, MELANGE = 4;
  let mem = null;
  function ajouteMemoire(r) {
    if (r.releve !== (p.base || p.releve) || !r.jours.length) return; // fichiers de deux relevés différents
    const n = r.jours.length, motifs = r.motifs.map(s => {
      const m = new Int32Array(n);
      for (let e = 0; e < n; e++) m[e] = s[3 * e] === '-' ? -1 : parseInt(s[3 * e], 32) | parseInt(s[3 * e + 1], 32) << 5 | parseInt(s[3 * e + 2], 32) << 10;
      return m;
    });
    const H = new Map(), nb = new Int32Array(motifs.length);
    for (const [l, m] of r.cles) { H.set(p.trains[l][0] + '|' + p.trains[l][1], motifs[m]); nb[m]++; }
    const forte = d => r.affluence.some(([x, y]) => d >= x && d <= y);
    const jours = r.jours.map(d => { const i = Math.round((Date.parse(d + 'T00:00Z') - JOUR0) / 864e5); return { i, sem: semaine(i), forte: forte(d) }; });
    // Matins à surveiller avant le départ : assez pour retrouver 9 places ouvertes sur 10 lors des 14 dernières journées (de 3 à 7).
    // Fin 2026, les 3 derniers matins suffisent ; si la SNCF change sa façon d'ouvrir les places, le conseil suit tout seul.
    const recents = jours.flatMap((x, e) => x.i <= 0 ? [e] : []).slice(-14);
    let matins = 7;
    for (let k = 3; k < 7; k++) {
      const parts = recents.map(e => { let t = 0, c = 0; motifs.forEach((m, q) => { if (m[e] > 0) { t += nb[q]; if (m[e] & (1 << k) - 1) c += nb[q]; } }); return t ? c / t : 1; }).sort((a, b) => a - b);
      if (!parts.length || parts[parts.length >> 1] >= .9) { matins = k; break; }
    }
    mem = { H, motifs, nb, jours, rang: new Map(jours.map((x, e) => [x.i, e])), forte, matins, tension: new Map(), candidats: new Map(), scenario: new Map(), rejoue: new Map() };
  }
  const logit = x => Math.log(x / (1 - x)), sigm = x => 1 / (1 + Math.exp(-x)), borne = (x, a) => Math.min(1 - a, Math.max(a, x));
  // Matins où l'on regarde, quand il en reste k avant le départ : les derniers (mem.matins). Regarder tous les jours n'apporte presque rien de plus
  // (94 % de trajets à 0 € contre 95 % en regardant les 3 derniers matins, départs du 4 au 17 décembre 2026).
  const regarde = k => (1 << Math.min(k, mem.matins)) - 1;
  // Part des trains ouverts au moins un de ces matins, pour chaque journée passée.
  function tension(k) {
    if (!mem.tension.has(k)) {
      const u = regarde(k);
      mem.tension.set(k, mem.jours.map((_, e) => { let o = 0, t = 0; mem.motifs.forEach((m, q) => { if (m[e] >= 0) { t += mem.nb[q]; if (m[e] & u) o += mem.nb[q]; } }); return logit(borne(o / t, .01)); }));
    }
    return mem.tension.get(k);
  }
  const groupe = s => s === 5 ? 2 : s === 0 ? 3 : s === 6 ? 4 : 1; // semaine, vendredi, dimanche, samedi
  const parente = (x, y) => x === y ? 1 : groupe(x) === groupe(y) ? .7 : groupe(x) + groupe(y) === 5 && groupe(x) > 1 && groupe(y) > 1 ? .5 : .2;
  // Trains d'un jour qui sont ouverts, ou l'ont déjà été un jour passé.
  function candidats(i) {
    if (!mem.candidats.has(i)) mem.candidats.set(i, trains(i).flatMap(l => { const m = mem.H.get(l.num + '|' + l.trajet); return l.etat !== 'ferme' || (m && m.some(x => x > 0)) ? [{ ...l, m }] : []; }));
    return mem.candidats.get(i);
  }
  // Rejoue chaque journée passée sur le trajet demandé : on garde les trains de la date voulue et les places déjà ouvertes,
  // et on applique les ouvertures de ces jours-là, telles qu'on les aurait vues les derniers matins avant le départ.
  function rejoue(a, b, jour, horizon, ouigo) {
    const cle = [a, b, jour, horizon, ouigo].join('|');
    if (!mem.rejoue.has(cle)) {
      const { L, vus, deja } = scenario(jour, Math.ceil(horizon / J), ouigo), o = { t0: Math.max(jour * J, maintenant() + 10), t1: jour * J + J - 1, temps: horizon };
      const R = mem.jours.map((_, e) => { const E = utiles(gratuits(L, a, b, o, i => vus[e][i])); return { E, deja: E.length ? utiles(gratuits(L, a, b, o, i => deja[e][i])) : [] }; });
      if (mem.rejoue.size > 60) mem.rejoue.clear();
      mem.rejoue.set(cle, R);
    }
    return mem.rejoue.get(cle);
  }
  // Trains d'une date et des suivantes, et leur état pour chaque journée rejouée.
  // vus : ouvert un des derniers matins avant le départ ; deja : ouvert à la même distance du départ, cas différent du nôtre.
  function scenario(jour, suite, ouigo) {
    const cle = jour + '|' + suite + '|' + ouigo;
    if (!mem.scenario.has(cle)) {
      const k = Math.min(jour, 14), U = regarde(k), L = [];
      for (let i = jour; i <= jour + suite && i < dates.length; i++) L.push(...candidats(i));
      L.sort((x, y) => x.t0 - y.t0);
      const etats = f => mem.jours.map(x => { const rang = [0, 1, 2, 3].map(q => mem.rang.get(x.i + q)); return Uint8Array.from(L, l => { if (l.etat === 'libre' || (ouigo && l.etat === 'ouigo')) return 1; const q = l.jour - jour, e = rang[q]; return l.m && e !== undefined && l.m[e] > 0 && l.m[e] & f << q ? 1 : 0; }); });
      if (mem.scenario.size > 12) mem.scenario.delete(mem.scenario.keys().next().value);
      mem.scenario.set(cle, { L, vus: etats(U), deja: etats(1 << k) });
    }
    return mem.scenario.get(cle);
  }
  // Chance de trouver un trajet gratuit d'ici le départ, dans les limites de temps et de trains. Les journées comparables et récentes comptent plus.
  function chances(a, b, jour, o = {}, ouigo = false) {
    if (!mem || jour < 1 || jour >= dates.length) return null;
    const temps = Math.min(o.temps || J, TEMPS_MAX), K = o.trains || TRAINS_MAX, horizon = temps <= J ? J : temps <= 2 * J ? 2 * J : 3 * J, k = Math.min(jour, 14);
    const dans = e => e.t - e.s <= temps && e.k <= K && (o.fin == null || e.t <= o.fin), R = rejoue(a, b, jour, horizon, ouigo);
    if (!R.some(x => x.E.some(dans))) return null;
    const forte = mem.forte(iso(jour)), sem = semaine(jour), th = tension(k);
    const obs = mem.jours.map((x, e) => ({ e, E: R[e].E.filter(dans), age: -x.i, pareil: x.forte === forte, poids: parente(sem, x.sem) }));
    for (const x of obs) { x.oui = x.E.length > 0; x.deja = x.oui && R[x.e].deja.some(dans); }
    // Récence comptée à part pour les journées de même affluence : les dernières vacances restent la référence des suivantes.
    const debutClasse = Math.min(...obs.filter(x => x.pareil).map(x => x.age)), pareils = debutClasse < INF;
    for (const x of obs) x.poids *= .5 ** ((x.age - (x.pareil ? debutClasse : 0)) / DEMI_VIE) * (x.pareil || !pareils ? 1 : HORS_PERIODE);
    // Facilité du trajet : la valeur qui explique le mieux ce qui s'est passé ces jours-là (dichotomie).
    let al = 0;
    for (let pas = 8; pas > .01; pas /= 2) {
      let g = (BASE - al) / DOUTE;
      for (const x of obs) g += .5 ** (Math.min(x.age, 30) / OUBLI) * (x.deja ? .05 : 1) * (x.oui - sigm(al + PENTE * th[x.e]));
      al += g > 0 ? pas : -pas;
    }
    let s = 0, t = 0, vu = 0, n = 0;
    for (const x of obs) { const w = x.poids * (x.deja ? .1 : 1); s += x.poids * sigm(al + PENTE * th[x.e]); t += x.poids; vu += w * x.oui; n += w; }
    // Le modèle, corrigé par ce qui a vraiment été constaté les jours semblables.
    const chance = sigm(.85 * logit(borne((vu + MELANGE * s / t) / (n + MELANGE), .02)) - (!forte ? .15 : debutClasse > 12 ? 1.7 : .5)); // plus prudent en vacances, surtout avant d'en avoir revu les premiers jours
    // Trajets qui se sont ouverts le plus souvent : ce sont ceux à surveiller.
    const vus = new Map();
    for (const x of obs) if (x.oui && x.poids > .01) {
      const v = tri(x.E.map(voyage), v => gene(v))[0], c = v.legs.map(l => [l.t0, l.o, l.d]).join('|'); // deux numéros pour un même train : un seul trajet
      if (v.legs.some(l => l.etat !== 'libre')) { const y = vus.get(c) || { v, poids: 0 }; y.poids += x.poids * (x.deja ? .3 : 1); vus.set(c, y); }
    }
    return { chance, matins: mem.matins, voyages: tri([...vus.values()], x => -x.poids * Math.exp(-gene(x.v) / 60)).slice(0, 3).map(x => ({ v: x.v, part: x.poids / t })) };
  }

  // ---------- Confort ----------
  // Désagrément en euros : heures perdues, changements, correspondances serrées, horaires pénibles, nuits en route.
  const HEURE = 6, CHANGEMENT = 4, NUIT = 40, JOUR = 13;
  // Nuits à passer en route : attente qui couvre au moins 3 h entre 23 h et 6 h.
  const nuits = v => {
    let n = 0;
    for (let i = 1; i < v.legs.length; i++) for (let d = Math.floor(v.legs[i - 1].t1 / J) - 1, x = v.legs[i - 1].t1, y = v.legs[i].t0; d * J < y; d++) if (Math.min(y, d * J + 1800) - Math.max(x, d * J + 1380) >= 180) n++;
    return n;
  };
  function gene(v, ref = 0) {
    let c = 0;
    for (let i = 1; i < v.legs.length; i++) {
      const x = v.legs[i - 1], y = v.legs[i], m = y.t0 - (x.lien ? rejoint(x.t1, x.lien) : x.t1);
      c += x.id === y.id ? 3 : CHANGEMENT + (m < 10 ? 10 : m < 20 ? 5 : m < 30 ? 3 : m < 45 ? 1.5 : 0);
    }
    const n = nuits(v), d = v.t0 % J, f = v.t1 % J;
    return c + n * NUIT + HEURE * Math.max(0, duree(v) - 480 * n - ref) / 60 + (d < 345 ? 6 : 0) + (f > 1410 || f < 300 ? 8 : 0);
  }
  const tri = (L, f) => L.map(x => [f(x), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  const decalage = n => n ? JOUR * Math.abs(n) ** .85 : 0;
  // Prix public d'un train direct ce jour-là, sinon la somme des trains du trajet.
  function valeur(a, b, v) {
    const O = masque(a), C = masque(b), D = trains(v.legs[0].jour).filter(l => O[l.o] && C[l.d] && l.pmin != null && l.etat !== 'ouigo'), L = D.length ? D : v.legs;
    if (L.some(l => l.pmin == null)) return null;
    return D.length ? [Math.min(...D.map(l => l.pmin)), Math.max(...D.map(l => l.pmax))] : [L.reduce((s, l) => s + l.pmin, 0), L.reduce((s, l) => s + l.pmax, 0)];
  }

  // ---------- Recherche complète ----------
  // besoin : budget (€, 0 = rien à payer), temps (minutes, du départ à l'arrivée), trains (changements + 1).
  const limites = (jour, h) => ({ t0: Math.max(jour * J, maintenant() + 10), t1: jour * J + J - 1, temps: Math.min(h.temps || J, TEMPS_MAX), trains: Math.min(h.trains || TRAINS_MAX, TRAINS_MAX) });
  const zero = (a, b, o) => tri(utiles(gratuits(tousLibres(), a, b, o)).map(voyage), v => gene(v));
  // Meilleur trajet à 0 € de chaque jour, dans les limites demandées.
  function calendrier(a, b, h = {}) {
    return dates.map((date, i) => { const v = i < aujourdhui() ? null : zero(a, b, limites(i, h))[0]; return { date, v: v || null }; });
  }
  // Les trajets dans les limites, du gratuit au plus rapide, et les pistes quand il n'y a rien à 0 €, de la meilleure à la moins bonne.
  function cherche(a, b, date, h = {}) {
    const jour = dates.indexOf(date), r = { jour, offres: [], pistes: [], valeur: null, ref: null };
    if (jour < 0) return r;
    const o = { ...limites(jour, h), fin: h.fin ?? null }, budget = h.budget || 0, ok = v => o.fin == null || v.t1 <= o.fin, dans = v => duree(v) <= o.temps && v.legs.length <= o.trains && ok(v);
    // Le plus rapide possible, tous trains confondus : sert de référence.
    const R = gratuits(suite(jour), a, b, { ...o, temps: J, trains: 4 }), ref = R.length ? Math.min(...R.map(e => e.t - e.s)) : null;
    r.ref = ref;
    const G0 = v => gene(v, ref || 0), tout = zero(a, b, { t0: o.t0, t1: o.t1 }), g = tout.filter(dans), P = r.pistes;
    r.offres = g.slice(0, 20);
    if (g.length) r.valeur = valeur(a, b, g[0]);
    if (budget) r.offres.push(...marches(echelle(a, b, { ...o, budget }).filter(ok), g[0]));
    // Un long trajet à 0 € peut souvent être amélioré : on cherche aussi des pistes.
    const acquis = g.length ? G0(g[0]) : null;
    if (acquis !== null && acquis < 45) return r;
    const mieux = v => acquis === null || G0(v) < acquis - 12;

    // Assouplir une limite : plus de temps, plus de changements.
    const hors = tout.filter(v => !dans(v) && ok(v)), parTemps = hors.filter(v => v.legs.length <= o.trains), parTrains = hors.filter(v => duree(v) <= o.temps);
    if (!g.length) for (const v of parTemps.length || parTrains.length ? [parTemps[0], parTrains[0]] : hors.slice(0, 1)) if (v) P.push({ type: 'limite', v, temps: duree(v) > o.temps, trains: v.legs.length > o.trains, cout: G0(v) + 6 });
    // Un autre jour.
    const D = tri(calendrier(a, b, h).flatMap((x, i) => x.v && i !== jour && ok(x.v) && mieux(x.v) ? [{ ...x, cout: G0(x.v) + decalage(Math.min(Math.abs(i - jour), Math.abs(Math.floor(x.v.t1 / J) - jour) + .5)) }] : []), x => x.cout);
    if (D.length) P.push({ type: 'date', ...D[0] });
    // Payer un peu : le moins cher, et le meilleur compromis entre prix et temps.
    let paye = [];
    if (!g.length || !budget) for (const max of [20, 60, 200]) if (max > budget && !paye.length) paye = echelle(a, b, { ...o, budget: max }).filter(v => ok(v) && v.cout > Math.max(budget, .01) && mieux(v));
    const total = v => v.cout + G0(v), choix = tri(paye, total)[0];
    if (choix) { const v = paye[0]; if (v !== choix && v.cout < choix.cout * .7) P.push({ type: 'budget', v, cout: total(v) }); P.push({ type: 'budget', v: choix, cout: total(choix) }); }
    // Attendre qu'une place s'ouvre, au besoin avec un OUIGO à vérifier.
    const oL = { temps: acquis === null ? o.temps : Math.min(o.temps, duree(g[0]) - 90), trains: o.trains, fin: o.fin };
    const c = oL.temps > 0 ? espoir(a, b, jour, oL) : null;
    const echec = Math.min(130, ...P.map(x => x.cout)), p0 = c && c.voyages.length ? c.chance : 0;
    if (p0 >= .05) P.push({ type: 'guetter', ...c, cout: p0 * G0(c.voyages[0].v) + (1 - p0) * echec + 4 });
    // Une gare voisine a-t-elle nettement plus de chances de s'ouvrir ? On finit alors le trajet autrement.
    if (acquis === null && p0 < .55 && jour > 0) {
      const rayon = Math.min(90, km(a[0], b[0]) * .4), voisines = x => G.flatMap((_, g) => poids[g] > 60 && !x.includes(g) && km(g, x[0]) <= rayon ? [g] : []);
      const L = [['arrivee', a, voisines(b), b], ['depart', voisines(a), b, a]].map(([sens, x, y, but]) => {
        const q = x.length && y.length ? chances(x, y, jour, o) : null, v = q && q.voyages.length ? q.voyages[0].v : null;
        if (!v || q.chance < Math.max(.2, p0 + .15)) return null;
        const z = v.legs[v.legs.length - 1], gare = sens === 'arrivee' ? z.lien?.a ?? z.d : v.legs[0].avant ? v.legs[0].avant.a : v.legs[0].o, d = km(gare, but[0]);
        return { type: 'guetter', ...q, sens, gare, km: Math.round(d * 1.2), prix: Math.round(prixTer0(d)), cout: q.chance * (G0(v) + prixTer0(d) + d / 60 * HEURE + 8) + (1 - q.chance) * echec + 6 };
      }).filter(Boolean);
      if (L.length) P.push(tri(L, x => x.cout)[0]);
    }
    // OUIGO : peut-être gratuit, la vérification prend une minute.
    const og = zeroOuigo(a, b, jour, o).filter(v => ok(v) && mieux(v))[0];
    if (og && !(c && c.ouigo)) P.push({ type: 'ouigo', v: og, cout: .35 * G0(og) + .65 * echec + 1 });
    // Rien à aucun prix dans ces limites : ce qu'il faut accepter au minimum.
    if (!r.offres.length && !P.some(x => x.type !== 'date')) {
      const L = [...trains(jour), ...trains(jour + 1), ...trains(jour + 2)], essai = (t, k) => { const u = { t0: o.t0, t1: o.t1, temps: t, trains: k }, E = utiles(gratuits(L, a, b, u)).map(voyage); return tri(E.length ? E : echelle(a, b, { ...u, budget: 250 }), v => gene(v))[0]; };
      const v = essai(Math.max(o.temps, 2 * J), o.trains) || essai(o.temps, TRAINS_MAX) || essai(2 * J, TRAINS_MAX);
      if (v) P.push({ type: 'court', v, temps: duree(v) > o.temps, trains: v.legs.length > o.trains, cout: 90 });
    }
    P.sort((x, y) => x.cout - y.cout);
    // Une date lointaine n'aide que s'il n'y a presque rien d'autre.
    if (P.length > 2) r.pistes = P.filter(x => x.type !== 'date' || Math.abs(dates.indexOf(x.date) - jour) <= 7);
    return r;
  }
  // Chance à 0 €, au besoin en comptant un OUIGO à vérifier (ses places ne sont pas publiées).
  function espoir(a, b, jour, h = {}) {
    const o = { temps: h.temps, trains: h.trains, fin: h.fin }, c = chances(a, b, jour, o);
    if (c && c.chance >= .08) return c;
    const x = chances(a, b, jour, o, true);
    return x && x.chance >= .1 && x.voyages.length ? { ...x, ouigo: true } : c;
  }
  const zeroOuigo = (a, b, jour, o, L = suite(jour)) => tri(utiles(gratuits(L, a, b, o, i => L[i].etat !== 'ferme')).map(voyage).filter(v => v.legs.some(l => l.etat === 'ouigo')), v => gene(v));
  // Marches de l'échelle : chaque billet plus cher doit faire gagner un temps net.
  function marches(L, base) {
    const r = [];
    let d = base ? duree(base) : INF, k = base ? base.legs.length : 9;
    for (const v of L) if (v.cout > .01 && (duree(v) <= d - Math.max(20, d * .06) || (duree(v) <= d + 20 && v.legs.length < k))) { r.push(v); d = Math.min(d, duree(v)); k = v.legs.length; }
    while (r.length > 5) { let m = 1, pire = INF; for (let i = 1; i < r.length - 1; i++) { const x = (duree(r[i - 1]) - duree(r[i])) / Math.max(1, r[i].cout - r[i - 1].cout); if (x < pire) { pire = x; m = i; } } r.splice(m, 1); }
    return r;
  }

  // ---------- Où aller à 0 € ----------
  const GRANDES = ['Paris', 'Lyon', 'Lille', 'Marseille', 'Montpellier', 'Avignon', 'Valence', 'Nîmes', 'Besançon', 'Mâcon', 'Belfort', 'Aix-en-Provence', 'Toulouse', 'Bordeaux', 'Nice', 'Saint-Étienne', 'Clermont-Ferrand'];
  const ville = new Array(N);
  for (const v of GRANDES) for (const g of gares(v)) ville[g] = v;
  const cleVille = l => l.jour + '|' + (ville[l.o] || G[l.o][0]);
  function partout(a, date, h = {}) {
    const E = new Array(N), villes = new Map();
    gratuits(tousLibres(), a, [], limites(dates.indexOf(date), h), null, E);
    for (let g = 0; g < N; g++) if (E[g]) {
      const x = { nom: ville[g] || G[g][0], trains: E[g].k, duree: E[g].t - E[g].s, poids: poids[g], km: km(a[0], g) }, y = villes.get(x.nom);
      if (y) { x.poids += y.poids; y.poids = x.poids; }
      if (!y || x.duree < y.duree) villes.set(x.nom, x);
    }
    // Les grandes villes d'abord ; un trajet lent pour sa distance recule dans la liste.
    return tri([...villes.values()].filter(x => x.km > 15), x => -x.poids * Math.min(1, x.km / Math.max(30, x.duree) / 1.1));
  }

  // Noms proposés à la saisie : les villes qui ont plusieurs gares, puis toutes les gares, celles desservies par MAX d'abord.
  function villes() {
    const r = G.map((g, i) => [g[0], poids[i]]).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'fr')).map(x => x[0]);
    return [...new Set([...GRANDES.filter(x => gares(x).length), ...r])];
  }

  return { maj: p.maj, releve: p.releve, heure: p.heure, dates, villes, nom: i => G[i][0], ville: i => ville[i] || G[i][0], REDUCTION, gares, proches, ajoute, ajouteMemoire, cherche, calendrier, chances, espoir, partout,
    gratuits, utiles, voyage, echelle, tousLibres, trains, duree, nuits, gene, valeur, cleVille, km, limites, prixTer: l => prixTer(l.o, l.d), date: t => iso(Math.floor(t / J)), memoire: () => mem };
}
// Relit les places ouvertes à la source quand le relevé du site est en retard.
// csv : date;train_no;origine_iata;destination_iata des trains ouverts, tel que la SNCF les publie. Renvoie null si le fichier ne convient pas.
Moteur.actualise = (p, csv, releve, heure) => {
  const n = Math.round((Date.parse(releve) - Date.parse(p.dates[0])) / 864e5), L = csv.trim().split(/\r?\n/), net = x => (x || '').replace(/^\uFEFF|"/g, '').trim();
  const T = L[0].split(';').map(net), [cd, ct, co, ca] = ['date', 'train_no', 'origine_iata', 'destination_iata'].map(x => T.indexOf(x));
  if (!(n > 0 && n < 15) || !p.codes || Math.min(cd, ct, co, ca) < 0 || L.length < 500) return null;
  const dates = p.dates.slice(n), rang = new Map(dates.map((d, i) => [d, i])), ouverts = new Map();
  let lus = 0;
  for (let i = 1; i < L.length; i++) {
    const c = L[i].split(';').map(net), j = rang.get(c[cd].slice(0, 10)), o = p.codes[c[co]], d = p.codes[c[ca]];
    if (j === undefined || o === undefined || d === undefined) continue;
    const k = c[ct] + '|' + o + '|' + d;
    ouverts.set(k, (ouverts.get(k) || 0) | 1 << j); lus++;
  }
  if (lus < 300) return null;
  const trains = p.trains.map(([num, t, dep, arr, run, open]) => {
    const r = Math.floor(run / 2 ** n);
    return [num, t, dep, arr, r, open < 0 ? open : (ouverts.get(num + '|' + p.trajets[t][0] + '|' + p.trajets[t][1]) || 0) & r];
  });
  return { ...p, base: p.releve, ecoules: n, releve, heure, dates, trains };
};
if (typeof module !== 'undefined') module.exports = Moteur;
