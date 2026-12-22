// Moteur de recherche. Fonctionne entièrement dans le navigateur, sans dépendance.
// Temps : minutes depuis minuit du premier jour du relevé.
function Moteur(p) {
  const J = 1440, TRAINS_MAX = 6, REDUCTION = .7; // -30 % MAX JEUNE sur TGV INOUI et Intercités
  const G = p.gares, N = G.length, dates = p.dates;
  const uic = new Map(G.map((g, i) => [g[4], i]));

  // ---------- Gares ----------
  const norme = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()
    .replace(/\bSAINT\b/g, 'ST').replace(/\bSAINTE\b/g, 'STE');
  const cles = G.map(g => norme(g[0]));
  const km = (a, b) => {
    const r = Math.PI / 180, x = Math.sin((G[b][1] - G[a][1]) * r / 2) ** 2 + Math.cos(G[a][1] * r) * Math.cos(G[b][1] * r) * Math.sin((G[b][2] - G[a][2]) * r / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(x));
  };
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

  // ---------- Liaisons entre gares d'une même ville ----------
  const liens = Array.from({ length: N }, () => []);
  const lie = (a, b, t, type) => { if (a !== undefined && b !== undefined && a !== b && !liens[a].some(x => x.a === b)) { liens[a].push({ a: b, t, type }); liens[b].push({ a, t, type }); } };
  for (const [a, b, t] of p.pieds) lie(a, b, Math.max(t, 15), 'à pied');
  const paris = ['87271007', '87113001', '87686006', '87391003', '87391102', '87547000', '87384008', '87686667'].map(u => uic.get(u));
  for (const a of paris) {
    for (const b of paris) lie(a, b, 60, 'en métro');
    for (const u of ['87111849', '87271494', '87393702']) lie(a, uic.get(u), 85, 'en RER');
  }
  lie(uic.get('87723197'), uic.get('87722025'), 40, 'en métro');
  lie(uic.get('87773002'), uic.get('87688887'), 50, 'en tram');

  // ---------- Trains ----------
  const bit = (b, i) => Math.floor(b / 2 ** i) % 2 === 1;
  const T = p.trajets, maintenant = () => { const n = new Date(); return (Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - Date.parse(dates[0] + 'T00:00Z')) / 6e4 + n.getHours() * 60 + n.getMinutes(); };
  const TRANCHES = [1, 2, 3, 7, 14, 30];
  // Trains MAX d'un jour, triés par heure. etat : 'libre' (place à 0 € vue), 'ouigo' (places non publiées), 'ferme'.
  const cacheM = new Map();
  function trains(i) {
    if (i < 0 || i >= dates.length) return [];
    if (!cacheM.has(i)) {
      const reste = i - Math.floor(maintenant() / J), tr = TRANCHES.findIndex(k => reste <= k), r = [];
      for (const [num, t, dep, arr, run, open, ch] of p.trains) if (bit(run, i)) {
        const [o, d, pmin, pmax] = T[t];
        const etat = open < 0 ? 'ouigo' : bit(open, i) ? 'libre' : 'ferme';
        r.push({ num, o, d, t0: i * J + dep, t1: i * J + arr, jour: i, id: i + '|' + num, etat, pmin, pmax, chance: etat === 'ferme' && ch && reste > 0 ? ch[tr] : null });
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

  // ---------- Coût estimé, pour comparer ----------
  // Prix du jour inconnu : on se place entre le minimum et le maximum publiés, plus haut quand le départ approche.
  const part = jour => { const r = jour - maintenant() / J; return r <= 3 ? .6 : r <= 10 ? .4 : .25; };
  const prixTrain = l => { const a = l.pmin ?? 20, b = l.pmax ?? 90; return (a + (b - a) * part(l.jour)) * (l.etat === 'ouigo' ? 1 : REDUCTION); };
  const prixTer = (a, b) => 1.5 + km(a, b) * .21;
  const COUTS = {
    gratuit: l => l.etat === 'libre' ? 0 : Infinity,
    ouigo: l => l.etat === 'libre' ? 0 : l.etat === 'ouigo' ? 10 : Infinity,
    eco: l => l.etat === 'libre' ? 0 : prixTrain(l),
    chance: l => l.etat === 'libre' ? 0 : l.etat === 'ouigo' ? 90 : l.chance >= 4 ? -100 * Math.log(l.chance / 100) : Infinity,
  };

  // Recherche sur une journée : tous les compromis entre départ tardif, arrivée tôt, coût et nombre de trains.
  // Pas de nuit d'attente : au-delà de 5 h entre deux jours, la correspondance est refusée.
  function journee(a, b, jour, mode) {
    const debut = Math.max(jour * J, maintenant() + 10), fin = jour * J + J + 720, cout = COUTS[mode], avecTer = mode === 'eco' && ter;
    const cible = new Uint8Array(N), origine = new Uint8Array(N), sacs = new Array(N), but = [];
    for (const i of b) cible[i] = 1;
    for (const i of a) origine[i] = 1;
    const domine = (s, e, libre) => { // vrai si une étiquette du sac fait au moins aussi bien
      for (const x of s) if (x.t <= e.t && x.s >= e.s && x.c <= e.c + .01 && (x.k <= e.k || x.c < e.c - 12)) return true;
      return false;
    };
    const range = (s, e) => { let n = 0; for (const x of s) if (!(e.t <= x.t && e.s >= x.s && e.c <= x.c + .01 && e.k <= x.k)) s[n++] = x; s.length = n; s.push(e); };
    const pose = (g, e) => {
      if (e.t > fin || e.c > 400 || domine(but, e)) return;
      if (cible[g]) return range(but, e);
      if (origine[g]) return;
      const s = sacs[g] || (sacs[g] = []);
      if (domine(s, e)) return;
      range(s, e);
      if (!e.lien) for (const l of liens[g]) if (!origine[l.a]) pose(l.a, { ...e, t: e.t + l.t, c: e.c + (l.type === 'à pied' ? 0 : mode === 'eco' ? 3 : .5), lien: l, g: l.a });
    };
    // Étiquettes utilisables à l'heure t dans la gare g, sans doublon inutile.
    const dispo = (g, t, id) => {
      const s = sacs[g], r = [];
      if (s) for (const x of s) {
        const w = t - x.t;
        if (x.k >= TRAINS_MAX || w < 0 || (x.leg.id !== id && w < (x.lien ? 3 : avecTer ? 12 : 15)) || w > 660 || (w > 300 && Math.floor(t / J) !== Math.floor(x.t / J))) continue;
        if (x.leg.id === id && x.leg.c) continue;
        if (!r.some(y => y.s >= x.s && y.c <= x.c && y.k <= x.k)) r.push(x);
      }
      return r;
    };
    const M = [trains(jour), trains(jour + 1)], R = avecTer ? [departsTer(jour), departsTer(jour + 1)] : [[], []], F = [...M, ...R], pos = [0, 0, 0, 0];
    for (;;) {
      let f = -1, t = Infinity;
      for (let i = 0; i < 4; i++) { const e = F[i][pos[i]]; if (e && e.t0 < t) { t = e.t0; f = i; } }
      if (f < 0 || t > fin) break;
      const e = F[f][pos[f]++];
      if (t < debut) continue;
      if (f < 2) {
        const c = cout(e);
        if (c === Infinity || origine[e.d]) continue;
        if (origine[e.o]) { if (e.jour === jour) pose(e.d, { t: e.t1, s: t, c, k: 1, leg: e, p: null, g: e.d }); }
        else for (const x of dispo(e.o, t, e.id)) pose(e.d, { t: e.t1, s: x.s, c: x.c + c, k: x.k + 1, r: x.r, leg: e, p: x, g: e.d });
      } else {
        const { c, k } = e, g = c.S[k];
        const base = origine[g] ? (c.jour === jour ? [null] : []) : dispo(g, t, c.id);
        for (const x of base) {
          if (x && (x.r || 0) >= 3) continue;
          for (let j = k + 1; j < c.S.length; j++) {
            const d = c.S[j];
            if (origine[d]) break;
            const leg = { num: c.num, o: g, d, t0: t, t1: c.arr[j], jour: c.jour, id: c.id, etat: 'ter', car: c.car, c };
            pose(d, { t: c.arr[j], s: x ? x.s : t, c: (x ? x.c : 0) + prixTer(g, d), k: x ? x.k + 1 : 1, r: (x?.r || 0) + 1, leg, p: x, g: d });
          }
        }
      }
    }
    return but.map(voyage);
  }
  const voyage = e => {
    const legs = [], cout = e.c;
    for (; e; e = e.p) legs.unshift({ ...e.leg, lien: e.lien || null });
    return { legs, t0: legs[0].t0, t1: legs[legs.length - 1].t1, cout };
  };
  const duree = v => v.t1 - v.t0;

  // ---------- Trajets 100 % gratuits sur plusieurs jours ----------
  let libres = null;
  const tousLibres = () => libres || (libres = dates.flatMap((_, i) => trains(i).filter(l => l.etat === 'libre')).sort((x, y) => x.t0 - y.t0));
  const premier = (L, t) => { let i = 0, j = L.length; while (i < j) { const m = (i + j) >> 1; L[m].t0 < t ? i = m + 1 : j = m; } return i; };
  // Arrivée la plus tôt pour chaque nombre de trains. depart : fonction qui dit quels premiers trains sont admis.
  function balaye(origine, cible, depart, t0, butoir) {
    const L = tousLibres(), arr = [], tot = [], assis = [];
    for (let k = 0; k <= TRAINS_MAX; k++) { arr.push(new Float64Array(N).fill(Infinity)); tot.push([]); assis.push(new Map()); }
    let mieux = null;
    const pose = (k, g, e) => {
      if (origine[g] || arr[k][g] <= e.t) return;
      for (let n = k; n <= TRAINS_MAX && arr[n][g] > e.t; n++) { arr[n][g] = e.t; tot[n][g] = e; }
      if (cible[g]) { if (!mieux || e.t < mieux.t) { mieux = e; butoir = Math.min(butoir, e.t); } return; }
      if (!e.lien) for (const l of liens[g]) pose(k, l.a, { ...e, t: e.t + l.t, lien: l });
    };
    for (let i = premier(L, t0); i < L.length && L[i].t0 <= butoir; i++) {
      const l = L[i];
      if (origine[l.d]) continue;
      const suite = (k, x) => { const e = { leg: l, t: l.t1, p: x, c: 0 }, c = l.id + '|' + l.d; if (!assis[k].has(c)) assis[k].set(c, e); pose(k, l.d, e); };
      if (origine[l.o] && depart(l)) suite(1, null);
      for (let k = 1; k < TRAINS_MAX; k++) {
        const x = tot[k][l.o];
        if (x && x.t + (x.lien ? 3 : x.leg.id === l.id ? 0 : 15) <= l.t0) suite(k + 1, x);
        else { const y = assis[k].size ? assis[k].get(l.id + '|' + l.o) : 0; if (y && y.t <= l.t0) suite(k + 1, y); }
      }
    }
    return mieux && voyage(mieux);
  }
  const masque = s => { const m = new Uint8Array(N); for (const i of s) m[i] = 1; return m; };
  // Arrive le plus tôt possible à partir du jour donné, puis repousse le départ pour perdre le moins de temps.
  function plusTot(a, b, jour, butoir = Infinity) {
    const O = masque(a), C = masque(b), t0 = Math.max(jour * J, maintenant() + 10);
    let v = balaye(O, C, () => true, t0, butoir);
    if (!v) return null;
    for (;;) { // départ plus tardif, même heure d'arrivée
      const w = balaye(O, C, l => l.t0 > v.t0, v.t0 + 1, v.t1);
      if (!w) return v;
      v = w;
    }
  }

  // ---------- Conseil ----------
  const tri = (L, f) => [...L].sort((x, y) => f(x) - f(y));
  // Garde les compromis réellement différents : le moins cher, puis ceux qui font gagner du temps.
  // Deux propositions au plus : la moins chère, et la plus intéressante si on compte 6 € par heure gagnée.
  function duo(L) {
    const a = [...L].sort((x, y) => x.cout - y.cout || duree(x) - duree(y))[0];
    if (!a) return [];
    const b = [...L].filter(v => duree(v) <= duree(a) - 60).sort((x, y) => x.cout + duree(x) / 10 - y.cout - duree(y) / 10)[0];
    if (!b || b.cout + duree(b) / 10 > a.cout + duree(a) / 10 + 25) return [a];
    return b.cout - a.cout < 8 ? [b] : [a, b]; // presque le même prix : seul le plus rapide compte
  }
  function choix(L, max, seuil = 45) {
    const r = [];
    for (const v of [...L].sort((x, y) => x.cout - y.cout || duree(x) - duree(y))) if (!r.length || duree(v) < Math.min(...r.map(duree)) - seuil) r.push(v);
    return r.slice(0, max);
  }
  const meme = (v, w) => v.legs.length === w.legs.length && v.legs.every((l, i) => l.id === w.legs[i].id && l.o === w.legs[i].o);
  function conseil(a, b, date) {
    const jour = dates.indexOf(date), r = { jour };
    if (jour < 0) return r;
    // Trajets gratuits du jour : on écarte ceux qui partent plus tôt et arrivent plus tard qu'un autre.
    r.gratuit = tri(journee(a, b, jour, 'gratuit'), v => v.t0);
    if (r.gratuit.length) return r;
    r.ouigo = choix(journee(a, b, jour, 'ouigo'), 2);
    const eco = journee(a, b, jour, 'eco');
    r.eco = duo(eco).filter(v => !r.ouigo.slice(0, 1).some(w => meme(v, w)));
    // Autres dates : la meilleure solution gratuite de chaque jour, sans nuit d'attente.
    r.dates = [];
    for (let i = Math.floor(maintenant() / J); i < dates.length; i++) if (i !== jour) {
      const v = plusTot(a, b, i, i * J + J + 240);
      if (v && Math.floor(v.t0 / J) === i) r.dates.push({ date: dates[i], ecart: Math.abs(i - jour), v });
    }
    r.dates = tri(r.dates, x => x.ecart);
    for (const x of r.dates.slice(0, 1)) x.v = tri(journee(a, b, dates.indexOf(x.date), 'gratuit'), duree)[0] || x.v;
    const long = plusTot(a, b, jour);
    r.etape = long && !r.dates.some(x => x.v.t1 === long.t1) ? long : null;
    // Trajet fermé aujourd'hui, avec la meilleure chance de passer entièrement à 0 €.
    if (jour > Math.floor(maintenant() / J)) {
      const v = tri(journee(a, b, jour, 'chance'), x => x.cout + duree(x) / 60)[0];
      if (v && v.legs.some(l => l.etat === 'ferme')) {
        const chance = v.legs.reduce((x, l) => x * (l.etat === 'ferme' ? l.chance / 100 : 1), 1);
        const reste = jour - Math.floor(maintenant() / J), vague = p.vagues.filter(x => x[1] >= 10).map(x => x[0]).filter(k => k < reste).sort((x, y) => y - x);
        r.surveille = { v, chance, deja: r.eco.some(w => meme(v, w)), revenir: [...new Set([...vague, 0])].slice(0, 2).map(k => dates[jour - k]).filter(Boolean) };
      }
    }
    return r;
  }
  // Noms proposés à la saisie : les villes qui ont plusieurs gares, puis toutes les gares, celles desservies par MAX d'abord.
  function villes() {
    const v = ['Paris', 'Lyon', 'Lille', 'Marseille', 'Montpellier', 'Avignon', 'Valence', 'Nîmes', 'Besançon', 'Mâcon', 'Belfort', 'Aix-en-Provence', 'Toulouse', 'Bordeaux', 'Nice', 'Saint-Étienne', 'Clermont-Ferrand'];
    const r = G.map((g, i) => [g[0], g[3]]).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'fr')).map(x => x[0]);
    return [...new Set([...v.filter(x => gares(x).length), ...r])];
  }
  function partout(a, date) {
    const jour = dates.indexOf(date), O = masque(a), L = trains(jour).filter(l => l.etat === 'libre'), r = new Map();
    const t0 = Math.max(jour * J, maintenant() + 10), arr = new Float64Array(N).fill(Infinity), k = new Uint8Array(N), dep = new Float64Array(N);
    for (const l of L) if (l.t0 >= t0 && !O[l.d]) {
      const m = arr[l.o] + 15 <= l.t0;
      if ((O[l.o] || m) && l.t1 < arr[l.d]) {
        arr[l.d] = l.t1; k[l.d] = O[l.o] ? 1 : k[l.o] + 1; dep[l.d] = O[l.o] ? l.t0 : dep[l.o]; r.set(l.d, 1);
        for (const x of liens[l.d]) if (!O[x.a] && arr[x.a] > l.t1 + x.t) { arr[x.a] = l.t1 + x.t - 12; k[x.a] = k[l.d]; dep[x.a] = dep[l.d]; }
      }
    }
    return [...r.keys()].map(g => ({ nom: G[g][0], trains: k[g], duree: arr[g] - dep[g] })).sort((x, y) => x.nom.localeCompare(y.nom, 'fr'));
  }

  return { maj: p.maj, releve: p.releve, dates, villes, nom: i => G[i][0], REDUCTION, gares, proches, ajoute, journee, plusTot, conseil, partout, choix, duree,
    date: t => new Date(Date.parse(dates[0] + 'T00:00Z') + Math.floor(t / J) * 864e5).toISOString().slice(0, 10), pret: () => !!ter };
}
if (typeof module !== 'undefined') module.exports = Moteur;
