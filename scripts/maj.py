"""Relevé quotidien : télécharge les données ouvertes SNCF et écrit les fichiers lus par le site.

Usage : python3 scripts/maj.py dossier_sortie dossier_historique [dossier_local]
  trains.json : trains TGV INOUI, Intercités et OUIGO, places MAX ouvertes, prix
  ter.json : trains et cars TER
  rejeu.json : ouvertures de places des dernières semaines
"""
import collections, csv, datetime, gzip, io, json, math, os, re, sys, time, urllib.request, zipfile, zoneinfo
sys.path.insert(0, os.path.dirname(__file__))
import archive, rejeu

SNCF = "https://ressources.data.sncf.com/api/explore/v2.1/catalog/datasets/"
SOURCES = {
    "tgvmax.csv.gz": SNCF + "tgvmax/exports/csv?delimiter=%3B",
    "tarifs.csv.gz": SNCF + "tarifs-tgv-inoui-ouigo/exports/csv?delimiter=%3B",
    "tarifs-ic.csv.gz": SNCF + "tarifs-intercites/exports/csv?delimiter=%3B",
    "gtfs.zip": "https://eu.ftp.opendatasoft.com/sncf/plandata/Export_OpenData_SNCF_GTFS_NewTripId.zip",
}
TER = {"Train TER", "Car TER", "TramTrain", "Train"}


def lire(nom, local):
    if local:
        b = open(os.path.join(local, nom), "rb").read()
        return gzip.decompress(b) if nom.endswith(".gz") else b
    req = urllib.request.Request(SOURCES[nom], headers={"User-Agent": "trajets-zero"})
    for essai in range(6):  # le serveur de la SNCF ne répond pas toujours : on insiste, sans attendre trop longtemps à chaque fois
        try:
            with urllib.request.urlopen(req, timeout=75) as r:
                return r.read()
        except OSError:
            if essai == 5:
                raise
            time.sleep(15 * (essai + 1))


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


