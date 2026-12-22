"""Chance qu'une place MAX s'ouvre avant le départ, d'après les relevés passés.

Pour chaque train et chaque trajet : part des jours où il était fermé à J-k puis s'est ouvert.
Les jours récents comptent davantage, et un train peu observé est ramené vers la moyenne de son trajet.
"""
import collections, datetime, glob, gzip, json, os

TRANCHES = [(1, 1), (2, 2), (3, 3), (4, 7), (8, 14), (15, 30)]
DEMI_VIE, POIDS_TRAJET, POIDS_MOYENNE = 8, 3, 8


def plus(d, n):
    return (datetime.date.fromisoformat(d) + datetime.timedelta(n)).isoformat()


def charger(dossier):
    h = {}
    for f in sorted(glob.glob(os.path.join(dossier, "*.json.gz")))[-75:]:
        d = json.loads(gzip.open(f).read())
        c = d["cles"]
        h[d["releve"]] = ({c[i] for i in d["jour0"]}, {int(k): {c[i] for i in v} for k, v in d["ouverts"].items()})
    return h


def exemples(h, jours, k):
    """Trains fermés à J-k, avec vrai s'ils se sont ouverts ensuite."""
    for d in jours:
        if plus(d, -k) not in h or not h[d][0]:
            continue
        ferme, apres = h[plus(d, -k)][1].get(k, set()), set()
        for j in range(k):
            if plus(d, -j) in h:
                apres |= h[plus(d, -j)][1].get(j, set())
        for c in h[d][0]:
            if c not in ferme:
                yield d, c, c in apres


def modele(h, jours):
    fin, res = datetime.date.fromisoformat(jours[-1]), []
    for lo, hi in TRANCHES:
        train, trajet, tout = collections.defaultdict(lambda: [0, 0]), collections.defaultdict(lambda: [0, 0]), [0, 0]
        for k in sorted({lo, (lo + hi) // 2, hi}):
            for d, c, oui in exemples(h, jours, k):
                w = .5 ** ((fin - datetime.date.fromisoformat(d)).days / DEMI_VIE)
                for t in (train[c], trajet[c.split("|", 1)[1]], tout):
                    t[0] += w
                    t[1] += w * oui
        res.append((train, trajet, tout[1] / tout[0] if tout[0] else 0))
    return res


def chance(m, tranche, cle):
    train, trajet, g = m[tranche]
    n, o = trajet.get(cle.split("|", 1)[1], (0, 0))
    moy = (o + POIDS_MOYENNE * g) / (n + POIDS_MOYENNE)
    n, o = train.get(cle, (0, 0))
    return (o + POIDS_TRAJET * moy) / (n + POIDS_TRAJET)


def calculer(dossier):
    """Renvoie une fonction cle -> [chance en % pour chaque tranche], et les jours où les places s'ouvrent le plus."""
    h = charger(dossier)
    jours = sorted(h)
    if len(jours) < 15:
        return None, []
    # Contrôle : le modèle appris sans les 5 derniers jours était-il trop optimiste sur ces 5 jours ?
    essai, facteurs = modele(h, jours[:-5]), []
    for i, (lo, hi) in enumerate(TRANCHES):
        prevu = reel = 0
        for d, c, oui in exemples(h, jours[-5:], (lo + hi) // 2):
            prevu += chance(essai, i, c)
            reel += oui
        facteurs.append(max(.3, min(1, reel / prevu)) if prevu else 1)
    m = modele(h, jours)
    # Vagues : à combien de jours du départ la première ouverture arrive-t-elle, ces deux dernières semaines ?
    vagues = collections.Counter()
    for d in jours[-14:]:
        for c in h[d][0]:
            for k in range(14, -1, -1):
                r = plus(d, -k)
                if r in h and c in h[r][1].get(k, ()):
                    if k < 14:
                        vagues[k] += 1
                    break
    tot = sum(vagues.values()) or 1
    return (lambda cle: [round(100 * chance(m, i, cle) * facteurs[i]) for i in range(len(TRANCHES))]), \
        [[k, round(100 * n / tot)] for k, n in vagues.most_common(4)]
