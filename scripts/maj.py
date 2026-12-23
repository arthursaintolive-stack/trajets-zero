"""Relevé quotidien : télécharge les données ouvertes SNCF et écrit les fichiers lus par le site.

Usage : python3 scripts/maj.py dossier_sortie dossier_historique [dossier_local]
  trains.json : trains TGV INOUI, Intercités et OUIGO, places MAX ouvertes, prix
  ter.json : trains et cars TER
  rejeu.json : ouvertures de places des dernières semaines
  calendrier.json : vacances scolaires connues, gardées pour le lendemain

Fait pour tourner des années sans entretien : seul le relevé des places MAX est indispensable.
Si les prix ou les horaires complets manquent, les derniers fichiers publiés (dossier « ancien ») prennent le relais.
"""
import collections, csv, datetime, gzip, io, json, math, os, re, sys, time, urllib.request, zipfile, zoneinfo
sys.path.insert(0, os.path.dirname(__file__))
import archive, calendrier, rejeu

SNCF = "https://ressources.data.sncf.com/api/explore/v2.1/catalog/datasets/"
SOURCES = {
    "tgvmax.csv.gz": SNCF + "tgvmax/exports/csv?delimiter=%3B",
    "tarifs.csv.gz": SNCF + "tarifs-tgv-inoui-ouigo/exports/csv?delimiter=%3B",
    "tarifs-ic.csv.gz": SNCF + "tarifs-intercites/exports/csv?delimiter=%3B",
    "gtfs.zip": "https://eu.ftp.opendatasoft.com/sncf/plandata/Export_OpenData_SNCF_GTFS_NewTripId.zip",
}
# Autres adresses des horaires complets, si la première disparaît : l'autre export SNCF, puis celles annoncées sur data.gouv.fr.
GTFS_SECOURS = ["https://eu.ftp.opendatasoft.com/sncf/plandata/export-opendata-sncf-gtfs.zip"]
GTFS_CATALOGUE = "https://www.data.gouv.fr/api/1/datasets/6853c089b3ed5781f6adfdf7/"  # « Horaires SNCF »
COLONNES = {"date", "train_no", "origine_iata", "destination_iata", "origine", "destination", "heure_depart", "heure_arrivee", "od_happy_card"}
MAX_JOURS = 45  # au-delà, les masques de jours ne tiendraient plus dans un nombre JavaScript
TER = {"Train TER", "Car TER", "TramTrain", "Train"}


def lire(nom, local, url=None, essais=6):
    if local:
        b = open(os.path.join(local, nom), "rb").read()
        return gzip.decompress(b) if nom.endswith(".gz") else b
    req = urllib.request.Request(url or SOURCES[nom], headers={"User-Agent": "trajets-zero"})
    for essai in range(essais):  # le serveur de la SNCF ne répond pas toujours : on insiste, sans attendre trop longtemps à chaque fois
        try:
            with urllib.request.urlopen(req, timeout=75) as r:
                return r.read()
        except OSError:
            if essai == essais - 1:
                raise
            time.sleep(15 * (essai + 1))


def adresses_gtfs():
    """Adresses possibles des horaires complets, la principale d'abord."""
    yield SOURCES["gtfs.zip"]
    yield from GTFS_SECOURS
    try:
        with urllib.request.urlopen(urllib.request.Request(GTFS_CATALOGUE, headers={"User-Agent": "trajets-zero"}), timeout=60) as r:
            for x in json.load(r).get("resources", []):
                u, t = x.get("url", ""), (x.get("format", "") + " " + x.get("title", "") + " " + x.get("url", "")).lower()
                if "gtfs" in t and "rt" not in re.split(r"[^a-z]+", t) and u.split("?")[0].endswith(".zip") and u not in GTFS_SECOURS + [SOURCES["gtfs.zip"]]:
                    yield u
    except (OSError, ValueError, AttributeError):
        pass


def ancien_fichier(ancien, nom):
    """Fichier publié la veille, ou None."""
    try:
        return json.load(open(os.path.join(ancien, nom), encoding="utf-8")) if ancien else None
    except (OSError, ValueError):
        return None


