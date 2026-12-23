"""Jours de forte affluence (vacances scolaires, jours fériés et ponts), sans entretien.

Le moteur s'en sert pour comparer un départ aux journées passées qui lui ressemblent.
Sources des vacances, de la plus sûre à la moins sûre :
  1. le calendrier officiel du ministère de l'Éducation nationale (données ouvertes), puis sa version iCal ;
  2. le relevé quotidien des vacances publié par Antoine Augusti (data.gouv.fr), d'après les arrêtés ;
  3. la dernière version téléchargée avec succès (calendrier.json des données en ligne) ;
  4. pour une année pas encore publiée, une estimation d'après les règles habituelles
     (94 % des jours d'affluence retrouvés sur les années scolaires 2015 à 2027).
Les jours fériés se calculent, Pâques compris.
"""
import csv, datetime, io, json, os, re, urllib.request, zoneinfo

J = datetime.timedelta(1)
PARIS = zoneinfo.ZoneInfo("Europe/Paris")
SOURCES = [
    ("officiel", "https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-calendrier-scolaire/exports/json"),
    ("ical", "https://fr.ftp.opendatasoft.com/openscol/fr-en-calendrier-scolaire/Zone-A-B-C-Corse.ics"),
    ("augusti", "https://raw.githubusercontent.com/AntoineAugusti/vacances-scolaires/master/data.csv"),
]


def jour(s):
    """Date à Paris d'une valeur « 2026-10-16T22:00:00+00:00 », « 2026-10-17 » ou « 20261017 »."""
    s = str(s).strip()
    if re.fullmatch(r"\d{8}", s):
        s = f"{s[:4]}-{s[4:6]}-{s[6:]}"
    if len(s) <= 10:
        return datetime.date.fromisoformat(s[:10])
    t = datetime.datetime.fromisoformat(s.replace("Z", "+00:00"))
    return (t.astimezone(PARIS) if t.tzinfo else t).date()


def fusionne(plages, ecart=1):
    """Réunit les plages [début, fin] qui se chevauchent ou se touchent."""
    r = []
    for a, b in sorted(plages):
        if r and (a - r[-1][1]).days <= ecart:
            r[-1][1] = max(r[-1][1], b)
        else:
            r.append([a, b])
    return r


# ---------- Lecture des sources : plages de jours sans classe, toutes zones de métropole confondues ----------
def lit_officiel(octets):
    """Export JSON du ministère. start_date : dernier jour de classe ; end_date : jour de la reprise."""
    plages = []
    for r in json.loads(octets):
        r = r.get("fields", r)
        k = {c.lower(): c for c in r}
        debut = next((k[c] for c in k if "start" in c or "debut" in c), None)
        fin = next((k[c] for c in k if "end" in c or c.startswith("fin") or "date_fin" in c), None)
        zone = " ".join(str(r[k[c]]) for c in k if "zone" in c)
        if not debut or not fin or not r.get(debut) or not r.get(fin) or not re.search(r"Zone [ABC]\b", zone):
            continue
        if "enseignant" in str(r.get(k.get("population", ""), "")).lower():
            continue
        a, b = jour(r[debut]), jour(r[fin])
        if 0 < (b - a).days <= 80:
            plages.append([a, b - J])
    return plages


def lit_ical(octets):
    plages = []
    for ev in octets.decode("utf-8", "replace").replace("\r\n ", "").split("BEGIN:VEVENT")[1:]:
        d = re.search(r"DTSTART[^:\n]*:(\d{8})", ev)
        f = re.search(r"DTEND[^:\n]*:(\d{8})", ev)
        if d and f and re.search(r"Zone [ABC]\b|Zones? [ABC]", ev):
            a, b = jour(d[1]), jour(f[1])
            if 0 < (b - a).days <= 80:
                plages.append([a, b - J])
    return plages


def lit_augusti(octets):
    """Un jour par ligne, vacances ou non dans chaque zone."""
    jours = [datetime.date.fromisoformat(r["date"]) for r in csv.DictReader(io.StringIO(octets.decode("utf-8-sig")))
             if "True" in (r.get("vacances_zone_a"), r.get("vacances_zone_b"), r.get("vacances_zone_c"))]
    return [[a, b] for a, b in fusionne([[d, d] for d in jours], 1)]


LECTEURS = {"officiel": lit_officiel, "ical": lit_ical, "augusti": lit_augusti}


def annee(d):
    """Année scolaire d'une date : 2026 pour l'année 2026-2027."""
    return d.year if d.month >= 8 else d.year - 1


def couvertes(plages):
    """Années scolaires vraiment publiées : Toussaint, Noël, hiver, printemps et été."""
    n = {}
    for a, b in plages:
        n.setdefault(annee(a), set()).add(a.month)
    return {y for y, m in n.items() if len(m & {10, 11}) and len(m & {12, 1}) and len(m & {2, 3}) and len(m & {4, 5}) and len(m & {6, 7})}


