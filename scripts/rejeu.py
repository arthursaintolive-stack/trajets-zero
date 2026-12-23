"""Mémoire des ouvertures : pour chaque train et chaque départ passé, les matins où une place MAX était ouverte.

Le site s'en sert pour rejouer ces journées et estimer les chances de voyager gratuitement.
Un départ = 3 caractères : un masque de 15 bits (bit j = ouvert j jours avant), ou '---' si le train ne roulait pas.
"""
import datetime, glob, gzip, json, os

JOURS, RECUL = 30, 15  # et, au-delà, les 14 dernières journées de forte affluence
B32 = "0123456789abcdefghijklmnopqrstuv"
# Périodes de forte affluence : vacances scolaires (toutes zones, dès la veille au soir) et ponts.
AFFLUENCE = [
    ["2026-10-16", "2026-11-02"], ["2026-12-18", "2027-01-04"], ["2027-02-05", "2027-03-08"], ["2027-03-26", "2027-03-29"],
    ["2027-04-02", "2027-05-03"], ["2027-05-05", "2027-05-09"], ["2027-05-14", "2027-05-17"], ["2027-07-02", "2027-09-01"],
]


def moins(d, n):
    return (datetime.date.fromisoformat(d) - datetime.timedelta(n)).isoformat()


def charger(dossier):
    h = {}
    for f in sorted(glob.glob(os.path.join(dossier, "*.json.gz"))):
        d = json.loads(gzip.open(f).read())
        c = d["cles"]
        h[d["releve"]] = ({c[i] for i in d["jour0"]}, {int(k): {c[i] for i in v} for k, v in d["ouverts"].items()})
    return h


def calculer(dossier, releve, lignes):
    """lignes : clé « train|gare|gare » -> numéro de ligne dans trains.json."""
    h, jours, textes = charger(dossier), [], {c: [] for c in lignes}
    recents = [moins(releve, n) for n in range(JOURS)]
    charges = [d for d in sorted(h) if d < recents[-1] and any(a <= d <= b for a, b in AFFLUENCE)][-14:]
    for d in sorted(recents + charges):
        if d not in h or not h[d][0]:
            continue
        vus = [h[moins(d, j)][1].get(j, set()) if moins(d, j) in h else None for j in range(RECUL)]
        if sum(v is not None for v in vus) < 5:
            continue
        for j in range(RECUL - 2, -1, -1):  # relevé manquant : on garde l'état du matin précédent
            if vus[j] is None:
                vus[j] = vus[j + 1]
        jours.append(d)
        for c, t in textes.items():
            if c not in h[d][0]:
                t.append("---")
                continue
            m = sum(1 << j for j, v in enumerate(vus) if v and c in v)
            t.append(B32[m & 31] + B32[m >> 5 & 31] + B32[m >> 10])
    motifs, cles = {}, []
    for c, t in textes.items():
        t = "".join(t)
        if t.strip("-"):
            cles.append([lignes[c], motifs.setdefault(t, len(motifs))])
    return {"releve": releve, "jours": jours, "affluence": AFFLUENCE, "motifs": list(motifs), "cles": sorted(cles)}
