# Installer le site ailleurs que sur GitHub

Le site est un simple dossier de 11 fichiers. Il marche chez n'importe quel hébergeur, sans base de données et sans logiciel à installer.

Vérifié le 23 décembre 2026 : copie propre du projet, construction en une commande, puis site ouvert sous une autre adresse avec GitHub bloqué.

## Avant de vendre quoi que ce soit : le nom

Free vend un forfait mobile « Free Max » et MAX JEUNE appartient à la SNCF. Vérifie le nom Freemax à l'INPI avant d'acheter un domaine ou de faire de la publicité.

## Avant de partir : un nom de domaine

Achète un nom de domaine et branche-le sur le site actuel. Le jour du déménagement, il suffira de le faire pointer vers le nouvel hébergeur : les visiteurs gardent la même adresse.

## 1. Récupérer le dossier du site

- **Depuis un téléphone ou un navigateur** : onglet « Actions » du dépôt, dernier passage réussi de « Mise à jour des places », puis `site-complet` en bas de la page.
- **Depuis un ordinateur** : `python3 scripts/construire.py public`

Dépose le contenu du dossier chez l'hébergeur, par glisser-déposer ou par FTP. C'est tout pour la page.

Même sans mise à jour quotidienne, la page relit elle-même les places du jour à la SNCF. Garde aussi `calendrier.json` à côté des données : c'est la mémoire des vacances scolaires. Il faut quand même refaire les données régulièrement : horaires, prix et mémoire des ouvertures.

## 2. Garder les places à jour chaque matin

Choisis une des trois façons.

**A. GitHub continue de calculer, le site est ailleurs.** Le plus simple pour commencer. Dans `config.js`, remplace la dernière ligne `: '';` par :

```js
  : 'https://raw.githubusercontent.com/arthursaintolive-stack/trajets-zero/data/';
```

**B. Tout sur un serveur à toi.** Il faut Python 3.10 ou plus. Node est conseillé, pour le contrôle automatique.

```sh
git clone https://github.com/arthursaintolive-stack/trajets-zero.git && cd trajets-zero
git clone --depth 1 --branch historique https://github.com/arthursaintolive-stack/trajets-zero.git historique
python3 scripts/construire.py /var/www/html historique
```

Puis cette ligne dans `crontab -e` :

```
41 4-8 * * * cd /chemin/trajets-zero && python3 scripts/construire.py /var/www/html historique --si-nouveau /var/www/html/trains.json
```

**C. Hébergement classique par FTP.** GitHub calcule et envoie les fichiers. À ajouter à la fin de `.github/workflows/places.yml`, avec les secrets `FTP_HOTE`, `FTP_NOM` et `FTP_CODE` (Settings, Secrets and variables, Actions). Modèle à essayer avec ton hébergeur, il n'a pas été testé.

```yaml
      - name: Envoie le site
        if: steps.site.outputs.neuf == 'oui'
        run: |
          cd "$RUNNER_TEMP/site"
          for f in *; do curl -sS --fail --ssl-reqd --ftp-create-dirs -u "$NOM:$CODE" -T "$f" "ftp://$HOTE/www/$f"; done
        env: { HOTE: "${{ secrets.FTP_HOTE }}", NOM: "${{ secrets.FTP_NOM }}", CODE: "${{ secrets.FTP_CODE }}" }
```

## À ne pas perdre

- La branche `historique` : sans elle, le site ne sait plus estimer les chances pendant environ deux semaines.
- Les sources en bas de page : la licence ODbL des données oblige à les citer.
