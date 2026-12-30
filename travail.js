// Fait tourner le moteur à l'écart de la page, pour que l'écran reste fluide pendant les recherches.
// Reçoit une demande { quoi, … }, renvoie un résultat prêt à afficher (noms des gares, prix, étapes).
const Travail = (() => {
  let M, pret;
  const p2 = n => String(n).padStart(2, '0'), iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());

  // Si le relevé du jour manque encore, relit les places directement à la SNCF (ouverture vers 6 h 23, heure de Paris).
  async function fraicheur(p) {
    const paris = d => new Date(new Date(d).toLocaleString('en-US', { timeZone: 'Europe/Paris' })), n = paris(Date.now()), hier = new Date(n);
    hier.setDate(n.getDate() - 1);
    if (p.releve >= iso(n.getHours() * 60 + n.getMinutes() >= 385 ? n : hier) || !p.codes) return p;
    const c = new AbortController(), t = setTimeout(() => c.abort(), 9000);
    try {
      const u = 'https://ressources.data.sncf.com/api/explore/v2.1/catalog/datasets/tgvmax', x = (await (await fetch(u, { signal: c.signal })).json()).metas.default, vu = x.data_processed || x.modified, j = iso(paris(vu));
      if (j <= p.releve) return p;
      const f = await fetch(u + '/exports/csv?delimiter=%3B&select=date%2Ctrain_no%2Corigine_iata%2Cdestination_iata&where=od_happy_card%3D%22OUI%22', { signal: c.signal });
      return f.ok && Moteur.actualise(p, await f.text(), j, vu) || p;
    } catch { return p; } finally { clearTimeout(t); }
  }
  async function ouvre() {
    const lit = async n => { const x = await fetch(DONNEES + n, { cache: 'no-cache' }); if (!x.ok) throw new Error(n + ' ' + x.status); return x.json(); };
    const [t, ter, mem] = await Promise.allSettled([lit('trains.json').then(fraicheur), lit('ter.json'), lit('rejeu.json')]);
    if (t.status !== 'fulfilled') throw t.reason;
    M = Moteur(t.value);
    if (ter.status === 'fulfilled') M.ajoute(ter.value);
    if (mem.status === 'fulfilled') M.ajouteMemoire(mem.value);
  }

  // ---------- Mise en forme ----------
  const prix = l => { if (l.etat === 'ter') { const x = Math.round(M.prixTer(l)); return [x, x]; } if (l.etat === 'libre') return [0, 0]; if (l.pmin == null) return null; const k = l.etat === 'ouigo' ? 1 : M.REDUCTION; return [Math.round(l.pmin * k), Math.round(l.pmax * k)]; };
  // Noms de gare raccourcis, pour rester lisibles sur un téléphone.
  const COURTS = { 'Valence TGV Rhône-Alpes Sud': 'Valence TGV', 'Chambéry - Challes-les-Eaux': 'Chambéry', 'Aéroport Charles de Gaulle 2 TGV': 'Aéroport Charles de Gaulle' }, court = n => COURTS[n] || n, nom = i => court(M.nom(i));
  const lien = l => l && { type: l.type, vers: nom(l.a), t: l.t };
  const trajet = v => v && {
    prix: v.cout > .01 ? Math.max(1, Math.round(v.cout)) : 0, t0: v.t0, t1: v.t1, date: M.date(v.t0), arrivee: M.date(v.t1), nuits: M.nuits(v), par: v.legs.slice(1).map(l => court(M.ville(l.o))),
    legs: v.legs.map(l => ({ num: l.num, id: l.id, etat: l.etat, car: l.car, de: nom(l.o), a: nom(l.d), t0: l.t0, t1: l.t1, jour: M.date(l.t0), jour1: M.date(l.t1), prix: prix(l), lien: lien(l.lien), avant: lien(l.avant) })),
  };
  // Gares d'une saisie, ou propositions d'orthographe.
  const lieu = n => { const g = M.gares(n); if (!g.length) throw { inconnu: n, proches: M.proches(n) }; return g; };

  // Heure d'arrivée au plus tard : date et minutes, converties en minutes depuis le premier jour des données.
  const avec = b => { if (!b || !b.arrivee) return b; const k = M.dates.indexOf(b.arrivee.date); return { ...b, fin: k >= 0 ? k * 1440 + b.arrivee.min : b.arrivee.date < M.dates[0] ? -1 : null }; };
  const actions = {
    async debut() { await (pret ||= ouvre()); return { releve: M.releve, heure: M.heure, dates: M.dates, villes: M.villes() }; },
    cherche({ de, vers, date, besoin }) {
      const a = lieu(de);
      if (!M.dates.includes(date)) return { tropTot: true, horizon: M.dates.length - 1 };
      if (!vers) return { partout: M.partout(a, date, besoin).map(x => ({ nom: court(x.nom), trains: x.trains, duree: x.duree })) };
      const b = lieu(vers);
      if (a.some(i => b.includes(i))) return { identiques: true };
      const r = M.cherche(a, b, date, avec(besoin));
      return {
        ref: r.ref, valeur: r.valeur, offres: r.offres.map(trajet),
        pistes: r.pistes.map(({ type, v, voyages, gare, ...x }) => ({ type, ...x, v: trajet(v), gare: gare === undefined ? null : nom(gare), voyages: voyages ? voyages.map(y => ({ part: y.part, v: trajet(y.v) })) : null })),
        jours: M.calendrier(a, b, besoin).map(x => ({ date: x.date, duree: x.v && M.duree(x.v) })),
      };
    },
    // Chance d'avoir un trajet à 0 € un autre jour : demandé jour par jour, après l'affichage du reste.
    chance({ de, vers, date, besoin }) { const c = M.espoir(M.gares(de), M.gares(vers), M.dates.indexOf(date), avec(besoin)); return c && c.chance; },
  };
  return async m => { await (pret ||= ouvre()); return actions[m.quoi](m); };
})();
if (typeof importScripts === 'function') {
  importScripts('config.js?v=16', 'moteur.js?v=16');
  onmessage = async e => { let r; try { r = { ok: await Travail(e.data) }; } catch (x) { r = { erreur: x && x.inconnu ? x : { message: String(x) } }; } postMessage({ id: e.data.id, ...r }); };
}
