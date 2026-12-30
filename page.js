// Page Freemax : lit la demande, interroge le moteur (travail.js) et affiche les trajets à 0 €, ou quoi faire s'il n'y en a pas.
{
// Après un déménagement (scripts/adresse.py), l'ancienne adresse GitHub Pages renvoie vers l'adresse officielle, celle de la balise canonical.
{ const c = document.querySelector('link[rel=canonical]'); if (c && location.hostname.endsWith('.github.io') && new URL(c.href).hostname !== location.hostname) location.replace(c.href + location.search + location.hash); }
const $ = i => document.getElementById(i), tous = (s, r = document) => [...r.querySelectorAll(s)], E = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const p2 = n => String(n).padStart(2, '0'), iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const plus = (n, s) => { const d = s ? new Date(s + 'T12:00') : new Date(); d.setDate(d.getDate() + n); return iso(d); };
const jour = (s, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(s + 'T12:00').toLocaleDateString('fr-FR', o).replace(/(^| )1 (?=[a-zéû])/, '$11er '), le = s => 'le ' + jour(s), court = s => jour(s, { day: 'numeric', month: 'long' });
const h = t => p2(Math.floor(t / 60) % 24) + ':' + p2(t % 60), dur = m => m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + p2(m % 60) : '');
const maj = s => s[0].toUpperCase() + s.slice(1), pl = (n, s) => n > 1 ? s + 's' : s, liste = L => L.length < 2 ? L.join('') : L.slice(0, -1).join(', ') + ' et ' + L[L.length - 1];
const colle = s => s.replace(/(\d) (€|%|h|min|km|trains|chances)/g, '$1\u00a0$2').replace(/ h (\d\d)\b/g, ' h\u00a0$1').replace(/ sur 10\b/g, '\u00a0sur\u00a010').replace(/ ([:?!»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
const de = ([a, b]) => a === b ? `${a} €` : `${a} à ${b} €`;
const SNCF = 'https://www.sncf-connect.com/app/home/search', KEY = 'freemax2', HEURES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 24, 30, 36, 48, 72], CALME = matchMedia('(prefers-reduced-motion:reduce)').matches;
const B = { budget: 0, temps: 24, chgt: 3 }; // les limites choisies dans les fenêtres du train
let V = [], DATES = [], cartes = [], attentes = [], lance = 0, montre = false, derniere = null;

// ---------- Dialogue avec le moteur ----------
let appel, numero = 0;
const attendus = new Map(), charge = n => new Promise((ok, ko) => { const s = document.createElement('script'); s.src = n + '?v=16'; s.onload = ok; s.onerror = ko; document.head.append(s); });
try {
  const w = new Worker('travail.js?v=16');
  w.onmessage = ({ data: d }) => { const x = attendus.get(d.id); attendus.delete(d.id); if (x) 'erreur' in d ? x.ko(d.erreur) : x.ok(d.ok); };
  w.onerror = () => { for (const x of attendus.values()) x.ko({ message: 'moteur' }); attendus.clear(); };
  appel = m => new Promise((ok, ko) => { const id = ++numero; attendus.set(id, { ok, ko }); w.postMessage({ ...m, id }); });
} catch { // navigateur sans fil d'arrière-plan : le moteur tourne dans la page
  const la = (async () => { for (const n of ['config.js', 'moteur.js', 'travail.js']) await charge(n); })();
  appel = async m => { await la; await new Promise(r => setTimeout(r, 30)); return Travail(m); };
}
// Heure d'arrivée au plus tard (facultative) : elle allonge le temps permis jusqu'à cette heure, nuits en route comprises.
const besoin = () => {
  const b = { budget: B.budget, temps: B.temps * 60, trains: B.chgt + 1 }, v = $('arr').value, d0 = $('date').value;
  if (v && v.slice(0, 10) >= d0) { const d = v.slice(0, 10), m = +v.slice(11, 13) * 60 + +v.slice(14, 16); b.arrivee = { date: d, min: m }; b.temps = Math.max(b.temps, Math.min(4320, Math.round((Date.parse(d + 'T12:00') - Date.parse(d0 + 'T12:00')) / 6e4) + m)); }
  return b;
};

// ---------- Le train : budget, temps, changements ----------
function peint() {
  $('v-budget').textContent = B.budget + '\u00a0€'; $('v-temps').textContent = B.temps + '\u00a0h'; $('v-chgt').textContent = B.chgt;
  for (const k of ['budget', 'temps']) { if (document.activeElement !== $(k)) $(k).value = B[k]; $(k).style.width = Math.max(1, $(k).value.length) + .25 + 'ch'; const r = $(k + '-r'); r.value = k === 'budget' ? B.budget : HEURES.reduce((m, x, i) => x <= B.temps ? i : m, 0); r.style.setProperty('--p', 100 * (r.value - r.min) / (r.max - r.min) + '%'); }
  $('budget-r').setAttribute('aria-valuetext', B.budget + ' euros'); $('temps-r').setAttribute('aria-valuetext', B.temps + ' heures');
  for (const b of tous('.nombres button')) b.setAttribute('aria-pressed', String(+b.dataset.n === B.chgt));
}
let retard;
function regle(k, x, saute) { // change une limite ; si des résultats sont affichés, ils se mettent à jour
  if (B[k] === x) return;
  B[k] = x; peint(); garde();
  if (saute) { const f = document.querySelector(`.fenetre[data-k=${k}]`); f.classList.remove('change'); void f.offsetWidth; f.classList.add('change'); }
  if (montre) { $('main').classList.add('vieux'); clearTimeout(retard); retard = setTimeout(() => cherche(), saute ? 0 : 260); }
}
function ouvre(k) {
  for (const f of tous('.fenetre')) f.setAttribute('aria-expanded', String(f.dataset.k === k));
  if (k) for (const p of tous('.panneau')) p.hidden = p.dataset.p !== k;
  $('reglage').classList.toggle('ouvert', !!k);
  if (k) { $('indice').hidden = true; try { localStorage.setItem(KEY + '-vu', 1); } catch {} }
}
for (const k of ['budget', 'temps']) {
  const max = k === 'budget' ? 300 : 72, min = k === 'budget' ? 0 : 1;
  $(k + '-r').addEventListener('input', e => regle(k, k === 'budget' ? +e.target.value : HEURES[e.target.value]));
  $(k).addEventListener('focus', e => e.target.select());
  $(k).addEventListener('input', e => { const x = parseInt(e.target.value.replace(/\D/g, ''), 10); if (!isNaN(x)) regle(k, Math.max(min, Math.min(max, x))); });
  $(k).addEventListener('blur', e => { e.target.value = B[k]; });
}

// ---------- Saisie des villes ----------
const norme = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\bsaint(e?)\b/g, 'st$1');
let cles = [];
function propose(champ) {
  const n = norme(champ.value), a = [], b = [];
  if (n) for (let i = 0; i < V.length && a.length < 6; i++) if (cles[i].startsWith(n)) a.push(V[i]); else if (b.length < 6 && cles[i].includes(' ' + n)) b.push(V[i]);
  const L = [...a, ...b].slice(0, 6); ferme();
  if (!L.length || L.some(x => norme(x) === n)) return; // nom complet : rien à proposer
  const u = document.createElement('ul'); u.className = 'choix'; u.id = 'choix'; u.setAttribute('role', 'listbox');
  u.innerHTML = L.map((x, i) => `<li role="option" id="c${i}" aria-selected="false">${E(x)}</li>`).join('');
  champ.parentNode.append(u); champ.setAttribute('aria-expanded', 'true'); champ.setAttribute('aria-controls', 'choix');
}
function ferme() { $('choix')?.remove(); for (const i of ['de', 'vers']) { $(i).setAttribute('aria-expanded', 'false'); $(i).removeAttribute('aria-activedescendant'); } }
function prend(champ, x) { champ.value = x; ferme(); garde(); if (champ.id === 'de' && !$('vers').value) $('vers').focus(); else { champ.blur(); if (montre) cherche(); } }
for (const i of ['de', 'vers']) {
  const c = $(i);
  c.addEventListener('focus', () => { const v = c.value; if (v) setTimeout(() => { if (c.value === v) c.select(); }, 0); }); // un nom déjà écrit se remplace d'un coup
  c.addEventListener('input', () => propose(c));
  c.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== c && c.parentNode.querySelector('.choix')) ferme(); }, 200));
  c.parentNode.addEventListener('mousedown', e => { if (e.target.closest('.choix')) e.preventDefault(); }); // garde le curseur dans le champ
  c.parentNode.addEventListener('click', e => { const l = e.target.closest('.choix li'); if (l) { e.preventDefault(); prend(c, l.textContent); } });
  c.addEventListener('keydown', e => {
    const L = tous('.choix li'), k = L.findIndex(x => x.getAttribute('aria-selected') === 'true');
    if (e.key === 'Escape') return ferme();
    if (e.key === 'Enter' && L.length) { e.preventDefault(); return prend(c, L[Math.max(0, k)].textContent); }
    if (!L.length || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    const n = (k + (e.key === 'ArrowDown' ? 1 : -1) + L.length) % L.length;
    L.forEach((x, j) => x.setAttribute('aria-selected', String(j === n))); c.setAttribute('aria-activedescendant', 'c' + n);
  });
}
const date = d => { $('date').value = d; $('date-t').textContent = d === plus(0) ? 'Aujourd’hui' : d === plus(1) ? 'Demain' : maj(jour(d)); };
$('date').addEventListener('change', e => { if (!e.target.value) return date(plus(1)); date(e.target.value); garde(); if (montre) cherche(); });
$('date').addEventListener('click', e => { try { e.target.showPicker(); } catch {} });
$('inverse').addEventListener('click', () => { [$('de').value, $('vers').value] = [$('vers').value, $('de').value]; garde(); if (montre && $('de').value) cherche(); });
const garde = () => { try { localStorage.setItem(KEY, JSON.stringify({ de: $('de').value, vers: $('vers').value, date: $('date').value, arr: $('arr').value, ...B })); } catch {} };

