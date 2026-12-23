# trajets-zero

Trouver des trains à 0 € avec un abonnement MAX JEUNE, aller et retour. Quand il n'y en a pas encore : quoi faire, dans l'ordre d'intérêt.

Site : https://arthursaintolive-stack.github.io/trajets-zero/
Installer le site ailleurs que sur GitHub : [TRANSFERT.md](TRANSFERT.md)

## Ce que fait le moteur

- **Trajets à 0 €** : toutes les combinaisons du jour (6 trains au plus), autres dates, une nuit en route, aller-retour, villes accessibles avec un retour gratuit.
- **Chances** : le site rejoue, sur le trajet demandé, les places ouvertes ces dernières semaines. Les journées semblables (jour de la semaine, vacances) et récentes comptent plus.
- **Moments** : il repère tout seul quand les places s'ouvrent. Jusqu'au 10 décembre 2026, c'était 3 jours avant le départ. Depuis le 11, c'est entre la veille et le matin du départ.
- **Classement** : chaque solution a un coût en euros (prix, 6 € par heure perdue, changements, correspondances serrées, nuits, jours de décalage). La plus utile est affichée en premier.
- **Règles MAX** : 6 réservations au plus, jamais deux billets à 0 € dans le même train.

## Résultats mesurés

Recherches rejouées sur le passé, entre une quarantaine de villes : aurait-on pu voyager gratuitement ?

| | Hors vacances (3 au 17 décembre 2026) | Vacances (18 au 22 décembre 2026) |
|---|---|---|
| Train direct, en cherchant une fois | 14 % | 4 % |
| Avec correspondances, en cherchant une fois | 52 % | 6 % |
| En revenant aux moments conseillés | 77 % | 17 % |
| En revenant tous les matins | 84 % | 21 % |
| Recherches testées | 1 281 | 672 |

Chance annoncée quand rien n'est libre, hors vacances : 66 % en moyenne, constaté 68 %. Au tout début des vacances, le site a été trop optimiste (34 % annoncés, 16 % constatés).

Pour refaire la mesure : `node tests/mesure.js public 130`

## Fichiers

- `index.html`, `moteur.js`, `config.js` : la page, la recherche (faite dans le navigateur) et l'adresse des données
- `scripts/construire.py` : construit le site complet dans un dossier, en une commande
- `scripts/maj.py`, `scripts/archive.py`, `scripts/rejeu.py` : relevé quotidien, archive du jour, mémoire des ouvertures
- `tests/controle.js` : 150 recherches au hasard avant chaque publication ; si un trajet est faux, rien n'est publié
- `.github/workflows/places.yml` : lance le tout chaque matin

Les données du jour sont dans la branche `data`, les relevés passés (150 jours) dans la branche `historique`.

## Limites

- Places relevées une fois par jour, vers 6 h 23. Celles des OUIGO ne sont pas publiées.
- GitHub lance parfois la mise à jour en retard, ou pas du tout. La page affiche toujours la date du relevé. Pour la lancer à la main : onglet « Actions », « Mise à jour des places », puis « Run workflow ».
- Prix : minimum et maximum publiés, pas le prix du jour. Prix des TER estimés d'après la distance.
- Les chances sont des estimations. Un changement de politique de la SNCF les fausse pendant quelques jours.
- Vacances et ponts : dates à prolonger après l'été 2027 dans `scripts/rejeu.py`.
- Le site ne réserve et ne vend rien.

## Données

- SNCF Voyageurs : [places MAX](https://ressources.data.sncf.com/explore/dataset/tgvmax/), [tarifs TGV INOUI et OUIGO](https://ressources.data.sncf.com/explore/dataset/tarifs-tgv-inoui-ouigo/), [tarifs Intercités](https://ressources.data.sncf.com/explore/dataset/tarifs-intercites/), [horaires](https://ressources.data.sncf.com/explore/dataset/horaires-sncf/), licence ODbL
- Relevés du 25 octobre au 22 décembre 2026 : Historique TGV Max : Train Nomade, d'après les données SNCF Voyageurs, licence ODbL
- Les fichiers des branches `data` et `historique` sont eux aussi sous licence ODbL

Projet indépendant, sans lien avec la SNCF.
