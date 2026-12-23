// Où sont les fichiers de données (trains.json, ter.json, rejeu.json).
// Partout ailleurs que sur GitHub Pages : dans le même dossier que cette page, rien à régler.
const DONNEES = location.hostname.endsWith('.github.io')
  ? 'https://raw.githubusercontent.com/arthursaintolive-stack/trajets-zero/data/'
  : '';
