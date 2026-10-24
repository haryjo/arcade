# Changelog

Toutes les évolutions notables du projet sont listées ici.
Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet respecte le [versionnage sémantique](https://semver.org/lang/fr/).

## [1.1.0] - 2026-10-24

### Modifié

- Nouvelle interface façon borne d'arcade : fond noir, couleurs franches, bords nets, polices pixel embarquées (Press Start 2P, VT323).
- Menu de sélection : liste numérotée navigable au clavier avec aperçu du jeu, description, commandes et record.
- Scores et records affichés sur 6 chiffres ; le record suit le score en direct quand il est battu.
- Pause avec options (reprendre, recommencer, menu) ; `Échap` met en pause au lieu de quitter la partie.
- Palette des jeux harmonisée avec la nouvelle interface.

### Ajouté

- Réglage « Effet CRT » (lignes de balayage sur l'écran de jeu).
- Raccourcis `1` à `9` dans le menu et `R` pour recommencer.
- Le dernier jeu choisi est mémorisé.

### Supprimé

- Émojis, dégradés et indicateur de connexion animé.

## [1.0.0] - 2026-10-19

### Ajouté

- Arcade hors ligne : la page « Pas de connexion Internet » de Chrome est remplacée par un menu de jeux, avec un bouton pour recharger la page une fois la connexion revenue.
- Ouverture de l'arcade depuis l'icône de l'extension ou avec le raccourci `Alt+Maj+A`.
- Réglages : son et redirection automatique hors ligne.
- Meilleurs scores enregistrés pour chaque jeu.
- 9 jeux : Dino+, Snake, 2048, Blocs, Casse-briques, Croqueur, Pong, Démineur, Astro Défense.
