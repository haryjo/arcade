import { Game } from '../../core/game.js';
import { choice } from '../../core/math.js';
import { PALETTE, drawText } from '../../core/draw.js';

const CELL = 20;
const COLS = 24;
const ROWS = 24;

const START_STEP = 0.13;
const MIN_STEP = 0.055;
const STEP_DECREASE = 0.0035;

const FOOD_POINTS = 10;
const GOLDEN_POINTS = 50;
const GOLDEN_GROWTH = 3;
const GOLDEN_CHANCE = 0.18;
const GOLDEN_LIFETIME = 6;
const MAX_BUFFERED_TURNS = 2;

const UP = { x: 0, y: -1 };
const DOWN = { x: 0, y: 1 };
const LEFT = { x: -1, y: 0 };
const RIGHT = { x: 1, y: 0 };

/** @type {Array<[string[], {x: number, y: number}]>} */
const DIRECTION_KEYS = [
  [['ArrowUp', 'KeyW'], UP],
  [['ArrowDown', 'KeyS'], DOWN],
  [['ArrowLeft', 'KeyA'], LEFT],
  [['ArrowRight', 'KeyD'], RIGHT],
];

const samePosition = (a, b) => a.x === b.x && a.y === b.y;

/**
 * Classic snake with buffered turns (no missed quick inputs), progressive
 * speed and a golden fruit that only lasts a few seconds.
 */
export class SnakeGame extends Game {
  static meta = {
    id: 'snake',
    title: 'Snake',
    description: 'Mange, grandis, accélère. Attrape les fruits dorés avant qu’ils disparaissent.',
    icon: '🐍',
    width: COLS * CELL,
    height: ROWS * CELL,
    controls: [['↑ ↓ ← → / ZQSD', 'Diriger le serpent']],
  };

  reset() {
    super.reset();
    const centerY = Math.floor(ROWS / 2);
    this.snake = [
      { x: 8, y: centerY },
      { x: 7, y: centerY },
      { x: 6, y: centerY },
    ];
    this.direction = RIGHT;
    this.turns = [];
    this.pendingGrowth = 0;
    this.stepTime = START_STEP;
    this.timer = 0;
    this.time = 0;
    this.golden = null;
    this.food = null;
    this.food = this.#randomFreeCell();
  }

  update(dt) {
    this.time += dt;
    this.#readTurns();

    if (this.golden) {
      this.golden.timeLeft -= dt;
      if (this.golden.timeLeft <= 0) this.golden = null;
    }

    this.timer += dt;
    while (this.timer >= this.stepTime && !this.isOver) {
      this.timer -= this.stepTime;
      this.#step();
    }
  }

