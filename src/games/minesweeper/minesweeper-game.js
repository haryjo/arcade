import { Game } from '../../core/game.js';
import { shuffle } from '../../core/math.js';
import { PALETTE, drawText } from '../../core/draw.js';

const COLS = 16;
const ROWS = 16;
const MINES = 40;
const CELL = 28;
const TOP_BAR = 40;
const WIDTH = COLS * CELL;
const HEIGHT = ROWS * CELL + TOP_BAR;

const POINTS_PER_CELL = 10;
const WIN_BONUS = 1000;
const TIME_BONUS_SECONDS = 600;
const TIME_BONUS_PER_SECOND = 5;

const MOUSE = { left: 0, middle: 1, right: 2 };
const COVERED_COLOR = '#2f3770';
const COVERED_HOVER_COLOR = '#3e4890';
const REVEALED_COLOR = '#10132a';
const NUMBER_COLORS = ['', '#3fc1ff', '#4ade80', '#ff5d73', '#b388ff', '#ff9f43', '#2dd4bf', '#e8ebff', '#8a90b8'];

/**
 * @typedef {{ mine: boolean, revealed: boolean, flagged: boolean, adjacent: number }} Cell
 */

/**
 * Minesweeper, 16x16 with 40 mines. The first click is always safe,
 * clicking a satisfied number reveals its neighbours (chording).
 */
export class MinesweeperGame extends Game {
  static meta = {
    id: 'demineur',
    title: 'Démineur',
    description: 'Révèle tout le terrain sans faire exploser une seule des 40 mines.',
    icon: '💣',
    width: WIDTH,
    height: HEIGHT,
    controls: [
      ['Clic gauche', 'Révéler'],
      ['Clic droit', 'Poser un drapeau'],
      ['Clic sur un chiffre', 'Révéler autour'],
    ],
  };

  reset() {
    super.reset();
    /** @type {Cell[]} */
    this.cells = Array.from({ length: COLS * ROWS }, () => ({
      mine: false,
      revealed: false,
      flagged: false,
      adjacent: 0,
    }));
    this.minesPlaced = false;
    this.revealedCount = 0;
    this.flagCount = 0;
    this.elapsed = 0;
    this.explodedIndex = -1;
  }

  update(dt) {
    if (this.minesPlaced) this.elapsed += dt;

    for (const click of this.input.consumeClicks()) {
      const index = this.#indexAt(click.x, click.y);
      if (index === -1) continue;

      if (click.button === MOUSE.right) {
        this.#toggleFlag(index);
      } else if (click.button === MOUSE.middle || this.cells[index].revealed) {
        this.#chord(index);
      } else {
        this.#reveal(index);
      }
      if (this.isOver) return;
    }
  }

  /* ---------- Board helpers ---------- */