// ---------- Un trajet ----------
// SNCF Connect n'accepte pas de lien avec le trajet : on copie la recherche, puis on ouvre la page de réservation.
const sncf = (l, t, plein) => `<a class="bt${plein ? ' plein' : ''}" href="${SNCF}" target="_blank" rel="noopener" data-q="${E(`${l.de} ${l.a} ${court(l.jour)} ${h(l.t0).replace(':', 'h')}`)}">${t}</a>`;
const changements = v => v.legs.length > 1 ? `${v.legs.length - 1} ${pl(v.legs.length - 1, 'changement')}` : 'direct', nuit = v => v.nuits ? `, ${v.nuits > 1 ? v.nuits + ' nuits' : 'une nuit'} en route` : '';
const par = v => v.par.length ? ', par ' + liste([...new Set(v.par)]) : ', direct', gratuit = v => v.legs.every(l => l.etat === 'libre');
// Le trajet d'un coup d'œil : traits pleins dans le train, pointillés pendant les attentes.
const frise = v => `<span class="frise" aria-hidden="true">${v.legs.map((l, i) => { const p = v.legs[i - 1], g = m => Math.round(Math.sqrt(Math.max(10, m)) * 10) / 10; return (p ? `<i class="a" style="flex:${g(l.t0 - p.t1)}"></i>` : '') + `<i style="flex:${g(l.t1 - l.t0)}"></i>`; }).join('')}</span>`;
function detail(l, mode) {
  const n = E(l.num);
  if (l.etat === 'libre') return `Train ${n}, <span class="zero">0 €</span>`;
  if (l.etat === 'ter') return `${l.car ? 'Car' : 'TER'} ${n}, environ ${l.prix[0]} €`;
  if (l.etat === 'ouigo') return `OUIGO ${n}, 0 € si une place MAX s’affiche`;
  return mode === 'guetter' ? `Train ${n}, <b>à guetter</b>` : `Train ${n}, ${l.prix ? de(l.prix) : 'prix sur SNCF Connect'}`;
}
function etapes(v, mode) {
  const L = v.legs, z = L[L.length - 1];
  return `<ol class="ligne">${L[0].avant && L[0].avant.t ? `<li class="attente"><time>${h(v.t0)}</time><p>Rejoins ${E(L[0].de)} ${L[0].avant.type}, compte ${dur(L[0].avant.t)}</p></li>` : ''}${L.map((l, i) => {
    const p = L[i - 1];
    let x = '';
    if (p) {
      const w = l.t0 - p.t1, meme = p.id === l.id, serre = !meme && (p.lien ? w - p.lien.t < 10 : w < 20), dort = w > 180 && p.jour1 !== l.jour || (w > 300 && l.t0 % 1440 > 300 && l.t0 % 1440 < 660 && p.t1 % 1440 < 180);
      x = `<li class="attente${serre ? ' serre' : ''}"><p>${meme ? 'Même train, deuxième billet : tu changes peut-être de place' : dur(w) + (p.lien ? ` pour rejoindre ${E(l.de)} ${p.lien.type}` : ' d’attente') + (dort ? ' : nuit sur place, logement à prévoir' : serre ? ' : serré' : '')}</p></li>`;
    }
    return x + (!p || p.jour !== l.jour ? `<li class="date">${maj(jour(l.jour))}</li>` : '') + `<li class="gare"><time>${h(l.t0)}</time><b>${E(l.de)}</b></li><li class="troncon"><p>${detail(l, mode)}<br>${sncf(l, `${l.etat === 'libre' ? 'Réserver' : mode === 'guetter' || l.etat === 'ouigo' ? 'Regarder' : 'Voir le prix'} sur SNCF Connect`, l.etat === 'libre')}</p></li><li class="gare arr"><time>${h(l.t1)}</time><b>${E(l.a)}</b></li>`;
  }).join('')}${z.lien ? `<li class="attente"><time>${h(v.t1)}</time><p>Arrivée à ${E(z.lien.vers)} ${z.lien.type}, compte ${dur(z.lien.t)}</p></li>` : ''}</ol>`;
}
function offre(v, ouverte, mode) {
  const n = cartes.push(v) - 1, z = gratuit(v), q = Math.round((Date.parse(v.arrivee) - Date.parse(v.date)) / 864e5), prix = mode === 'guetter' ? '<span>0 € ?</span>' : v.prix ? `<span>≈ ${v.prix} €</span>` : '<span class="zero">0 €</span>';
  return `<article class="offre"><button type="button" class="tete" aria-expanded="${!!ouverte}" data-o><span class="haut"><span>${h(v.t0)}</span>${frise(v)}<span>${h(v.t1)}${q ? `<sup>+${q}</sup>` : ''}</span>${prix}</span><span class="bas"><span>${dur(v.t1 - v.t0)}${par(v)}${nuit(v)}</span><i class="fleche"></i></span></button>
<div class="plus${ouverte ? ' ouvert' : ''}"><div>${etapes(v, mode)}${mode === 'guetter' ? '' : `<div class="note"><p>${v.legs.some(l => l.etat === 'libre') ? `${v.legs.length > 1 ? 'Réserve un billet par train. ' : ''}Confirme ${v.legs.length > 1 ? 'chaque billet à 0 €' : 'ton billet'} avant 17 h la veille, sinon il est annulé.` : 'Prix estimé, réduction MAX de 30 % déduite.'}</p><button type="button" class="bt" data-r="${n}">Me le rappeler 24 h avant</button></div>`}</div></div></article>`;
}