  /** Queues direction changes so two quick key presses both register. */
  #readTurns() {
    for (const [keys, direction] of DIRECTION_KEYS) {
      if (!this.input.wasPressed(...keys)) continue;

      const last = this.turns.at(-1) ?? this.direction;
      const isReverse = direction.x === -last.x && direction.y === -last.y;
      if (isReverse || direction === last || this.turns.length >= MAX_BUFFERED_TURNS) continue;
      this.turns.push(direction);
    }
  }

  #step() {
    if (this.turns.length > 0) this.direction = this.turns.shift();

    const head = this.snake[0];
    const next = { x: head.x + this.direction.x, y: head.y + this.direction.y };

    // The tail moves away this step unless the snake is growing.
    const body = this.pendingGrowth > 0 ? this.snake : this.snake.slice(0, -1);
    const hitsWall = next.x < 0 || next.y < 0 || next.x >= COLS || next.y >= ROWS;
    if (hitsWall || body.some((segment) => samePosition(segment, next))) {
      this.sound.play('hit');
      this.end(hitsWall ? 'Le serpent a percuté le mur' : 'Le serpent s’est mordu la queue');
      return;
    }

    this.snake.unshift(next);
    if (this.pendingGrowth > 0) {
      this.pendingGrowth -= 1;
    } else {
      this.snake.pop();
    }

    if (samePosition(next, this.food)) {
      this.#eatFood();
    } else if (this.golden && samePosition(next, this.golden)) {
      this.#eatGolden();
    }
  }

  #eatFood() {
    this.score += FOOD_POINTS;
    this.pendingGrowth += 1;
    this.stepTime = Math.max(MIN_STEP, this.stepTime - STEP_DECREASE);
    this.sound.play('eat');

    const food = this.#randomFreeCell();
    if (!food) {
      this.sound.play('win');
      this.end('Incroyable, le terrain est plein !');
      return;
    }
    this.food = food;

    if (!this.golden && Math.random() < GOLDEN_CHANCE) {
      const cell = this.#randomFreeCell();
      if (cell) this.golden = { ...cell, timeLeft: GOLDEN_LIFETIME };
    }
  }

  #eatGolden() {
    this.score += GOLDEN_POINTS;
    this.pendingGrowth += GOLDEN_GROWTH;
    this.golden = null;
    this.sound.play('powerup');
  }

  /** @returns {{ x: number, y: number } | null} */
  #randomFreeCell() {
    const occupied = new Set(this.snake.map(({ x, y }) => `${x},${y}`));
    if (this.food) occupied.add(`${this.food.x},${this.food.y}`);
    if (this.golden) occupied.add(`${this.golden.x},${this.golden.y}`);

    const free = [];
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        if (!occupied.has(`${x},${y}`)) free.push({ x, y });
      }
    }
    return free.length > 0 ? choice(free) : null;
  }

  /* ---------- Rendering ---------- */

  render(ctx) {
    this.#renderBoard(ctx);
    this.#renderFood(ctx);
    this.#renderSnake(ctx);
  }

  #renderBoard(ctx) {
    ctx.fillStyle = PALETTE.background;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.fillStyle = PALETTE.grid;
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = y % 2; x < COLS; x += 2) {
        ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
      }
    }
  }

  #renderFood(ctx) {
    const { x, y } = this.food;
    ctx.fillStyle = PALETTE.danger;
    ctx.beginPath();
    ctx.arc(x * CELL + CELL / 2, y * CELL + CELL / 2 + 1, CELL * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.success;
    ctx.fillRect(x * CELL + CELL / 2, y * CELL + 2, 3, 5);

    if (this.golden) {
      const { x: gx, y: gy, timeLeft } = this.golden;
      const centerX = gx * CELL + CELL / 2;
      const centerY = gy * CELL + CELL / 2;
      const pulse = 1 + Math.sin(this.time * 10) * 0.12;

      ctx.fillStyle = PALETTE.primary;
      ctx.beginPath();
      ctx.arc(centerX, centerY, CELL * 0.36 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = PALETTE.primary;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(centerX, centerY, CELL * 0.62, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * timeLeft) / GOLDEN_LIFETIME);
      ctx.stroke();
    }
  }

  #renderSnake(ctx) {
    const length = this.snake.length;

    this.snake.forEach((segment, index) => {
      const shade = 1 - (index / length) * 0.55;
      ctx.fillStyle = `hsl(142 70% ${Math.round(58 * shade)}%)`;
      ctx.beginPath();
      ctx.roundRect(segment.x * CELL + 1, segment.y * CELL + 1, CELL - 2, CELL - 2, index === 0 ? 7 : 5);
      ctx.fill();
    });

    // Eyes looking where the snake is heading.
    const head = this.snake[0];
    const { x: dx, y: dy } = this.direction;
    const centerX = head.x * CELL + CELL / 2 + dx * 3;
    const centerY = head.y * CELL + CELL / 2 + dy * 3;
    const offsetX = dy !== 0 ? 4 : 0;
    const offsetY = dx !== 0 ? 4 : 0;

    for (const side of [-1, 1]) {
      const eyeX = centerX + offsetX * side;
      const eyeY = centerY + offsetY * side;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(eyeX - 2, eyeY - 2, 4, 4);
      ctx.fillStyle = PALETTE.background;
      ctx.fillRect(eyeX - 1 + dx, eyeY - 1 + dy, 2, 2);
    }

    if (this.isOver) {
      drawText(ctx, '×', head.x * CELL + CELL / 2, head.y * CELL + CELL / 2, {
        size: 18,
        color: PALETTE.danger,
        align: 'center',
        baseline: 'middle',
      });
    }
  }
}