  #indexAt(x, y) {
    const col = Math.floor(x / CELL);
    const row = Math.floor((y - TOP_BAR) / CELL);
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return -1;
    return row * COLS + col;
  }

  /** @returns {number[]} */
  #neighbours(index) {
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    const result = [];
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const x = col + dx;
        const y = row + dy;
        if ((dx !== 0 || dy !== 0) && x >= 0 && x < COLS && y >= 0 && y < ROWS) result.push(y * COLS + x);
      }
    }
    return result;
  }

  /** Places mines after the first click so it always opens a safe area. */
  #placeMines(safeIndex) {
    const forbidden = new Set([safeIndex, ...this.#neighbours(safeIndex)]);
    const candidates = shuffle([...this.cells.keys()].filter((index) => !forbidden.has(index)));

    for (const index of candidates.slice(0, MINES)) {
      this.cells[index].mine = true;
    }
    this.cells.forEach((cell, index) => {
      cell.adjacent = this.#neighbours(index).filter((neighbour) => this.cells[neighbour].mine).length;
    });
    this.minesPlaced = true;
  }

  /* ---------- Actions ---------- */

  #toggleFlag(index) {
    const cell = this.cells[index];
    if (cell.revealed) return;

    cell.flagged = !cell.flagged;
    this.flagCount += cell.flagged ? 1 : -1;
    this.sound.play('click');
  }

  #reveal(index) {
    const cell = this.cells[index];
    if (cell.revealed || cell.flagged) return;
    if (!this.minesPlaced) this.#placeMines(index);

    if (cell.mine) {
      this.#explode(index);
      return;
    }

    // Flood fill from empty cells.
    const stack = [index];
    let opened = 0;
    while (stack.length > 0) {
      const current = stack.pop();
      const target = this.cells[current];
      if (target.revealed || target.flagged || target.mine) continue;

      target.revealed = true;
      opened += 1;
      if (target.adjacent === 0) stack.push(...this.#neighbours(current));
    }

    this.revealedCount += opened;
    this.score += opened * POINTS_PER_CELL;
    this.sound.play(opened > 1 ? 'clear' : 'click');
    this.#checkWin();
  }

  /** Clicking a number whose flags are all placed reveals the other neighbours. */
  #chord(index) {
    const cell = this.cells[index];
    if (!cell.revealed || cell.adjacent === 0) return;

    const neighbours = this.#neighbours(index);
    const flags = neighbours.filter((neighbour) => this.cells[neighbour].flagged).length;
    if (flags !== cell.adjacent) return;

    for (const neighbour of neighbours) {
      this.#reveal(neighbour);
      if (this.isOver) return;
    }
  }

  #explode(index) {
    this.explodedIndex = index;
    for (const cell of this.cells) {
      if (cell.mine) cell.revealed = true;
    }
    this.sound.play('explode');
    this.end('Boum ! Tu as touché une mine');
  }

  #checkWin() {
    if (this.revealedCount !== COLS * ROWS - MINES) return;

    for (const cell of this.cells) {
      if (cell.mine && !cell.flagged) {
        cell.flagged = true;
        this.flagCount += 1;
      }
    }
    const seconds = Math.floor(this.elapsed);
    this.score += WIN_BONUS + Math.max(0, TIME_BONUS_SECONDS - seconds) * TIME_BONUS_PER_SECOND;
    this.sound.play('win');
    this.end(`Terrain déminé en ${seconds} s !`);
  }

  /* ---------- Rendering ---------- */

  render(ctx) {
    ctx.fillStyle = PALETTE.background;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    this.#renderTopBar(ctx);

    const hovered = this.isOver ? -1 : this.#indexAt(this.input.pointer.x, this.input.pointer.y);
    this.cells.forEach((cell, index) => {
      const x = (index % COLS) * CELL;
      const y = TOP_BAR + Math.floor(index / COLS) * CELL;
      this.#renderCell(ctx, cell, x, y, index === hovered, index === this.explodedIndex);
    });
  }

  #renderTopBar(ctx) {
    ctx.fillStyle = PALETTE.surface;
    ctx.fillRect(0, 0, WIDTH, TOP_BAR);
    drawText(ctx, `Mines : ${MINES - this.flagCount}`, 14, TOP_BAR / 2 + 1, { size: 15, baseline: 'middle' });
    drawText(ctx, `Temps : ${Math.floor(this.elapsed)} s`, WIDTH - 14, TOP_BAR / 2 + 1, {
      size: 15,
      align: 'right',
      baseline: 'middle',
      mono: true,
    });
  }

  #renderCell(ctx, cell, x, y, hovered, exploded) {
    const inset = 1;
    const size = CELL - inset * 2;

    if (!cell.revealed) {
      ctx.fillStyle = hovered ? COVERED_HOVER_COLOR : COVERED_COLOR;
      ctx.fillRect(x + inset, y + inset, size, size);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fillRect(x + inset, y + inset, size, 3);

      if (cell.flagged) drawFlag(ctx, x, y, this.isOver && !cell.mine);
      return;
    }

    ctx.fillStyle = exploded ? PALETTE.danger : REVEALED_COLOR;
    ctx.fillRect(x + inset, y + inset, size, size);

    if (cell.mine) {
      if (cell.flagged) {
        drawFlag(ctx, x, y, false);
      } else {
        drawMine(ctx, x + CELL / 2, y + CELL / 2);
      }
    } else if (cell.adjacent > 0) {
      drawText(ctx, String(cell.adjacent), x + CELL / 2, y + CELL / 2 + 1, {
        size: 16,
        color: NUMBER_COLORS[cell.adjacent],
        align: 'center',
        baseline: 'middle',
        weight: 800,
      });
    }
  }
}

function drawFlag(ctx, x, y, wrong) {
  ctx.fillStyle = PALETTE.muted;
  ctx.fillRect(x + 12, y + 6, 2, 16);
  ctx.fillStyle = PALETTE.danger;
  ctx.beginPath();
  ctx.moveTo(x + 14, y + 6);
  ctx.lineTo(x + 22, y + 10);
  ctx.lineTo(x + 14, y + 14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.muted;
  ctx.fillRect(x + 8, y + 21, 10, 2);

  if (wrong) {
    ctx.strokeStyle = PALETTE.primary;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 5, y + 5);
    ctx.lineTo(x + CELL - 5, y + CELL - 5);
    ctx.moveTo(x + CELL - 5, y + 5);
    ctx.lineTo(x + 5, y + CELL - 5);
    ctx.stroke();
  }
}

function drawMine(ctx, centerX, centerY) {
  ctx.strokeStyle = PALETTE.text;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 4; i += 1) {
    const angle = (i * Math.PI) / 4;
    ctx.moveTo(centerX + Math.cos(angle) * 9, centerY + Math.sin(angle) * 9);
    ctx.lineTo(centerX - Math.cos(angle) * 9, centerY - Math.sin(angle) * 9);
  }
  ctx.stroke();

  ctx.fillStyle = PALETTE.text;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(centerX - 3, centerY - 3, 2, 2);
}
