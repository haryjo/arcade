import { DinoGame } from './dino/dino-game.js';
import { SnakeGame } from './snake/snake-game.js';

/**
 * Every game available in the arcade, in menu order.
 * To add a game: create a class extending `Game` and list it here.
 * @type {ReadonlyArray<typeof import('../core/game.js').Game>}
 */
export const GAMES = Object.freeze([
  DinoGame,
  SnakeGame,
]);

/**
 * @param {string} id
 * @returns {typeof import('../core/game.js').Game | undefined}
 */
export function findGame(id) {
  return GAMES.find((GameClass) => GameClass.meta.id === id);
}