// ---------- Quoi faire ----------
const chance = p => p >= .9 ? '9 chances sur 10' : Math.max(5, Math.round(p * 20) * 5) + ' %';
// Quand regarder : les derniers matins avant le départ (3 fin 2026, le moteur l'adapte). La veille au soir en plus, si le train part avant la mise à jour du matin.
function quand(o, d) {
  const tot = o.voyages[0].v.legs.some(l => l.etat === 'ferme' && l.jour === d && l.t0 % 1440 < 480), debut = [plus(1 - (o.matins || 3), d), plus(1)].sort()[1];
  if (d === plus(1)) return `Regarde SNCF Connect ce soir après 17 h${tot ? ' : le train part tôt demain' : ', puis reviens ici demain dès 6 h 45'}.`;
  return `Reviens ici ${debut === d ? 'le matin du départ' : 'chaque matin'} dès 6 h 45${debut === d ? '' : `, à partir du ${jour(debut)}`}.${tot ? ' Le train part tôt : regarde aussi SNCF Connect la veille après 17 h.' : ''}`;
}
const palier = m => HEURES.find(x => x * 60 >= m) || 72;
function piste(o, q) {
  const L = (titre, sous, prix, regle) => `<li><button type="button" class="piste" ${regle}><span><b>${titre}</b><small>${sous}</small></span><span${prix === '0 €' ? ' class="zero"' : ''}>${prix}</span><i class="fleche d"></i></button></li>`, v = o.v;
  if (o.type === 'date') return L(`Pars ${le(o.date)}`, `${dur(v.t1 - v.t0)}${par(v)}${nuit(v)}${v.arrivee !== v.date ? `, arrivée ${le(v.arrivee)}` : ''}`, '0 €', `data-d="${o.date}"`);
  if (o.type === 'limite') { const t = palier(v.t1 - v.t0), n = v.legs.length - 1; return L(`Accepte ${[o.temps ? `${t} h de trajet` : '', o.trains ? `${n} ${pl(n, 'changement')}` : ''].filter(Boolean).join(' et ')}`, `${dur(v.t1 - v.t0)}${par(v)}${nuit(v)}`, '0 €', `${o.temps ? `data-t="${t}"` : ''} ${o.trains ? `data-c="${n}"` : ''}`); }
  if (o.type === 'budget') { const b = Math.ceil(v.prix / 5) * 5; return L(`Mets un budget de ${b} €`, `${dur(v.t1 - v.t0)}${par(v)}${nuit(v)}`, `≈ ${v.prix} €`, `data-b="${b}"`); }
  if (o.type === 'court') { const t = palier(v.t1 - v.t0), n = v.legs.length - 1; return L(`Accepte ${[o.temps ? `${t} h de trajet` : '', o.trains ? `${n} ${pl(n, 'changement')}` : ''].filter(Boolean).join(' et ')}`, `C’est le minimum : ${dur(v.t1 - v.t0)}${par(v)}.`, '', `${o.temps ? `data-t="${t}"` : ''} ${o.trains ? `data-c="${n}"` : ''}`); }
  if (o.type === 'ouigo') { const l = v.legs.find(l => l.etat === 'ouigo'); return `<li class="bloc"><div class="titre"><span>Vérifie le OUIGO de ${h(l.t0)}</span><span>0 € ?</span></div><p>${dur(v.t1 - v.t0)}${par(v)}${nuit(v)}. Les places MAX des OUIGO ne sont pas publiées : s’il s’affiche à 0 €, réserve tout de suite.</p>${v.legs.length > 1 ? '' : sncf(l, 'Regarder sur SNCF Connect')}${v.legs.length > 1 ? replie(`<div class="offres">${offre(v, true, 'guetter')}</div>`, 'Voir le trajet') : ''}</li>`; }
  const x = o.voyages[0].v, n = attentes.push({ ...q, matins: o.matins || 3, t0: x.t0 }) - 1, reste = o.gare ? (o.sens === 'arrivee' ? ` Il reste environ ${o.km} km jusqu’à ${E(q.vers)} : TER à ${o.prix} € environ, ou covoiturage.` : ` ${E(o.gare)} est à environ ${o.km} km de ${E(q.de)} : TER à ${o.prix} € environ, ou covoiturage.`) : '';
  return `<li class="bloc"><div class="titre"><span>${o.gare ? (o.sens === 'arrivee' ? `Vise ${E(o.gare)}` : `Pars de ${E(o.gare)}`) : 'Guette une place à 0 €'}</span><span>${chance(o.chance)}</span></div><p>${quand(o, q.date)}${reste}${o.ouigo ? ' Vérifie d’abord le OUIGO : sans place MAX, ça ne marchera pas.' : ''}${x.legs.some(l => l.etat === 'libre') ? ' Réserve déjà la partie à 0 €, l’annulation est gratuite.' : ''}</p><button type="button" class="bt" data-a="${n}">Me rappeler de regarder</button>${replie(`<div class="offres">${offre(x, true, 'guetter')}</div>`, 'Voir le trajet')}</li>`;
}
const replie = (c, t) => `<button type="button" class="lien" aria-expanded="false" data-v>${t}</button><div class="plus"><div>${c}</div></div>`;


