# Arcade Hors Ligne

Extension Chrome qui remplace la page **« Pas de connexion Internet »** (celle du petit dino) par une vraie arcade de jeux rétro. Elle fonctionne entièrement hors ligne : aucun serveur, aucune dépendance, aucune requête réseau.

## Jeux

| Jeu | Principe | Commandes |
| --- | --- | --- |
| **Dino+** | Le dino de Chrome, en mieux : oiseaux à trois hauteurs, bouclier, double saut, cycle jour/nuit | `Espace` / `↑` sauter (maintenir = plus haut), `↓` se baisser |
| **Snake** | Mange, grandis, accélère, attrape les fruits dorés | Flèches / `ZQSD` |
| **2048** | Fusionne les tuiles jusqu'à 2048 | Flèches / `ZQSD` |
| **Blocs** | Empile les pièces et complète des lignes (pièce fantôme, réserve, aperçu) | `← →`, `↑` tourner, `↓`, `Espace` chute directe, `C` réserve |
| **Casse-briques** | Détruis les briques, attrape les bonus (raquette large, multi-balles, vie) | `← →` ou souris, `Espace` lancer |
| **Croqueur** | Avale les pastilles du labyrinthe en échappant à quatre bestioles | Flèches / `ZQSD` |
| **Pong** | Duel contre l'ordinateur, premier à 7 | `↑ ↓` ou souris |
| **Démineur** | 16 × 16, 40 mines, premier clic toujours sûr | Clic gauche, clic droit (drapeau) |
| **Astro Défense** | Repousse les vagues d'envahisseurs | `← →`, `Espace` tirer |

Dans tous les jeux : `P` ou `Échap` pause, `R` recommencer, `Échap` depuis la pause pour revenir au menu. Les records sont sauvegardés.

Dans le menu : `↑` `↓` pour choisir (avec aperçu du jeu), `Entrée` pour jouer, `1` à `9` pour lancer un jeu directement.

## Installation (mode développeur)

1. Ouvrir `chrome://extensions` dans Chrome (ou Edge, Brave, Opera).
2. Activer le **Mode développeur** (en haut à droite).
3. Cliquer sur **Charger l'extension non empaquetée** et choisir ce dossier.

L'arcade s'ouvre automatiquement après l'installation.

## Utilisation

- **Hors ligne** : quand une page ne charge pas faute de connexion, l'onglet bascule sur l'arcade. Le bandeau en haut indique quand la connexion revient et permet de recharger la page d'origine.
- **À tout moment** : clic sur l'icône de l'extension, ou raccourci `Alt+Maj+A` (modifiable dans `chrome://extensions/shortcuts`).
- **Réglages** (en haut à droite) : son, effet d'écran CRT (lignes de balayage), redirection automatique hors ligne.

> Chrome interdit aux extensions de modifier ses pages internes (`chrome://dino`, page d'erreur réseau). L'extension ne se superpose donc pas au jeu d'origine : elle redirige l'onglet vers sa propre page, embarquée et disponible hors ligne.

## Structure

```
.
├── manifest.json                 Manifest V3 : permissions, service worker, raccourci
├── icons/                        Icônes générées par tools/generate-icons.py
├── tools/
│   └── generate-icons.py         Génère les icônes PNG depuis un sprite 16 × 16
└── src/
    ├── background/
    │   └── service-worker.js     Redirection hors ligne, icône, raccourci clavier
    ├── shared/                   Code commun page / service worker
    │   ├── storage.js            Accès à chrome.storage (repli localStorage)
    │   ├── settings.js           Réglages utilisateur
    │   └── high-scores.js        Meilleurs scores
    ├── core/                     Moteur commun à tous les jeux
    │   ├── game.js               Classe de base Game
    │   ├── game-loop.js          Boucle à pas de temps fixe (60 Hz)
    │   ├── input.js              Clavier et souris
    │   ├── canvas.js             Canvas net sur écrans haute densité
    │   ├── sound.js              Effets sonores synthétisés (Web Audio)
    │   ├── particles.js          Particules (explosions, étincelles)
    │   ├── draw.js               Palette et fonctions de dessin
    │   └── math.js               Outils mathématiques
    ├── arcade/                   Interface de l'arcade
    │   ├── arcade.html
    │   ├── arcade.css
    │   ├── main.js               Sélection des jeux, aperçu, réglages, état de la connexion
    │   ├── game-host.js          Lance un jeu : écran d'accueil, pause, fin de partie, records
    │   ├── display-text.js       Titres en police pixel (capitales sans accents)
    │   └── fonts/                Press Start 2P et VT323 (licence SIL OFL 1.1)
    └── games/
        ├── registry.js           Liste des jeux du menu
        └── <jeu>/                Un dossier par jeu
```

## Ajouter un jeu

1. Créer `src/games/mon-jeu/mon-jeu-game.js` avec une classe qui étend `Game` :

```js
import { Game } from '../../core/game.js';

export class MonJeu extends Game {
  static meta = {
    id: 'mon-jeu',
    title: 'Mon jeu',
    description: 'Une phrase pour le menu.',
    width: 480,
    height: 480,
    controls: [['Espace', 'Action']],
  };

  reset() {
    super.reset();
    // état initial
  }

  update(dt) {
    // logique : this.input.isDown('ArrowLeft'), this.input.wasPressed('Space'), this.score += 10, this.end('Perdu')
  }

  render(ctx) {
    // dessin en pixels logiques (width x height)
  }
}
```

2. L'ajouter dans `src/games/registry.js`.

L'arcade s'occupe du reste : canvas, boucle, pause, écran de fin et records.

## Développement

- Aucune étape de build : HTML, CSS et JavaScript (modules ES) natifs.
- Après une modification, cliquer sur ⟳ dans `chrome://extensions` pour recharger l'extension.
- La page `src/arcade/arcade.html` peut aussi être servie par un serveur local (`python -m http.server`) pour itérer sur les jeux sans recharger l'extension ; les données passent alors par `localStorage`.
- Icônes : `pip install pillow` puis `python tools/generate-icons.py`.
- Polices : [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) et [VT323](https://fonts.google.com/specimen/VT323), embarquées pour fonctionner hors ligne, sous licence SIL Open Font License 1.1 (fichiers de licence dans `src/arcade/fonts/`).
