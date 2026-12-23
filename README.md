# Freemax

Voyage gratuitement avec TGV Max (abonnement MAX JEUNE), même au prix de gros détours. Quand il n'y a rien à 0 €, Freemax dit quoi faire.

Site : https://arthursaintolive-stack.github.io/trajets-zero/
Installer le site ailleurs que sur GitHub : [TRANSFERT.md](TRANSFERT.md)

## Les trois réglages

Ce sont les fenêtres du train, en haut de la page. Les résultats se mettent à jour dès qu'on en change un.

| Réglage | Départ | Effet |
|---|---|---|
| Budget | 0 € | À 0 €, uniquement des trains gratuits. Au-dessus, des TER ou des billets payants complètent les trains gratuits, du moins cher au plus rapide. |
| Temps | 24 h | Durée maximum du départ à l'arrivée, attentes et nuits comprises, jusqu'à 72 h. |
| Changements | 3 | De 0 à 5, car MAX limite à 6 réservations. |

## Comment il trouve

- **Gros détours** : il suit tous les trains à 0 € sur plusieurs jours et garde, dans chaque gare, le meilleur départ possible. Attendre longtemps, dormir en route ou repartir en arrière est permis.
- **Petits prix** : la même recherche avec tous les trains et tous les TER, pour payer le moins possible.
- **Chances** : s'il n'y a encore rien à 0 €, il rejoue sur ce trajet les places vraiment ouvertes ces dernières semaines, dans les limites choisies. Les jours semblables et récents comptent plus.
- **Quoi faire** : guetter une place, changer de jour, accepter plus de temps ou un changement de plus, payer un peu, vérifier un OUIGO, viser une gare voisine. Au plus quatre pistes, la meilleure d'abord.
- **Règles MAX** : 6 réservations au plus, jamais deux billets à 0 € dans le même train, un seul départ à 0 € par jour depuis une même ville.

## Résultats mesurés

Avec du temps, le gratuit devient la règle. Trajets au hasard entre une quarantaine de villes, places réellement ouvertes les trois derniers matins avant le départ :

| À 0 € | Hors vacances (4 au 17 décembre 2026, 542 trajets) | Vacances (18 au 23 décembre 2026, 330 trajets) |
|---|---|---|
| Train direct seulement | 20 % | 10 % |
| 8 h et 1 changement au plus | 65 % | 19 % |
| 12 h et 3 changements au plus | 84 % | 26 % |
| 24 h et 3 changements au plus | 94 % | 33 % |

Chance annoncée quand rien n'est encore ouvert, 24 h et 3 changements : 72 % hors vacances (77 % constatés), 24 % en vacances (28 % constatés).

300 trajets au hasard sur les places du 23 décembre 2026, jour demandé, 24 h et 3 changements au plus :

| Prix du trajet | 0 € | 10 € au plus | 20 € au plus | 30 € au plus |
|---|---|---|---|---|
| Moteur précédent | 16 % | 22 % | 40 % | 53 % |
| Moteur actuel | 21 % | 27 % | 52 % | 67 % |

Pour refaire la première mesure : `node tests/mesure.js public 60`

## Fichiers

- `index.html`, `page.js` : la page et ce qu'elle affiche
- `moteur.js` : la recherche, faite dans le navigateur ; `travail.js` la fait tourner à l'écart de la page, qui reste fluide
- `config.js` : l'adresse des données
- `nunito-sans.woff2` : police libre (licence OFL, `nunito-sans-licence.txt`), utilisée quand l'appareil n'a pas Avenir, la police de la SNCF. Avenir est payante : ne pas l'ajouter au dossier sans licence.
- `icone.png` : le logo, pour l'écran d'accueil et l'onglet. Le logo de la page est dessiné dans `index.html`.
- `scripts/construire.py` : construit le site complet dans un dossier, en une commande
- `scripts/maj.py`, `scripts/archive.py`, `scripts/rejeu.py` : relevé quotidien, archive du jour, mémoire des ouvertures
- `tests/controle.js` : 140 recherches au hasard avant chaque publication ; si un trajet est faux, rien n'est publié
- `.github/workflows/places.yml` : lance le tout chaque matin

Les données du jour sont dans la branche `data`, les relevés passés (150 jours) dans la branche `historique`.

## Limites

- Places relevées une fois par jour, vers 6 h 23. Celles des OUIGO ne sont pas publiées.
- Si la mise à jour de GitHub a du retard, la page relit les places du jour directement à la SNCF. La page affiche toujours la date du relevé. Pour lancer la mise à jour à la main : onglet « Actions », « Mise à jour des places », puis « Run workflow ».
- SNCF Connect n'accepte pas de lien avec le trajet déjà rempli : le bouton copie la recherche et ouvre la page de réservation.
- Prix : estimés entre le minimum et le maximum publiés. Prix des TER estimés d'après la distance. Un ticket de métro, de tram ou de bus entre deux gares n'est pas compté.
- Les chances sont des estimations. Au tout début des vacances, avant d'en avoir revu les premiers jours, elles sont volontairement réduites.
- Vacances et ponts : dates à prolonger après l'été 2027 dans `scripts/rejeu.py`.
- Freemax ne réserve et ne vend rien.

## Données

- SNCF Voyageurs : [places MAX](https://ressources.data.sncf.com/explore/dataset/tgvmax/), [tarifs TGV INOUI et OUIGO](https://ressources.data.sncf.com/explore/dataset/tarifs-tgv-inoui-ouigo/), [tarifs Intercités](https://ressources.data.sncf.com/explore/dataset/tarifs-intercites/), [horaires](https://ressources.data.sncf.com/explore/dataset/horaires-sncf/), licence ODbL
- Relevés du 25 octobre au 22 décembre 2026 : Historique TGV Max : Train Nomade, d'après les données SNCF Voyageurs, licence ODbL
- Les fichiers des branches `data` et `historique` sont eux aussi sous licence ODbL

Projet indépendant, sans lien avec la SNCF ni avec l'opérateur Free.