// ---------- Le plan : quoi réserver, quoi surveiller, quand payer ----------
const MATIN = 405; // 6 h 45 : la SNCF publie ses places vers 6 h 30
const rel = d => d === plus(0) ? 'aujourd’hui' : d === plus(1) ? 'demain' : le(d), hm = m => h(m).replace(/^0/, '').replace(':', ' h ').replace(' h 00', ' h');
// Heure limite pour décider de payer : le matin du départ si le train part l'après-midi, sinon la veille au soir.
const limite = (d, t0) => t0 % 1440 >= 780 ? [d, Math.min(690, t0 % 1440 - 150)] : [plus(-1, d), 1080];
// Seulement des heures à venir, et jamais après l'heure limite : un train du matin est parti avant le relevé de 6 h 45.
function horaires(q, matins, t0) {
  const now = new Date(), ici = iso(now), min = now.getHours() * 60 + now.getMinutes(), d = q.date, lim = limite(d, t0), L = [];
  for (let i = matins - 1; i >= 0; i--) L.push([plus(-i, d), MATIN, 'Regarder les places à 0 €', 'Nouvelles places SNCF du jour.']);
  L.push([plus(-1, d), 990, 'Confirmer mes billets à 0 €', 'Avant 17 h, sinon la SNCF les annule.'], [plus(-1, d), 1025, 'Regarder les places à 0 €', 'Places rendues par ceux qui n’ont pas confirmé à 17 h.'], [...lim, 'Décider : payer ou pas', 'Si toujours rien à 0 €, prends le billet payant le moins cher.']);
  return L.filter(([j, m]) => (j > ici || (j === ici && m > min)) && (j < lim[0] || (j === lim[0] && m <= lim[1]))).sort((x, y) => x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1]).map(([j, m, t, x]) => [j, m, `${t} : ${q.de} - ${q.vers}`, `${x} Départ ${le(d)}.`]);
}
let plans = [];
function plan(r, q, g, paye) {
  const v = g && g.voyages[0].v, libres = v ? v.legs.filter(l => l.etat === 'libre') : [], pay = paye[0] || r.pistes.find(x => x.type === 'budget')?.v;
  const t0 = (v || pay)?.t0 ?? 600, H = horaires(q, g?.matins || 3, t0), lim = limite(q.date, t0), n = plans.push(H) - 1;
  const R = H.filter(x => x[2].startsWith('Regarder')), sem = d => d === plus(0) ? 'aujourd’hui' : d === plus(1) ? 'demain' : jour(d, { weekday: 'long' });
  const vois = [...new Set(R.map(x => x[0]))].map(d => `${sem(d)} à ${liste(R.filter(x => x[0] === d).map(x => hm(x[1])))}`);
  const train = l => `le ${l.car ? 'car' : 'train'} ${E(l.num)} ${E(l.de)} → ${E(l.a)} (${l.jour !== q.date ? jour(l.jour, { weekday: 'long' }) + ' ' : ''}${h(l.t0)})`, manque = v ? v.legs.filter(l => !['libre', 'ter', 'ouigo'].includes(l.etat)) : [];
  const achat = pay && (L => L.length === 1 ? train(L[0]) : `le trajet de ${h(pay.t0)}${par(pay)}`)(pay.legs.filter(l => l.etat !== 'libre'));
  const L = [
    ['Réserve maintenant', libres.length ? `${maj(liste(libres.map(train)))} à 0 €. L’annulation est gratuite.` : 'Rien n’est encore à 0 € sur ce trajet.'],
    ['Surveille', g ? `${chance(g.chance).includes('%') ? chance(g.chance) + ' de chances' : maj(chance(g.chance))} que ${manque.length ? liste(manque.map(train)) : 'ce trajet'} ${manque.length > 1 ? 's’ouvrent' : 's’ouvre'} à 0 €.${vois.length ? ` Regarde ${vois.length > 1 ? vois.slice(0, -1).join(', ') + ', puis ' + vois[vois.length - 1] : vois[0]}.` : ''}` : 'Peu de chances de 0 € sur ce trajet.'],
    ['Ta limite', `${maj(rel(lim[0]))} à ${hm(lim[1])} : si rien ne s’est ouvert, achète ${pay ? `${achat}, ≈ ${pay.prix} €` : 'le billet le moins cher sur SNCF Connect'}.`]];
  return `<section class="plan"><h3>Le plan</h3><ol>${L.map(([t, x]) => `<li><b>${t}</b><span>${x}</span></li>`).join('')}</ol>${v ? replie(`<div class="offres">${offre(v, true, 'guetter')}</div>`, 'Voir le trajet surveillé') : ''}${H.length ? `<button type="button" class="bt" data-plan="${n}">Ajouter ces heures à mon agenda</button>` : ''}</section>`;
}

