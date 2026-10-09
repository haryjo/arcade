import { Game } from '../../core/game.js';
import { choice, randInt, randRange, rectsOverlap, shrinkRect } from '../../core/math.js';
import { ParticleSystem } from '../../core/particles.js';
import { PALETTE, drawText, mixColors } from '../../core/draw.js';

const WIDTH = 800;
const HEIGHT = 260;
const GROUND_Y = 220;

/* Physics (pixels, seconds). */
const GRAVITY = 2600;
const JUMP_VELOCITY = -860;
const AIR_JUMP_VELOCITY = -740;
const JUMP_CUT_VELOCITY = -320;
const FAST_FALL_MULTIPLIER = 3;

/* Pace. */
const START_SPEED = 380;
const MAX_SPEED = 920;
const ACCELERATION = 9;
const PIXELS_PER_POINT = 40;
const MILESTONE = 100;

/* Features. */
const DAY_NIGHT_PERIOD = 700;
const DAY_NIGHT_TRANSITION = 1.5;
const BIRDS_FROM_SCORE = 250;
const POWER_UPS_FROM_SCORE = 150;
const POWER_UP_CHANCE = 0.14;
const DOUBLE_JUMP_DURATION = 10;
const INVULNERABLE_DURATION = 1.2;

const DAY = { sky: [244, 241, 232], ink: [58, 63, 88] };
const NIGHT = { sky: [16, 19, 38], ink: [214, 220, 255] };
const STAR_COLOR = '#fdfbe3';

const DINO_X = 70;
const DINO_SIZE = { standing: { width: 44, height: 48 }, ducking: { width: 58, height: 28 } };

const CACTUS = { small: { width: 18, height: 38 }, large: { width: 26, height: 52 } };
const BIRD = { width: 44, height: 30 };
/** Top of the bird hitbox: low (jump), middle (duck or jump), high (keep running). */
const BIRD_TOPS = [GROUND_Y - 38, GROUND_Y - 62, GROUND_Y - 100];

const POWER_UPS = {
  shield: { label: 'B', color: PALETTE.secondary, name: 'Bouclier' },
  doubleJump: { label: '2x', color: PALETTE.warning, name: 'Double saut' },
};
const POWER_UP_RADIUS = 13;

const JUMP_KEYS = ['Space', 'ArrowUp', 'KeyW'];
const DUCK_KEYS = ['ArrowDown', 'KeyS'];

/**
 * The offline dino, upgraded: variable jump height, ducking and fast fall,
 * birds at three heights, power-ups (shield, double jump) and a day/night cycle.
 */
export class DinoGame extends Game {
  static meta = {
    id: 'dino',
    title: 'Dino+',
    description: 'Le dino hors ligne, en mieux : oiseaux, bouclier, double saut et cycle jour/nuit.',
    icon: '🦖',
    width: WIDTH,
    height: HEIGHT,
    controls: [
      ['Espace / ↑', 'Sauter (maintenir pour sauter plus haut)'],
      ['↓', 'Se baisser / descendre vite'],
    ],
  };

  particles = new ParticleSystem();

  reset() {
    super.reset();
    this.speed = START_SPEED;
    this.distance = 0;
    this.dino = { bottom: GROUND_Y, vy: 0, onGround: true, ducking: false, airJumps: 0, runTime: 0 };
    this.obstacles = [];
    this.powerUps = [];
    this.untilNextObstacle = 600;
    this.hasShield = false;
    this.doubleJumpTime = 0;
    this.invulnerableTime = 0;
    this.night = 0;
    this.time = 0;
    this.particles.clear();
    this.#createScenery();
  }

  update(dt) {
    this.time += dt;
    this.speed = Math.min(MAX_SPEED, this.speed + ACCELERATION * dt);
    const travelled = this.speed * dt;
    this.distance += travelled;
    this.#updateScore();

    this.#updateDino(dt);
    this.#updateObstacles(dt, travelled);
    this.#updatePowerUps(dt, travelled);
    this.#updateScenery(travelled);
    this.#updateDayNight(dt);
    this.particles.update(dt);
    this.#checkCollisions();
  }

  /* ---------- Simulation ---------- */

