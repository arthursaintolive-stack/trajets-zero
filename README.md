# trajets-zero

Trouver des trains à 0 € avec un abonnement MAX JEUNE. Quand il n'y en a pas : la solution la moins chère, les chances qu'une place s'ouvre, ou une autre date gratuite.

Site : https://arthursaintolive-stack.github.io/trajets-zero/

## Fonctionnement

- `index.html` : la page
- `moteur.js` : la recherche, faite dans le navigateur (6 trains maximum)
- `scripts/maj.py` : le relevé quotidien (places MAX, prix, horaires TER et OUIGO)
- `scripts/chances.py` : la chance qu'une place s'ouvre, d'après les relevés passés
- `.github/workflows/places.yml` : lance le relevé chaque matin

Le résultat est rangé dans la branche `data`, et les relevés passés (75 jours) dans la branche `historique`.

## Limites

- Places relevées une fois par jour. Celles des OUIGO ne sont pas publiées.
- Prix : minimum et maximum publiés, pas le prix du jour. Pas de prix pour les TER.
- Le site ne réserve et ne vend rien.

## Données

- SNCF Voyageurs : [places MAX](https://ressources.data.sncf.com/explore/dataset/tgvmax/), [tarifs TGV INOUI et OUIGO](https://ressources.data.sncf.com/explore/dataset/tarifs-tgv-inoui-ouigo/), [tarifs Intercités](https://ressources.data.sncf.com/explore/dataset/tarifs-intercites/), [horaires](https://ressources.data.sncf.com/explore/dataset/horaires-sncf/), licence ODbL
- Relevés du 25 octobre au 22 décembre 2026 : Historique TGV Max : Train Nomade, d'après les données SNCF Voyageurs, licence ODbL
- Les fichiers des branches `data` et `historique` sont eux aussi sous licence ODbL

Projet indépendant, sans lien avec la SNCF.
