// Page Freemax : lit le formulaire, lance le moteur, affiche la meilleure solution et quoi faire.
{
const $ = i => document.getElementById(i), E = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const p2 = n => String(n).padStart(2, '0'), iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const plus = (n, s) => { const d = s ? new Date(s + 'T12:00') : new Date(); d.setDate(d.getDate() + n); return iso(d); };
const jour = (s, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(s + 'T12:00').toLocaleDateString('fr-FR', o).replace(/(^| )1 (?=[a-zéû])/, '$11er '), le = s => 'le ' + jour(s);
const h = t => p2(Math.floor(t / 60) % 24) + ':' + p2(t % 60), dur = m => m < 60 ? m + ' min' : m < 1440 ? Math.floor(m / 60) + ' h ' + p2(m % 60) : Math.floor(m / 1440) + ' j' + (m % 1440 >= 60 ? ' ' + Math.floor(m % 1440 / 60) + ' h' : '');
const maj = s => s[0].toUpperCase() + s.slice(1), pl = (n, s) => n > 1 ? s + 's' : s, eur = x => Math.max(1, Math.round(x)) + ' €';
const colle = s => s.replace(/(\d) (€|%|h|min|km|trains)/g, '$1\u00a0$2').replace(/ ([:?!»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
const pct = p => p >= .9 ? 'Plus de 9 chances sur 10' : `Environ ${Math.max(5, Math.round(p * 20) * 5)} % de chances`;
const SNCF = 'https://www.sncf-connect.com/app/home/search', KEY = 'freemax', CHAMPS = ['from', 'to', 'via', 'date', 'ret', 'a1', 'a2', 'r1', 'r2'];
let M, A, B, cartes = [], attentes = [], BES = { budget: null, temps: null, etape: false, souple: false, retour: false, heures: false };
const dit = (t, s = '') => { $('rt').textContent = colle(t); $('rs').textContent = colle(s); };
const nom = g => M.nom(g), libre = v => v.legs.every(l => l.etat === 'libre'), date = t => M.date(t);

// ---------- Besoins ----------
function peint() {
  for (const b of document.querySelectorAll('.fenetre')) b.setAttribute('aria-pressed', String(b.dataset.v === undefined ? !!BES[b.dataset.k] : String(BES[b.dataset.k]) === b.dataset.v));
  for (const x of document.querySelectorAll('[data-si]')) x.hidden = !(x.dataset.si === 'retourheures' ? BES.retour && BES.heures : BES[x.dataset.si]);
}
function choisit({ k, v }) {
  if (v === undefined) BES[k] = !BES[k]; else { const x = isNaN(v) ? v : +v; BES[k] = BES[k] === x ? null : x; }
  if (k === 'retour' && BES.retour && (!$('ret').value || $('ret').value < $('date').value)) $('ret').value = plus(2, $('date').value || plus(0));
  peint();
  $('res').classList.add('vieux');
}

// ---------- Prix ----------
const prix = l => { if (l.etat === 'ter') { const x = Math.round(M.prixTer(l)); return [x, x]; } if (l.pmin == null) return null; const k = l.etat === 'ouigo' ? 1 : M.REDUCTION; return [Math.round(l.pmin * k), Math.round(l.pmax * k)]; };
const de = ([a, b]) => a === b ? `${a} €` : `${a} à ${b} €`;
const somme = v => { const p = v.legs.filter(l => l.etat !== 'libre').map(prix); return p.some(x => !x) ? null : p.reduce((s, x) => [s[0] + x[0], s[1] + x[1]], [0, 0]); };

// ---------- Un trajet ----------
// SNCF Connect n'accepte pas de lien avec le trajet : on copie la recherche, puis on ouvre la page de réservation.
const lien = (l, texte = 'Réserver sur SNCF Connect') => `<a class="sncf" href="${SNCF}" target="_blank" rel="noopener" data-q="${E(`${nom(l.o)} ${nom(l.d)} ${jour(date(l.t0), { day: 'numeric', month: 'long' })} ${h(l.t0).replace(':', 'h')}`)}">${texte}</a>`;
function detail(l, mode) {
  const p = prix(l), n = E(l.num);
  if (l.etat === 'libre') return `Train ${n}, <b>0 €</b>`;
  if (l.etat === 'ter') return `${l.car ? 'Car' : 'TER'} ${n}, environ ${p[0]} €`;
  if (l.etat === 'ouigo') return `OUIGO ${n}, ${mode === 'payant' && p ? de(p) + ', ou ' : ''}0 € si une place MAX s’affiche`;
  return mode === 'attendre' ? `Train ${n}, <b>à surveiller</b>` : `Train ${n}, ${p ? de(p) : 'prix sur SNCF Connect'}`;
}
function carte(v, mode = '', rappelle = true) {
  const L = v.legs, z = L[L.length - 1], z0 = libre(v), n = cartes.push(v) - 1, val = z0 && M.valeur(A, B, v), s = !z0 && somme(v);
  const [k, b] = z0 ? ['zero', '0 €'] : mode === 'attendre' ? ['peut', '0 € possible'] : mode === 'ouigo' ? ['peut', '0 € à vérifier'] : ['', '≈ ' + eur(v.cout)];
  const lignes = L.map((l, i) => {
    const p = L[i - 1], j = date(l.t0);
    let x = '';
    if (p) {
      const w = l.t0 - p.t1, q = Math.round((Date.parse(j) - Date.parse(date(p.t1))) / 864e5), meme = p.id === l.id, serre = !meme && (p.lien ? w - p.lien.t < 10 : w < 20), vers = p.lien ? ` pour rejoindre ${E(nom(l.o))} ${p.lien.type}` : ' de correspondance';
      x = `<li class="change${serre ? ' serre' : ''}"><p>${meme ? 'Même train, deuxième billet : tu peux changer de place' : q && w > 300 ? `${q} ${pl(q, 'nuit')} sur place, logement à prévoir` : dur(w) + vers + (serre ? ' : serré' : '')}</p></li>`;
    }
    return x + (!p || date(p.t0) !== j ? `<li class="date">${maj(jour(j))}</li>` : '') + `<li class="gare"><time>${h(l.t0)}</time><b>${E(nom(l.o))}</b></li><li class="troncon"><p>${detail(l, mode)}<br>${lien(l, l.etat === 'libre' || mode === 'payant' ? undefined : 'Regarder sur SNCF Connect')}</p></li><li class="gare arr"><time>${h(l.t1)}</time><b>${E(nom(l.d))}${date(l.t1) !== j ? ' (lendemain)' : ''}</b></li>`;
  }).join('');
  return `<article class="fiche"><div class="tete"><span class="prix ${k}">${b}</span><p>${L.length > 1 ? L.length + ' trains' : 'Direct'}, ${dur(v.t1 - v.t0)}${val ? `<br><span class="pt">au lieu de ${de(val)}</span>` : s && s[0] !== s[1] && !mode.startsWith('a') ? `<br><span class="pt">de ${de(s)} selon le jour</span>` : ''}</p></div>
<ol class="ligne">${L[0].avant ? `<li class="change"><p>D’abord, va à ${E(nom(L[0].o))} ${L[0].avant.type} : compte ${dur(L[0].avant.t)}</p></li>` : ''}${lignes}${z.lien ? `<li class="change"><p>Puis ${E(nom(z.lien.a))} ${z.lien.type} : compte ${dur(z.lien.t)}</p></li>` : ''}</ol>${rappelle ? `<button type="button" class="bt" data-r="${n}">Rappel 24 h avant</button>` : ''}</article>`;
}
const voir = (v, mode, t = 'Voir ce trajet') => `<details class="voir"><summary>${t}</summary><div>${carte(v, mode)}</div></details>`;
const liste = (L, f) => L.length ? `<div class="liste">${L.map(f).join('')}</div>` : '';

// ---------- Quoi faire ----------
// Quand regarder : les moments où les places s'ouvrent vraiment, repérés par le moteur.
function quand(o, q) {
  const demain = q.date === plus(1), tot = o.voyages[0].v.legs.some(l => l.etat === 'ferme' && l.t0 % 1440 < 480);
  if (o.moments[0] !== 0) return `Regarde ici ${o.moments.map(j => le(plus(-j, q.date))).join(', puis ')} au matin.`;
  return `Regarde SNCF Connect ${demain ? 'ce soir' : le(plus(-1, q.date))} après 17 h${tot ? ', car le train part trop tôt pour attendre le matin' : `, puis ici ${demain ? 'demain' : 'le matin du départ'} dès 7 h`}.`;
}
function etape(x, r, q) {
  const pas = (t, d, s = '') => `<li><div><b>${t}</b><p>${d}</p>${s}</div></li>`, v = x.v, vers = E(q.to), sol = x.sol, vu = `Place vue le ${jour(M.releve, { day: 'numeric', month: 'long' })} au matin.`;
  if (x.quoi === 'ouigo') { const l = v.legs.find(l => l.etat === 'ouigo'); return pas(`Vérifie l’OUIGO ${E(l.num)} de ${h(l.t0)}`, 'S’il s’affiche à 0 €, réserve-le tout de suite. Les places des OUIGO ne sont pas publiées, il faut regarder.', lien(l, 'Vérifier sur SNCF Connect') + voir(v, 'ouigo')); }
  if (x.quoi === 'reserver') {
    const n = v.legs.length > 1 ? ' Un billet par train.' : '';
    if (x.type === 'date') return pas(`Réserve ${le(date(v.t0))}, à 0 €`, `C’est le jour gratuit le plus adapté.${n} ${vu}`);
    if (x.type === 'etape') return pas('Réserve ce trajet à 0 €', `Il comprend une nuit en route : prévois un logement.${n} ${vu}`);
    if (x.type === 'proche') return pas(sol.sens === 'arrivee' ? `Va jusqu’à ${E(nom(sol.gare))}, à 0 €` : `Pars de ${E(nom(sol.gare))}, à 0 €`, `${sol.date && sol.date !== q.date ? `Départ ${le(sol.date)}.` : ''}${n} ${vu}`);
    return pas('Réserve ce trajet à 0 €', `${vu}${n} Le lien copie la recherche : colle-la dans SNCF Connect.`);
  }
  if (x.quoi === 'finir') return pas(sol.sens === 'arrivee' ? 'Finis le trajet autrement' : `Rejoins ${E(nom(sol.gare))}`, `${sol.sens === 'arrivee' ? `Il reste environ ${sol.km} km jusqu’à ${vers}.` : `C’est à environ ${sol.km} km de ${E(q.from)}.`} En TER, compte environ ${sol.prix} €. Sinon : covoiturage ou car.`);
  if (x.quoi === 'confirmer') return pas('Confirme avant 17 h la veille', 'Sans confirmation, MAX annule le billet.', `<button type="button" class="bt" data-r="${cartes.push(v) - 1}">Rappel 24 h avant</button>`);
  if (x.quoi === 'partiel') { const L = v.legs.filter(l => l.etat === 'libre'); return pas('Réserve déjà la partie à 0 €', `${L.map(l => `${E(nom(l.o))} à ${E(nom(l.d))}, ${h(l.t0)}`).join(' ; ')}. Annule sans frais si le reste ne s’ouvre pas.`, L.map(l => lien(l)).join('')); }
  if (x.quoi === 'securiser') return pas('Garde une solution sûre à 0 €', `Réserve ${x.type === 'date' ? le(date(v.t0)) : 'ce trajet'}. Tu l’annuleras sans frais si mieux s’ouvre.`, voir(v, ''));
  if (x.quoi === 'tenter') {
    const o = x.att, n = attentes.push({ q, moments: o.moments }) - 1, but = o.type === 'attendreproche' ? (o.sens === 'arrivee' ? ` jusqu’à ${E(nom(o.gare))}` : ` au départ de ${E(nom(o.gare))}`) : '';
    return pas(x.annuler ? `Tente aussi ${le(q.date)}${but}` : `Guette une place à 0 €${but}`, `${quand(o, q)} ${pct(o.chance)} qu’un trajet s’ouvre.${o.ouigo ? ' Vérifie d’abord l’OUIGO : sans place MAX, ça ne marchera pas.' : ''}${x.annuler ? ' Si ça s’ouvre, réserve, puis annule l’autre billet.' : x.frais ? ` Si ça s’ouvre, réserve, puis fais-toi rembourser l’autre billet : ${x.frais} € de frais.` : ''}`, `<button type="button" class="bt" data-a="${n}">Me rappeler de regarder</button>`);
  }
  if (x.quoi === 'filet') { const fin = plus(-7, q.date); return pas(`Si tu dois partir à coup sûr, prends un billet de secours, environ ${eur(v.cout)}`, `Un billet TGV INOUI se rembourse ${fin >= plus(0) ? `sans frais jusqu’au ${jour(fin)}, puis avec ` : 'avec '}19 € de frais.`, voir(v, 'payant')); }
  if (x.quoi === 'payer') return pas(`Réserve ce billet, environ ${eur(v.cout)}`, `${x.date ? `Départ ${le(x.date)}, dans ton budget.` : x.hors ? 'C’est au-dessus de ton budget, mais c’est le mieux ce jour-là.' : 'Réduction MAX de 30 % déduite.'}${v.legs.some(l => l.etat === 'libre') ? ' Une partie du trajet est à 0 €.' : ''}`);
  if (x.quoi === 'sinon') return pas(`En dernier recours, paie environ ${eur(v.cout)}`, v.legs.some(l => l.etat === 'libre') ? 'Une partie du trajet reste à 0 €.' : 'C’est le billet le moins cher trouvé.', voir(v, 'payant'));
  return pas('Change de date ou de ville', r.ref === Infinity ? 'Aucun train n’est publié pour ce trajet autour de cette date.' : `Aucune place à 0 € entre ces deux villes, ni autour, jusqu’au ${jour(M.dates[M.dates.length - 1])}. Essaie depuis une grande gare voisine.`);
}

// ---------- Solutions ----------
const autresDates = (L, champ) => liste(L, x => `<button type="button" data-d="${x.date}" data-s="${champ}">${maj(jour(x.date))}<small>${x.v.legs.length > 1 ? x.v.legs.length + ' trains, ' : ''}${dur(x.v.t1 - x.v.t0)}</small></button>`);
// Titre, résumé, explication et trajets d'une solution.
function solution(o, q, seul) { // seul : affichée juste sous le plan, qui donne déjà les explications et le rappel
  const C = (v, mode) => carte(v, mode, !seul || o.type === 'payant' || o.type === 'datepaye' || o.type.startsWith('attendre'));
  const G = o.gare !== undefined ? E(nom(o.gare)) : '', reste = G && (o.sens === 'arrivee' ? `Il reste environ ${o.km} km jusqu’à ${E(q.to)} : environ ${o.prix} € en TER.` : `C’est à environ ${o.km} km de ${E(q.from)} : environ ${o.prix} € en TER.`);
  if (o.type === 'gratuit') return ['Trajet à 0 €', dur(o.voyages[0].t1 - o.voyages[0].t0), '', C(o.voyages[0]) + (o.voyages.length > 1 ? `<details class="voir"><summary>${o.voyages.length - 1} ${pl(o.voyages.length - 1, 'autre')} ${pl(o.voyages.length - 1, 'trajet')} à 0 € ce jour-là</summary><div>${o.voyages.slice(1, 13).map(v => carte(v)).join('')}</div></details>` : '')];
  if (o.type === 'date') return ['Un autre jour à 0 €', maj(jour(o.dates[0].date)), '', C(o.dates[0].v) + autresDates(o.dates.slice(1), q.s)];
  if (o.type === 'etape') return ['Une nuit en route, à 0 €', `Arrivée ${jour(date(o.v.t1))}`, seul ? '' : 'Logement à prévoir.', C(o.v)];
  if (o.type === 'proche') return [o.sens === 'arrivee' ? `0 € jusqu’à ${G}` : `0 € au départ de ${G}`, `${o.date && o.date !== q.date ? maj(jour(o.date)) + ', ' : ''}${o.km} km à faire autrement`, seul ? '' : reste, C(o.v)];
  if (o.type === 'attendre') return ['Attendre une place à 0 €', pct(o.chance), `${seul ? '' : quand(o, q) + ' '}Voici le trajet qui s’ouvre le plus souvent, d’autres peuvent apparaître.`, carte(o.voyages[0].v, 'attendre')];
  if (o.type === 'attendreproche') return [o.sens === 'arrivee' ? `Viser ${G}` : `Partir de ${G}`, pct(o.chance) + ' à 0 €', seul ? '' : `${reste} ${quand(o, q)}`, carte(o.voyages[0].v, 'attendre')];
  if (o.type === 'ouigo') return ['OUIGO à vérifier', 'Peut-être à 0 €', 'Les OUIGO acceptent MAX JEUNE, mais leurs places ne sont pas publiées.', carte(o.v, 'ouigo')];
  if (o.type === 'datepaye') return ['Un autre jour, moins cher', `${maj(jour(o.date))}, environ ${eur(o.v.cout)}`, '', carte(o.v, 'payant')];
  return [o.hors ? 'Billet au-dessus de ton budget' : 'Billet payant', 'Environ ' + eur(o.voyages[0].cout), 'Prix estimé entre le minimum et le maximum publiés, réduction MAX de 30 % déduite.', o.voyages.map(v => carte(v, 'payant')).join('')];
}
const TITRES = { gratuit: 'Ton trajet à 0 €', date: 'Le jour à 0 €', etape: 'Ton trajet à 0 €', proche: 'Ton trajet à 0 €', attendre: 'Le trajet à guetter', attendreproche: 'Le trajet à guetter', ouigo: 'Le trajet à vérifier', payant: 'Le billet conseillé', datepaye: 'Le billet conseillé' };
function bloc(r, q, titre) {
  const t = titre ? `<h2>${titre}</h2>` : '';
  if (r.jour < 0) return `<section>${t}<p class="pt">Les places MAX ouvrent 30 jours avant. Reviens ${le(plus(-30, q.date))}.</p></section>`;
  const base = r.solutions.find(x => x.type !== 'ouigo') || r.solutions[0], autres = r.solutions.filter(x => x !== base);
  let s = `<h3>Quoi faire</h3><ol class="plan">${r.plan.map(x => etape(x, r, q)).join('')}</ol>`;
  if (base) { const [, , d, c] = solution(base, q, true); s += `<h3>${TITRES[base.type]}</h3>${d ? `<p class="pt">${d}</p>` : ''}${c}`; }
  if (autres.length) s += `<h3>Autres solutions</h3><div class="autres">${autres.map(o => { const [a, b, d, c] = solution(o, q); return `<details><summary>${a}<small>${b}</small></summary><div>${d ? `<p class="pt">${d}</p>` : ''}${c}</div></details>`; }).join('')}</div>`;
  return `<section>${t}${s}</section>`;
}
// Réponse en une phrase, selon le besoin.
function verdict(r, q) {
  const S = r.solutions, b = S.find(x => x.type !== 'ouigo'), pay = S.find(x => x.type === 'payant'), L = le(q.date), att = S.find(x => x.type === 'attendre'), g = r.gratuit.length;
  if (g && b.type === 'gratuit') { const v = r.gratuit[0]; return [`C’est bon : 0 € ${L}`, `${g > 1 ? `${g} trajets possibles` : dur(v.t1 - v.t0) + ' de trajet'}${r.valeur ? `, au lieu de ${de(r.valeur)}` : ''}.`]; }
  if (r.ref === Infinity) return [`Aucun train trouvé ${L}`, q.date >= plus(27) ? 'Tous les trains de cette date ne sont pas encore publiés.' : 'Voici quoi faire.'];
  const aussi = g ? ` Un trajet à 0 € existe aussi, en ${dur(r.gratuit[0].t1 - r.gratuit[0].t0)}.` : '';
  if (BES.budget === 0) return [`Pas de solution à 0 € ${L}`, b && (b.type === 'date' || b.type === 'etape' || b.type === 'proche') ? 'Mais tu peux voyager à 0 € autrement. Voici quoi faire.' : 'Voici quoi faire.'];
  if (BES.budget > 0 && r.hors) return [`Rien à moins de ${BES.budget} € ${L}`, 'Voici quoi faire.'];
  if (b && b.type === 'payant') { const v = b.voyages[0]; return [BES.temps === 'presse' ? `Le plus rapide : ${dur(v.t1 - v.t0)}` : `Le mieux ${L} : environ ${eur(v.cout)}`, (BES.temps === 'presse' ? `Environ ${eur(v.cout)}.` : `En ${dur(v.t1 - v.t0)}.`) + (aussi || ' Pas encore de trajet à 0 €.')]; }
  return [`Pas encore à 0 € ${L}`, att && b.type === 'attendre' ? `${pct(att.chance)} qu’un trajet s’ouvre.` : pay ? `Le billet le plus intéressant est à environ ${eur(pay.voyages[0].cout)}.` : 'Voici quoi faire.'];
}

// ---------- Recherche ----------
function go() {
  const q = Object.fromEntries(CHAMPS.map(k => [k, $(k).value.trim()]));
  if (!M || !q.from || !q.date) return;
  try { localStorage.setItem(KEY, JSON.stringify({ q, b: BES })); } catch {}
  if (!BES.retour) q.ret = ''; if (!BES.etape) q.via = ''; if (!BES.heures) q.a1 = q.a2 = q.r1 = q.r2 = '';
  $('res').innerHTML = ''; $('res').classList.remove('vieux'); cartes = []; attentes = [];
  const fin = M.dates[M.dates.length - 1], mn = s => s ? +s.slice(0, 2) * 60 + +s.slice(3) : 0, met = x => { $('res').innerHTML = colle(x); };
  const besoin = (a, b) => ({ budget: BES.budget, temps: BES.temps, souple: BES.souple, apres: mn(a), avant: b ? mn(b) + (mn(b) < 240 || mn(b) <= mn(a) ? 1440 : 0) : 0 });
  if (q.date > fin) return dit('Trop tôt pour cette date', `Les places MAX ouvrent 30 jours avant. Reviens ${le(plus(-30, q.date))}.`);
  if (q.date < plus(0)) return dit('Cette date est passée', 'Choisis une autre date.');
  if (q.ret && q.ret < q.date) return dit('Le retour est avant l’aller', 'Change une des deux dates.');
  const a = M.gares(q.from), b = q.to ? M.gares(q.to) : null, v = q.via ? M.gares(q.via) : null, h1 = besoin(q.a1, q.a2), h2 = besoin(q.r1, q.r2);
  for (const [g, n, c] of [[a, q.from, 'from'], [b, q.to, 'to'], [v, q.via, 'via']]) if (g && !g.length) {
    const p = M.proches(n);
    dit(`« ${n} » est introuvable`, p.length ? 'Tu voulais dire :' : 'Vérifie l’orthographe, ou essaie la grande ville la plus proche.');
    return met(liste(p, x => `<button type="button" data-c="${c}" data-n="${E(x)}">${E(x)}</button>`));
  }
  const villes = L => liste(L, x => `<button type="button" data-c="to" data-n="${E(x.nom)}">${E(x.nom)}<small>${x.trains > 1 ? x.trains + ' trains, ' : ''}${dur(x.duree)}</small></button>`);
  if (!b) {
    const ar = q.ret && q.ret <= fin, L = M.partout(a, q.date, ar ? q.ret : null, h1, h2);
    dit(L.length ? `${L.length} ${pl(L.length, 'ville')} à 0 €${ar ? ', aller et retour' : ''}` : `Aucune ville à 0 € ${le(q.date)}`, L.length ? (ar ? `Aller ${le(q.date)}, retour ${le(q.ret)}.` : maj(le(q.date)) + '.') : 'Essaie un autre jour : le mardi, le mercredi et le jeudi ont plus de places.');
    return met(L.length ? villes(L.slice(0, 20)) + (L.length > 20 ? `<details class="voir"><summary>Voir ${L.length - 20} autres villes</summary><div>${villes(L.slice(20))}</div></details>` : '') : '');
  }
  if (a.some(i => b.includes(i))) return dit('Départ et arrivée identiques', 'Choisis deux villes différentes.');
  if (v && v.some(i => a.includes(i) || b.includes(i))) return dit('L’étape est déjà sur le trajet', 'Choisis une autre ville que le départ et l’arrivée.');
  A = a; B = b;

  // Étape choisie : deux parties, avec les jours où la suite est à 0 €.
  if (v) {
    const r = M.passePar(a, v, b, q.date, q.suite || $('via').dataset.suite || null, h1, h2), g = r.debut.gratuit.length && r.fin.gratuit.length;
    dit(g ? `0 € en passant par ${q.via}` : `${q.from} à ${q.to}, avec étape à ${q.via}`, r.sejour > 0 ? `${dur(r.sejour)} sur place${g ? ', tout est à 0 €' : ''}.` : 'Voici quoi faire pour chaque partie.');
    B = v; let x = bloc(r.debut, { ...q, to: q.via, s: 'date' }, `Jusqu’à ${E(q.via)}, ${jour(q.date)}`);
    A = v; B = b; x += bloc(r.fin, { ...q, from: q.via, date: r.date, s: 'suite' }, `De ${E(q.via)} à ${E(q.to)}, ${jour(r.date)}`);
    if (r.jours.length > 1) x += `<section><h2>Repartir un autre jour</h2><p class="pt">La suite est à 0 € ces jours-là.</p>${autresDates(r.jours.filter(y => y.date !== r.date), 'suite')}</section>`;
    if (q.ret) x += retour(M.conseil(b, a, q.ret, h2), q);
    return met(x);
  }
  if (q.ret) {
    const r = M.allerRetour(a, b, q.date, q.ret, h1, h2), g1 = r.aller.gratuit.length, g2 = r.retour.gratuit.length, n = g1 && g2 ? r.aller.gratuit[0].legs.length + r.retour.gratuit[0].legs.length : 0, c = r.combos[0];
    dit(g1 && g2 ? 'C’est bon : aller et retour à 0 €' : g1 ? 'Aller à 0 €, retour à trouver' : g2 ? 'Retour à 0 €, aller à trouver' : BES.budget === 0 ? 'Pas de solution à 0 € à ces dates' : 'Pas encore à 0 € à ces dates', c ? `Tout est à 0 € en partant ${jour(c.aller.date)} et en rentrant ${jour(c.retour.date)}.` : n > 6 ? 'MAX accepte 6 réservations à la fois : réserve le retour une fois l’aller fait.' : 'Voici quoi faire pour chaque sens.');
    const court = s => jour(s, { weekday: 'short', day: 'numeric', month: 'short' });
    let x = c ? `<section><h2>Dates à 0 € aller et retour</h2>${liste(r.combos, c => `<button type="button" data-d="${c.aller.date}" data-ret="${c.retour.date}">${maj(court(c.aller.date))} au ${court(c.retour.date)}<small>0 €</small></button>`)}</section>` : '';
    x += bloc(r.aller, { ...q, s: 'date' }, `Aller, ${jour(q.date)}`);
    return met(x + retour(r.retour, q));
  }
  const r = M.conseil(a, b, q.date, h1), Q = { ...q, s: 'date' };
  dit(...verdict(r, q));
  let x = bloc(r, Q, '');
  if (BES.etape || BES.temps === 'large') {
    const L = M.escales(a, b, q.date, h1);
    if (L.length || BES.etape) x += `<section><h2>Villes où t’arrêter à 0 €</h2><p class="pt">${L.length ? 'Tout le trajet reste à 0 €, avec au moins 3 h sur place.' : 'Aucune étape à 0 € de bout en bout ce jour-là. Écris une ville : je te dis quoi faire.'}</p>${liste(L, y => `<button type="button" data-c="via" data-n="${E(y.nom)}" data-suite="${y.date}">${E(y.nom)}<small>${dur(y.sejour)} sur place</small></button>`)}</section>`;
  }
  const semaine = BES.souple || !r.gratuit.length;
  met(x + (semaine ? '<section id="semaine"></section>' : ''));
  if (semaine) setTimeout(() => autour(a, b, q.date, h1), 60);
}
function retour(r, q) { [A, B] = [B, A]; return bloc(r, { ...q, date: q.ret, s: 'ret', from: q.to, to: q.from }, `Retour, ${jour(q.ret)}`); }
// Les jours voisins, calculés après l'affichage du reste.
function autour(a, b, d, bes) {
  const S = $('semaine');
  if (!S) return;
  const L = M.autour(a, b, d, bes);
  if (!L.some(x => x.duree || x.chance != null)) return S.remove();
  S.innerHTML = colle(`<h2>Les jours autour</h2><p class="pt">0 € tout de suite, ou chance qu’une place s’ouvre.</p><div class="jours">${L.map(x => `<button type="button" data-d="${x.date}" data-s="date" class="${x.duree ? 'z' : ''}"${x.date === d ? ' aria-current="date"' : ''}>${jour(x.date, { weekday: 'short' })}<b>${+x.date.slice(8)}</b>${x.duree ? '0 €' : x.chance == null ? '–' : Math.max(5, Math.min(95, Math.round(x.chance * 20) * 5)) + ' %'}</button>`).join('')}</div>`);
}

// ---------- Rappels (fichier d'agenda) ----------
function agenda(ev, fichier) {
  const z = s => s.replace(/-/g, ''), t = m => p2(Math.floor(m / 60)) + p2(m % 60) + '00', txt = s => s.replace(/([,;])/g, '\\$1');
  const L = ev.map(([d, m, titre, texte], i) => ['BEGIN:VEVENT', `UID:${d}-${m}-${i}-${Math.random().toString(36).slice(2)}@freemax`, `DTSTAMP:${z(iso(new Date()))}T000000Z`, `DTSTART:${z(d)}T${t(m)}`, `DTEND:${z(d)}T${t(Math.min(1439, m + 15))}`, 'SUMMARY:' + txt(titre), 'DESCRIPTION:' + txt(texte), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + txt(titre), 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'].join('\r\n'));
  if (!L.length) return bulle('Le départ est dans moins de 24 h : confirme ton billet maintenant.');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Freemax//FR', ...L, 'END:VCALENDAR'].join('\r\n')], { type: 'text/calendar' })); a.download = fichier; document.body.append(a); a.click(); a.remove();
  bulle('Rappel créé : ouvre le fichier pour l’ajouter à ton agenda.');
}
// 24 h avant chaque départ, mais jamais après 15 h la veille : il faut confirmer avant 17 h.
function rappel(v) {
  const vus = new Set(), ev = [], now = new Date(), ici = iso(now), min = now.getHours() * 60 + now.getMinutes();
  for (const l of v.legs) { const d = date(l.t0); if (vus.has(d)) continue; vus.add(d); const L = v.legs.filter(x => date(x.t0) === d), z = L.some(x => x.etat !== 'ter'), m = z ? Math.min(l.t0 % 1440, 900) : l.t0 % 1440, j = plus(-1, d);
    if (j < ici || (j === ici && m <= min)) continue;
    ev.push([j, m, `Demain ${h(l.t0)} : ${nom(l.o)} - ${nom(L[L.length - 1].d)}`, `Confirme tes billets à 0 € avant 17 h, sinon ils sont annulés. ${L.map(x => `${h(x.t0)} ${nom(x.o)} - ${nom(x.d)} ${h(x.t1)}, train ${x.num}`).join('. ')}`]); }
  agenda(ev, 'freemax-rappel.ics');
}
const chercher = ({ q, moments }) => agenda(moments.flatMap(j => [...(j ? [] : [[plus(-1, q.date), 1025]]), [plus(-j, q.date), 420]]).filter(x => x[0] >= iso(new Date())).map(([d, m]) => [d, m, `Chercher une place à 0 € : ${q.from} - ${q.to}`, `Départ ${le(q.date)}. Regarde SNCF Connect, puis ${location.href.split('#')[0]}`]), 'freemax-places.ics');
let minuterie;
function bulle(t) { $('bulle').textContent = colle(t); $('bulle').hidden = false; clearTimeout(minuterie); minuterie = setTimeout(() => { $('bulle').hidden = true; }, 5000); }

// ---------- Actions ----------
function lance(defile) {
  if (!M) return;
  $('res').innerHTML = ''; dit('Recherche en cours'); $('go').disabled = true;
  if (defile) $('rt').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  setTimeout(() => { try { go(); } catch (e) { console.error(e); dit('La recherche a échoué', 'Recharge la page et réessaie.'); } finally { $('go').disabled = false; } }, 40);
}
$('f').addEventListener('submit', e => { e.preventDefault(); $('via').dataset.suite = ''; document.activeElement?.blur(); lance(innerWidth < 960); });
document.addEventListener('click', e => {
  const s = e.target.closest('a.sncf');
  if (s) { navigator.clipboard?.writeText(s.dataset.q).then(() => bulle(`Recherche copiée, colle-la dans SNCF Connect : ${s.dataset.q}`), () => {}); return; }
  const t = e.target.closest('button')?.dataset;
  if (!t) return;
  if (t.k) return choisit(t);
  if (t.r != null) return rappel(cartes[t.r]);
  if (t.a != null) return chercher(attentes[t.a]);
  if (t.d) { if (t.s === 'suite') $('via').dataset.suite = t.d; else { $(t.s || 'date').value = t.d; $('via').dataset.suite = ''; if (t.ret) $('ret').value = t.ret; } }
  else if (t.c) { $(t.c).value = t.n; if (t.c === 'via') { BES.etape = true; peint(); $('via').dataset.suite = t.suite || ''; } }
  else return;
  lance(true);
});

// Si le relevé du jour manque encore, on relit les places directement à la SNCF (ouverture vers 6 h 23, heure de Paris).
async function fraicheur(p) {
  const paris = d => new Date(new Date(d).toLocaleString('en-US', { timeZone: 'Europe/Paris' })), n = paris(Date.now()), attendu = n.getHours() * 60 + n.getMinutes() >= 385 ? iso(n) : plus(-1, iso(n));
  if (p.releve >= attendu || !p.codes) return p;
  const c = new AbortController(), t = setTimeout(() => c.abort(), 9000);
  try {
    const u = 'https://ressources.data.sncf.com/api/explore/v2.1/catalog/datasets/tgvmax', x = (await (await fetch(u, { signal: c.signal })).json()).metas.default, vu = x.data_processed || x.modified, j = iso(paris(vu));
    if (j <= p.releve) return p;
    const f = await fetch(u + '/exports/csv?delimiter=%3B&select=date%2Ctrain_no%2Corigine_iata%2Cdestination_iata&where=od_happy_card%3D%22OUI%22', { signal: c.signal });
    return f.ok && Moteur.actualise(p, await f.text(), j, vu) || p;
  } catch { return p; } finally { clearTimeout(t); }
}
(async () => {
  for (const k of ['date', 'ret']) $(k).min = plus(0);
  let l; try { l = JSON.parse(localStorage.getItem(KEY)); } catch {}
  const q = l?.q || { from: 'Lille', to: 'Marseille', date: plus(7) };
  if (l?.b) for (const k in BES) if (k in l.b) BES[k] = l.b[k];
  if (!q.date || q.date < plus(0)) { q.date = plus(1); q.ret = plus(3); }
  for (const k of CHAMPS) $(k).value = q[k] || '';
  peint();
  dit('Chargement des trains');
  const lit = async n => { const x = await fetch(DONNEES + n, { cache: 'no-cache' }); if (!x.ok) throw new Error(n + ' ' + x.status); return x.json(); };
  const [t, ter, mem] = await Promise.allSettled([lit('trains.json').then(fraicheur), lit('ter.json'), lit('rejeu.json')]);
  if (t.status !== 'fulfilled') return dit('Trains indisponibles', 'Recharge la page dans quelques minutes.');
  M = Moteur(t.value); if (ter.status === 'fulfilled') M.ajoute(ter.value); if (mem.status === 'fulfilled') M.ajouteMemoire(mem.value);
  $('villes').innerHTML = M.villes().map(v => `<option value="${E(v)}">`).join('');
  const hr = M.heure ? ' à ' + new Date(M.heure).toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':', ' h ') : '';
  $('maj').textContent = colle(M.releve < plus(-1) ? `Attention, les places datent du ${jour(M.releve)} : vérifie tout sur SNCF Connect.` : M.releve < plus(0) ? `Places relevées ${le(M.releve)}${hr}. ${new Date().getHours() < 8 ? 'Le relevé du jour arrive vers 7 h.' : 'Le relevé du jour a du retard : vérifie sur SNCF Connect.'}` : `Places relevées ce matin${hr}. Elles peuvent changer dans la journée.`);
  lance(false);
})();
}
