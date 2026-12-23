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
      for (const [num, car, pr, dep0, bits] of ter.courses) if (bit(bits, i + (p.ecoules || 0))) {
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
  const prixTer0 = d => 1.5 + d * .21, prixTer = (a, b) => prixTer0(km(a, b)); // estimation, proche des anciens tarifs kilométriques
  const COUTS = {
    gratuit: l => l.etat === 'libre' ? 0 : INF,
    ouigo: l => l.etat === 'libre' ? 0 : l.etat === 'ouigo' ? 10 : INF,
    eco: l => l.etat === 'libre' ? 0 : prixTrain(l),
  };

  // ---------- Besoin du voyageur ----------
  // budget : null (0 € d'abord), 0 (0 € obligatoire), 50, 100 ou 150 (prix maximum). temps : null, 'presse' ou 'large'. souple : dates voisines bienvenues.
  // On traduit le besoin en euros : ce que coûtent une heure perdue, un changement, une nuit en route, un jour de décalage.
  const NORMAL = { heure: 6, chgt: 4, nuit: 40, jour: 13 };
  function reglage(h) {
    const P = { ...NORMAL };
    if (h.budget === 0) P.heure = 4;
    if (h.budget >= 100) P.heure = h.budget >= 150 ? 14 : 10;
    if (h.temps === 'presse') Object.assign(P, { heure: Math.max(25, P.heure), chgt: 6, nuit: 160, jour: 45 });
    if (h.temps === 'large') Object.assign(P, { heure: 1.5, chgt: 2, nuit: 12 });
    if (h.souple) P.jour = 4;
    return P;
  }

  // ---------- Recherche détaillée sur une journée ----------
  // Tous les compromis entre départ tardif, arrivée tôt, coût et nombre de trains.
  // h.apres et h.avant : heures limites de départ et d'arrivée, en minutes. h.pris : départs déjà utilisés (« jour|ville »). h.plafond : prix maximum. Pas de nuit d'attente.
  function journee(a, b, jour, mode, h = {}, maxTer = 2) {
    const debut = Math.max(jour * J + (h.apres || 0), maintenant() + 10), fin = Math.min(jour * J + J + 720, h.avant ? jour * J + h.avant : INF);
    const cout = COUTS[mode], eco = mode === 'eco', avecTer = eco && ter, P = h.P || NORMAL, plafond = h.plafond || 400;
    const cible = masque(b), origine = masque(a), pres = approche(a), sacs = new Array(N), but = [];
    const domine = (s, e) => { // vrai si une étiquette du sac fait au moins aussi bien
      for (const x of s) if (x.t <= e.t && x.s >= e.s && x.c <= e.c + .01 && (x.k <= e.k || x.c < e.c - 12)) return true;
      return false;
    };
    const range = (s, e) => { let n = 0; for (const x of s) if (!(e.t <= x.t && e.s >= x.s && e.c <= x.c + .01 && e.k <= x.k)) s[n++] = x; s.length = n; s.push(e); };
    // Recherche payante : on abandonne ce qui coûtera forcément bien plus que la meilleure solution déjà trouvée.
    const total = e => e.c + (e.t - e.s) / 60 * P.heure + P.chgt * e.k, reste = eco ? G.map((_, g) => km(g, b[0]) / 300 * P.heure) : null, tolere = 25 + P.heure * 2;
    let borneMax = INF;
    const pose = (g, e) => {
      if (e.t > fin || e.c > plafond || domine(but, e) || (eco && total(e) + reste[g] > borneMax)) return;
      if (cible[g]) { if (eco) borneMax = Math.min(borneMax, total(e) + tolere); return range(but, e); }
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
    const k = Math.min(jour, 14), L0 = trains(jour).filter(l => (ouigo || l.etat !== 'ouigo') && !(h.pris && h.pris.has(cleVille(l)))), [debut, fin] = bornes(jour, h);
    const court = plusCourt(profil(L0, () => true, a, b, debut, fin));
    if (!court) return null;
    const c = court.arr - court.dep, limite = h.temps === 'presse' ? Math.max(c + 45, c * 1.25 + 20) : h.temps === 'large' ? Math.max(c + 600, c * 3) : Math.max(c + 180, c * 1.7 + 60), U = (1 << k) - 1;
    // Un train trop à l'écart ne peut pas servir dans le temps admis : on l'ignore, le calcul est bien plus rapide.
    const large = limite / 60 * 250 + 60, utile = g => { let x = INF, y = INF; for (const i of a) x = Math.min(x, km(i, g)); for (const i of b) y = Math.min(y, km(g, i)); return x + y <= large; }, bon = new Int8Array(N);
    const garde = g => bon[g] ? bon[g] > 0 : (bon[g] = utile(g) ? 1 : -1) > 0, L = L0.filter(l => garde(l.o) && garde(l.d)), HL = L.map(l => mem.H.get(l.num + '|' + l.trajet));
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
  // Désagrément en euros : heures perdues, changements, correspondances serrées, horaires pénibles, nuits en route.
  const nuits = v => { let n = 0; for (let i = 1; i < v.legs.length; i++) { const x = v.legs[i - 1], y = v.legs[i], w = y.t0 - x.t1; if (w > 300 && Math.floor(y.t0 / J) !== Math.floor(x.t1 / J)) n += Math.floor(y.t0 / J) - Math.floor(x.t1 / J); } return n; };
  function gene(v, ref, P = NORMAL) {
    let c = 0, attente = 0;
    for (let i = 1; i < v.legs.length; i++) {
      const x = v.legs[i - 1], y = v.legs[i], w = y.t0 - x.t1, m = w - (x.lien?.t || 0);
      if (x.id === y.id) { c += 15; continue; } // deux billets dans un même train : seulement si l'économie est nette
      if (w > 300 && Math.floor(y.t0 / J) !== Math.floor(x.t1 / J)) { attente += w; continue; }
      c += P.chgt + (m < 10 ? 10 : m < 20 ? 5 : m < 30 ? 3 : m < 45 ? 1.5 : 0);
    }
    const d = v.t0 % J, f = v.t1 % J;
    return c + nuits(v) * P.nuit + P.heure * Math.max(0, duree(v) - attente - ref) / 60 + (d < 345 ? 6 : 0) + (f > 1410 || f < 300 ? 8 : 0) + (v.legs[0].avant?.prix || 0);
  }
  const tri = (L, f) => L.map(x => [f(x), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  const meme = (v, w) => v.legs.length === w.legs.length && v.legs.every((l, i) => l.id === w.legs[i].id && l.o === w.legs[i].o);
  // Prix public d'un train direct ce jour-là, sinon la somme des trains du voyage.
  function valeur(a, b, v) {
    const jour = v.legs[v.legs.length - 1].jour, O = masque(a), C = masque(b), D = trains(jour).filter(l => O[l.o] && C[l.d] && l.pmin != null && l.etat !== 'ouigo'), L = D.length ? D : v.legs;
    if (L.some(l => l.pmin == null)) return null;
    return D.length ? [Math.min(...D.map(l => l.pmin)), Math.max(...D.map(l => l.pmax))] : [L.reduce((s, l) => s + l.pmin, 0), L.reduce((s, l) => s + l.pmax, 0)];
  }
  const libresDu = i => trains(i).filter(l => l.etat === 'libre');
  // Meilleur voyage gratuit de chaque jour du calendrier.
  function calendrier(a, b, ref, h, de = aujourdhui(), au = dates.length - 1) {
    const r = [], P = h.P || NORMAL;
    for (let i = Math.max(de, 0); i <= Math.min(au, dates.length - 1); i++) {
      const e = tri(profil(libresDu(i), () => true, a, b, ...bornes(i, h)).filter(e => Math.floor(e.dep / J) === i), e => gene(chemin(e), ref, P))[0];
      if (e) { const v = chemin(e); r.push({ jour: i, date: dates[i], v, gene: gene(v, ref, P) }); }
    }
    return r;
  }
  const decalage = (n, P = NORMAL) => n ? P.jour * Math.abs(n) ** .85 : 0;

  // Toutes les gares qu'on peut atteindre à 0 € depuis a, un jour donné : arrivée la plus tôt, départ, nombre de trains.
  function atteint(a, jour, h = {}) {
    const O = masque(a), pres = approche(a), [t0, fin] = bornes(jour, h);
    const arr = new Float64Array(N).fill(INF), pret = new Float64Array(N).fill(INF), k = new Uint8Array(N), dep = new Float64Array(N), der = new Array(N);
    for (const l of libresDu(jour)) if (!O[l.d] && l.t1 < arr[l.d] && l.t1 <= fin) {
      const m = pres[l.o], direct = m && l.t0 - m.t >= t0;
      if (!direct && !(pret[l.o] <= l.t0 && der[l.o] !== l.id && k[l.o] < TRAINS_MAX)) continue;
      const n = direct ? 1 : k[l.o] + 1, d = direct ? l.t0 - m.t : dep[l.o];
      arr[l.d] = l.t1; pret[l.d] = l.t1 + 15; k[l.d] = n; dep[l.d] = d; der[l.d] = l.id;
      for (const x of liens[l.d]) if (!O[x.a] && pret[x.a] > l.t1 + x.t + 3) { pret[x.a] = l.t1 + x.t + 3; k[x.a] = n; dep[x.a] = d; der[x.a] = l.id; }
    }
    return { arr, dep, k };
  }

  // Au plus près : arriver à 0 € dans une gare voisine de l'arrivée, ou partir à 0 € d'une gare voisine du départ.
  function auPlusPres(a, b, jour, h, ref, rayon = 110, part = .45) {
    const P = h.P || NORMAL, max = Math.min(rayon, km(a[0], b[0]) * part), [debut, fin] = bornes(jour, h), F = atteint(a, jour, h), R = profil(libresDu(jour), () => true, [], b, debut, fin).gares, C = [];
    const fini = d => prixTer0(d) + d / 60 * P.heure + 8; // finir le trajet autrement : prix et temps d'un TER
    for (let g = 0; g < N; g++) {
      const x = km(g, b[0]), y = km(g, a[0]);
      if (F.arr[g] < INF && x <= max && x > 3) C.push({ g, sens: 'arrivee', km: x, cout: fini(x) + P.heure * Math.max(0, F.arr[g] - F.dep[g] - ref) / 60 + P.chgt * (F.k[g] - 1) });
      if (R[g] && y <= max && y > 3) { const e = plusCourt(R[g]); if (e) C.push({ g, sens: 'depart', km: y, cout: fini(y) + P.heure * Math.max(0, e.arr - e.dep - ref) / 60 + P.chgt * (e.n - 1) }); }
    }
    for (const x of tri(C, x => x.cout).slice(0, 4)) {
      const V = x.sens === 'arrivee' ? journee(a, [x.g], jour, 'gratuit', h) : journee([x.g], b, jour, 'gratuit', h), v = tri(V, v => gene(v, ref, P))[0];
      if (v) return { v, sens: x.sens, gare: x.g, km: Math.round(x.km * 1.2), prix: Math.round(prixTer0(x.km)), cout: fini(x.km) + gene(v, ref, P) };
    }
    return null;
  }

  // ---------- Conseil : les solutions qui correspondent au besoin, de la meilleure à la moins bonne, et quoi faire ----------
  const estPaye = v => v.legs.some(l => l.etat !== 'libre');
  function conseil(a, b, date, besoin = {}) {
    const P = reglage(besoin), h = { ...besoin, P }, jour = dates.indexOf(date), r = { jour, ref: INF, gratuit: [], solutions: [], plan: [], valeur: null };
    if (jour < 0) return r;
    const [debut, fin] = bornes(jour, h), rapide = plusCourt(profil(trains(jour), () => true, a, b, debut, fin)), libre = journee(a, b, jour, 'gratuit', h);
    let ref = rapide ? rapide.arr - rapide.dep : libre.length ? Math.min(...libre.map(duree)) : INF;
    const zero = h.budget === 0, G0 = v => gene(v, ref, P), S = r.solutions, met = (type, cout, x) => S.push({ type, cout, ...x });
    const g = tri(libre, G0), acquis = g.length ? G0(g[0]) : INF, confort = acquis <= 20;
    r.gratuit = g.length ? [g[0], ...tri(g.slice(1), v => v.t0)] : [];
    if (g.length) { r.valeur = valeur(a, b, g[0]); met('gratuit', acquis, { voyages: r.gratuit }); }

    // Billets payants, dans le budget si possible.
    let payants = [];
    if (!confort) {
      payants = journee(a, b, jour, 'eco', h).filter(estPaye);
      if (h.budget > 0 && payants.length) { // dans le budget, quitte à chercher des trajets plus lents
        const L = payants.filter(v => v.cout <= h.budget), M = L.length ? L : journee(a, b, jour, 'eco', { ...h, plafond: h.budget }).filter(estPaye);
        if (M.length) payants = M; else r.hors = true;
      }
      if (ref === INF && payants.length) ref = Math.min(...payants.map(duree));
    }
    r.ref = ref;
    const total = v => v.cout + G0(v), mieux = tri(payants, total)[0], moins = tri(payants, v => v.cout + G0(v) / 2)[0], vite = tri(payants, v => duree(v) + v.cout / 10)[0], prix = mieux ? total(mieux) : 130;

    // Un autre jour, à 0 €.
    const cal = tri(calendrier(a, b, ref === INF ? 0 : ref, h).filter(x => x.jour !== jour), x => decalage(x.jour - jour, P) + x.gene);
    if (cal.length) {
      const D = [cal[0], ...tri(cal.slice(1).filter(x => x.gene < 50 + P.nuit / 4), x => Math.abs(x.jour - jour)).slice(0, 6)];
      for (const x of D) { const v = tri(journee(a, b, x.jour, 'gratuit', h), G0)[0]; if (v && ref < INF && G0(v) < x.gene) { x.v = v; x.gene = G0(v); } }
      met('date', decalage(D[0].jour - jour, P) + D[0].gene, { dates: D });
    }
    let c = null, og = null;
    if (!confort) {
      // Une nuit en route : arriver le jour voulu en partant la veille, ou partir ce jour-là et arriver plus tard.
      const etapes = [jour > aujourdhui() ? plusTot(a, b, (jour - 1) * J + (h.apres || 0), jour * J + (h.avant || J)) : null, h.avant ? null : plusTot(a, b, jour * J + (h.apres || 0), (jour + (h.temps === 'large' ? 4 : 3)) * J)]
        .filter(v => v && nuits(v) && !cal.some(x => meme(x.v, v)));
      if (etapes.length) { const v = tri(etapes, G0)[0]; met('etape', G0(v), { v }); }
      // Une gare voisine, à 0 €.
      if (!g.length || acquis > 60) { const q = ref === INF ? 0 : ref, x = auPlusPres(a, b, jour, h, q); if (x) met('proche', x.cout, x); }
      // Attendre qu'une place s'ouvre, au besoin avec un OUIGO à vérifier.
      c = chances(a, b, jour, h);
      if (!c || c.chance < .08) { const x = chances(a, b, jour, h, true); if (x && x.voyages.length) c = { ...x, ouigo: true }; }
      const echec = zero ? Math.min(90, ...S.map(x => x.cout + 10)) : prix * 1.2, p0 = c ? c.chance : 0;
      if (c && p0 >= .08 && c.voyages.length) met('attendre', p0 * G0(c.voyages[0].v) + (1 - p0) * echec + 4, c);
      // Une gare voisine a-t-elle nettement plus de chances de s'ouvrir ? On finit alors le trajet autrement.
      if ((!c || c.ouigo || p0 < .55) && ref < INF) {
        const rayon = Math.min(zero || h.temps === 'large' ? 95 : 65, km(a[0], b[0]) * .4), voisines = x => G.flatMap((_, g) => poids[g] > 60 && !x.includes(g) && km(g, x[0]) <= rayon ? [g] : []);
        const L = [['arrivee', a, voisines(b), b], ['depart', voisines(a), b, a]].map(([sens, x, y, but]) => {
          const q = x.length && y.length ? chances(x, y, jour, h) : null, v = q && q.voyages.length ? q.voyages[0].v : null;
          if (!v || q.chance < Math.max(.2, p0 + .15)) return null;
          const z = v.legs[v.legs.length - 1], gare = sens === 'arrivee' ? z.lien?.a ?? z.d : v.legs[0].avant ? v.legs[0].avant.a : v.legs[0].o, d = km(gare, but[0]);
          return { ...q, sens, gare, km: Math.round(d * 1.2), prix: Math.round(prixTer0(d)), cout: q.chance * (G0(v) + prixTer0(d) + d / 60 * P.heure + 8) + (1 - q.chance) * echec + 6 };
        }).filter(Boolean);
        if (L.length) { const { cout, ...x } = tri(L, x => x.cout)[0]; met('attendreproche', cout, x); }
      }
      // 0 € obligatoire et toujours rien : le point gratuit le plus proche, même loin, ce jour-là ou un jour voisin.
      if (zero && !S.length) for (const n of [0, 1, -1, 2, -2, 3, -3]) {
        if (jour + n < aujourdhui() || jour + n >= dates.length) continue;
        const x = auPlusPres(a, b, jour + n, h, ref === INF ? 0 : ref, 320, .8);
        if (x) { met('proche', x.cout, { ...x, date: dates[jour + n], jour: jour + n }); break; }
      }
      // OUIGO : peut-être gratuit, la vérification prend une minute.
      og = tri(journee(a, b, jour, 'ouigo', h).filter(v => v.legs.some(l => l.etat === 'ouigo')), G0)[0];
      if (mieux) {
        const V = [mieux];
        for (const v of [moins, vite]) if (v && !V.some(w => meme(v, w)) && (v.cout < mieux.cout - 10 || duree(v) < duree(mieux) - 25)) V.push(v);
        const W = V.filter(v => !og || !meme(v, og));
        if (zero) r.secours = moins;
        else if (W.length) met('payant', total(W[0]) + (r.hors ? 40 : 0), { voyages: W, hors: r.hors });
        // Rien dans le budget ce jour-là : le jour le plus proche où ça rentre.
        if (r.hors) for (const n of [1, -1, 2, -2]) {
          if (jour + n < aujourdhui() || jour + n >= dates.length) continue;
          const v = tri(journee(a, b, jour + n, 'eco', { ...h, plafond: h.budget }).filter(estPaye), total)[0];
          if (v) { met('datepaye', total(v) + decalage(n, P), { v, date: dates[jour + n], jour: jour + n }); break; }
        }
      }
      // Aucun train ce jour-là, à aucun prix : le premier jour voisin où il y en a.
      if (!mieux && !zero && !g.length) for (const n of [1, -1, 2, -2, 3]) {
        if (jour + n < aujourdhui() || jour + n >= dates.length) continue;
        const v = tri(journee(a, b, jour + n, 'eco', h).filter(estPaye), v => v.cout + gene(v, 0, P))[0];
        if (v) { met('datepaye', 60 + decalage(n, P), { v, date: dates[jour + n], jour: jour + n }); break; }
      }
      if (og) met('ouigo', .35 * G0(og) + .65 * Math.min(prix, ...S.map(o => o.cout)) + 1, { v: og });
    }
    S.sort((x, y) => x.cout - y.cout);
    // Sans budget ni urgence, le gratuit du jour passe toujours en premier.
    if (g.length && !(h.budget > 0) && h.temps !== 'presse') S.unshift(...S.splice(S.findIndex(x => x.type === 'gratuit'), 1));
    // Ce qui est bien moins intéressant que le reste n'est pas montré, sauf si c'est le seul choix de son genre.
    const seuil = Math.max(zero || h.temps === 'large' ? 170 : 115, S.length ? S[0].cout + 40 : 0);
    r.solutions = S.filter((x, i) => !i || x.cout < seuil || (x.type === 'payant' && !S.some(y => y.type === 'payant' && y !== x)) || (zero && i < 3));
    r.plan = planifie(r, h, jour, payants, total);
    return r;
  }

  // Quoi faire, étape par étape. Au plus une solution de sécurité : on n'invite jamais à garder deux trajets concurrents.
  function planifie(r, h, jour, payants, total) {
    const S = r.solutions, de = t => S.find(x => x.type === t), og = de('ouigo'), att = S.find(x => x.type === 'attendre' || x.type === 'attendreproche'), base = S.find(x => x.type !== 'ouigo'), plan = [], pousse = (quoi, x) => plan.push({ quoi, ...x });
    const ouvre = att && att.chance >= .15 ? att : null;
    if (og && (!base || base.type !== 'gratuit' || S[0] === og)) pousse('ouigo', { v: og.v });
    // Billet payant remboursable (TGV INOUI, Intercités) : il protège pendant qu'on attend une place à 0 €.
    const filet = h.budget === 0 ? null : tri(payants.filter(v => v.legs.every(l => l.etat === 'libre' || l.etat === 'ferme') && !(h.budget > 0 && v.cout > h.budget)), total)[0], frais = filet ? 19 * filet.legs.filter(l => l.etat === 'ferme').length : 0;
    const rentable = filet && filet.cout > frais + 8;
    if (!base) { if (!og) pousse('rien'); }
    else if (base.type === 'gratuit' || base.type === 'etape' || base.type === 'date' || base.type === 'proche') {
      const v = base.v || (base.dates ? base.dates[0].v : base.voyages[0]);
      pousse('reserver', { v, type: base.type, sol: base });
      if (base.type === 'proche') pousse('finir', { sol: base });
      pousse('confirmer', { v });
      if (base.type !== 'gratuit' && ouvre) pousse('tenter', { att: ouvre, annuler: true });
    } else if (base.type === 'attendre' || base.type === 'attendreproche') {
      const x = att.voyages[0], sur = S.find(y => y.type === 'etape' || (y.type === 'date' && Math.abs(y.dates[0].jour - jour) <= (h.budget === 0 ? 30 : 2)) || y.type === 'gratuit');
      if (x.part >= .2 && x.v.legs.some(l => l.etat === 'libre')) pousse('partiel', { v: x.v });
      if (sur) pousse('securiser', { v: sur.v || (sur.dates ? sur.dates[0].v : sur.voyages[0]), type: sur.type });
      else if (rentable) pousse('filet', { v: filet, frais });
      pousse('tenter', { att, annuler: !!sur, frais: !sur && rentable ? frais : 0 });
      if (att.type === 'attendreproche') pousse('finir', { sol: att });
      if (!sur && !rentable) { const y = de('payant'); if (y) pousse('sinon', { v: y.voyages[0] }); else if (r.secours) pousse('sinon', { v: r.secours }); }
    } else {
      const v = base.v || base.voyages[0], rembourse = v.legs.every(l => l.etat === 'libre' || l.etat === 'ferme'), n = 19 * v.legs.filter(l => l.etat === 'ferme').length;
      pousse('payer', { v, hors: base.hors, date: base.type === 'datepaye' ? base.date : null });
      if (ouvre) pousse('tenter', { att: ouvre, frais: rembourse && v.cout > n + 8 ? n : 0, paye: true });
    }
    // 0 € obligatoire et rien de sûr ce jour-là : on donne quand même le prix du dernier recours.
    if (h.budget === 0 && !r.gratuit.length && r.secours && !plan.some(x => x.quoi === 'sinon')) pousse('sinon', { v: r.secours });
    return plan;
  }

  // Aller-retour : le conseil de chaque sens, et les dates voisines où tout est gratuit.
  const principal = r => { for (const x of r.solutions) if (!['date', 'etape', 'proche', 'attendreproche', 'datepaye'].includes(x.type)) return x.v || x.voyages[0].v || x.voyages[0]; return null; };
  function allerRetour(a, b, aller, retour, h1 = {}, h2 = {}) {
    const r = { aller: conseil(a, b, aller, h1), combos: [] }, i = r.aller.jour;
    if (i >= 0) {
      // Pas de second départ à 0 € d'une même ville le même jour ; dans la journée, on repart après être arrivé.
      const suite = v => ({ ...h2, pris: new Set(v.legs.filter(l => l.etat !== 'ter').map(cleVille)), apres: aller === retour ? Math.max(h2.apres || 0, v.t1 - i * J + 45) : h2.apres });
      // Dans la journée : l'aller qui arrive le plus tôt, parmi ceux qui laissent un retour gratuit.
      const bon = aller === retour && tri(r.aller.gratuit, v => v.t1).find(v => journee(b, a, i, 'gratuit', suite(v)).length);
      if (bon) r.aller.gratuit.unshift(...r.aller.gratuit.splice(r.aller.gratuit.indexOf(bon), 1));
      const v = r.aller.gratuit[0] || principal(r.aller);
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

  // Étape choisie : de a jusqu'à v, puis de v à b le jour voulu. Propose les jours où la suite est à 0 €.
  function passePar(a, v, b, date, suite, h1 = {}, h2 = {}) {
    const r = { debut: conseil(a, v, date, { ...h1, avant: 0 }), jours: [] }, i = r.debut.jour;
    if (i < 0) return r;
    const x = r.debut.gratuit[0] || principal(r.debut), arrive = x ? x.t1 : i * J + 720;
    r.jours = calendrier(v, b, 0, { ...h1, apres: 0 }, i, i + 4).filter(y => y.v.t0 >= arrive + 120);
    const j = suite && dates.indexOf(suite) >= i ? dates.indexOf(suite) : r.jours.length ? r.jours[0].jour : Math.min(dates.length - 1, i + 1);
    const pris = j === i && x ? new Set(x.legs.filter(l => l.etat !== 'ter').map(cleVille)) : null;
    r.date = dates[j];
    r.sejour = null;
    r.fin = conseil(v, b, dates[j], { ...h2, apres: j === i ? Math.max(h2.apres || 0, arrive - i * J + 120) : h2.apres, pris });
    const y = r.fin.gratuit[0] || principal(r.fin);
    if (x && y) r.sejour = y.t0 - x.t1;
    return r;
  }

  // Villes où s'arrêter entre a et b, à 0 € de bout en bout, avec au moins 3 h sur place.
  function escales(a, b, date, h = {}) {
    const jour = dates.indexOf(date), F = atteint(a, jour, h), O = masque(a), C = masque(b), nom = g => ville[g] || G[g][0], exclu = new Set([...a, ...b].map(nom)), vues = new Map();
    for (let j = jour; j <= jour + 2 && j < dates.length; j++) {
      const R = profil(libresDu(j), () => true, [], b, j * J, j * J + J + 240).gares;
      for (let g = 0; g < N; g++) if (F.arr[g] < INF && R[g] && !O[g] && !C[g] && !exclu.has(nom(g))) for (const e of R[g]) {
        const sejour = e.dep - F.arr[g];
        if (sejour < 180 || sejour > 2.6 * J || F.k[g] + e.n > TRAINS_MAX) continue;
        const x = { nom: nom(g), sejour, date: dates[j], nuits: j - jour, poids: poids[g], cout: (F.arr[g] - F.dep[g] + e.arr - e.dep) / 60 + 3 * (j - jour) + (sejour < 300 ? 2 : 0) }, y = vues.get(x.nom);
        if (!y || x.cout < y.cout) vues.set(x.nom, x);
      }
    }
    return tri([...vues.values()], x => x.cout - 4 * Math.log(1 + x.poids)).slice(0, 8);
  }

  // Les jours autour d'une date : 0 € tout de suite, ou chance qu'une place s'ouvre.
  function autour(a, b, date, besoin = {}, n = 3) {
    const h = { ...besoin, P: reglage(besoin) }, jour = dates.indexOf(date), r = [];
    for (let i = Math.max(aujourdhui(), jour - n, 0); i <= Math.min(dates.length - 1, jour + n); i++) {
      const e = plusCourt(profil(libresDu(i), () => true, a, b, ...bornes(i, h)));
      r.push({ date: dates[i], duree: e ? e.arr - e.dep : null, chance: e ? null : chances(a, b, i, h)?.chance ?? null });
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
    const { arr, dep, k } = atteint(a, dates.indexOf(date), h1);
    let R = null;
    if (retour) { const j = dates.indexOf(retour); R = profil(libresDu(j), () => true, [], a, ...bornes(j, h2)).gares; }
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

  return { maj: p.maj, releve: p.releve, heure: p.heure, dates, villes, nom: i => G[i][0], REDUCTION, gares, proches, ajoute, ajouteMemoire, journee, conseil, allerRetour, passePar, escales, autour, chances, calendrier, partout, duree, nuits, gene, valeur, cleVille,
    prixTer: l => prixTer(l.o, l.d), date: t => iso(Math.floor(t / J)), memoire: () => mem };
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