def heure_releve(local):
    """Date et heure auxquelles la SNCF a publié ces places."""
    if local:
        return None
    try:
        with urllib.request.urlopen(urllib.request.Request(SNCF + "tgvmax", headers={"User-Agent": "trajets-zero"}), timeout=60) as r:
            m = json.load(r)["metas"]["default"]
            return m.get("data_processed") or m.get("modified")
    except (OSError, KeyError, ValueError):
        return None


def jour_releve(heure, premier, local):
    """Jour du relevé, à l'heure de Paris. Sans heure connue : le jour même après 6 h 20, sinon la veille."""
    if local and not heure:
        return premier
    t = datetime.datetime.fromisoformat(heure) if heure else datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=6, minutes=20)
    return min(premier, t.astimezone(zoneinfo.ZoneInfo("Europe/Paris")).date().isoformat())


def lignes(octets):
    return csv.DictReader(io.StringIO(octets.decode("utf-8-sig"), newline=""), delimiter=";")


def minutes(h):
    a, b = h.split(":")[:2]
    return int(a) * 60 + int(b)


def km(a, b):
    p = math.pi / 180
    x = math.sin((b[0] - a[0]) * p / 2) ** 2 + math.cos(a[0] * p) * math.cos(b[0] * p) * math.sin((b[1] - a[1]) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(x))


def nom_propre(s):
    s = re.sub(r"\s*Hall \d.*$", "", s).replace("Bourg. Pays d'Auv.", "").replace("Gare du Nord", "Nord").replace("Part Dieu", "Part-Dieu").strip()
    s = s.replace("Moûtiers-Salins-Brides-les-B.", "Moûtiers-Salins-Brides-les-Bains")
    return " ".join(m.capitalize() if m.isupper() and len(m) > 3 and m != "TGV" else m for m in s.split())


def horaires(local, rang):
    """Horaires complets (GTFS) : voyages, arrêts, gares. Essaie chaque adresse connue, lève une exception si aucune ne va."""
    erreur = None
    for url in [None] if local else adresses_gtfs():
        try:
            z = zipfile.ZipFile(io.BytesIO(lire("gtfs.zip", local, url, 6 if url in (None, SOURCES["gtfs.zip"]) else 2)))
            table = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n), encoding="utf-8-sig", newline=""))
            service = collections.Counter()
            for r in table("calendar_dates.txt"):
                d = r["date"]
                i = rang.get(f"{d[:4]}-{d[4:6]}-{d[6:]}")
                if i is not None and r["exception_type"] == "1":
                    service[r["service_id"]] |= 1 << i
            voyages = {r["trip_id"]: (r["trip_headsign"], service[r["service_id"]]) for r in table("trips.txt") if service[r["service_id"]]}
            arrets = collections.defaultdict(list)
            for r in table("stop_times.txt"):
                if r["trip_id"] in voyages:
                    typ, uic = r["stop_id"].split("OCE", 1)[1].rsplit("-", 1)
                    arrets[r["trip_id"]].append((int(r["stop_sequence"]), uic, minutes(r["arrival_time"]), minutes(r["departure_time"]), typ))
            infos, trains_uic = {}, set()
            for r in table("stops.txt"):
                uic = re.search(r"(\d{8})$", r["stop_id"])
                if uic:
                    if "Car " not in r["stop_id"]:
                        trains_uic.add(uic[1]) if "StopPoint" in r["stop_id"] else None
                    if uic[1] not in infos or "StopArea" in r["stop_id"]:
                        infos[uic[1]] = (nom_propre(r["stop_name"]), round(float(r["stop_lat"]), 4), round(float(r["stop_lon"]), 4))
            if len(voyages) < 1000 or len(infos) < 500:
                raise ValueError(f"horaires incomplets ({len(voyages)} voyages, {len(infos)} gares)")
            return voyages, arrets, infos, trains_uic
        except Exception as e:  # fichier absent, abîmé ou au format changé : adresse suivante
            erreur = e
            print("horaires indisponibles", url or "", ":", str(e)[:160])
    raise RuntimeError(f"aucun fichier d'horaires utilisable ({erreur})")


