import { Game } from '../../core/game.js';
import { choice } from '../../core/math.js';
import { PALETTE, drawText, fillRoundRect } from '../../core/draw.js';

const SIZE = 4;
const TILE = 88;
const GAP = 12;
const BOARD = SIZE * TILE + (SIZE + 1) * GAP;
const TARGET = 2048;
const FOUR_CHANCE = 0.1;

const SPAWN_DURATION = 0.12;
const MERGE_DURATION = 0.15;
const BANNER_DURATION = 2.5;

/** Background and text colour per tile value. */
const TILE_STYLES = {
  2: ['#2a3160', '#e8ebff'],
  4: ['#33407a', '#e8ebff'],
  8: ['#3fc1ff', '#0d1021'],
  16: ['#2fa3e6', '#0d1021'],
  32: ['#4ade80', '#0d1021'],
  64: ['#22c55e', '#0d1021'],
  128: ['#ffd23f', '#1a1400'],
  256: ['#ffb627', '#1a1400'],
  512: ['#ff9f43', '#1a1400'],
  1024: ['#ff7eb6', '#1a0010'],
  2048: ['#ff5d73', '#ffffff'],
};
const BIG_TILE_STYLE = ['#b388ff', '#ffffff'];

/** @type {Array<[string[], 'up' | 'down' | 'left' | 'right']>} */
const MOVE_KEYS = [
  [['ArrowUp', 'KeyW'], 'up'],
  [['ArrowDown', 'KeyS'], 'down'],
  [['ArrowLeft', 'KeyA'], 'left'],
  [['ArrowRight', 'KeyD'], 'right'],
];

/**
 * Slides a line towards index 0 and merges equal neighbours once.
 * @param {number[]} line
 * @returns {{ values: number[], mergedAt: number[], points: number }}
 */
export function slideLine(line) {
  const tiles = line.filter((value) => value !== 0);
  const values = [];
  const mergedAt = [];
  let points = 0;

  for (let i = 0; i < tiles.length; i += 1) {
    if (tiles[i] === tiles[i + 1]) {
      const merged = tiles[i] * 2;
      values.push(merged);
      mergedAt.push(values.length - 1);
      points += merged;
      i += 1;
    } else {
      values.push(tiles[i]);
    }
  }

  while (values.length < line.length) values.push(0);
  return { values, mergedAt, points };
}

/**
 * Cells of each line, ordered in the direction tiles travel.
 * @param {'up' | 'down' | 'left' | 'right'} direction
 * @returns {Array<Array<[number, number]>>} Lists of [row, col].
 */
function linesFor(direction) {
  const indexes = [...Array(SIZE).keys()];
  return indexes.map((line) =>
    indexes.map((position) => {
      switch (direction) {
        case 'left':
          return [line, position];
        case 'right':
          return [line, SIZE - 1 - position];
        case 'up':
          return [position, line];
        default:
          return [SIZE - 1 - position, line];
      }
    }),
  );
}

const easeOut = (t) => 1 - (1 - t) ** 3;

/**
 * 2048: slide the tiles, merge equal numbers, reach 2048 (and keep going).
 */
export class Game2048 extends Game {
  static meta = {
    id: '2048',
    title: '2048',
    description: 'Fais glisser les tuiles et fusionne les nombres jusqu’à 2048.',
    icon: '🔢',
    width: BOARD,
    height: BOARD,
    controls: [['↑ ↓ ← → / ZQSD', 'Faire glisser les tuiles']],
  };

  reset() {
    super.reset();
    this.grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
    /** Animations keyed by "row,col". */
    this.animations = new Map();
    this.reachedTarget = false;
    this.bannerTime = 0;
    this.#addRandomTile();
    this.#addRandomTile();
  }

  update(dt) {
    for (const [key, animation] of this.animations) {
      animation.elapsed += dt;
      if (animation.elapsed >= animation.duration) this.animations.delete(key);
    }
    this.bannerTime = Math.max(0, this.bannerTime - dt);

    const move = MOVE_KEYS.find(([keys]) => this.input.wasPressed(...keys));
    if (move) this.#move(move[1]);
  }

