"""Archive compacte d'un relevé : quels trains tournent, lesquels ont une place MAX.

Sert à estimer la chance qu'une place s'ouvre avant le départ.
"""
import csv, datetime, gzip, json


def jours(a, b):
    return (datetime.date.fromisoformat(b) - datetime.date.fromisoformat(a)).days


def ecrire(chemin, releve, lignes):
    """lignes : (date, train, code gare départ, code gare arrivée, ouvert)."""
    cles, ouverts, jour0 = {}, {}, set()
    for date, num, o, d, ouvert in lignes:
        k = jours(releve, date)
        i = cles.setdefault(f"{num}|{o}|{d}", len(cles))
        if k == 0:
            jour0.add(i)
        if ouvert:
            ouverts.setdefault(k, set()).add(i)
    with gzip.GzipFile(chemin, "wb", mtime=0) as f:
        f.write(json.dumps({"releve": releve, "cles": list(cles), "jour0": sorted(jour0),
                            "ouverts": {k: sorted(v) for k, v in sorted(ouverts.items())}}, separators=(",", ":")).encode())
