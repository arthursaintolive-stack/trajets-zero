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
    const f = c => [c[0].t0, c[c.length - 1].t1, c.length];
    // On retire un trajet s'il en existe un autre qui part plus tard, arrive plus tôt et avec autant ou moins de trains.
    tous.sort((x, y) => { const p = f(x), q = f(y); return p[1] - q[1] || q[0] - p[0] || p[2] - q[2]; });
    const garde = [];
    for (const c of tous) { const [d, r, n] = f(c); if (!garde.some(g => { const [e, s, m] = f(g); return e >= d && s <= r && m <= n; })) garde.push(c); }
    return garde.sort((x, y) => x[0].t0 - y[0].t0);
  }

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
  const VILLES = ['Paris', 'Lyon', 'Rennes', 'Nantes', 'Bordeaux', 'Lille', 'Marseille', 'Strasbourg', 'Toulouse', 'Montpellier'];
  function troncons(a, b, date) {
    const r = [];
    for (const v of VILLES) {
      const h = gares(v).filter(i => !a.includes(i) && !b.includes(i));
      if (!h.length) continue;
      r.push(...trajets(a, h, date).filter(c => c.length === 1).slice(0, 2), ...trajets(h, b, date).filter(c => c.length === 1).slice(0, 2));
    }
    return r.slice(0, 8);
  }
  return { maj: data.maj, villes: [...new Set(noms)].sort((x, y) => x.localeCompare(y, 'fr')), nom: i => noms[i], gares, trajets, partout, voisines, jours, troncons };
}
if (typeof module !== 'undefined') module.exports = Moteur;