  #updateScore() {
    const score = Math.floor(this.distance / PIXELS_PER_POINT);
    if (Math.floor(score / MILESTONE) > Math.floor(this.score / MILESTONE)) {
      this.sound.play('point');
    }
    this.score = score;
  }

  #updateDino(dt) {
    const dino = this.dino;
    const duckHeld = this.input.isDown(...DUCK_KEYS);

    if (this.input.wasPressed(...JUMP_KEYS)) {
      if (dino.onGround) {
        dino.vy = JUMP_VELOCITY;
        dino.onGround = false;
        this.sound.play('jump');
      } else if (dino.airJumps > 0) {
        dino.vy = AIR_JUMP_VELOCITY;
        dino.airJumps -= 1;
        this.sound.play('jump');
        this.particles.emit(DINO_X + 22, dino.bottom, { count: 10, color: POWER_UPS.doubleJump.color, speed: 120 });
      }
    }

    // Releasing the jump key early cuts the jump short.
    if (!this.input.isDown(...JUMP_KEYS) && dino.vy < JUMP_CUT_VELOCITY) {
      dino.vy = JUMP_CUT_VELOCITY;
    }

    if (!dino.onGround) {
      const gravity = duckHeld ? GRAVITY * FAST_FALL_MULTIPLIER : GRAVITY;
      dino.vy += gravity * dt;
      dino.bottom += dino.vy * dt;

      if (dino.bottom >= GROUND_Y) {
        dino.bottom = GROUND_Y;
        dino.vy = 0;
        dino.onGround = true;
        dino.airJumps = this.doubleJumpTime > 0 ? 1 : 0;
      }
    }

    dino.ducking = duckHeld && dino.onGround;
    dino.runTime += (dt * this.speed) / START_SPEED;

    this.invulnerableTime = Math.max(0, this.invulnerableTime - dt);
    if (this.doubleJumpTime > 0) {
      this.doubleJumpTime = Math.max(0, this.doubleJumpTime - dt);
      if (this.doubleJumpTime === 0) dino.airJumps = 0;
    }
  }

  #updateObstacles(dt, travelled) {
    this.untilNextObstacle -= travelled;
    if (this.untilNextObstacle <= 0) {
      this.#spawnObstacle();
      this.untilNextObstacle = randRange(320, 620) + this.speed * 0.4;
    }

    for (const obstacle of this.obstacles) {
      obstacle.x -= travelled + (obstacle.kind === 'bird' ? 50 * dt : 0);
      obstacle.animation += dt;
    }
    this.obstacles = this.obstacles.filter((obstacle) => obstacle.x + obstacle.width > -20);
  }

  #spawnObstacle() {
    if (this.score > BIRDS_FROM_SCORE && Math.random() < 0.3) {
      this.obstacles.push({ kind: 'bird', x: WIDTH + 20, y: choice(BIRD_TOPS), ...BIRD, animation: 0 });
    } else {
      const isLarge = Math.random() < 0.4;
      const type = isLarge ? CACTUS.large : CACTUS.small;
      const count = randInt(1, isLarge ? 2 : 3);
      const gap = 4;
      this.obstacles.push({
        kind: 'cactus',
        x: WIDTH + 20,
        y: GROUND_Y - type.height,
        width: type.width * count + gap * (count - 1),
        height: type.height,
        segmentWidth: type.width,
        count,
        gap,
        animation: 0,
      });
    }

    if (this.score > POWER_UPS_FROM_SCORE && Math.random() < POWER_UP_CHANCE) {
      this.powerUps.push({ type: choice(Object.keys(POWER_UPS)), x: WIDTH + 200, y: GROUND_Y - 110, phase: 0 });
    }
  }

  #updatePowerUps(dt, travelled) {
    const hitbox = this.#dinoHitbox();

    for (const powerUp of this.powerUps) {
      powerUp.x -= travelled;
      powerUp.phase += dt * 4;

      const box = {
        x: powerUp.x - POWER_UP_RADIUS,
        y: powerUp.y - POWER_UP_RADIUS,
        width: POWER_UP_RADIUS * 2,
        height: POWER_UP_RADIUS * 2,
      };
      if (!powerUp.collected && rectsOverlap(hitbox, box)) {
        powerUp.collected = true;
        this.#collect(powerUp);
      }
    }

    this.powerUps = this.powerUps.filter((powerUp) => !powerUp.collected && powerUp.x > -POWER_UP_RADIUS);
  }

  #collect(powerUp) {
    this.sound.play('powerup');
    this.particles.emit(powerUp.x, powerUp.y, { count: 16, color: POWER_UPS[powerUp.type].color, speed: 180 });

    if (powerUp.type === 'shield') {
      this.hasShield = true;
    } else {
      this.doubleJumpTime = DOUBLE_JUMP_DURATION;
      this.dino.airJumps = 1;
    }
  }

  #checkCollisions() {
    if (this.invulnerableTime > 0) return;

    const hitbox = this.#dinoHitbox();
    const obstacle = this.obstacles.find((candidate) => rectsOverlap(hitbox, shrinkRect(candidate, 4)));
    if (!obstacle) return;

    if (this.hasShield) {
      this.hasShield = false;
      this.invulnerableTime = INVULNERABLE_DURATION;
      this.obstacles = this.obstacles.filter((candidate) => candidate !== obstacle);
      this.particles.emit(obstacle.x + obstacle.width / 2, obstacle.y + obstacle.height / 2, {
        count: 24,
        color: POWER_UPS.shield.color,
        speed: 220,
      });
      this.sound.play('explode');
      return;
    }

    this.sound.play('hit');
    this.end('Aïe ! Le dino a trébuché');
  }

  #dinoHitbox() {
    const size = this.dino.ducking ? DINO_SIZE.ducking : DINO_SIZE.standing;
    return shrinkRect({ x: DINO_X, y: this.dino.bottom - size.height, ...size }, 5);
  }

  #updateDayNight(dt) {
    const target = Math.floor(this.score / DAY_NIGHT_PERIOD) % 2;
    const step = dt / DAY_NIGHT_TRANSITION;
    this.night = target > this.night ? Math.min(target, this.night + step) : Math.max(target, this.night - step);
  }

  /* ---------- Scenery ---------- */

  #createScenery() {
    this.clouds = Array.from({ length: 4 }, (_, index) => ({
      x: index * 220 + randRange(0, 120),
      y: randRange(30, 110),
      width: randRange(50, 90),
    }));
    this.groundMarks = Array.from({ length: 40 }, () => ({
      x: randRange(0, WIDTH),
      y: GROUND_Y + randRange(6, 30),
      width: randInt(2, 8),
    }));
    this.stars = Array.from({ length: 30 }, () => ({
      x: randRange(0, WIDTH),
      y: randRange(10, GROUND_Y - 60),
      phase: randRange(0, Math.PI * 2),
    }));
  }

  #updateScenery(travelled) {
    for (const cloud of this.clouds) {
      cloud.x -= travelled * 0.2;
      if (cloud.x + cloud.width < 0) {
        cloud.x = WIDTH + randRange(0, 200);
        cloud.y = randRange(30, 110);
      }
    }
    for (const mark of this.groundMarks) {
      mark.x -= travelled;
      if (mark.x < -mark.width) mark.x += WIDTH + mark.width;
    }
  }

  /* ---------- Rendering ---------- */

  render(ctx) {
    const sky = mixColors(DAY.sky, NIGHT.sky, this.night);
    const ink = mixColors(DAY.ink, NIGHT.ink, this.night);

    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    this.#renderSky(ctx, ink);
    this.#renderGround(ctx, ink);
    this.#renderObstacles(ctx, ink);
    this.#renderPowerUps(ctx);
    this.#renderDino(ctx, ink, sky);
    this.particles.render(ctx);
    this.#renderStatus(ctx, ink);
  }

  #renderSky(ctx, ink) {
    if (this.night > 0) {
      ctx.save();
      ctx.globalAlpha = this.night;
      ctx.fillStyle = STAR_COLOR;
      for (const star of this.stars) {
        const twinkle = 0.5 + Math.sin(this.time * 3 + star.phase) * 0.5;
        ctx.globalAlpha = this.night * (0.4 + twinkle * 0.6);
        ctx.fillRect(star.x, star.y, 2, 2);
      }
      ctx.globalAlpha = this.night;
      ctx.beginPath();
      ctx.arc(WIDTH - 120, 50, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = ink;
    for (const cloud of this.clouds) {
      ctx.beginPath();
      ctx.roundRect(cloud.x, cloud.y, cloud.width, 14, 7);
      ctx.roundRect(cloud.x + cloud.width * 0.2, cloud.y - 8, cloud.width * 0.45, 14, 7);
      ctx.fill();
    }
    ctx.restore();
  }

  #renderGround(ctx, ink) {
    ctx.fillStyle = ink;
    ctx.fillRect(0, GROUND_Y - 1, WIDTH, 2);
    for (const mark of this.groundMarks) {
      ctx.fillRect(mark.x, mark.y, mark.width, 2);
    }
  }

  #renderObstacles(ctx, ink) {
    ctx.fillStyle = ink;
    for (const obstacle of this.obstacles) {
      if (obstacle.kind === 'bird') {
        drawBird(ctx, obstacle, Math.floor(obstacle.animation * 6) % 2 === 0);
      } else {
        for (let i = 0; i < obstacle.count; i += 1) {
          const x = obstacle.x + i * (obstacle.segmentWidth + obstacle.gap);
          drawCactus(ctx, x, obstacle.y, obstacle.segmentWidth, obstacle.height);
        }
      }
    }
  }

  #renderPowerUps(ctx) {
    for (const powerUp of this.powerUps) {
      const { color, label } = POWER_UPS[powerUp.type];
      const y = powerUp.y + Math.sin(powerUp.phase) * 5;

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(powerUp.x, y, POWER_UP_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      drawText(ctx, label, powerUp.x, y + 1, { size: 12, color: '#10132a', align: 'center', baseline: 'middle' });
    }
  }

  #renderDino(ctx, ink, sky) {
    const blinking = this.invulnerableTime > 0 && Math.floor(this.invulnerableTime * 10) % 2 === 0;
    if (blinking) return;

    const { bottom, ducking, onGround, runTime } = this.dino;
    const runFrame = onGround && !this.isOver ? Math.floor(runTime * 10) % 2 : -1;
    drawDino(ctx, DINO_X, bottom, { ducking, runFrame, ink, eye: sky, dead: this.isOver });

    if (this.hasShield) {
      const size = ducking ? DINO_SIZE.ducking : DINO_SIZE.standing;
      ctx.save();
      ctx.strokeStyle = POWER_UPS.shield.color;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.6 + Math.sin(this.time * 6) * 0.2;
      ctx.beginPath();
      ctx.ellipse(DINO_X + size.width / 2, bottom - size.height / 2, size.width * 0.75, size.height * 0.7, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  #renderStatus(ctx, ink) {
    const labels = [];
    if (this.hasShield) labels.push(POWER_UPS.shield.name);
    if (this.doubleJumpTime > 0) labels.push(`${POWER_UPS.doubleJump.name} ${Math.ceil(this.doubleJumpTime)} s`);
    if (labels.length > 0) {
      drawText(ctx, labels.join('  ·  '), 16, 24, { size: 14, color: ink });
    }
    drawText(ctx, String(this.score).padStart(5, '0'), WIDTH - 16, 24, { size: 16, color: ink, align: 'right', mono: true });
  }
}

