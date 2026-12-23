// Moteur de recherche. Fonctionne entièrement dans le navigateur, sans dépendance ni serveur.
// Temps : minutes depuis minuit du premier jour du relevé. Argent : euros.
// Règles MAX JEUNE respectées partout : 6 réservations au plus, jamais deux billets à 0 € dans le même train,
// un seul départ à 0 € par jour depuis une même ville.
function Moteur(p, horloge) {
  const J = 1440, TRAINS_MAX = 6, REDUCTION = .7; // -30 % MAX JEUNE sur TGV INOUI et Intercités
  const G = p.gares, N = G.length, T = p.trajets, dates = p.dates, INF = Infinity, JOUR0 = Date.parse(dates[0] + 'T00:00Z');
  const uic = new Map(G.map((g, i) => [g[4], i]));
  const maintenant = horloge || (() => { const n = new Date(); return (Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - JOUR0) / 6e4 + n.getHours() * 60 + n.getMinutes(); });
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
    return cles.map((k, i) => [Math.min(d(n, k), d(n, k.slice(0, n.length)) + .5) - (G[i][3] ? .4 : 0), i]).sort((x, y) => x[0] - y[0]).filter(x => x[0] <= Math.max(2, n.length / 3)).slice(0, 4).map(x => G[x[1]][0]);
  }

  // ---------- Liaisons entre gares d'une même agglomération ----------
  const liens = Array.from({ length: N }, () => []);
  const lie = (a, b, t, type, prix) => { if (a !== undefined && b !== undefined && a !== b && !liens[a].some(x => x.a === b)) { liens[a].push({ a: b, t, type, prix }); liens[b].push({ a, t, type, prix }); } };
  for (const [a, b, t] of p.pieds) lie(a, b, Math.max(t, 15), 'à pied', 0);
  const paris = ['87271007', '87113001', '87686006', '87391003', '87391102', '87547000', '87384008', '87686667'].map(u => uic.get(u));
  for (const a of paris) {
    for (const b of paris) lie(a, b, 60, 'en métro', 3);
    for (const [u, prix] of [['87111849', 3], ['87393702', 3], ['87271494', 14]]) lie(a, uic.get(u), 85, 'en RER', prix); // Marne-la-Vallée, Massy, Roissy
  }
  lie(uic.get('87723197'), uic.get('87722025'), 40, 'en métro', 2);
  lie(uic.get('87773002'), uic.get('87688887'), 50, 'en tram', 2);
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
  // TER : événements (heure, course, position) triés par heure de départ.
  let ter = null;
  const cacheT = new Map();
  const ajoute = r => { ter = r; cacheT.clear(); };
  function departsTer(i) {
    if (!ter || i < 0 || i >= dates.length) return [];
    if (!cacheT.has(i)) {
      const ev = [];
      for (const [num, car, pr, dep0, bits] of ter.courses) if (bit(bits, i)) {
        const P = ter.profils[pr], S = ter.suites[P[0]], n = S.length, arr = new Array(n), dep = new Array(n);
        arr[0] = dep[0] = i * J + dep0;
        for (let k = 1; k < n; k++) { arr[k] = dep[k - 1] + P[2 * k - 1]; dep[k] = arr[k] + P[2 * k]; }
        const c = { num, car, S, arr, dep, jour: i, id: i + '|T' + num };
        for (let k = 0; k < n - 1; k++) ev.push({ t0: dep[k], c, k });
      }
      if (cacheT.size > 3) cacheT.clear();
      cacheT.set(i, ev.sort((x, y) => x.t0 - y.t0));
    }
    return cacheT.get(i);
  }

  // ---------- Prix ----------
  // Prix du jour inconnu : on se place entre le minimum et le maximum publiés, plus haut quand le départ approche.
  const part = dates.map((_, i) => { const r = i - maintenant() / J; return r <= 3 ? .6 : r <= 10 ? .4 : .25; });
  const prixTrain = l => { const a = l.pmin ?? 20, b = l.pmax ?? 90; return (a + (b - a) * part[l.jour]) * (l.etat === 'ouigo' ? 1 : REDUCTION); };
  const prixTer = (a, b) => 1.5 + km(a, b) * .21; // estimation, proche des anciens tarifs kilométriques
  const COUTS = {
    gratuit: l => l.etat === 'libre' ? 0 : INF,
    ouigo: l => l.etat === 'libre' ? 0 : l.etat === 'ouigo' ? 10 : INF,
    eco: l => l.etat === 'libre' ? 0 : prixTrain(l),
  };

  // ---------- Recherche détaillée sur une journée ----------
  // Tous les compromis entre départ tardif, arrivée tôt, coût et nombre de trains.
  // h.apres et h.avant : heures limites de départ et d'arrivée, en minutes. h.pris : départs déjà utilisés (« jour|ville »). Pas de nuit d'attente.
  function journee(a, b, jour, mode, h = {}, maxTer = 2) {
    const debut = Math.max(jour * J + (h.apres || 0), maintenant() + 10), fin = Math.min(jour * J + J + 720, h.avant ? jour * J + h.avant : INF);
    const cout = COUTS[mode], eco = mode === 'eco', avecTer = eco && ter;
    const cible = masque(b), origine = masque(a), pres = approche(a), sacs = new Array(N), but = [];
    const domine = (s, e) => { // vrai si une étiquette du sac fait au moins aussi bien
      for (const x of s) if (x.t <= e.t && x.s >= e.s && x.c <= e.c + .01 && (x.k <= e.k || x.c < e.c - 12)) return true;
      return false;
    };
    const range = (s, e) => { let n = 0; for (const x of s) if (!(e.t <= x.t && e.s >= x.s && e.c <= x.c + .01 && e.k <= x.k)) s[n++] = x; s.length = n; s.push(e); };
    // Recherche payante : on abandonne ce qui coûtera forcément bien plus que la meilleure solution déjà trouvée.
    const total = e => e.c + (e.t - e.s) / 10 + 4 * e.k, reste = eco ? G.map((_, g) => km(g, b[0]) / 50) : null;
    let borneMax = INF;
    const pose = (g, e) => {
      if (e.t > fin || e.c > 400 || domine(but, e) || (eco && total(e) + reste[g] > borneMax)) return;
      if (cible[g]) { if (eco) borneMax = Math.min(borneMax, total(e) + 35); return range(but, e); }
      if (origine[g]) return;
      const s = sacs[g] || (sacs[g] = []);
      if (domine(s, e)) return;
      range(s, e);
      if (!e.lien) for (const l of liens[g]) if (!origine[l.a]) pose(l.a, { ...e, t: e.t + l.t, c: e.c + (eco ? l.prix : l.prix ? .5 : 0), lien: l });
    };
    // Étiquettes utilisables pour monter dans le train e à la gare g, sans doublon inutile.
    const dispo = (g, t, e) => {
      const s = sacs[g], r = [];
      if (s) for (const x of s) {
        const w = t - x.t;
        if (x.k >= TRAINS_MAX || w < 0 || w > 660 || (w > 300 && Math.floor(t / J) !== Math.floor(x.t / J))) continue;
        if (x.leg.id === e.id) { // même train : seulement un billet à 0 € et un billet payant
          if (x.leg.c || !e.etat || (x.leg.etat === 'libre') === (e.etat === 'libre') || x.lien) continue;
        } else if (w < (x.lien ? 3 : avecTer ? 12 : 15)) continue;
        if (!r.some(y => y.s >= x.s && y.c <= x.c && y.k <= x.k)) r.push(x);
      }
      return r;
    };
    // TER : seulement dans l'axe du voyage, pour ne pas chercher dans toute la France.
    const axe = new Uint8Array(N);
    if (avecTer) { const D = km(a[0], b[0]), max = D * 1.12 + 60; for (let g = 0; g < N; g++) if (km(a[0], g) + km(g, b[0]) <= max) axe[g] = 1; }
    const depart = (g, t) => { const m = pres[g]; return m && t - m.t >= debut ? m : null; };
    const F = [trains(jour), trains(jour + 1), avecTer ? departsTer(jour) : [], avecTer ? departsTer(jour + 1) : []], pos = [0, 0, 0, 0];
    for (;;) {
      let f = -1, t = INF;
      for (let i = 0; i < 4; i++) { const e = F[i][pos[i]]; if (e && e.t0 < t) { t = e.t0; f = i; } }
      if (f < 0 || t > fin) break;
      const e = F[f][pos[f]++];
      if (t < debut) continue;
      if (f < 2) {
        const c = cout(e);
        if (c === INF || origine[e.d] || (h.pris && e.etat !== 'ferme' && h.pris.has(cleVille(e)))) continue;
        const m = e.jour === jour && depart(e.o, t);
        if (m) pose(e.d, { t: e.t1, s: t - m.t, c: c + (eco ? m.prix : m.prix ? .5 : 0), k: 1, leg: m.t ? { ...e, avant: m } : e, p: null });
        if (!origine[e.o]) for (const x of dispo(e.o, t, e)) pose(e.d, { t: e.t1, s: x.s, c: x.c + c, k: x.k + 1, r: x.r, leg: e, p: x });
      } else {
        const { c, k } = e, g = c.S[k], m = c.jour === jour && origine[g];
        if (!axe[g] || (!m && !sacs[g])) continue;
        const base = m ? [null] : origine[g] ? [] : dispo(g, t, c).filter(x => (x.r || 0) < maxTer);
        if (base.length) for (let j = k + 1; j < c.S.length; j++) {
          const d = c.S[j];
          if (origine[d]) break;
          if (!axe[d]) continue;
          const q = prixTer(g, d);
          let leg = null;
          for (const x of base) {
            const y = { t: c.arr[j], s: x ? x.s : t, c: (x ? x.c : 0) + q, k: x ? x.k + 1 : 1 };
            if ((sacs[d] && domine(sacs[d], y)) || domine(but, y)) continue;
            leg ||= { num: c.num, o: g, d, t0: t, t1: c.arr[j], jour: c.jour, id: c.id, etat: 'ter', car: c.car, c };
            pose(d, Object.assign(y, { r: (x?.r || 0) + 1, leg, p: x }));
          }
        }
      }
    }
    if (!but.length && avecTer && maxTer < 4) return journee(a, b, jour, mode, h, 4); // petites gares : jusqu'à 4 TER
    return but.map(voyage);
  }
  const voyage = e => {
    const legs = [], cout = e.c;
    for (; e; e = e.p) legs.unshift({ ...e.leg, lien: e.lien || null });
    return fini(legs, cout);
  };
  const fini = (legs, cout) => { const a = legs[0], z = legs[legs.length - 1]; return { legs, t0: a.t0 - (a.avant?.t || 0), t1: z.t1 + (z.lien?.t || 0), cout }; };
  const duree = v => v.t1 - v.t0;

  // ---------- Recherche rapide, à rebours ----------
  // Renvoie les meilleurs couples départ / arrivée d'une journée. ok(i) dit si le train i de la liste L est utilisable.
  function profil(L, ok, a, b, debut, fin) {
    const pres = approche(a), origine = masque(a), cible = masque(b), P = new Array(N), but = [];
    const suite = (g, t, num) => {
      const s = P[g];
      let r = null;
      if (s) for (let i = s.length - 1; i >= 0; i--) { const e = s[i]; if (e.dep < t) continue; if (e.dep - t > 660) break; if (e.num !== num && e.n < TRAINS_MAX && (!r || e.arr < r.arr || (e.arr === r.arr && e.n < r.n))) r = e; }
      return r;
    };
    for (let i = L.length - 1; i >= 0; i--) {
      const l = L[i];
      if (l.t0 < debut) break;
      if (l.t1 > fin || cible[l.o] || origine[l.d] || !ok(i, l)) continue;
      let arr = INF, s = null, lien = null;
      if (cible[l.d]) arr = l.t1;
      else {
        s = suite(l.d, l.t1 + 15, l.num);
        if (s) arr = s.arr;
        for (const x of liens[l.d]) {
          if (cible[x.a]) { if (l.t1 + x.t < arr) { arr = l.t1 + x.t; s = null; lien = x; } continue; }
          const y = suite(x.a, l.t1 + x.t + 3, l.num);
          if (y && (y.arr < arr || (s && y.arr === arr && y.n < s.n))) { arr = y.arr; s = y; lien = x; }
        }
      }
      if (arr > fin) continue;
      const e = { dep: l.t0, arr, num: l.num, leg: l, s, lien, n: s ? s.n + 1 : 1 }, m = pres[l.o];
      if (m && l.t0 - m.t >= debut) but.push({ ...e, dep: l.t0 - m.t, avant: m.t ? m : null });
      if (origine[l.o]) continue;
      const S = P[l.o] || (P[l.o] = []);
      let meme = false, autres = 0; // on garde deux trains différents, pour ne jamais reprendre le même
      for (const x of S) if (x.arr <= arr) { if (x.num === l.num) meme = true; else autres++; }
      if (!meme && autres < 2) S.push(e);
    }
    but.sort((x, y) => y.dep - x.dep || x.arr - y.arr);
    const r = [];
    let m = INF;
    for (const e of but) if (e.arr < m) { r.push(e); m = e.arr; }
    r.gares = P;
    return r;
  }
  const chemin = e => { const legs = []; for (let x = e; x; x = x.s) legs.push({ ...x.leg, lien: x.lien || null }); if (e.avant) legs[0].avant = e.avant; return fini(legs, 0); };
  const plusCourt = L => { let m = null; for (const e of L) if (!m || e.arr - e.dep < m.arr - m.dep) m = e; return m; };
  const bornes = (jour, h) => [Math.max(jour * J + (h.apres || 0), maintenant() + 10), Math.min(jour * J + J + 240, h.avant ? jour * J + h.avant : INF)];

  // ---------- Trajets gratuits sur plusieurs jours ----------
  let libres = null;
  const tousLibres = () => libres || (libres = dates.flatMap((_, i) => trains(i).filter(l => l.etat === 'libre')).sort((x, y) => x.t0 - y.t0));
  const premier = (L, t) => { let i = 0, j = L.length; while (i < j) { const m = (i + j) >> 1; L[m].t0 < t ? i = m + 1 : j = m; } return i; };
  // Arrivée la plus tôt pour chaque nombre de trains. depart : dit quels premiers trains sont admis.
  function balaye(a, b, depart, t0, butoir) {
    const L = tousLibres(), origine = masque(a), cible = masque(b), pres = approche(a), arr = [], tot = [];
    for (let k = 0; k <= TRAINS_MAX; k++) { arr.push(new Float64Array(N).fill(INF)); tot.push([]); }
    let mieux = null;
    const pose = (k, g, e) => {
      if (origine[g] || arr[k][g] <= e.t || e.t > butoir) return;
      for (let n = k; n <= TRAINS_MAX && arr[n][g] > e.t; n++) { arr[n][g] = e.t; tot[n][g] = e; }
      if (cible[g]) { if (!mieux || e.t < mieux.t) { mieux = e; butoir = e.t; } return; }
      if (!e.lien) for (const l of liens[g]) pose(k, l.a, { ...e, t: e.t + l.t, lien: l });
    };
    for (let i = premier(L, t0); i < L.length && L[i].t0 <= butoir; i++) {
      const l = L[i], m = pres[l.o];
      if (origine[l.d]) continue;
      if (m && l.t0 - m.t >= t0 && depart(l)) pose(1, l.d, { leg: m.t ? { ...l, avant: m } : l, t: l.t1, p: null, c: 0 });
      if (!origine[l.o]) for (let k = 1; k < TRAINS_MAX; k++) {
        const x = tot[k][l.o];
        if (x && x.leg.id !== l.id && x.t + (x.lien ? 3 : 15) <= l.t0) pose(k + 1, l.d, { leg: l, t: l.t1, p: x, c: 0 });
      }
    }
    return mieux && voyage(mieux);
  }
  // Arrive le plus tôt possible à partir de t0, puis repousse le départ pour perdre le moins de temps.
  function plusTot(a, b, t0, butoir) {
    let v = balaye(a, b, () => true, Math.max(t0, maintenant() + 10), butoir);
    while (v) {
      const x = v.legs[0].t0, w = balaye(a, b, l => l.t0 > x, x + 1, v.t1);
      if (!w) return v;
      v = w;
    }
    return null;
  }

  // ---------- Mémoire des ouvertures : on rejoue les journées passées ----------
  // Réglages choisis sur les départs de novembre et décembre 2026 (voir tests/mesure.js).
  const DEMI_VIE = 6, HORS_PERIODE = .05, PENTE = 2, BASE = .5, DOUTE = 4, OUBLI = 15, MELANGE = 4;
  let mem = null;
  function ajouteMemoire(r) {
    if (r.releve !== p.releve || !r.jours.length) return; // fichiers de deux relevés différents
    const n = r.jours.length, motifs = r.motifs.map(s => {
      const m = new Int32Array(n);
      for (let e = 0; e < n; e++) m[e] = s[3 * e] === '-' ? -1 : parseInt(s[3 * e], 32) | parseInt(s[3 * e + 1], 32) << 5 | parseInt(s[3 * e + 2], 32) << 10;
      return m;
    });
    const H = new Map(), nb = new Int32Array(motifs.length);
    for (const [l, m] of r.cles) { H.set(p.trains[l][0] + '|' + p.trains[l][1], motifs[m]); nb[m]++; }
    const forte = d => r.affluence.some(([x, y]) => d >= x && d <= y);
    const jours = r.jours.map(d => { const i = Math.round((Date.parse(d + 'T00:00Z') - JOUR0) / 864e5); return { i, sem: semaine(i), forte: forte(d) }; });
    // Vagues : à combien de jours du départ les places sont apparues, sur les 7 derniers relevés.
    const vagues = new Array(7).fill(0), essais = new Array(7).fill(0);
    jours.forEach((x, e) => { for (let j = 0; j < 7; j++) if (x.i - j > -7) motifs.forEach((m, q) => { if (m[e] >= 0) { essais[j] += nb[q]; if (m[e] >> j & 1 && !(m[e] >> (j + 1) & 1)) vagues[j] += nb[q]; } }); });
    const V = vagues.map((v, j) => essais[j] ? v / essais[j] : 0);
    // Moments où il faut regarder quand il reste k matins : ceux où les places s'ouvrent vraiment.
    const moments = k => { const L = V.slice(0, k), m = Math.max(...L); return L.flatMap((v, j) => v >= .4 * m ? [j] : []).slice(0, 2); };
    mem = { H, motifs, nb, jours, forte, vagues: V, moments, tension: new Map() };
  }
  const logit = x => Math.log(x / (1 - x)), sigm = x => 1 / (1 + Math.exp(-x)), borne = (x, a) => Math.min(1 - a, Math.max(a, x));
  // Part des trains ouverts au moins un des k derniers matins, pour chaque journée passée.
  function tension(k) {
    if (!mem.tension.has(k)) {
      const u = (1 << k) - 1;
      mem.tension.set(k, mem.jours.map((_, e) => { let o = 0, t = 0; mem.motifs.forEach((m, q) => { if (m[e] >= 0) { t += mem.nb[q]; if (m[e] & u) o += mem.nb[q]; } }); return logit(borne(o / t, .01)); }));
    }
    return mem.tension.get(k);
  }
  const groupe = s => s === 5 ? 2 : s === 0 ? 3 : s === 6 ? 4 : 1; // semaine, vendredi, dimanche, samedi
  const parente = (x, y) => x === y ? 1 : groupe(x) === groupe(y) ? .7 : groupe(x) + groupe(y) === 5 && groupe(x) > 1 && groupe(y) > 1 ? .5 : .2;

  // Chance de trouver un voyage gratuit d'ici le départ. On garde les trains du jour demandé et les places déjà ouvertes,
  // et on applique les ouvertures de chaque journée passée ; les journées comparables et récentes comptent plus.
  function chances(a, b, jour, h = {}, ouigo = false) {
    if (!mem || jour < 1) return null;
    const k = Math.min(jour, 14), L = trains(jour).filter(l => (ouigo || l.etat !== 'ouigo') && !(h.pris && h.pris.has(cleVille(l)))), [debut, fin] = bornes(jour, h);
    const court = plusCourt(profil(L, () => true, a, b, debut, fin));
    if (!court) return null;
    const c = court.arr - court.dep, limite = Math.max(c + 180, c * 1.7 + 60), U = (1 << k) - 1, HL = L.map(l => mem.H.get(l.num + '|' + l.trajet));
    const forte = mem.forte(iso(jour)), sem = semaine(jour), th = tension(k), obs = [];
    mem.jours.forEach((x, e) => {
      const ouvert = (i, l) => { if (l.etat !== 'ferme') return true; const m = HL[i]; if (!m || m[e] < 0) return false; return (m[e] & U) > 0; };
      const P = profil(L, ouvert, a, b, debut, fin), v = plusCourt(P), oui = !!v && v.arr - v.dep <= limite;
      let deja = false; // déjà gratuit à la même distance du départ : cas différent du nôtre
      if (oui) { const w = plusCourt(profil(L, (i, l) => { const m = HL[i]; return l.etat === 'ouigo' || (m && m[e] >= 0 && m[e] >> k & 1); }, a, b, debut, fin)); deja = !!w && w.arr - w.dep <= limite; }
      obs.push({ e, P, oui, deja, age: -x.i, pareil: x.forte === forte, poids: parente(sem, x.sem) });
    });
    // Récence comptée à part pour les journées de même affluence : les dernières vacances restent la référence des suivantes.
    const debutClasse = Math.min(...obs.filter(o => o.pareil).map(o => o.age)), pareils = debutClasse < INF;
    for (const o of obs) o.poids *= .5 ** ((o.age - (o.pareil ? debutClasse : 0)) / DEMI_VIE) * (o.pareil || !pareils ? 1 : HORS_PERIODE);
    // Facilité du trajet : la valeur qui explique le mieux ce qui s'est passé ces jours-là (dichotomie).
    let al = 0;
    for (let pas = 8; pas > .01; pas /= 2) {
      let g = (BASE - al) / DOUTE;
      for (const o of obs) g += .5 ** (Math.min(o.age, 30) / OUBLI) * (o.deja ? .05 : 1) * (o.oui - sigm(al + PENTE * th[o.e]));
      al += g > 0 ? pas : -pas;
    }
    let s = 0, t = 0, vu = 0, n = 0;
    for (const o of obs) { const w = o.poids * (o.deja ? .1 : 1); s += o.poids * sigm(al + PENTE * th[o.e]); t += o.poids; vu += w * o.oui; n += w; }
    // Le modèle, corrigé par ce qui a vraiment été constaté les jours semblables.
    const chance = sigm(.85 * logit(borne((vu + MELANGE * s / t) / (n + MELANGE), .02)) - (forte ? .5 : .15)); // plus prudent en vacances
    // Voyages qui se sont ouverts le plus souvent : ce sont ceux à surveiller.
    const vus = new Map(), c0 = c, P1 = P => P.map(chemin);
    for (const o of obs) if (o.oui && o.poids > .01) {
      const v = tri(P1(o.P), v => gene(v, c0))[0], f = v.legs.filter(l => l.etat === 'ferme'), c = v.legs.map(l => [l.t0, l.o, l.d]).join('|'); // deux numéros pour un même train : un seul voyage
      if (f.length) { const x = vus.get(c) || { v, poids: 0 }; x.poids += o.poids * (o.deja ? .3 : 1); vus.set(c, x); }
    }
    return { chance, limite, voyages: tri([...vus.values()], x => -x.poids * Math.exp(-gene(x.v, c0) / 25)).slice(0, 2).map(x => ({ v: x.v, part: x.poids / t })), moments: mem.moments(k) };
  }

  // ---------- Pertinence ----------
  // Désagrément en euros : 6 € par heure perdue, les changements, les correspondances serrées, les horaires pénibles, les nuits sur place.
  const nuits = v => { let n = 0; for (let i = 1; i < v.legs.length; i++) { const x = v.legs[i - 1], y = v.legs[i], w = y.t0 - x.t1; if (w > 300 && Math.floor(y.t0 / J) !== Math.floor(x.t1 / J)) n += Math.floor(y.t0 / J) - Math.floor(x.t1 / J); } return n; };
  function gene(v, ref) {
    let c = 0, attente = 0;
    for (let i = 1; i < v.legs.length; i++) {
      const x = v.legs[i - 1], y = v.legs[i], w = y.t0 - x.t1, m = w - (x.lien?.t || 0);
      if (x.id === y.id) { c += 15; continue; } // deux billets dans un même train : seulement si l'économie est nette
      if (w > 300 && Math.floor(y.t0 / J) !== Math.floor(x.t1 / J)) { attente += w; continue; }
      c += 4 + (m < 10 ? 10 : m < 20 ? 5 : m < 30 ? 3 : m < 45 ? 1.5 : 0);
    }
    const d = v.t0 % J, f = v.t1 % J;
    return c + nuits(v) * 40 + 6 * Math.max(0, duree(v) - attente - ref) / 60 + (d < 345 ? 6 : 0) + (f > 1410 || f < 300 ? 8 : 0) + (v.legs[0].avant?.prix || 0);
  }
  const tri = (L, f) => L.map(x => [f(x), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  const meme = (v, w) => v.legs.length === w.legs.length && v.legs.every((l, i) => l.id === w.legs[i].id && l.o === w.legs[i].o);
  // Prix public d'un train direct ce jour-là, sinon la somme des trains du voyage.
  function valeur(a, b, v) {
    const jour = v.legs[v.legs.length - 1].jour, O = masque(a), C = masque(b), D = trains(jour).filter(l => O[l.o] && C[l.d] && l.pmin != null && l.etat !== 'ouigo'), L = D.length ? D : v.legs;
    if (L.some(l => l.pmin == null)) return null;
    return D.length ? [Math.min(...D.map(l => l.pmin)), Math.max(...D.map(l => l.pmax))] : [L.reduce((s, l) => s + l.pmin, 0), L.reduce((s, l) => s + l.pmax, 0)];
  }
  // Meilleur voyage gratuit de chaque jour du calendrier.
  function calendrier(a, b, ref, h, de = aujourdhui(), au = dates.length - 1) {
    const r = [];
    for (let i = Math.max(de, 0); i <= Math.min(au, dates.length - 1); i++) {
      const L = trains(i).filter(l => l.etat === 'libre'), e = tri(profil(L, () => true, a, b, ...bornes(i, h)).filter(e => Math.floor(e.dep / J) === i), e => gene(chemin(e), ref))[0];
      if (e) { const v = chemin(e); r.push({ jour: i, date: dates[i], v, gene: gene(v, ref) }); }
    }
    return r;
  }
  const decalage = n => n ? 13 * Math.abs(n) ** .85 : 0;

  // ---------- Conseil : tout ce qui permet de voyager gratuitement, du plus utile au moins utile ----------
  function conseil(a, b, date, h = {}) {
    const jour = dates.indexOf(date), r = { jour, gratuit: [], options: [] };
    if (jour < 0) return r;
    const [debut, fin] = bornes(jour, h), rapide = plusCourt(profil(trains(jour), () => true, a, b, debut, fin));
    let ref = rapide ? rapide.arr - rapide.dep : INF;
    const libre = journee(a, b, jour, 'gratuit', h);
    if (ref === INF && libre.length) ref = Math.min(...libre.map(duree));
    const g = tri(libre, v => gene(v, ref));
    r.gratuit = g.length ? [g[0], ...tri(g.slice(1), v => v.t0)] : [];
    r.valeur = g.length ? valeur(a, b, g[0]) : null;
    const acquis = g.length ? gene(g[0], ref) : INF;
    r.ref = ref;
    if (acquis <= 20) return r; // gratuit et confortable : rien d'autre à chercher

    const eco = journee(a, b, jour, 'eco', h);
    if (ref === INF && eco.length) r.ref = ref = Math.min(...eco.map(duree));
    const O = r.options, propose = (type, cout, x) => { if (cout < acquis - 5) O.push({ type, cout, ...x }); };
    // Payer : le meilleur compromis entre prix et temps, et le moins cher s'il fait vraiment économiser.
    const payants = eco.filter(v => v.legs.some(l => l.etat !== 'libre')), total = v => v.cout + gene(v, ref), mieux = tri(payants, total)[0], moins = tri(payants, v => v.cout + gene(v, ref) / 2)[0];
    const prix = mieux ? total(mieux) : 130;
    // Un autre jour.
    const cal = tri(calendrier(a, b, ref, h).filter(x => x.jour !== jour), x => decalage(x.jour - jour) + x.gene);
    if (cal.length) {
      const D = [cal[0], ...tri(cal.slice(1).filter(x => x.gene < 50), x => Math.abs(x.jour - jour)).slice(0, 5)];
      for (const x of D) { const v = tri(journee(a, b, x.jour, 'gratuit', h), v => gene(v, ref))[0]; if (v && gene(v, ref) < x.gene) { x.v = v; x.gene = gene(v, ref); } }
      propose('date', decalage(D[0].jour - jour) + D[0].gene, { dates: D });
    }
    // Une nuit en route : arriver le jour voulu en partant la veille, ou partir ce jour-là et arriver plus tard.
    const etapes = [jour > aujourdhui() ? plusTot(a, b, (jour - 1) * J + (h.apres || 0), jour * J + (h.avant || J)) : null, h.avant ? null : plusTot(a, b, jour * J + (h.apres || 0), (jour + 2) * J + J)]
      .filter(v => v && nuits(v) && !cal.some(x => meme(x.v, v)));
    if (etapes.length) { const v = tri(etapes, v => gene(v, ref))[0]; propose('etape', gene(v, ref), { v }); }
    // Attendre qu'une place s'ouvre.
    let c = chances(a, b, jour, h);
    if (!c || c.chance < .08) { const x = chances(a, b, jour, h, true); if (x && x.voyages.length) c = { ...x, ouigo: true }; } // avec un OUIGO à vérifier
    // Un jour voisin offre-t-il nettement plus de chances ? Utile si aucune date gratuite n'est proche.
    if (c && !c.ouigo && c.chance < .6 && !(cal.length && Math.abs(cal[0].jour - jour) < 2)) {
      c.voisins = [-1, 1, -2, 2].filter(n => jour + n > Math.max(0, aujourdhui()) && jour + n < dates.length && !cal.some(x => x.jour === jour + n))
        .map(n => ({ date: dates[jour + n], chance: chances(a, b, jour + n, h)?.chance || 0 })).filter(x => x.chance >= c.chance + .15).sort((x, y) => y.chance - x.chance).slice(0, 1);
    }
    if (c && c.chance >= .08 && c.voyages.length) propose('attendre', c.chance * gene(c.voyages[0].v, ref) + (1 - c.chance) * prix * 1.2 + 4, c);
    // OUIGO : peut-être gratuit, la vérification prend une minute.
    const og = tri(journee(a, b, jour, 'ouigo', h).filter(v => v.legs.some(l => l.etat === 'ouigo')), v => gene(v, ref))[0];
    if (mieux) {
      const V = [mieux, ...(moins !== mieux && moins.cout < mieux.cout - 10 ? [moins] : [])].filter(v => !og || !meme(v, og));
      if (V.length) propose('payant', V[0] === mieux ? prix : total(V[0]), { voyages: V });
    }
    if (og) propose('ouigo', .35 * gene(og, ref) + .65 * Math.min(prix, ...O.map(o => o.cout)) + 1, { v: og });
    O.sort((x, y) => x.cout - y.cout);
    // Ce qui est bien moins intéressant que le reste n'est pas montré, sauf s'il ne reste rien d'autre.
    r.options = O.filter((x, i) => !i || x.cout < 115 || (x.type === 'payant' && !O.some(y => y !== x && y.type === 'payant')));
    return r;
  }

  // Aller-retour : le conseil de chaque sens, et les dates voisines où tout est gratuit.
  function allerRetour(a, b, aller, retour, h1 = {}, h2 = {}) {
    const r = { aller: conseil(a, b, aller, h1), combos: [] }, i = r.aller.jour;
    if (aller === retour && i >= 0) { // dans la journée : repartir après être arrivé, sans repasser à 0 € par une ville déjà utilisée
      const suite = v => ({ ...h2, apres: Math.max(h2.apres || 0, v.t1 - i * J + 45), pris: new Set(v.legs.filter(l => l.etat !== 'ter').map(cleVille)) });
      // L'aller qui arrive le plus tôt, parmi ceux qui laissent un retour gratuit.
      const bon = tri(r.aller.gratuit, v => v.t1).find(v => journee(b, a, i, 'gratuit', suite(v)).length);
      if (bon) r.aller.gratuit = [bon, ...r.aller.gratuit.filter(v => v !== bon)];
      const o = r.aller.options.find(o => o.type === 'ouigo' || o.type === 'attendre' || o.type === 'payant'), v = r.aller.gratuit[0] || (o && (o.v || o.voyages[0].v || o.voyages[0]));
      if (v) h2 = suite(v);
    }
    r.retour = conseil(b, a, retour, h2);
    const j = r.retour.jour;
    if (i < 0 || j < 0) return r;
    if (!(r.aller.gratuit.length && r.retour.gratuit.length)) {
      const A = calendrier(a, b, r.aller.ref, h1, i - 3, i + 3), B = calendrier(b, a, r.retour.ref, h2, j - 3, j + 3);
      for (const x of A) for (const y of B) if (y.v.t0 > x.v.t1 + 120 && x.gene < 70 && y.gene < 70 && !(x.jour === y.jour && x.v.legs.some(l => y.v.legs.some(m => cleVille(l) === cleVille(m))))) r.combos.push({ aller: x, retour: y, cout: decalage(x.jour - i) + decalage(y.jour - j) + x.gene + y.gene + 6 * Math.abs(y.jour - x.jour - j + i) });
      r.combos = tri(r.combos, x => x.cout).slice(0, 3);
    }
    return r;
  }

  // Où aller gratuitement ce jour-là, et avec un retour gratuit si une date de retour est donnée.
  const GRANDES = ['Paris', 'Lyon', 'Lille', 'Marseille', 'Montpellier', 'Avignon', 'Valence', 'Nîmes', 'Besançon', 'Mâcon', 'Belfort', 'Aix-en-Provence', 'Toulouse', 'Bordeaux', 'Nice', 'Saint-Étienne', 'Clermont-Ferrand'];
  const ville = new Array(N), poids = new Float64Array(N);
  for (const v of GRANDES) for (const g of gares(v)) ville[g] = v;
  const cleVille = l => l.jour + '|' + (ville[l.o] || G[l.o][0]);
  for (const [, t, , , run] of p.trains) for (let b = run; b; b = Math.floor(b / 2)) if (b % 2) poids[T[t][1]]++;
  function partout(a, date, retour, h1 = {}, h2 = {}) {
    const jour = dates.indexOf(date), O = masque(a), pres = approche(a), L = trains(jour).filter(l => l.etat === 'libre'), [t0, fin] = bornes(jour, h1);
    const arr = new Float64Array(N).fill(INF), pret = new Float64Array(N).fill(INF), k = new Uint8Array(N), dep = new Float64Array(N), der = new Array(N);
    for (const l of L) if (!O[l.d] && l.t1 < arr[l.d] && l.t1 <= fin) {
      const m = pres[l.o], direct = m && l.t0 - m.t >= t0;
      if (!direct && !(pret[l.o] <= l.t0 && der[l.o] !== l.id && k[l.o] < TRAINS_MAX)) continue;
      const n = direct ? 1 : k[l.o] + 1, d = direct ? l.t0 - m.t : dep[l.o];
      arr[l.d] = l.t1; pret[l.d] = l.t1 + 15; k[l.d] = n; dep[l.d] = d; der[l.d] = l.id;
      for (const x of liens[l.d]) if (!O[x.a] && pret[x.a] > l.t1 + x.t + 3) { pret[x.a] = l.t1 + x.t + 3; k[x.a] = n; dep[x.a] = d; der[x.a] = l.id; }
    }
    let R = null;
    if (retour) { const j = dates.indexOf(retour), B = trains(j).filter(l => l.etat === 'libre'); R = profil(B, () => true, [], a, ...bornes(j, h2)).gares; }
    const villes = new Map(), chef = a[0];
    for (let g = 0; g < N; g++) if (arr[g] < INF) {
      const x = { nom: ville[g] || G[g][0], trains: k[g], duree: arr[g] - dep[g], poids: poids[g], km: km(chef, g) };
      if (R) { const s = [g, ...liens[g].filter(l => l.type === 'à pied').map(l => l.a)].flatMap(i => R[i] || []).filter(e => e.dep > arr[g] + 120), e = plusCourt(s); if (!e || (date === retour && (e.n > 1 || k[g] > 1))) continue; x.retour = { trains: e.n, duree: e.arr - e.dep }; }
      const y = villes.get(x.nom);
      if (y) { x.poids += y.poids; y.poids = x.poids; }
      if (!y || x.duree < y.duree) villes.set(x.nom, x);
    }
    // Les grandes villes d'abord ; un trajet lent pour sa distance recule dans la liste.
    return tri([...villes.values()], x => -x.poids * Math.min(1, x.km / Math.max(30, x.duree + (x.retour?.duree || x.duree)) / 1.1));
  }

  // Noms proposés à la saisie : les villes qui ont plusieurs gares, puis toutes les gares, celles desservies par MAX d'abord.
  function villes() {
    const v = GRANDES, r = G.map((g, i) => [g[0], g[3]]).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'fr')).map(x => x[0]);
    return [...new Set([...v.filter(x => gares(x).length), ...r])];
  }

  return { maj: p.maj, releve: p.releve, heure: p.heure, dates, villes, nom: i => G[i][0], REDUCTION, gares, proches, ajoute, ajouteMemoire, journee, conseil, allerRetour, chances, calendrier, partout, duree, nuits, gene, valeur, cleVille,
    prixTer: l => prixTer(l.o, l.d), date: t => iso(Math.floor(t / J)), memoire: () => mem };
}
if (typeof module !== 'undefined') module.exports = Moteur;
