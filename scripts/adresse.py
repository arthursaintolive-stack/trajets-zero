"""Change l'adresse officielle du site, partout où elle est écrite.

Usage : python3 scripts/adresse.py https://nouvelle-adresse/
Depuis un téléphone : onglet Actions du dépôt, « Changer l'adresse du site », Run workflow.

À lancer seulement quand le site marche déjà à la nouvelle adresse : ensuite, l'ancienne adresse GitHub Pages
renvoie les visiteurs vers la nouvelle (voir le début de page.js), et Google apprend la nouvelle adresse.
"""
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

RACINE = Path(__file__).resolve().parent.parent
# Les fichiers où l'adresse est écrite : balise canonical, aperçu des liens, données pour Google, plan du site.
FICHIERS = ["index.html", "sitemap.xml", "robots.txt", "README.md"]


def propre(adresse):
    """Adresse vérifiée et mise en forme (https, minuscules, barre finale), ou None si elle est refusée."""
    u = urlsplit(adresse.strip())
    hote = (u.hostname or "").lower()
    chemin = u.path or "/"
    if u.scheme != "https" or u.username or u.password or u.port or u.query or u.fragment:
        return None
    if not re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", hote):
        return None
    if not re.fullmatch(r"/[A-Za-z0-9._~/-]*", chemin) or "//" in chemin or "/../" in chemin + "/":
        return None
    return f"https://{hote}{chemin if chemin.endswith('/') else chemin + '/'}"


def main():
    if len(sys.argv) != 2:
        sys.exit("Usage : python3 scripts/adresse.py https://nouvelle-adresse/")
    neuve = propre(sys.argv[1])
    if not neuve:
        sys.exit(f"Adresse refusée : {sys.argv[1]!r}. Exemple valable : https://freemax.pages.dev/")
    html = (RACINE / "index.html").read_text(encoding="utf-8")
    m = re.search(r'<link rel="canonical" href="([^"]+)">', html)
    if not m:
        sys.exit("Balise canonical introuvable dans index.html.")
    ancienne = m.group(1)
    if ancienne == neuve:
        print(f"Adresse déjà en place : {neuve}")
        return
    for nom in FICHIERS:
        f = RACINE / nom
        if not f.exists():
            continue
        texte = f.read_text(encoding="utf-8")
        n = texte.count(ancienne)
        if n:
            f.write_text(texte.replace(ancienne, neuve), encoding="utf-8")
        print(f"{nom} : {n} remplacement{'s' if n > 1 else ''}")
    print(f"Adresse changée : {ancienne} -> {neuve}")


if __name__ == "__main__":
    main()
