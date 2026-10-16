import { Game } from '../../core/game.js';
import { clamp, randRange } from '../../core/math.js';
import { PALETTE, drawText, fillRoundRect } from '../../core/draw.js';

const WIDTH = 640;
const HEIGHT = 400;

const PADDLE = { width: 12, height: 72, margin: 24, speed: 420 };
const BALL_SIZE = 12;
const SERVE_SPEED = 340;
const MAX_SPEED = 760;
const SPEED_UP = 1.06;
const MAX_BOUNCE_ANGLE = (50 * Math.PI) / 180;
const SERVE_DELAY = 0.9;
const WINNING_POINTS = 7;

const AI_BASE_SPEED = 260;
const AI_SPEED_PER_POINT = 12;
const AI_MAX_ERROR = 26;

const POINT_SCORE = 100;
const RETURN_SCORE = 10;

const UP_KEYS = ['ArrowUp', 'KeyW'];
const DOWN_KEYS = ['ArrowDown', 'KeyS'];

/**
 * Pong against a computer opponent that gets sharper as it falls behind.
 * First to 7 points wins.
 */
export class PongGame extends Game {
  static meta = {
    id: 'pong',
    title: 'Pong',
    description: 'Le duel originel contre l’ordinateur. Le premier à 7 points gagne.',
    icon: '🏓',
    width: WIDTH,
    height: HEIGHT,
    controls: [['↑ ↓ / ZS / souris', 'Déplacer ta raquette']],
  };

  reset() {
    super.reset();
    this.player = { y: (HEIGHT - PADDLE.height) / 2, points: 0 };
    this.cpu = { y: (HEIGHT - PADDLE.height) / 2, points: 0 };
    this.returns = 0;
    this.#serve(Math.random() < 0.5 ? -1 : 1);
  }

  update(dt) {
    this.#movePlayer(dt);
    this.#moveCpu(dt);

    if (this.serveTimer > 0) {
      this.serveTimer -= dt;
      return;
    }
    this.#moveBall(dt);
  }