  /** @param {'up' | 'down' | 'left' | 'right'} direction */
  #move(direction) {
    let moved = false;
    let points = 0;

    for (const cells of linesFor(direction)) {
      const line = cells.map(([row, col]) => this.grid[row][col]);
      const result = slideLine(line);

      cells.forEach(([row, col], index) => {
        if (this.grid[row][col] !== result.values[index]) moved = true;
        this.grid[row][col] = result.values[index];
      });
      for (const index of result.mergedAt) {
        const [row, col] = cells[index];
        this.#animate(row, col, 'merge', MERGE_DURATION);
      }
      points += result.points;
    }

    if (!moved) return;

    this.score += points;
    this.sound.play(points > 0 ? 'eat' : 'move');
    this.#addRandomTile();

    if (!this.reachedTarget && this.grid.some((row) => row.includes(TARGET))) {
      this.reachedTarget = true;
      this.bannerTime = BANNER_DURATION;
      this.sound.play('win');
    }

    if (!this.#canMove()) {
      this.sound.play('lose');
      this.end('Plus aucun mouvement possible');
    }
  }

  #addRandomTile() {
    const empty = [];
    this.grid.forEach((row, rowIndex) =>
      row.forEach((value, colIndex) => {
        if (value === 0) empty.push([rowIndex, colIndex]);
      }),
    );
    if (empty.length === 0) return;

    const [row, col] = choice(empty);
    this.grid[row][col] = Math.random() < FOUR_CHANCE ? 4 : 2;
    this.#animate(row, col, 'spawn', SPAWN_DURATION);
  }

  #animate(row, col, type, duration) {
    this.animations.set(`${row},${col}`, { type, duration, elapsed: 0 });
  }

  #canMove() {
    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        const value = this.grid[row][col];
        if (value === 0) return true;
        if (col + 1 < SIZE && this.grid[row][col + 1] === value) return true;
        if (row + 1 < SIZE && this.grid[row + 1][col] === value) return true;
      }
    }
    return false;
  }

  /* ---------- Rendering ---------- */

  render(ctx) {
    ctx.fillStyle = PALETTE.surface;
    ctx.fillRect(0, 0, BOARD, BOARD);

    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        const x = GAP + col * (TILE + GAP);
        const y = GAP + row * (TILE + GAP);
        fillRoundRect(ctx, x, y, TILE, TILE, 10, PALETTE.grid);

        const value = this.grid[row][col];
        if (value !== 0) this.#renderTile(ctx, value, x, y, this.animations.get(`${row},${col}`));
      }
    }

    if (this.bannerTime > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.bannerTime);
      fillRoundRect(ctx, 40, BOARD / 2 - 34, BOARD - 80, 68, 14, 'rgba(13, 16, 33, 0.9)');
      drawText(ctx, `${TARGET} atteint !`, BOARD / 2, BOARD / 2 - 6, { size: 24, color: PALETTE.primary, align: 'center' });
      drawText(ctx, 'Continue pour battre ton record', BOARD / 2, BOARD / 2 + 20, {
        size: 13,
        color: PALETTE.text,
        align: 'center',
      });
      ctx.restore();
    }
  }

  #renderTile(ctx, value, x, y, animation) {
    let scale = 1;
    if (animation) {
      const t = animation.elapsed / animation.duration;
      scale = animation.type === 'spawn' ? 0.4 + 0.6 * easeOut(t) : 1 + Math.sin(t * Math.PI) * 0.12;
    }

    const size = TILE * scale;
    const offset = (TILE - size) / 2;
    const [background, color] = TILE_STYLES[value] ?? BIG_TILE_STYLE;
    fillRoundRect(ctx, x + offset, y + offset, size, size, 10 * scale, background);

    const digits = String(value).length;
    const fontSize = (digits <= 2 ? 36 : digits === 3 ? 30 : 24) * scale;
    drawText(ctx, String(value), x + TILE / 2, y + TILE / 2 + 2, {
      size: fontSize,
      color,
      align: 'center',
      baseline: 'middle',
      weight: 800,
    });
  }
}
