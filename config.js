// Où lire les places du jour (trains.json, ter.json, rejeu.json, calendrier.json).
// Par défaut : sur la branche « data » du dépôt GitHub public, qui est refaite chaque matin. Le site marche ainsi
// chez n'importe quel hébergeur (GitHub Pages, Cloudflare Pages…) sans rien régler.
// Sur un serveur qui construit lui-même les données (voir TRANSFERT.md), scripts/construire.py --donnees-a-cote
// passe DONNEES_A_COTE à true : la page lit alors les fichiers posés à côté d'elle. En local aussi, pour les essais.
const DONNEES_A_COTE = false;
const DONNEES = DONNEES_A_COTE || location.protocol === 'file:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)
  ? ''
  : 'https://raw.githubusercontent.com/arthursaintolive-stack/trajets-zero/data/';
