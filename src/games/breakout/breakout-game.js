import { Game } from '../../core/game.js';
import { choice, circleRectOverlap, clamp } from '../../core/math.js';
import { ParticleSystem } from '../../core/particles.js';
import { PALETTE, drawText, fillRoundRect } from '../../core/draw.js';

const WIDTH = 480;
const HEIGHT = 560;
const HUD_HEIGHT = 44;

const PADDLE = { width: 88, wideWidth: 136, height: 12, y: 520, speed: 560 };
const BALL_RADIUS = 7;
const BASE_BALL_SPEED = 330;
const BALL_SPEED_PER_LEVEL = 25;
const MAX_BALL_SPEED = 640;
const SPEED_UP_PER_HIT = 1.006;
const MAX_BOUNCE_ANGLE = (60 * Math.PI) / 180;

const BRICK = { cols: 10, rows: 6, width: 40, height: 16, gap: 4, top: 72 };
const BRICK_LEFT = (WIDTH - (BRICK.cols * BRICK.width + (BRICK.cols - 1) * BRICK.gap)) / 2;
const ROW_COLORS = ['#ff5d73', '#ff9f43', '#ffd23f', '#4ade80', '#3fc1ff', '#b388ff'];
const ROW_POINTS = [60, 50, 40, 30, 20, 10];

const START_LIVES = 3;
const POWER_UP_CHANCE = 0.12;
const POWER_UP_SPEED = 140;
const POWER_UP_SIZE = { width: 30, height: 14 };
const WIDE_DURATION = 12;
const POWER_UPS = {
  wide: { label: 'L', color: PALETTE.secondary },
  multi: { label: '×3', color: PALETTE.violet },
  life: { label: '+1', color: PALETTE.success },
};

const LEFT_KEYS = ['ArrowLeft', 'KeyA'];
const RIGHT_KEYS = ['ArrowRight', 'KeyD'];
const LAUNCH_KEYS = ['Space', 'ArrowUp', 'KeyW'];

/**
 * Brick breaker with mouse or keyboard paddle, sturdier bricks every level
 * and power-ups (wide paddle, multi-ball, extra life).
 */
export class BreakoutGame extends Game {
  static meta = {
    id: 'casse-briques',
    title: 'Casse-briques',
    description: 'Renvoie la balle, détruis toutes les briques et attrape les bonus.',
    icon: '🧨',
    width: WIDTH,
    height: HEIGHT,
    controls: [
      ['← → / souris', 'Déplacer la raquette'],
      ['Espace / clic', 'Lancer la balle'],
    ],
  };

  particles = new ParticleSystem();

  reset() {
    super.reset();
    this.lives = START_LIVES;
    this.level = 1;
    this.paddle = { x: (WIDTH - PADDLE.width) / 2, width: PADDLE.width };
    this.wideTime = 0;
    this.powerUps = [];
    this.particles.clear();
    this.#buildBricks();
    this.#resetBall();
  }

  update(dt) {
    this.#updatePaddle(dt);

    const launch = this.input.wasPressed(...LAUNCH_KEYS) || this.input.consumeClicks().length > 0;
    if (launch) this.#launch();

    this.#updateBalls(dt);
    this.#updatePowerUps(dt);
    this.particles.update(dt);

    if (this.bricks.every((brick) => brick.hp <= 0)) this.#nextLevel();
  }

  /* ---------- Setup ---------- */