// ---------- Résultats ----------
const dit = (t, s = '') => { $('rt').textContent = colle(t); $('rs').textContent = colle(s); };
const met = x => { $('res').innerHTML = colle(x); };
function resultats(r, q) {
  const A = q.besoin.arrivee, z = r.offres.filter(v => !v.prix), paye = r.offres.filter(v => v.prix), g = r.pistes.find(x => x.type === 'guetter' && !x.gare), aPlan = !z.length && !!(g || paye.length || r.pistes.some(o => o.type === 'budget')), P = r.pistes.filter(o => !(aPlan && o === g)).slice(0, 4), ici = `${q.de} – ${q.vers}, ${jour(q.date)}${A ? `, arrivée avant ${A.date === q.date ? '' : court(A.date) + ' '}${hm(A.min)}` : ''}.`;
  if (z.length) dit(`0 € en ${dur(z[0].t1 - z[0].t0)}`, `${ici}${r.valeur ? ` Au lieu de ${de(r.valeur)}.` : ''}`);
  else if (paye.length) dit(`À partir de ${paye[0].prix} €`, `${ici} Pas de trajet à 0 € pour l’instant.`);
  else if (P[0] && P[0].type === 'court') dit(q.besoin.trains === 1 ? 'Aucun train direct' : 'Impossible dans ces limites', `${ici} Voici ce qu’il faut accepter.`);
  else if (r.ref === null && !r.pistes.length) dit('Aucun train trouvé', `${ici} ${q.date >= plus(27) ? 'Les trains de cette date ne sont pas encore tous publiés.' : 'Essaie une autre date ou une grande gare voisine.'}`);
  else if (g && g.chance >= .5) dit(`${chance(g.chance)} d’être à 0 €`.replace(/^(\d+ %)/, '$1 de chances'), `${ici} Les places ne sont pas encore ouvertes.`);
  else dit('Pas encore à 0 €', `${ici} Voici quoi faire.`);
  const n = z.length > 3 ? 3 : z.length;
  let x = (aPlan ? plan(r, q, g, paye) : '') + `<div class="jours" role="group" aria-label="Autres jours de départ">${r.jours.filter(j => j.date >= plus(0)).map(j => `<button type="button" data-d="${j.date}"${j.date === q.date ? ' aria-current="date"' : ''}>${j.date.slice(8) === '01' ? jour(j.date, { month: 'short' }) : jour(j.date, { weekday: 'short' })}<b>${+j.date.slice(8)}</b><em${j.duree ? ' class="zero"' : ''} data-j="${j.date}">${j.duree ? '0 €' : j.date === plus(0) ? '–' : ''}</em></button>`).join('')}</div><p class="legende">Sous chaque jour : <span class="zero">0 €</span> si une place est libre, sinon la chance qu’une place s’ouvre.</p>`;
  if (r.offres.length) x += `<div class="offres">${[...z.slice(0, n), ...paye].map(v => offre(v, r.offres.length === 1)).join('')}</div>`;
  if (z.length > n) x += replie(`<div class="offres">${z.slice(n, 14).map(v => offre(v)).join('')}</div>`, `${z.length - n} ${pl(z.length - n, 'autre')} ${pl(z.length - n, 'trajet')} à 0 €`);
  if (P.length) x += `<h3>${aPlan ? 'Autres pistes' : z.length ? 'Pour gagner du temps' : paye.length ? 'Pour payer moins, ou rien' : 'Quoi faire'}</h3><ul class="pistes">${P.map(o => piste(o, q)).join('')}</ul>`;
  x += `<button type="button" class="lien" data-retour>Chercher le retour</button>`;
  met(x);
  const c = document.querySelector('.jours [aria-current]'), s = document.querySelector('.jours');
  if (c) s.scrollLeft = c.offsetLeft - s.offsetLeft - (s.clientWidth - c.offsetWidth) / 2;
  chances(r.jours, q);
}
// Chance des jours voisins sans 0 €, du plus proche au plus lointain de la date choisie.
async function chances(J, q) {
  const n = lance, i = J.findIndex(x => x.date === q.date);
  for (const x of J.map((x, k) => ({ ...x, k })).filter(x => !x.duree && x.date > plus(0) && Math.abs(x.k - i) < 8).sort((x, y) => Math.abs(x.k - i) - Math.abs(y.k - i))) {
    let c = null; try { c = await appel({ quoi: 'chance', de: q.de, vers: q.vers, date: x.date, besoin: q.besoin }); } catch {}
    if (n !== lance) return;
    const e = document.querySelector(`[data-j="${x.date}"]`); if (e) e.textContent = c == null || c < .03 ? '–' : Math.max(5, Math.min(95, Math.round(c * 20) * 5)) + '\u00a0%';
  }
}
const haut = () => $('main').scrollIntoView({ block: 'start', behavior: CALME ? 'auto' : 'smooth' });
async function cherche(defile) {
  const q = { de: $('de').value.trim(), vers: $('vers').value.trim(), date: $('date').value, besoin: besoin() }, n = ++lance, M = $('main');
  if (!q.de) return $('de').focus();
  garde(); clearTimeout(retard);
  if (!montre || defile) { M.hidden = false; dit('Je cherche', ''); $('res').innerHTML = '<div class="passe"></div>'; } else M.classList.add('vieux');
  montre = true;
  if (defile) haut();
  let r;
  try { r = await appel({ quoi: 'cherche', ...q }); } catch (e) {
    if (n !== lance) return;
    M.classList.remove('vieux');
    if (e && e.inconnu) { const c = e.inconnu === q.de ? 'de' : 'vers'; dit(`« ${e.inconnu} » est introuvable`, e.proches.length ? 'Tu voulais dire :' : 'Vérifie l’orthographe, ou essaie la grande ville la plus proche.'); return met(`<div class="villes">${e.proches.map(x => `<button type="button" data-ville="${c}" data-n="${E(x)}">${E(x)}</button>`).join('')}</div>`); }
    dit('La recherche a échoué', 'Recharge la page et réessaie.'); return met('');
  }
  if (n !== lance) return;
  M.classList.remove('vieux'); cartes = []; attentes = []; plans = [];
  if (r.tropTot) { const j = plus(-r.horizon, q.date); dit('Trop tôt pour cette date', `Les places MAX ouvrent ${r.horizon} jours avant. Reviens ${le(j)}.`); plans = [[[j, MATIN, `Places MAX ouvertes : ${q.de} - ${q.vers || 'partout'}`, `Les places du ${le(q.date)} sont publiées : cherche sur Freemax.`]]]; return met(`<button type="button" class="bt" data-plan="0">Me le rappeler ${le(j)}</button>`); }
  if (r.identiques) { dit('Départ et arrivée identiques', 'Choisis deux villes différentes.'); return met(''); }
  if (r.partout) {
    const L = r.partout, ville = x => `<button type="button" data-ville="vers" data-n="${E(x.nom)}">${E(x.nom)}<small>${dur(x.duree)}${x.trains > 1 ? `, ${x.trains - 1} ${pl(x.trains - 1, 'changement')}` : ''}</small></button>`;
    dit(L.length ? `${L.length} ${pl(L.length, 'ville')} à 0 €` : 'Aucune ville à 0 €', `Au départ de ${q.de}, ${jour(q.date)}.${L.length ? ' Touche une ville pour voir ses trains.' : ' Essaie un autre jour : le mardi, le mercredi et le jeudi ont plus de places.'}`);
    return met(L.length ? `<div class="villes">${L.slice(0, 20).map(ville).join('')}</div>${L.length > 20 ? replie(`<div class="villes">${L.slice(20).map(ville).join('')}</div>`, `${L.length - 20} autres villes`) : ''}` : '');
  }
  resultats(r, q);
  if (defile) haut(); // la page est plus longue maintenant : le titre peut monter en haut de l'écran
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
  for (const l of v.legs) { if (vus.has(l.jour)) continue; vus.add(l.jour); const L = v.legs.filter(x => x.jour === l.jour), m = L.some(x => x.etat !== 'ter') ? Math.min(l.t0 % 1440, 900) : l.t0 % 1440, j = plus(-1, l.jour);
    if (j < ici || (j === ici && m <= min)) continue;
    ev.push([j, m, `Demain ${h(l.t0)} : ${l.de} - ${L[L.length - 1].a}`, `Confirme tes billets à 0 € avant 17 h, sinon ils sont annulés. ${L.map(x => `${h(x.t0)} ${x.de} - ${x.a} ${h(x.t1)}, train ${x.num}`).join('. ')}`]); }
  agenda(ev, 'freemax-rappel.ics');
}
// Les derniers matins avant le départ, la veille à 16 h 30 et 17 h 05, et l'heure limite pour payer.
const guetter = q => agenda(horaires(q, q.matins, q.t0), 'freemax-places.ics');
let minuterie;
function bulle(t) { $('bulle').textContent = colle(t); $('bulle').hidden = false; clearTimeout(minuterie); minuterie = setTimeout(() => { $('bulle').hidden = true; }, 5000); }