def main(sortie, historique, local=None, publie=None, ancien=None):
    """Renvoie False si le relevé est le même que celui du fichier publie. ancien : dossier des fichiers publiés la veille."""
    heure = heure_releve(local)
    if publie and os.path.exists(publie) and heure and json.load(open(publie, encoding="utf-8")).get("heure") == heure:
        return False
    A, T = ancien_fichier(ancien, "trains.json"), ancien_fichier(ancien, "ter.json")
    lu = lignes(lire("tgvmax.csv.gz", local))
    manque = COLONNES - set(lu.fieldnames or [])
    if manque:
        sys.exit(f"Format du relevé SNCF modifié (colonnes absentes : {', '.join(sorted(manque))}) : anciens fichiers conservés.")
    places = list(lu)
    minimum = max(20000, (A or {}).get("lignes", 0) // 2)  # bien moins de lignes que la veille : téléchargement coupé
    if len(places) < minimum:
        sys.exit(f"Relevé incomplet ({len(places)} lignes, au moins {minimum} attendues) : anciens fichiers conservés.")
    # Après minuit, la SNCF retire le jour passé sans mettre les places à jour : la date du relevé vient donc de son heure de publication.
    vues = sorted({l["date"][:10] for l in places})
    releve = jour_releve(heure, vues[0], local)
    debut = datetime.date.fromisoformat(releve)
    dates = [(debut + datetime.timedelta(i)).isoformat() for i in range(min(MAX_JOURS, (datetime.date.fromisoformat(vues[-1]) - debut).days + 1))]
    rang = {d: i for i, d in enumerate(dates)}
    places = [l for l in places if l["date"][:10] in rang]
    ouvert = lambda l: l["od_happy_card"].strip().upper() == "OUI"

    # --- Archive du jour, avant tout le reste : la mémoire des ouvertures continue même si la suite échoue ---
    os.makedirs(sortie, exist_ok=True)
    os.makedirs(historique, exist_ok=True)
    for f in os.listdir(historique):  # une archive postérieure au relevé en cours est forcément fausse
        if f.endswith(".json.gz") and f[:10] > releve:
            os.remove(os.path.join(historique, f))
    if vues[0] == releve:  # relevé complet : on l'archive
        archive.ecrire(os.path.join(historique, releve + ".json.gz"), releve,
                       [(l["date"][:10], l["train_no"], l["origine_iata"], l["destination_iata"], ouvert(l)) for l in places])
    for vieux in sorted(f for f in os.listdir(historique) if f.endswith(".json.gz"))[:-150]:
        os.remove(os.path.join(historique, vieux))

    gares, ordre = {}, []
    def gare(uic):
        if uic not in gares:
            gares[uic] = len(ordre)
            ordre.append(uic)
        return gares[uic]

    # --- Horaires complets (GTFS) et codes gare du relevé MAX, en comparant les heures de passage ---
    try:
        voyages, arrets, infos, trains_uic = horaires(local, rang)
        passages = collections.defaultdict(dict)
        for t, a in arrets.items():
            num, bits = voyages[t]
            if a[0][4] not in TER:
                for _, uic, arr, dep, _ in a:
                    for i in range(len(dates)):
                        if bits >> i & 1:
                            passages[num, i][uic] = (arr, dep)
        votes = collections.defaultdict(collections.Counter)
        for l in places:
            p = passages.get((l["train_no"], rang[l["date"][:10]]))
            if p:
                d, a = minutes(l["heure_depart"]), minutes(l["heure_arrivee"])
                for uic, (arr, dep) in p.items():
                    if dep % 1440 == d:
                        votes[l["origine_iata"]][uic] += 1
                    if arr % 1440 == a:
                        votes[l["destination_iata"]][uic] += 1
        code = {c: v.most_common(1)[0][0] for c, v in votes.items()}
        if len(code) < max(50, len((A or {}).get("codes", {})) // 2):
            raise ValueError(f"seulement {len(code)} gares du relevé reconnues dans les horaires")
        for c, i in (A or {}).get("codes", {}).items():  # gare sans train aujourd'hui dans les horaires : celle de la veille
            if c not in code and A["gares"][i][4] in infos:
                code[c] = A["gares"][i][4]
        secours = False
    except Exception as e:
        if not A:
            raise
        # Mode secours : les trains MAX viennent du relevé lui-même ; gares, OUIGO et TER viennent des fichiers de la veille.
        print("MODE SECOURS, horaires et gares du dernier relevé publié :", str(e)[:200])
        secours = True
        for g in A["gares"]:
            gare(g[4])  # mêmes numéros de gare que la veille : TER et liaisons à pied restent valables
        infos = {g[4]: tuple(g[:3]) for g in A["gares"]}
        code = {c: A["gares"][i][4] for c, i in A["codes"].items()}
        decale, masque = (debut - datetime.date.fromisoformat(A["dates"][0])).days, (1 << len(dates)) - 1
        glisse = lambda b: (b >> decale if decale >= 0 else b << -decale) & masque

    # --- Prix de base en 2de classe, par trajet ---
    prix, manquants = {}, 0
    try:
        for l in lignes(lire("tarifs.csv.gz", local, essais=3)):
            if l["classe"] == "2" and l["profil_tarifaire"] == "Tarif Normal" and l["prix_minimum"]:
                k = ("O" if l["transporteur"].startswith("OUIGO") else "T", l["gare_origine_code_uic"], l["gare_destination_code_uic"])
                a, b = float(l["prix_minimum"]), float(l["prix_maximum"])
                x = prix.get(k, (a, b))
                prix[k] = (min(x[0], a), max(x[1], b))
    except Exception as e:
        manquants += 1
        print("prix TGV et OUIGO indisponibles :", str(e)[:160])
    try:
        for l in lignes(lire("tarifs-ic.csv.gz", local, essais=3)):
            if l["classe"] == "2" and l["profil_tarifaire"] == "Tarif Normal" and l["type_place"] == "assise":
                prix.setdefault(("T", l["origine_uic8"], l["destination_uic8"]), (float(l["prix_min"]), float(l["prix_max"])))
    except Exception as e:
        manquants += 1
        print("prix Intercités indisponibles :", str(e)[:160])
    if manquants and A:  # prix de la veille pour ce qui manque
        for n, t, dep, arr, run, op in A["trains"]:
            tr = A["trajets"][t]
            if len(tr) >= 4:
                prix.setdefault(("O" if op == -1 else "T", A["gares"][tr[0]][4], A["gares"][tr[1]][4]), (tr[2], tr[3]))

    trajets = {}
    def trajet(o, d, t):
        k = (o, d, t)
        if k not in trajets:
            p = prix.get(("O" if t else "T", o, d)) or prix.get(("O" if t else "T", d, o))
            trajets[k] = [len(trajets), gare(o), gare(d), *([round(p[0]), round(p[1])] if p else [])]
        return trajets[k][0]

    # --- Trains où MAX est possible : relevé MAX, puis OUIGO (places non publiées) ---
    grille, inconnus = {}, collections.Counter()
    for l in places:
        c, o, d = f'{l["train_no"]}|{l["origine_iata"]}|{l["destination_iata"]}', code.get(l["origine_iata"]), code.get(l["destination_iata"])
        if not o or not d or o == d:
            inconnus[l["origine"] if not o else l["destination"]] += 1
            continue
        dep, arr = minutes(l["heure_depart"]), minutes(l["heure_arrivee"])
        arr += 1440 if arr < dep else 0
        g = grille.setdefault((l["train_no"], trajet(o, d, 0), dep, arr), [0, 0, c])
        g[0] |= 1 << rang[l["date"][:10]]
        if ouvert(l):
            g[1] |= 1 << rang[l["date"][:10]]
    sortie_trains, ligne, poids = [], {}, {}
    for (n, t, dep, arr), (run, op, c) in grille.items():
        if poids.get(c, 0) < run.bit_count():
            ligne[c], poids[c] = len(sortie_trains), run.bit_count()
        sortie_trains.append([n, t, dep, arr, run, op])
    affluence, cal = calendrier.affluence(releve, os.path.join(ancien, "calendrier.json") if ancien else None, local)
    memoire = rejeu.calculer(historique, releve, ligne, affluence)
    ouigo = {}
    if secours:
        for n, t, dep, arr, run, op in A["trains"]:
            if op == -1 and glisse(run):
                tr = A["trajets"][t]
                k = (n, trajet(A["gares"][tr[0]][4], A["gares"][tr[1]][4], 1), dep, arr)
                ouigo[k] = ouigo.get(k, 0) | glisse(run)
    else:
        for t, a in arrets.items():
            if "OUIGO" in a[0][4]:
                a.sort()
                for i, x in enumerate(a):
                    for y in a[i + 1:]:
                        k = (voyages[t][0], trajet(x[1], y[1], 1), x[3], y[2])
                        ouigo[k] = ouigo.get(k, 0) | voyages[t][1]
    sortie_trains += [[n, t, dep, arr, run, -1] for (n, t, dep, arr), run in ouigo.items()]

    if secours:
        max_uic = {g[4] for g in A["gares"] if g[3]} | set(code.values())
        T = T or {"suites": [], "profils": [], "courses": []}
        ter = {"suites": T["suites"], "profils": T["profils"], "courses": [[*c[:4], glisse(c[4])] for c in T["courses"] if glisse(c[4])]}
        pieds = A["pieds"]
    else:
        # --- TER : suites de gares et temps de parcours partagés entre trains ---
        max_uic, suites, profils, courses = set(gares), {}, {}, collections.Counter()
        for t, a in arrets.items():
            if a[0][4] in TER:
                a.sort()
                a = [x for x in a if x[1] in trains_uic]
                if len(a) < 2:
                    continue
                s = suites.setdefault(tuple(gare(x[1]) for x in a), len(suites))
                temps = []
                for x, y in zip(a, a[1:]):
                    temps += [y[2] - x[3], y[3] - y[2]]
                p = profils.setdefault((s, *temps), len(profils))
                courses[voyages[t][0], int(a[0][4] == "Car TER"), p, a[0][3]] |= voyages[t][1]
        ter = {"suites": [list(s) for s in suites], "profils": [list(p) for p in profils], "courses": [[*k, b] for k, b in courses.items()]}

        # --- Correspondances à pied entre gares voisines (moins de 900 m) ---
        pos = [infos[u][1:] for u in ordre]
        tri = sorted(range(len(ordre)), key=lambda i: pos[i][0])
        pieds = []
        for x, i in enumerate(tri):
            for j in tri[x + 1:]:
                if pos[j][0] - pos[i][0] > .0085:
                    break
                m = km(pos[i], pos[j])
                if m < .9:
                    pieds.append([i, j, 5 + round(m * 15)])

    ecrire = lambda n, o: json.dump(o, open(os.path.join(sortie, n), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    ecrire("trains.json", {
        "maj": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="minutes"), "releve": releve, "heure": heure, "dates": dates,
        "gares": [[*infos[u], int(u in max_uic), u] for u in ordre], "trajets": [t[1:] for t in trajets.values()],
        "trains": sortie_trains, "pieds": pieds, "vagues": [], "lignes": len(places), "mode": "secours" if secours else "normal",
        "codes": {c: gares[u] for c, u in sorted(code.items()) if u in gares}})  # codes SNCF, pour relire les places à la source
    ecrire("rejeu.json", memoire)
    ecrire("ter.json", ter)
    ecrire("calendrier.json", cal)
    print(len(places), "lignes MAX,", sum(1 for t in sortie_trains if t[5] > 0), "trains avec place,", len(ouigo), "trajets OUIGO,",
          len(ter["courses"]), "TER,", len(ordre), "gares,", len(pieds), "liaisons à pied,", len(memoire["jours"]), "jours rejouables,",
          "calendrier :", cal["source"], "| MODE SECOURS" if secours else "")
    total, ouverts = collections.Counter(), collections.Counter()
    for l in places:
        i = rang[l["date"][:10]]
        total[i] += 1
        ouverts[i] += ouvert(l)
    print("relevé du", releve, "publié à", heure, "| part ouverte par jour (%) :", " ".join(str(round(100 * ouverts[i] / total[i])) if total[i] else "-" for i in range(12)))
    print("gares non reconnues :", dict(inconnus.most_common(12)), "| codes :", len(code))
    return True


if __name__ == "__main__":
    main(*sys.argv[1:])