/* ---------- Sprites (drawn with rectangles, no image assets) ---------- */

function drawDino(ctx, x, bottom, { ducking, runFrame, ink, eye, dead }) {
  ctx.fillStyle = ink;

  if (ducking) {
    const top = bottom - DINO_SIZE.ducking.height;
    ctx.fillRect(x, top + 6, 40, 14); // body
    ctx.fillRect(x + 36, top, 22, 14); // head
    ctx.fillRect(x - 6, top + 8, 8, 6); // tail
    drawLegs(ctx, x + 8, x + 24, top + 20, 8, runFrame);
    ctx.fillStyle = eye;
    ctx.fillRect(x + 50, top + 3, 4, 4);
    return;
  }

  const top = bottom - DINO_SIZE.standing.height;
  ctx.fillRect(x + 22, top, 22, 16); // head
  ctx.fillRect(x + 22, top + 16, 12, 4); // jaw
  ctx.fillRect(x + 6, top + 14, 26, 22); // body
  ctx.fillRect(x - 2, top + 18, 10, 8); // tail
  ctx.fillRect(x + 30, top + 26, 8, 4); // arm
  drawLegs(ctx, x + 10, x + 22, top + 36, 12, runFrame);

  ctx.fillStyle = eye;
  if (dead) {
    ctx.fillRect(x + 32, top + 3, 6, 2);
    ctx.fillRect(x + 34, top + 1, 2, 6);
  } else {
    ctx.fillRect(x + 34, top + 4, 4, 4);
  }
}