// ---------- Actions ----------
$('arr').addEventListener('change', () => { garde(); if (montre) cherche(); });
$('f').addEventListener('submit', e => { e.preventDefault(); ferme(); ouvre(null); document.activeElement?.blur(); cherche(true); });
document.addEventListener('click', e => {
  const s = e.target.closest('a[data-q]');
  if (s) { navigator.clipboard?.writeText(s.dataset.q).then(() => bulle(`Recherche copiée, colle-la dans SNCF Connect : ${s.dataset.q}`), () => {}); return; }
  const b = e.target.closest('button'), t = b?.dataset;
  if (!t) return;
  if (t.k) return ouvre(b.getAttribute('aria-expanded') === 'true' ? null : t.k);
  if (t.n && b.closest('.nombres')) return regle('chgt', +t.n);
  if ('o' in t || 'v' in t) { const o = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', String(o)); b.nextElementSibling.classList.toggle('ouvert', o); return; }
  if (t.r != null) return rappel(cartes[t.r]);
  if (t.a != null) return guetter(attentes[t.a]);
  if (t.plan != null) return agenda(plans[t.plan], 'freemax-plan.ics');
  if (t.d) { date(t.d); garde(); cherche(); if (b.classList.contains('piste')) haut(); return; }
  if (t.t || t.c || t.b) { if (t.t) regle('temps', +t.t, true); if (t.c) regle('chgt', +t.c, true); if (t.b) regle('budget', +t.b, true); return haut(); }
  if (t.ville) { $(t.ville).value = t.n; cherche(); return haut(); }
  if ('retour' in t) { [$('de').value, $('vers').value] = [$('vers').value, $('de').value]; const d = plus(2, $('date').value); date(DATES.length && d > DATES[DATES.length - 1] ? DATES[DATES.length - 1] : d); cherche(); haut(); }
});

// ---------- Départ ----------
(async () => {
  let l = {}; try { l = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  for (const k in B) if (Number.isFinite(l[k])) B[k] = l[k];
  $('date').min = plus(0); $('de').value = l.de || ''; $('vers').value = l.vers || ''; date(l.date >= plus(0) ? l.date : plus(1)); $('arr').value = l.arr && l.arr.slice(0, 10) >= plus(0) ? l.arr : ''; peint(); ouvre(null);
  try { $('indice').hidden = !!localStorage.getItem(KEY + '-vu'); } catch {}
  if (l.de) cherche(); // on reprend la dernière recherche
  try {
    const d = await appel({ quoi: 'debut' });
    V = d.villes; cles = V.map(norme); DATES = d.dates; $('date').max = plus(60);
    const hr = d.heure ? ' à ' + new Date(d.heure).toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':', ' h ') : '';
    $('maj').textContent = colle(d.releve < plus(-1) ? `Attention, les places datent du ${jour(d.releve)} : vérifie tout sur SNCF Connect.` : d.releve < plus(0) ? `Places relevées ${le(d.releve)}${hr}. ${new Date().getHours() < 8 ? 'Le relevé du jour arrive vers 7 h.' : 'Le relevé du jour a du retard : vérifie sur SNCF Connect.'}` : `Places relevées ce matin${hr}. Elles peuvent changer dans la journée.`);
  } catch { $('main').hidden = false; dit('Trains indisponibles', 'Recharge la page dans quelques minutes.'); met(''); }
})();
}
