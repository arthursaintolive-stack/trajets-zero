# trajets-zero

Trouver des trains à 0 € avec un abonnement MAX JEUNE, correspondances et détours compris.

- `index.html` : le site
- `moteur.js` : cherche toutes les combinaisons, jusqu'à 6 trains, sur les 30 jours ouverts
- `scripts/maj.py` : récupère les places MAX
- `.github/workflows/places.yml` : lance ce script chaque matin et range le résultat dans la branche `data`

Les places sont relevées une fois par jour et n'incluent pas les OUIGO. Le site ne réserve et ne vend rien.

Données : [SNCF Voyageurs, tgvmax](https://ressources.data.sncf.com/explore/dataset/tgvmax/), licence ODbL. Projet indépendant, sans lien avec la SNCF.
