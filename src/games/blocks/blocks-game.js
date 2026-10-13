import { Game } from '../../core/game.js';
import { shuffle } from '../../core/math.js';
import { PALETTE, drawBlock, drawText, fillRoundRect } from '../../core/draw.js';

const COLS = 10;
const ROWS = 20;
const CELL = 24;
const BOARD_WIDTH = COLS * CELL;
const PANEL_X = BOARD_WIDTH + 16;
const WIDTH = BOARD_WIDTH + 160;
const HEIGHT = ROWS * CELL;

/* Timings (seconds). */
const BASE_GRAVITY = 0.8;
const GRAVITY_PER_LEVEL = 0.07;
const MIN_GRAVITY = 0.05;
const SOFT_DROP_GRAVITY = 0.035;
const LOCK_DELAY = 0.5;
const MAX_LOCK_RESETS = 15;
const DAS_DELAY = 0.16;
const AUTO_REPEAT = 0.045;
const FLASH_DURATION = 0.18;

const LINES_PER_LEVEL = 10;
const LINE_POINTS = [0, 100, 300, 500, 800];
const NEXT_PREVIEW = 3;

/** Piece shapes ('#' = filled) and colours. */
const PIECES = {
  I: { color: '#3fc1ff', shape: ['....', '####', '....', '....'] },
  O: { color: '#ffd23f', shape: ['##', '##'] },
  T: { color: '#b388ff', shape: ['.#.', '###', '...'] },
  S: { color: '#4ade80', shape: ['.##', '##.', '...'] },
  Z: { color: '#ff5d73', shape: ['##.', '.##', '...'] },
  J: { color: '#5b7cff', shape: ['#..', '###', '...'] },
  L: { color: '#ff9f43', shape: ['..#', '###', '...'] },
};
const PIECE_TYPES = Object.keys(PIECES);

/** Offsets tried, in order, when a rotation collides (simple wall kicks). */
const KICKS = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [0, -1],
  [-2, 0],
  [2, 0],
];

const KEYS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  softDrop: ['ArrowDown', 'KeyS'],
  hardDrop: ['Space'],
  rotateClockwise: ['ArrowUp', 'KeyX', 'KeyW'],
  rotateCounterClockwise: ['KeyZ', 'KeyY'],
  hold: ['KeyC', 'ShiftLeft', 'ShiftRight'],
};

/** @param {string[]} rows */
const toMatrix = (rows) => rows.map((row) => [...row].map((cell) => cell === '#'));

/**
 * Rotates a square matrix a quarter turn.
 * @param {boolean[][]} matrix
 * @param {1 | -1} direction 1 = clockwise.
 */
function rotateMatrix(matrix, direction) {
  const size = matrix.length;
  return matrix.map((row, y) =>
    row.map((_, x) => (direction === 1 ? matrix[size - 1 - x][y] : matrix[x][size - 1 - y])),
  );
}

/**
 * Falling-blocks puzzle: 7-piece bag, ghost piece, hold, next queue,
 * wall kicks, lock delay and levels.
 */
export class BlocksGame extends Game {
  static meta = {
    id: 'blocs',
    title: 'Blocs',
    description: 'Empile les pièces, complète des lignes et tiens le plus longtemps possible.',
    icon: '🧱',
    width: WIDTH,
    height: HEIGHT,
    controls: [
      ['← →', 'Déplacer'],
      ['↑ / X', 'Tourner'],
      ['Z', 'Tourner à gauche'],
      ['↓', 'Descente rapide'],
      ['Espace', 'Chute directe'],
      ['C / Maj', 'Réserve'],
    ],
  };

  reset() {
    super.reset();
    this.board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    this.bag = [];
    this.queue = [];
    this.holdType = null;
    this.canHold = true;
    this.lines = 0;
    this.level = 1;
    this.gravityTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.shiftDirection = 0;
    this.shiftTimer = 0;
    this.flashTime = 0;
    this.#fillQueue();
    this.#spawn(this.queue.shift());
  }

  update(dt) {
    this.flashTime = Math.max(0, this.flashTime - dt);

    if (this.input.wasPressed(...KEYS.hold)) {
      this.#hold();
      return;
    }
    if (this.input.wasPressed(...KEYS.rotateClockwise)) this.#rotate(1);
    if (this.input.wasPressed(...KEYS.rotateCounterClockwise)) this.#rotate(-1);
    this.#handleShift(dt);

    if (this.input.wasPressed(...KEYS.hardDrop)) {
      this.#hardDrop();
      return;
    }

    this.#applyGravity(dt);
  }

  /* ---------- Pieces ---------- */