def main(sortie, historique, local=None, publie=None):
    """Renvoie False si le relevé est le même que celui du fichier publie."""
    heure = heure_releve(local)
    if publie and os.path.exists(publie) and heure and json.load(open(publie, encoding="utf-8")).get("heure") == heure:
        return False
    places = list(lignes(lire("tgvmax.csv.gz", local)))
    if len(places) < 100000:
        sys.exit(f"Relevé incomplet ({len(places)} lignes) : anciens fichiers conservés.")
    # Après minuit, la SNCF retire le jour passé sans mettre les places à jour : la date du relevé vient donc de son heure de publication.
    vues = sorted({l["date"][:10] for l in places})
    releve = jour_releve(heure, vues[0], local)
    debut = datetime.date.fromisoformat(releve)
    dates = [(debut + datetime.timedelta(i)).isoformat() for i in range((datetime.date.fromisoformat(vues[-1]) - debut).days + 1)]
    rang = {d: i for i, d in enumerate(dates)}

    # --- Horaires complets (GTFS) ---
    z = zipfile.ZipFile(io.BytesIO(lire("gtfs.zip", local)))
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

    # --- Codes gare du relevé MAX -> gares des horaires, en comparant les heures de passage ---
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

    gares, ordre = {}, []
    def gare(uic):
        if uic not in gares:
            gares[uic] = len(ordre)
            ordre.append(uic)
        return gares[uic]

    # --- Prix de base en 2de classe, par trajet ---
    prix = {}
    for l in lignes(lire("tarifs.csv.gz", local)):
        if l["classe"] == "2" and l["profil_tarifaire"] == "Tarif Normal" and l["prix_minimum"]:
            k = ("O" if l["transporteur"].startswith("OUIGO") else "T", l["gare_origine_code_uic"], l["gare_destination_code_uic"])
            a, b = float(l["prix_minimum"]), float(l["prix_maximum"])
            x = prix.get(k, (a, b))
            prix[k] = (min(x[0], a), max(x[1], b))
    for l in lignes(lire("tarifs-ic.csv.gz", local)):
        if l["classe"] == "2" and l["profil_tarifaire"] == "Tarif Normal" and l["type_place"] == "assise":
            prix.setdefault(("T", l["origine_uic8"], l["destination_uic8"]), (float(l["prix_min"]), float(l["prix_max"])))

    trajets = {}
    def trajet(o, d, t):
        k = (o, d, t)
        if k not in trajets:
            p = prix.get(("O" if t else "T", o, d)) or prix.get(("O" if t else "T", d, o))
            trajets[k] = [len(trajets), gare(o), gare(d), *([round(p[0]), round(p[1])] if p else [])]
        return trajets[k][0]

    # --- Trains où MAX est possible : relevé MAX, puis OUIGO (places non publiées) ---
    arch, grille, inconnus = [], {}, collections.Counter()
    for l in places:
        c, o, d = f'{l["train_no"]}|{l["origine_iata"]}|{l["destination_iata"]}', code.get(l["origine_iata"]), code.get(l["destination_iata"])
        ouvert = l["od_happy_card"].strip().upper() == "OUI"
        arch.append((l["date"][:10], *c.split("|"), ouvert))
        if not o or not d or o == d:
            inconnus[l["origine"] if not o else l["destination"]] += 1
            continue
        dep, arr = minutes(l["heure_depart"]), minutes(l["heure_arrivee"])
        arr += 1440 if arr < dep else 0
        g = grille.setdefault((l["train_no"], trajet(o, d, 0), dep, arr), [0, 0, c])
        g[0] |= 1 << rang[l["date"][:10]]
        if ouvert:
            g[1] |= 1 << rang[l["date"][:10]]
    os.makedirs(sortie, exist_ok=True)
    os.makedirs(historique, exist_ok=True)
    if vues[0] == releve:  # relevé complet : on l'archive
        archive.ecrire(os.path.join(historique, releve + ".json.gz"), releve, arch)
    for vieux in sorted(f for f in os.listdir(historique) if f.endswith(".json.gz"))[:-150]:
        os.remove(os.path.join(historique, vieux))
    sortie_trains, ligne, poids = [], {}, {}
    for (n, t, dep, arr), (run, op, c) in grille.items():
        if poids.get(c, 0) < run.bit_count():
            ligne[c], poids[c] = len(sortie_trains), run.bit_count()
        sortie_trains.append([n, t, dep, arr, run, op])
    for f in os.listdir(historique):  # une archive postérieure au relevé en cours est forcément fausse
        if f.endswith(".json.gz") and f[:10] > releve:
            os.remove(os.path.join(historique, f))
    memoire = rejeu.calculer(historique, releve, ligne)
    ouigo = {}
    for t, a in arrets.items():
        if "OUIGO" in a[0][4]:
            a.sort()
            for i, x in enumerate(a):
                for y in a[i + 1:]:
                    k = (voyages[t][0], trajet(x[1], y[1], 1), x[3], y[2])
                    ouigo[k] = ouigo.get(k, 0) | voyages[t][1]
    sortie_trains += [[n, t, dep, arr, run, -1] for (n, t, dep, arr), run in ouigo.items()]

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
        "trains": sortie_trains, "pieds": pieds, "vagues": [],
        "codes": {c: gares[u] for c, u in sorted(code.items()) if u in gares}})  # codes SNCF, pour relire les places à la source
    ecrire("rejeu.json", memoire)
    ecrire("ter.json", {
        "suites": [list(s) for s in suites], "profils": [list(p) for p in profils],
        "courses": [[*k, b] for k, b in courses.items()]})
    print(len(places), "lignes MAX,", sum(1 for t in sortie_trains if t[5] > 0), "trains avec place,", len(ouigo), "trajets OUIGO,",
          len(courses), "TER,", len(ordre), "gares,", len(pieds), "liaisons à pied,", len(memoire["jours"]), "jours rejouables")
    total, ouverts = collections.Counter(), collections.Counter()
    for l in places:
        i = rang[l["date"][:10]]
        total[i] += 1
        ouverts[i] += l["od_happy_card"].strip().upper() == "OUI"
    print("relevé du", releve, "publié à", heure, "| part ouverte par jour (%) :", " ".join(str(round(100 * ouverts[i] / total[i])) if total[i] else "-" for i in range(12)))
    print("gares non reconnues :", dict(inconnus.most_common(12)), "| codes :", len(code))
    return True


if __name__ == "__main__":
    main(*sys.argv[1:])
