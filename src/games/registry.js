import { DinoGame } from './dino/dino-game.js';
import { SnakeGame } from './snake/snake-game.js';
import { Game2048 } from './2048/game-2048.js';
import { BlocksGame } from './blocks/blocks-game.js';
import { BreakoutGame } from './breakout/breakout-game.js';
import { MazeGame } from './maze/maze-game.js';
import { PongGame } from './pong/pong-game.js';
import { MinesweeperGame } from './minesweeper/minesweeper-game.js';
import { AstroGame } from './astro/astro-game.js';

/**
 * Every game available in the arcade, in menu order.
 * To add a game: create a class extending `Game` and list it here.
 * @type {ReadonlyArray<typeof import('../core/game.js').Game>}
 */
export const GAMES = Object.freeze([
  DinoGame,
  SnakeGame,
  Game2048,
  BlocksGame,
  BreakoutGame,
  MazeGame,
  PongGame,
  MinesweeperGame,
  AstroGame,
]);

/**
 * @param {string} id
 * @returns {typeof import('../core/game.js').Game | undefined}
 */
export function findGame(id) {
  return GAMES.find((GameClass) => GameClass.meta.id === id);
}
