"""Construit le site complet dans un dossier prêt à être mis en ligne n'importe où.

Usage : python3 scripts/construire.py [dossier_site] [dossier_historique] [--ancien dossier] [--local dossier] [--si-nouveau trains.json] [--donnees-a-cote]
À lancer chaque matin après 6 h 30, heure de Paris. Il faut Python 3.10 ou plus, sans rien installer d'autre.
Si Node est présent, le résultat est contrôlé avant de remplacer les fichiers en ligne.
"""
import argparse, os, shutil, subprocess, sys
ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(ICI)
sys.path.insert(0, ICI)
import maj

PAGE = ["index.html", "page.js", "travail.js", "moteur.js", "config.js", "icone.png", "og.png", "nunito-sans.woff2", "nunito-sans-licence.txt", "sitemap.xml", "robots.txt", "_headers"]
DONNEES = ["trains.json", "ter.json", "rejeu.json", "calendrier.json"]


def main():
    a = argparse.ArgumentParser()
    a.add_argument("site", nargs="?", default="public")
    a.add_argument("historique", nargs="?", default="historique")
    a.add_argument("--local", help="dossier contenant déjà les fichiers SNCF (pour les essais)")
    a.add_argument("--si-nouveau", dest="publie", help="trains.json déjà en ligne : ne rien faire si le relevé n'a pas changé")
    a.add_argument("--ancien", help="dossier des données publiées la veille : secours si une source SNCF manque (par défaut, le dossier du site)")
    a.add_argument("--donnees-a-cote", action="store_true", help="la page lit les données de ce dossier au lieu de celles du dépôt GitHub (serveur à toi)")
    o = a.parse_args()
    neuf = os.path.join(o.site, ".nouveau")
    shutil.rmtree(neuf, ignore_errors=True)
    os.makedirs(neuf)
    try:
        if not maj.main(neuf, o.historique, o.local, o.publie, o.ancien or o.site):
            print("Relevé déjà en ligne : rien à faire.")
            return
        if shutil.which("node"):
            if subprocess.run(["node", os.path.join(RACINE, "tests", "controle.js"), neuf]).returncode:
                sys.exit("Contrôle raté : les fichiers en ligne ne sont pas remplacés.")
        else:
            print("Node absent : pas de contrôle automatique.")
        for f in PAGE:
            shutil.copy(os.path.join(RACINE, f), os.path.join(neuf, f))
        if o.donnees_a_cote:
            c = os.path.join(neuf, "config.js")
            t = open(c, encoding="utf-8").read()
            assert "const DONNEES_A_COTE = false;" in t, "config.js a changé : réglage DONNEES_A_COTE introuvable"
            open(c, "w", encoding="utf-8").write(t.replace("const DONNEES_A_COTE = false;", "const DONNEES_A_COTE = true;"))
        for f in DONNEES + PAGE:
            os.replace(os.path.join(neuf, f), os.path.join(o.site, f))
        print("Site prêt dans", os.path.abspath(o.site))
    finally:
        shutil.rmtree(neuf, ignore_errors=True)


if __name__ == "__main__":
    main()
