# Freemax

Tes trajets à 0 € avec un abonnement MAX JEUNE, selon ton besoin. Quand il n'y en a pas, Freemax dit quoi faire.

Site : https://arthursaintolive-stack.github.io/trajets-zero/
Installer le site ailleurs que sur GitHub : [TRANSFERT.md](TRANSFERT.md)

## Les besoins

| Choix | Ce que fait le moteur |
|---|---|
| 0 € obligatoire | Aucun billet payant proposé : autre jour, nuit en route, gare voisine, place à guetter. Le prix du dernier recours est quand même donné. |
| Jusqu'à 50, 100 ou 150 € | Plafond de prix. Plus le budget est haut, plus le temps gagné compte. Si rien ne rentre, il cherche un jour voisin. |
| Le plus rapide | Les trajets courts d'abord. |
| J'ai le temps | Longs trajets, détours et nuits en route acceptés. |
| Étape dans une ville | Passe par la ville choisie, ou propose celles où l'on s'arrête à 0 €. |
| Dates souples | Les jours voisins valent presque autant que la date demandée. |
| Aller-retour, Horaires | Les deux sens, heures de départ et d'arrivée. |

Chaque réponse contient un plan « Quoi faire » : quoi réserver, quand regarder, quand confirmer, quoi faire si rien ne s'ouvre.

## Comment il trouve

- **Trajets à 0 €** : toutes les combinaisons du jour (6 trains au plus), autres dates, nuit en route, gares voisines.
- **Chances** : il rejoue, sur le trajet demandé, les places ouvertes ces dernières semaines. Les journées semblables et récentes comptent plus.
- **Moments** : il repère seul quand les places s'ouvrent. Depuis le 11 décembre 2026, c'est entre la veille et le matin du départ.
- **Classement** : chaque solution a un coût en euros (prix, heures perdues, changements, nuits, jours de décalage), réglé selon le besoin.
- **Règles MAX** : 6 réservations au plus, jamais deux billets à 0 € dans le même train, un seul départ à 0 € par jour depuis une même ville.

## Résultats mesurés

320 recherches au hasard sur les places du 23 décembre 2026, ancien moteur puis nouveau :

| | Avant | Maintenant |
|---|---|---|
| Solution sûre à 0 € (jour demandé, autre jour, nuit en route, gare voisine) | 26 % | 49 % |
| Rien à 0 €, même à guetter | 41 % | 14 % |
| Solution sûre à moins de 50 € | 72 % | 86 % |

Recherches rejouées sur le passé, une quarantaine de villes : aurait-on pu voyager gratuitement le jour voulu ?

| | Hors vacances (3 au 17 décembre 2026) | Vacances (18 au 22 décembre 2026) |
|---|---|---|
| Train direct, en cherchant une fois | 14 % | 4 % |
| Avec correspondances, en cherchant une fois | 52 % | 6 % |
| En revenant aux moments conseillés | 77 % | 17 % |
| En revenant tous les matins | 84 % | 21 % |

Pour refaire la mesure : `node tests/mesure.js public 130`

## Fichiers

- `index.html`, `page.js`, `moteur.js`, `config.js` : l'habillage, l'affichage, la recherche (faite dans le navigateur) et l'adresse des données
- `archivo.woff2` : police Archivo, licence OFL (`archivo-licence.txt`)
- `scripts/construire.py` : construit le site complet dans un dossier, en une commande
- `scripts/maj.py`, `scripts/archive.py`, `scripts/rejeu.py` : relevé quotidien, archive du jour, mémoire des ouvertures
- `tests/controle.js` : 150 recherches au hasard avant chaque publication ; si un trajet est faux, rien n'est publié
- `.github/workflows/places.yml` : lance le tout chaque matin

Les données du jour sont dans la branche `data`, les relevés passés (150 jours) dans la branche `historique`.

Pour mettre le logo : ajoute `logo.png` et remplace la ligne indiquée en haut de `index.html`.

## Limites

- Places relevées une fois par jour, vers 6 h 23. Celles des OUIGO ne sont pas publiées.
- Si la mise à jour de GitHub a du retard, la page relit les places du jour directement à la SNCF. La page affiche toujours la date du relevé. Pour lancer la mise à jour à la main : onglet « Actions », « Mise à jour des places », puis « Run workflow ».
- SNCF Connect n'accepte pas de lien avec le trajet déjà rempli : le bouton copie la recherche et ouvre la page de réservation.
- Prix : estimés entre le minimum et le maximum publiés. Prix des TER estimés d'après la distance.
- Les chances sont des estimations, trop optimistes au début des vacances (34 % annoncés, 16 % constatés).
- Vacances et ponts : dates à prolonger après l'été 2027 dans `scripts/rejeu.py`.
- Freemax ne réserve et ne vend rien.

## Données

- SNCF Voyageurs : [places MAX](https://ressources.data.sncf.com/explore/dataset/tgvmax/), [tarifs TGV INOUI et OUIGO](https://ressources.data.sncf.com/explore/dataset/tarifs-tgv-inoui-ouigo/), [tarifs Intercités](https://ressources.data.sncf.com/explore/dataset/tarifs-intercites/), [horaires](https://ressources.data.sncf.com/explore/dataset/horaires-sncf/), licence ODbL
- Relevés du 25 octobre au 22 décembre 2026 : Historique TGV Max : Train Nomade, d'après les données SNCF Voyageurs, licence ODbL
- Les fichiers des branches `data` et `historique` sont eux aussi sous licence ODbL

Projet indépendant, sans lien avec la SNCF ni avec l'opérateur Free.
