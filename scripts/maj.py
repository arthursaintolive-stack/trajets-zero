"""Télécharge les places MAX (open data SNCF) et écrit un fichier compact pour le site.

Usage : python3 scripts/maj.py places.json horaires.json [fichier_local.csv]
places.json : trains à 0 €. horaires.json : tous les trains, même sans place MAX.
"""
import csv, datetime, io, json, sys, urllib.request
from collections import Counter

URL = "https://ressources.data.sncf.com/api/explore/v2.1/catalog/datasets/tgvmax/exports/csv?delimiter=%3B"


def minutes(h):
    a, b = h.split(":")[:2]
    return int(a) * 60 + int(b)


def lignes(source):
    if source:
        with open(source, encoding="utf-8-sig", newline="") as f:
            yield from csv.DictReader(f, delimiter=";")
    else:
        req = urllib.request.Request(URL, headers={"User-Agent": "trajets-zero"})
        with urllib.request.urlopen(req, timeout=300) as r:
            yield from csv.DictReader(io.TextIOWrapper(r, encoding="utf-8-sig", newline=""), delimiter=";")


def main(sortie, horaires, source=None):
    gares, trains, voisins, total, grille = {}, [], {}, Counter(), {}
    num = lambda g: gares.setdefault(g.strip().upper(), len(gares))
    for l in lignes(source):
        total["lignes"] += 1
        o, d = num(l["origine"]), num(l["destination"])
        dep, arr = minutes(l["heure_depart"]), minutes(l["heure_arrivee"])
        if arr < dep:
            arr += 1440
        if arr - dep <= 25:  # gares voisines : 25 min de train ou moins
            for a, b in ((o, d), (d, o)):
                v = voisins.setdefault(a, {})
                v[b] = min(v.get(b, 99), arr - dep)
        grille.setdefault((str(l["train_no"]), o, d, dep, arr), set()).add(l["date"][:10])
        if l["od_happy_card"].strip().upper() == "OUI":
            trains.append([l["date"][:10], str(l["train_no"]), o, d, dep, arr])
    if total["lignes"] < 1000 and not source:
        sys.exit(f"Données incomplètes : {total['lignes']} lignes. Ancien fichier conservé.")
    # Un même train peut apparaître deux fois : on garde des lignes uniques.
    trains = sorted({tuple(t) for t in trains})
    json.dump({
        "maj": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="minutes"),
        "gares": list(gares),
        "voisins": {a: sorted(v, key=v.get)[:4] for a, v in voisins.items()},
        "trains": trains,
    }, open(sortie, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    # Chaque horaire garde la liste de ses jours sous forme de bits (bit i = i-ème date).
    dates = sorted({d for j in grille.values() for d in j})
    rang = {d: i for i, d in enumerate(dates)}
    json.dump({"dates": dates, "trains": [[*k, sum(1 << rang[d] for d in j)] for k, j in grille.items()]},
              open(horaires, "w", encoding="utf-8"), separators=(",", ":"))
    print(len(grille), "horaires,", total["lignes"], "lignes lues,", len(trains), "places ouvertes,", len(gares), "gares")


if __name__ == "__main__":
    main(*sys.argv[1:])