# ---------- Estimation pour une année pas encore publiée ----------
def estimation(y):
    """Plages de jours sans classe de l'année scolaire y à y+1, d'après les règles habituelles."""
    lundi = lambda d: d + J * ((7 - d.weekday()) % 7)
    samedi = lambda d: d + J * ((5 - d.weekday()) % 7)
    vendredi = lambda d: d + J * ((4 - d.weekday()) % 7)
    t, n = lundi(datetime.date(y, 11, 2)), lundi(datetime.date(y + 1, 1, 2))  # reprises après la Toussaint et Noël
    h, p = samedi(datetime.date(y + 1, 2, 5)), samedi(datetime.date(y + 1, 4, 3))  # premiers samedis des vacances d'hiver et de printemps
    e = vendredi(datetime.date(y + 1, 7, 2))
    return [[t - 16 * J, t - J], [n - 16 * J, n - J], [h, h + 29 * J], [p, p + 29 * J], [e + J, datetime.date(y + 1, 8, 31)]]


# ---------- Jours fériés ----------
def paques(a):
    """Dimanche de Pâques (calendrier grégorien)."""
    g, s, c = a % 19, a // 100, a % 100
    h = (19 * g + s - s // 4 - (s - (s + 8) // 25 + 1) // 3 + 15) % 30
    l = (32 + 2 * (s % 4) + 2 * (c // 4) - h - c % 4) % 7
    m = (g + 11 * h + 22 * l) // 451
    return datetime.date(a, (h + l - 7 * m + 114) // 31, (h + l - 7 * m + 114) % 31 + 1)


def feries(a):
    p = paques(a)
    return [datetime.date(a, 1, 1), p + J, datetime.date(a, 5, 1), datetime.date(a, 5, 8), p + 39 * J, p + 50 * J,
            datetime.date(a, 7, 14), datetime.date(a, 8, 15), datetime.date(a, 11, 1), datetime.date(a, 11, 11), datetime.date(a, 12, 25)]


def autour_ferie(f):
    """Jours chargés autour d'un jour férié : la veille, le pont éventuel et le week-end."""
    w = f.weekday()
    return [f - J * (3, 4, 1, 1, 1, 1, 2)[w], f + J * (0, 0, 0, 3, 2, 1, 0)[w]]


# ---------- Assemblage ----------
def telecharge(url):
    req = urllib.request.Request(url, headers={"User-Agent": "freemax"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def vacances(ancien=None, local=None):
    """Plages de jours sans classe, source utilisée et années officielles. ancien : calendrier.json précédent."""
    trouve, source = [], None
    for nom, url in SOURCES:
        try:
            octets = open(os.path.join(local, "calendrier-" + nom), "rb").read() if local else telecharge(url)
            p = LECTEURS[nom](octets)
        except Exception as e:  # source absente ou modifiée : on passe à la suivante
            print(f"calendrier {nom} indisponible :", str(e)[:120])
            continue
        if couvertes(p):
            trouve, source = p, nom
            break
    cache = []
    if ancien and os.path.exists(ancien):
        try:
            cache = [[datetime.date.fromisoformat(a), datetime.date.fromisoformat(b)] for a, b in json.load(open(ancien, encoding="utf-8"))["vacances"]]
        except (ValueError, KeyError, TypeError):
            cache = []
    neuves = couvertes(trouve)
    plages = trouve + [p for p in cache if annee(p[0]) not in neuves]  # une année publiée remplace celle gardée en mémoire
    return fusionne(plages), source or ("mémoire" if cache else "estimation"), sorted(couvertes(plages))


def affluence(releve, ancien=None, local=None, avant=220, apres=120):
    """Plages de jours d'affluence autour du relevé, et le contenu de calendrier.json à garder pour le lendemain."""
    r = datetime.date.fromisoformat(releve)
    debut, fin = r - avant * J, r + apres * J
    vac, source, officielles = vacances(ancien, local)
    plages = list(vac)
    longues = [p for p in vac if (p[1] - p[0]).days >= 7]
    for y in range(annee(debut), annee(fin) + 1):
        if y not in officielles:  # année pas encore publiée en entier (souvent l'été de fin d'année) : on complète seulement ce qui manque
            plages += [p for p in estimation(y) if not any(a <= p[1] + 21 * J and b >= p[0] - 21 * J for a, b in longues)]
    plages = [[a - J, b + J] for a, b in fusionne(plages)]  # le vendredi du départ et le jour de la reprise
    for a in range(debut.year, fin.year + 1):
        plages += [autour_ferie(f) for f in feries(a)]
    plages = [[a, b] for a, b in fusionne(plages, 0) if b >= debut and a <= fin]
    garde = {"source": source, "maj": releve, "annees_officielles": officielles,
             "vacances": [[a.isoformat(), b.isoformat()] for a, b in vac if b >= r - 400 * J]}
    return [[a.isoformat(), b.isoformat()] for a, b in plages], garde