  #buildBricks() {
    this.bricks = [];
    for (let row = 0; row < BRICK.rows; row += 1) {
      for (let col = 0; col < BRICK.cols; col += 1) {
        const hp = row < Math.min(this.level - 1, 3) ? 2 + (row === 0 && this.level > 3 ? 1 : 0) : 1;
        this.bricks.push({
          x: BRICK_LEFT + col * (BRICK.width + BRICK.gap),
          y: BRICK.top + row * (BRICK.height + BRICK.gap),
          width: BRICK.width,
          height: BRICK.height,
          row,
          hp,
          maxHp: hp,
        });
      }
    }
  }

  #ballSpeed() {
    return Math.min(MAX_BALL_SPEED, BASE_BALL_SPEED + (this.level - 1) * BALL_SPEED_PER_LEVEL);
  }

  /** Puts a single ball back on the paddle. */
  #resetBall() {
    this.balls = [{ x: 0, y: 0, vx: 0, vy: 0, stuck: true }];
    this.#stickBallsToPaddle();
  }

  #stickBallsToPaddle() {
    for (const ball of this.balls) {
      if (ball.stuck) {
        ball.x = this.paddle.x + this.paddle.width / 2;
        ball.y = PADDLE.y - BALL_RADIUS - 1;
      }
    }
  }

  #launch() {
    const speed = this.#ballSpeed();
    for (const ball of this.balls) {
      if (!ball.stuck) continue;
      const angle = (Math.random() - 0.5) * 0.6;
      ball.vx = Math.sin(angle) * speed;
      ball.vy = -Math.cos(angle) * speed;
      ball.stuck = false;
    }
  }

  #nextLevel() {
    this.level += 1;
    this.score += 500;
    this.powerUps = [];
    this.sound.play('win');
    this.#buildBricks();
    this.#resetBall();
  }

  /* ---------- Paddle ---------- */

  #updatePaddle(dt) {
    this.wideTime = Math.max(0, this.wideTime - dt);
    const targetWidth = this.wideTime > 0 ? PADDLE.wideWidth : PADDLE.width;
    if (targetWidth !== this.paddle.width) {
      const center = this.paddle.x + this.paddle.width / 2;
      this.paddle.width = targetWidth;
      this.paddle.x = center - targetWidth / 2;
    }

    const { pointer } = this.input;
    if (pointer.moved) {
      this.paddle.x = pointer.x - this.paddle.width / 2;
    } else {
      const direction = (this.input.isDown(...RIGHT_KEYS) ? 1 : 0) - (this.input.isDown(...LEFT_KEYS) ? 1 : 0);
      this.paddle.x += direction * PADDLE.speed * dt;
    }
    this.paddle.x = clamp(this.paddle.x, 0, WIDTH - this.paddle.width);
    this.#stickBallsToPaddle();
  }

  /* ---------- Balls ---------- */

  #updateBalls(dt) {
    for (const ball of this.balls) {
      if (ball.stuck) continue;

      // Sub-steps prevent fast balls from tunnelling through bricks.
      const distance = Math.hypot(ball.vx, ball.vy) * dt;
      const steps = Math.max(1, Math.ceil(distance / (BALL_RADIUS / 2)));
      for (let i = 0; i < steps && !ball.lost; i += 1) {
        this.#moveBall(ball, dt / steps);
      }
    }

    const remaining = this.balls.filter((ball) => !ball.lost);
    if (remaining.length > 0) {
      this.balls = remaining;
      return;
    }

    this.lives -= 1;
    this.wideTime = 0;
    this.sound.play('lose');
    if (this.lives <= 0) {
      this.balls = [];
      this.end('Plus de balles !');
    } else {
      this.#resetBall();
    }
  }

  #moveBall(ball, dt) {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    if (ball.x < BALL_RADIUS || ball.x > WIDTH - BALL_RADIUS) {
      ball.x = clamp(ball.x, BALL_RADIUS, WIDTH - BALL_RADIUS);
      ball.vx *= -1;
      this.sound.play('bounce');
    }
    if (ball.y < HUD_HEIGHT + BALL_RADIUS) {
      ball.y = HUD_HEIGHT + BALL_RADIUS;
      ball.vy = Math.abs(ball.vy);
      this.sound.play('bounce');
    }
    if (ball.y > HEIGHT + BALL_RADIUS) {
      ball.lost = true;
      return;
    }

    this.#bounceOnPaddle(ball);
    this.#hitBricks(ball);
  }

  #bounceOnPaddle(ball) {
    const paddleRect = { x: this.paddle.x, y: PADDLE.y, width: this.paddle.width, height: PADDLE.height };
    if (ball.vy <= 0 || !circleRectOverlap({ ...ball, radius: BALL_RADIUS }, paddleRect)) return;

    // The further from the centre, the sharper the angle.
    const offset = (ball.x - (this.paddle.x + this.paddle.width / 2)) / (this.paddle.width / 2);
    const angle = clamp(offset, -1, 1) * MAX_BOUNCE_ANGLE;
    const speed = Math.hypot(ball.vx, ball.vy);
    ball.vx = Math.sin(angle) * speed;
    ball.vy = -Math.cos(angle) * speed;
    ball.y = PADDLE.y - BALL_RADIUS;
    this.sound.play('bounce');
  }

  #hitBricks(ball) {
    const circle = { ...ball, radius: BALL_RADIUS };
    const brick = this.bricks.find((candidate) => candidate.hp > 0 && circleRectOverlap(circle, candidate));
    if (!brick) return;

    // Bounce on the axis with the smallest penetration.
    const dx = ball.x - (brick.x + brick.width / 2);
    const dy = ball.y - (brick.y + brick.height / 2);
    const overlapX = brick.width / 2 + BALL_RADIUS - Math.abs(dx);
    const overlapY = brick.height / 2 + BALL_RADIUS - Math.abs(dy);
    if (overlapX < overlapY) {
      ball.vx = Math.sign(dx || 1) * Math.abs(ball.vx);
      ball.x += Math.sign(dx || 1) * overlapX;
    } else {
      ball.vy = Math.sign(dy || 1) * Math.abs(ball.vy);
      ball.y += Math.sign(dy || 1) * overlapY;
    }

    const speed = Math.hypot(ball.vx, ball.vy);
    const factor = Math.min(MAX_BALL_SPEED, speed * SPEED_UP_PER_HIT) / speed;
    ball.vx *= factor;
    ball.vy *= factor;

    brick.hp -= 1;
    if (brick.hp > 0) {
      this.sound.play('bounce');
      return;
    }

    this.score += ROW_POINTS[brick.row] * this.level;
    this.sound.play('explode');
    this.particles.emit(brick.x + brick.width / 2, brick.y + brick.height / 2, {
      count: 14,
      color: ROW_COLORS[brick.row],
      speed: 180,
      gravity: 400,
    });

    if (Math.random() < POWER_UP_CHANCE) {
      this.powerUps.push({
        type: choice(Object.keys(POWER_UPS)),
        x: brick.x + brick.width / 2 - POWER_UP_SIZE.width / 2,
        y: brick.y,
        ...POWER_UP_SIZE,
      });
    }
  }

  /* ---------- Power-ups ---------- */

  #updatePowerUps(dt) {
    const paddleRect = { x: this.paddle.x, y: PADDLE.y, width: this.paddle.width, height: PADDLE.height };

    for (const powerUp of this.powerUps) {
      powerUp.y += POWER_UP_SPEED * dt;
      const caught =
        powerUp.x < paddleRect.x + paddleRect.width &&
        powerUp.x + powerUp.width > paddleRect.x &&
        powerUp.y + powerUp.height > paddleRect.y &&
        powerUp.y < paddleRect.y + paddleRect.height;

      if (caught) {
        powerUp.done = true;
        this.#apply(powerUp.type);
      } else if (powerUp.y > HEIGHT) {
        powerUp.done = true;
      }
    }
    this.powerUps = this.powerUps.filter((powerUp) => !powerUp.done);
  }

  #apply(type) {
    this.sound.play('powerup');
    this.score += 50;

    if (type === 'wide') {
      this.wideTime = WIDE_DURATION;
    } else if (type === 'life') {
      this.lives += 1;
    } else {
      const source = this.balls.find((ball) => !ball.stuck);
      if (!source) return;
      const speed = Math.hypot(source.vx, source.vy);
      for (const angle of [-0.5, 0.5]) {
        this.balls.push({
          x: source.x,
          y: source.y,
          vx: Math.sin(angle) * speed,
          vy: -Math.cos(angle) * speed,
          stuck: false,
        });
      }
    }
  }

  /* ---------- Rendering ---------- */

  render(ctx) {
    ctx.fillStyle = PALETTE.background;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    this.#renderHud(ctx);
    this.#renderBricks(ctx);

    for (const powerUp of this.powerUps) {
      const { color, label } = POWER_UPS[powerUp.type];
      fillRoundRect(ctx, powerUp.x, powerUp.y, powerUp.width, powerUp.height, 7, color);
      drawText(ctx, label, powerUp.x + powerUp.width / 2, powerUp.y + powerUp.height / 2 + 1, {
        size: 11,
        color: PALETTE.background,
        align: 'center',
        baseline: 'middle',
      });
    }

    const paddleGradient = ctx.createLinearGradient(0, PADDLE.y, 0, PADDLE.y + PADDLE.height);
    paddleGradient.addColorStop(0, '#ffffff');
    paddleGradient.addColorStop(1, this.wideTime > 0 ? PALETTE.secondary : PALETTE.muted);
    fillRoundRect(ctx, this.paddle.x, PADDLE.y, this.paddle.width, PADDLE.height, 6, paddleGradient);

    ctx.fillStyle = '#ffffff';
    for (const ball of this.balls) {
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2);
      ctx.fill();
    }

    this.particles.render(ctx);

    if (this.balls.some((ball) => ball.stuck) && !this.isOver) {
      drawText(ctx, 'Espace ou clic pour lancer', WIDTH / 2, PADDLE.y - 40, {
        size: 14,
        color: PALETTE.muted,
        align: 'center',
      });
    }
  }

  #renderHud(ctx) {
    ctx.fillStyle = PALETTE.surface;
    ctx.fillRect(0, 0, WIDTH, HUD_HEIGHT);
    drawText(ctx, `Niveau ${this.level}`, WIDTH - 16, HUD_HEIGHT / 2 + 1, {
      size: 15,
      align: 'right',
      baseline: 'middle',
    });
    for (let i = 0; i < this.lives; i += 1) {
      fillRoundRect(ctx, 16 + i * 30, HUD_HEIGHT / 2 - 4, 24, 8, 4, PALETTE.danger);
    }
  }

  #renderBricks(ctx) {
    for (const brick of this.bricks) {
      if (brick.hp <= 0) continue;
      fillRoundRect(ctx, brick.x, brick.y, brick.width, brick.height, 4, ROW_COLORS[brick.row]);

      if (brick.maxHp > 1) {
        // Sturdy bricks get a darker core that fades as they take hits.
        ctx.fillStyle = `rgba(0, 0, 0, ${0.15 + 0.2 * (brick.hp - 1)})`;
        ctx.fillRect(brick.x + 4, brick.y + 4, brick.width - 8, brick.height - 8);
      }
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.fillRect(brick.x + 3, brick.y + 2, brick.width - 6, 2);
    }
  }
}
