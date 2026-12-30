# Mettre Freemax en ligne ailleurs que sur GitHub Pages

GitHub Pages interdit l'usage commercial. Cloudflare Pages est gratuit et l'autorise. Le site part tel quel :

- la page lit les places du jour sur la branche `data` du dépôt GitHub, quel que soit l'hébergeur (`config.js`) ;
- la mise à jour de chaque matin continue de tourner sur GitHub ;
- les en-têtes de sécurité sont prêts (`_headers`, lu par Cloudflare Pages et Netlify) ;
- l'adresse officielle se change en une fois, depuis un téléphone.

Vérifié le 30 décembre 2026 sur une copie : données lues sur GitHub depuis une autre adresse, changement d'adresse, renvoi de l'ancienne adresse vers la nouvelle. Le passage chez Cloudflare lui-même reste à faire de ton côté.

## Avant tout : le nom

Free vend un forfait mobile « Free Max » et MAX JEUNE appartient à la SNCF. Vérifie le nom Freemax à l'INPI avant d'acheter un domaine ou de faire de la publicité.

## 1. Cloudflare Pages, depuis un iPhone (gratuit, 15 minutes)

C'est toi qui te connectes : ne donne ton mot de passe à personne. Les boutons peuvent s'afficher en français.

1. **Compte** : dans Safari, ouvre `dash.cloudflare.com/sign-up`, crée un compte, puis confirme l'e-mail reçu.
2. **Nouveau projet** : menu ☰, « Workers & Pages », « Create ». Choisis « Pages », puis « Import an existing Git repository ».
3. **GitHub** : « Connect GitHub ». Sur la page GitHub, choisis « Only select repositories », coche `trajets-zero`, puis « Install & Authorize ».
4. **Le dépôt** : sélectionne `trajets-zero`, puis « Begin setup ».
5. **Réglages** :

   | Champ | À mettre |
   |---|---|
   | Project name | `freemax` (l'adresse sera `freemax.pages.dev` si le nom est libre) |
   | Production branch | `main` |
   | Framework preset | `None` |
   | Build command | rien |
   | Build output directory | `/` (si le champ le refuse, laisse-le vide) |

6. **« Save and Deploy »**, puis attends environ une minute.
7. **Vérifie** : ouvre l'adresse affichée et cherche Paris → Lyon pour demain. Les trains et l'heure du relevé doivent s'afficher.

Ensuite, chaque changement publié sur `main` part tout seul chez Cloudflare. Si Cloudflare ne propose plus « Pages », demande à Claude le réglage pour « Workers » : même résultat.

## 2. Changer l'adresse officielle (quand le nouveau site marche)

1. Sur github.com, dépôt `trajets-zero`, onglet « Actions ».
2. À gauche, « Changer l'adresse du site », puis « Run workflow ».
3. Colle la nouvelle adresse, par exemple `https://freemax.pages.dev/`, puis « Run workflow ».

L'adresse est remplacée dans la balise canonical, l'aperçu des liens, le plan du site et le README. L'ancienne adresse GitHub renvoie ensuite les visiteurs vers la nouvelle. Une adresse mal écrite est refusée et rien ne change.

À ne lancer qu'une fois le nouveau site vérifié : sinon, les visiteurs de l'ancienne adresse seraient envoyés vers une page vide.

## 3. Google

Une propriété Search Console ne vaut que pour une adresse.

1. Search Console, « Ajouter une propriété », « Préfixe de l'URL », puis la nouvelle adresse.
2. Méthode « Balise HTML » : envoie la balise à Claude, qui l'ajoute à côté de l'ancienne. Ne retire jamais l'ancienne.
3. « Valider », puis « Sitemaps » : `sitemap.xml`.

## Plus tard : un nom de domaine

Compte environ 10 € par an. Achète-le, puis dans le projet Cloudflare : « Custom domains », « Set up a custom domain ». Relance ensuite « Changer l'adresse du site » avec le domaine.

## Autres hébergeurs

- **Hébergeur de fichiers (glisser-déposer, FTP)** : onglet « Actions », dernier passage réussi de « Mise à jour des places », `site-complet` en bas de la page. Dépose son contenu. Les places du jour viennent toujours du dépôt GitHub. Redépose le dossier quand le code change. Sans `_headers`, la page garde la protection de base écrite dans `index.html`.
- **Serveur à toi, sans GitHub** : Python 3.10 ou plus, Node conseillé pour le contrôle automatique. `--donnees-a-cote` fait lire à la page les données de son dossier.

  ```sh
  git clone https://github.com/arthursaintolive-stack/trajets-zero.git && cd trajets-zero
  git clone --depth 1 --branch historique https://github.com/arthursaintolive-stack/trajets-zero.git historique
  python3 scripts/construire.py /var/www/html historique --donnees-a-cote
  ```

  Puis cette ligne dans `crontab -e` :

  ```
  41 4-8 * * * cd /chemin/trajets-zero && python3 scripts/construire.py /var/www/html historique --donnees-a-cote --si-nouveau /var/www/html/trains.json
  ```

## À ne pas perdre

- Le dépôt doit rester public : sinon, la page ne peut plus lire les places sur GitHub. Dans ce cas, passe au serveur à toi.
- La branche `historique` : sans elle, le site ne sait plus estimer les chances pendant environ deux semaines.
- Les sources en bas de page : la licence ODbL des données oblige à les citer.