function drawLegs(ctx, leftX, rightX, top, length, runFrame) {
  const lift = 4;
  ctx.fillRect(leftX, top, 6, runFrame === 0 ? length - lift : length);
  ctx.fillRect(rightX, top, 6, runFrame === 1 ? length - lift : length);
}

function drawCactus(ctx, x, y, width, height) {
  const trunk = Math.max(6, Math.round(width * 0.45));
  const trunkX = x + (width - trunk) / 2;
  const arm = Math.max(3, Math.round(width * 0.2));

  ctx.beginPath();
  ctx.roundRect(trunkX, y, trunk, height, [trunk / 2, trunk / 2, 0, 0]);
  ctx.fill();
  ctx.fillRect(x, y + height * 0.3, arm, height * 0.3);
  ctx.fillRect(x, y + height * 0.55, trunkX - x, arm);
  ctx.fillRect(x + width - arm, y + height * 0.2, arm, height * 0.3);
  ctx.fillRect(trunkX + trunk, y + height * 0.45, x + width - trunkX - trunk, arm);
}

function drawBird(ctx, bird, wingsUp) {
  const { x, y, width } = bird;
  ctx.fillRect(x + 8, y + 12, width - 14, 8); // body
  ctx.fillRect(x, y + 12, 10, 5); // beak
  ctx.fillRect(x + width - 8, y + 10, 8, 4); // tail
  if (wingsUp) {
    ctx.fillRect(x + 16, y, 8, 12);
  } else {
    ctx.fillRect(x + 16, y + 20, 8, 10);
  }
}