  #fillQueue() {
    while (this.queue.length < NEXT_PREVIEW + 1) {
      if (this.bag.length === 0) this.bag = shuffle(PIECE_TYPES);
      this.queue.push(this.bag.pop());
    }
  }

  #spawn(type) {
    const matrix = toMatrix(PIECES[type].shape);
    this.piece = {
      type,
      matrix,
      x: Math.floor((COLS - matrix.length) / 2),
      y: type === 'I' ? -1 : 0,
    };
    this.gravityTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.#fillQueue();

    if (this.#collides(this.piece.matrix, this.piece.x, this.piece.y)) {
      this.sound.play('lose');
      this.end('La pile a atteint le sommet');
    }
  }

  #hold() {
    if (!this.canHold) return;

    const current = this.piece.type;
    if (this.holdType) {
      this.#spawn(this.holdType);
    } else {
      this.#spawn(this.queue.shift());
    }
    this.holdType = current;
    this.canHold = false;
    this.sound.play('rotate');
  }

  #collides(matrix, offsetX, offsetY) {
    return matrix.some((row, y) =>
      row.some((filled, x) => {
        if (!filled) return false;
        const boardX = offsetX + x;
        const boardY = offsetY + y;
        if (boardX < 0 || boardX >= COLS || boardY >= ROWS) return true;
        return boardY >= 0 && this.board[boardY][boardX] !== null;
      }),
    );
  }

  #tryMove(dx, dy) {
    const { matrix, x, y } = this.piece;
    if (this.#collides(matrix, x + dx, y + dy)) return false;

    this.piece.x += dx;
    this.piece.y += dy;
    this.#resetLockTimer();
    return true;
  }

  #rotate(direction) {
    if (this.piece.type === 'O') return;

    const rotated = rotateMatrix(this.piece.matrix, direction);
    const kick = KICKS.find(([dx, dy]) => !this.#collides(rotated, this.piece.x + dx, this.piece.y + dy));
    if (!kick) return;

    this.piece.matrix = rotated;
    this.piece.x += kick[0];
    this.piece.y += kick[1];
    this.#resetLockTimer();
    this.sound.play('rotate');
  }

  /** Moving or rotating on the ground gives a little more time, a limited number of times. */
  #resetLockTimer() {
    if (this.lockTimer > 0 && this.lockResets < MAX_LOCK_RESETS) {
      this.lockTimer = 0;
      this.lockResets += 1;
    }
  }

  /** Left/right with delayed auto shift (hold to slide). */
  #handleShift(dt) {
    const pressedLeft = this.input.wasPressed(...KEYS.left);
    const pressedRight = this.input.wasPressed(...KEYS.right);

    if (pressedLeft || pressedRight) {
      this.shiftDirection = pressedLeft ? -1 : 1;
      this.shiftTimer = 0;
      if (this.#tryMove(this.shiftDirection, 0)) this.sound.play('move');
      return;
    }

    const held = this.input.isDown(...KEYS.left) ? -1 : this.input.isDown(...KEYS.right) ? 1 : 0;
    if (held === 0 || held !== this.shiftDirection) {
      this.shiftDirection = held;
      this.shiftTimer = 0;
      return;
    }

    this.shiftTimer += dt;
    while (this.shiftTimer >= DAS_DELAY) {
      this.shiftTimer -= AUTO_REPEAT;
      if (!this.#tryMove(held, 0)) {
        this.shiftTimer = DAS_DELAY;
        break;
      }
    }
  }

  #gravityInterval() {
    return Math.max(MIN_GRAVITY, BASE_GRAVITY - (this.level - 1) * GRAVITY_PER_LEVEL);
  }

  #applyGravity(dt) {
    const softDrop = this.input.isDown(...KEYS.softDrop);
    const interval = softDrop ? Math.min(SOFT_DROP_GRAVITY, this.#gravityInterval()) : this.#gravityInterval();

    this.gravityTimer += dt;
    while (this.gravityTimer >= interval) {
      this.gravityTimer -= interval;
      if (this.#collides(this.piece.matrix, this.piece.x, this.piece.y + 1)) break;
      this.piece.y += 1;
      if (softDrop) this.score += 1;
    }

    const grounded = this.#collides(this.piece.matrix, this.piece.x, this.piece.y + 1);
    if (!grounded) {
      this.lockTimer = 0;
      return;
    }

    this.lockTimer += dt;
    if (this.lockTimer >= LOCK_DELAY) this.#lock();
  }

  #ghostY() {
    let y = this.piece.y;
    while (!this.#collides(this.piece.matrix, this.piece.x, y + 1)) y += 1;
    return y;
  }

  #hardDrop() {
    const targetY = this.#ghostY();
    this.score += (targetY - this.piece.y) * 2;
    this.piece.y = targetY;
    this.#lock();
  }

  #lock() {
    const { matrix, x, y, type } = this.piece;
    let overflow = false;

    matrix.forEach((row, rowIndex) =>
      row.forEach((filled, colIndex) => {
        if (!filled) return;
        const boardY = y + rowIndex;
        if (boardY < 0) {
          overflow = true;
          return;
        }
        this.board[boardY][x + colIndex] = PIECES[type].color;
      }),
    );

    if (overflow) {
      this.sound.play('lose');
      this.end('La pile a atteint le sommet');
      return;
    }

    this.#clearLines();
    this.canHold = true;
    this.#spawn(this.queue.shift());
  }

  #clearLines() {
    const remaining = this.board.filter((row) => row.some((cell) => cell === null));
    const cleared = ROWS - remaining.length;

    if (cleared === 0) {
      this.sound.play('move');
      return;
    }

    this.board = [...Array.from({ length: cleared }, () => Array(COLS).fill(null)), ...remaining];
    this.score += LINE_POINTS[cleared] * this.level;
    this.lines += cleared;
    this.level = Math.floor(this.lines / LINES_PER_LEVEL) + 1;
    this.flashTime = FLASH_DURATION;
    this.sound.play(cleared === 4 ? 'win' : 'clear');
  }

  /* ---------- Rendering ---------- */

  render(ctx) {
    ctx.fillStyle = PALETTE.background;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    this.#renderBoard(ctx);
    this.#renderPanel(ctx);
  }

  #renderBoard(ctx) {
    ctx.fillStyle = PALETTE.surface;
    ctx.fillRect(0, 0, BOARD_WIDTH, HEIGHT);

    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < COLS; x += 1) {
      ctx.moveTo(x * CELL + 0.5, 0);
      ctx.lineTo(x * CELL + 0.5, HEIGHT);
    }
    for (let y = 1; y < ROWS; y += 1) {
      ctx.moveTo(0, y * CELL + 0.5);
      ctx.lineTo(BOARD_WIDTH, y * CELL + 0.5);
    }
    ctx.stroke();

    this.board.forEach((row, y) =>
      row.forEach((color, x) => {
        if (color) drawBlock(ctx, x * CELL, y * CELL, CELL, color);
      }),
    );

    if (!this.isOver) {
      const { matrix, x, type } = this.piece;
      const color = PIECES[type].color;

      ctx.save();
      ctx.globalAlpha = 0.25;
      this.#renderMatrix(ctx, matrix, x * CELL, this.#ghostY() * CELL, CELL, color);
      ctx.restore();

      this.#renderMatrix(ctx, matrix, x * CELL, this.piece.y * CELL, CELL, color);
    }

    if (this.flashTime > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(this.flashTime / FLASH_DURATION) * 0.25})`;
      ctx.fillRect(0, 0, BOARD_WIDTH, HEIGHT);
    }
  }

  #renderMatrix(ctx, matrix, originX, originY, size, color) {
    matrix.forEach((row, y) =>
      row.forEach((filled, x) => {
        const top = originY + y * size;
        if (filled && top >= 0) drawBlock(ctx, originX + x * size, top, size, color);
      }),
    );
  }

  #renderPanel(ctx) {
    drawText(ctx, 'SUIVANT', PANEL_X, 22, { size: 12, color: PALETTE.muted });
    this.queue.slice(0, NEXT_PREVIEW).forEach((type, index) => {
      this.#renderPreview(ctx, type, PANEL_X, 32 + index * 62);
    });

    drawText(ctx, 'RÉSERVE', PANEL_X, 236, { size: 12, color: PALETTE.muted });
    this.#renderPreview(ctx, this.holdType, PANEL_X, 246, !this.canHold);

    const stats = [
      ['NIVEAU', this.level],
      ['LIGNES', this.lines],
    ];
    stats.forEach(([label, value], index) => {
      const y = 340 + index * 56;
      drawText(ctx, label, PANEL_X, y, { size: 12, color: PALETTE.muted });
      drawText(ctx, String(value), PANEL_X, y + 26, { size: 22, mono: true });
    });
  }

  #renderPreview(ctx, type, x, y, dimmed = false) {
    const boxWidth = 128;
    const boxHeight = 54;
    fillRoundRect(ctx, x, y, boxWidth, boxHeight, 8, PALETTE.surface);
    if (!type) return;

    const matrix = toMatrix(PIECES[type].shape);
    const filled = matrix.flatMap((row, rowIndex) => row.flatMap((cell, colIndex) => (cell ? [[rowIndex, colIndex]] : [])));
    const rows = filled.map(([row]) => row);
    const cols = filled.map(([, col]) => col);
    const minRow = Math.min(...rows);
    const minCol = Math.min(...cols);
    const size = 14;
    const width = (Math.max(...cols) - minCol + 1) * size;
    const height = (Math.max(...rows) - minRow + 1) * size;
    const originX = x + (boxWidth - width) / 2;
    const originY = y + (boxHeight - height) / 2;

    ctx.save();
    if (dimmed) ctx.globalAlpha = 0.35;
    for (const [row, col] of filled) {
      drawBlock(ctx, originX + (col - minCol) * size, originY + (row - minRow) * size, size, PIECES[type].color);
    }
    ctx.restore();
  }
}