  /** @param {-1 | 1} direction Side the ball travels towards. */
  #serve(direction) {
    const angle = randRange(-0.4, 0.4);
    this.ball = {
      x: WIDTH / 2 - BALL_SIZE / 2,
      y: HEIGHT / 2 - BALL_SIZE / 2,
      vx: Math.cos(angle) * SERVE_SPEED * direction,
      vy: Math.sin(angle) * SERVE_SPEED,
    };
    this.serveTimer = SERVE_DELAY;
    this.cpuError = randRange(-AI_MAX_ERROR, AI_MAX_ERROR);
  }

  #movePlayer(dt) {
    const { pointer } = this.input;
    if (pointer.moved) {
      this.player.y = pointer.y - PADDLE.height / 2;
    } else {
      const direction = (this.input.isDown(...DOWN_KEYS) ? 1 : 0) - (this.input.isDown(...UP_KEYS) ? 1 : 0);
      this.player.y += direction * PADDLE.speed * dt;
    }
    this.player.y = clamp(this.player.y, 0, HEIGHT - PADDLE.height);
  }

  #moveCpu(dt) {
    const comingTowardsCpu = this.ball.vx > 0;
    const target = comingTowardsCpu ? this.ball.y + BALL_SIZE / 2 + this.cpuError : HEIGHT / 2;
    const center = this.cpu.y + PADDLE.height / 2;
    // The CPU speeds up when it is losing, to keep games close.
    const lead = Math.max(0, this.player.points - this.cpu.points);
    const maxStep = (AI_BASE_SPEED + lead * AI_SPEED_PER_POINT) * dt;

    this.cpu.y += clamp(target - center, -maxStep, maxStep);
    this.cpu.y = clamp(this.cpu.y, 0, HEIGHT - PADDLE.height);
  }

  #moveBall(dt) {
    const ball = this.ball;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    if (ball.y < 0 || ball.y + BALL_SIZE > HEIGHT) {
      ball.y = clamp(ball.y, 0, HEIGHT - BALL_SIZE);
      ball.vy *= -1;
      this.sound.play('bounce');
    }

    const playerX = PADDLE.margin;
    const cpuX = WIDTH - PADDLE.margin - PADDLE.width;

    if (ball.vx < 0 && this.#touchesPaddle(playerX, this.player.y)) {
      this.#bounce(this.player.y, 1);
      ball.x = playerX + PADDLE.width;
      this.returns += 1;
      this.score += RETURN_SCORE;
    } else if (ball.vx > 0 && this.#touchesPaddle(cpuX, this.cpu.y)) {
      this.#bounce(this.cpu.y, -1);
      ball.x = cpuX - BALL_SIZE;
      this.cpuError = randRange(-AI_MAX_ERROR, AI_MAX_ERROR);
    }

    if (ball.x + BALL_SIZE < 0) {
      this.#scorePoint(this.cpu, 1);
    } else if (ball.x > WIDTH) {
      this.score += POINT_SCORE;
      this.#scorePoint(this.player, -1);
    }
  }

  #touchesPaddle(paddleX, paddleY) {
    const ball = this.ball;
    return (
      ball.x < paddleX + PADDLE.width &&
      ball.x + BALL_SIZE > paddleX &&
      ball.y < paddleY + PADDLE.height &&
      ball.y + BALL_SIZE > paddleY
    );
  }

  /**
   * Sends the ball back with an angle depending on where it hit the paddle.
   * @param {number} paddleY
   * @param {-1 | 1} direction
   */
  #bounce(paddleY, direction) {
    const ball = this.ball;
    const offset = (ball.y + BALL_SIZE / 2 - (paddleY + PADDLE.height / 2)) / (PADDLE.height / 2);
    const angle = clamp(offset, -1, 1) * MAX_BOUNCE_ANGLE;
    const speed = Math.min(MAX_SPEED, Math.hypot(ball.vx, ball.vy) * SPEED_UP);

    ball.vx = Math.cos(angle) * speed * direction;
    ball.vy = Math.sin(angle) * speed;
    this.sound.play('bounce');
  }

  /**
   * @param {{ points: number }} scorer
   * @param {-1 | 1} nextServe
   */
  #scorePoint(scorer, nextServe) {
    scorer.points += 1;
    const playerScored = scorer === this.player;
    this.sound.play(playerScored ? 'point' : 'hit');

    if (scorer.points >= WINNING_POINTS) {
      this.sound.play(playerScored ? 'win' : 'lose');
      this.end(
        playerScored
          ? `Victoire ${this.player.points} à ${this.cpu.points} !`
          : `Défaite ${this.player.points} à ${this.cpu.points}`,
      );
      return;
    }
    this.#serve(nextServe);
  }

  /* ---------- Rendering ---------- */

  render(ctx) {
    ctx.fillStyle = PALETTE.background;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.fillStyle = PALETTE.grid;
    for (let y = 8; y < HEIGHT; y += 24) {
      ctx.fillRect(WIDTH / 2 - 2, y, 4, 12);
    }

    drawText(ctx, String(this.player.points), WIDTH / 2 - 60, 64, { size: 48, color: PALETTE.muted, align: 'center', mono: true });
    drawText(ctx, String(this.cpu.points), WIDTH / 2 + 60, 64, { size: 48, color: PALETTE.muted, align: 'center', mono: true });
    drawText(ctx, 'TOI', WIDTH / 2 - 60, 86, { size: 11, color: PALETTE.muted, align: 'center' });
    drawText(ctx, 'CPU', WIDTH / 2 + 60, 86, { size: 11, color: PALETTE.muted, align: 'center' });

    fillRoundRect(ctx, PADDLE.margin, this.player.y, PADDLE.width, PADDLE.height, 4, PALETTE.secondary);
    fillRoundRect(ctx, WIDTH - PADDLE.margin - PADDLE.width, this.cpu.y, PADDLE.width, PADDLE.height, 4, PALETTE.danger);

    const visible = this.serveTimer <= 0 || Math.floor(this.serveTimer * 6) % 2 === 0;
    if (visible) {
      ctx.fillStyle = PALETTE.primary;
      ctx.fillRect(this.ball.x, this.ball.y, BALL_SIZE, BALL_SIZE);
    }
  }
}
