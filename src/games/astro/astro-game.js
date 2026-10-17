import { Game } from '../../core/game.js';
import { choice, clamp, randRange, rectsOverlap, shrinkRect } from '../../core/math.js';
import { ParticleSystem } from '../../core/particles.js';
import { PALETTE, drawText } from '../../core/draw.js';

const WIDTH = 480;
const HEIGHT = 600;

const SHIP = { width: 36, height: 24, y: 548, speed: 320 };
const SHOT = { width: 4, height: 12, speed: 560, cooldown: 0.26, max: 3 };
const ENEMY_SHOT = { width: 4, height: 10, speed: 250 };
const START_LIVES = 3;
const INVULNERABLE_DURATION = 2;

const FORMATION = { cols: 8, rows: 4, spacingX: 46, spacingY: 38, top: 80, descent: 14, margin: 16 };
const ENEMY_SIZE = { width: 28, height: 20 };
const INVASION_LINE = SHIP.y - 30;

/** Enemy kinds per formation row (top to bottom). */
const ENEMY_KINDS = {
  saucer: { points: 40, color: PALETTE.violet },
  wasp: { points: 25, color: PALETTE.danger },
  drone: { points: 15, color: PALETTE.secondary },
};
const ROW_KINDS = ['saucer', 'wasp', 'drone', 'drone'];

const DIVE = { speed: 210, sideSpeed: 130, returnSpeed: 240, minDelay: 3.5, maxDelay: 6.5 };

const LEFT_KEYS = ['ArrowLeft', 'KeyA'];
const RIGHT_KEYS = ['ArrowRight', 'KeyD'];
const FIRE_KEYS = ['Space', 'ArrowUp', 'KeyW'];

/**
 * Space shooter: a marching formation, enemies that break away to dive at
 * you, and faster waves every round.
 */
export class AstroGame extends Game {
  static meta = {
    id: 'astro',
    title: 'Astro Défense',
    description: 'Repousse les vagues d’envahisseurs avant qu’elles n’atteignent ta base.',
    icon: '🚀',
    width: WIDTH,
    height: HEIGHT,
    controls: [
      ['← → / QD', 'Déplacer le vaisseau'],
      ['Espace', 'Tirer (maintenir)'],
    ],
  };

  particles = new ParticleSystem();

  reset() {
    super.reset();
    this.lives = START_LIVES;
    this.wave = 1;
    this.shipX = (WIDTH - SHIP.width) / 2;
    this.cooldown = 0;
    this.invulnerableTime = 0;
    this.shots = [];
    this.enemyShots = [];
    this.time = 0;
    this.particles.clear();
    this.stars = Array.from({ length: 70 }, () => ({
      x: randRange(0, WIDTH),
      y: randRange(0, HEIGHT),
      speed: randRange(20, 90),
    }));
    this.#spawnWave();
  }

  update(dt) {
    this.time += dt;
    this.#updateStars(dt);
    this.#updateShip(dt);
    this.#updateFormation(dt);
    this.#updateDivers(dt);
    this.#updateEnemyFire(dt);
    this.#updateShots(dt);
    this.particles.update(dt);
    this.#checkCollisions();

    if (!this.isOver && this.enemies.length === 0) {
      this.score += 100 * this.wave;
      this.wave += 1;
      this.sound.play('win');
      this.#spawnWave();
    }
  }

  /* ---------- Waves ---------- */

  #spawnWave() {
    this.enemies = [];
    const formationWidth = (FORMATION.cols - 1) * FORMATION.spacingX + ENEMY_SIZE.width;
    this.formation = {
      x: (WIDTH - formationWidth) / 2,
      y: FORMATION.top,
      direction: 1,
      speed: 34 + this.wave * 8,
    };

    for (let row = 0; row < FORMATION.rows; row += 1) {
      for (let col = 0; col < FORMATION.cols; col += 1) {
        this.enemies.push({
          kind: ROW_KINDS[row],
          slotX: col * FORMATION.spacingX,
          slotY: row * FORMATION.spacingY,
          x: 0,
          y: 0,
          state: 'formation',
          ...ENEMY_SIZE,
        });
      }
    }
    this.#placeFormationEnemies();
    this.enemyShots = [];
    this.fireTimer = 1.5;
    this.diveTimer = randRange(DIVE.minDelay, DIVE.maxDelay);
  }

  #placeFormationEnemies() {
    for (const enemy of this.enemies) {
      if (enemy.state === 'formation') {
        enemy.x = this.formation.x + enemy.slotX;
        enemy.y = this.formation.y + enemy.slotY;
      }
    }
  }

  /** Marches sideways and steps down when touching a border. */
  #updateFormation(dt) {
    const formation = this.formation;
    formation.x += formation.direction * formation.speed * dt;

    const members = this.enemies.filter((enemy) => enemy.state === 'formation');
    if (members.length > 0) {
      const left = Math.min(...members.map((enemy) => formation.x + enemy.slotX));
      const right = Math.max(...members.map((enemy) => formation.x + enemy.slotX + enemy.width));

      if (left < FORMATION.margin || right > WIDTH - FORMATION.margin) {
        formation.x -= formation.direction * formation.speed * dt;
        formation.direction *= -1;
        formation.y += FORMATION.descent;
      }
    }

    this.#placeFormationEnemies();

    if (members.some((enemy) => enemy.y + enemy.height >= INVASION_LINE)) {
      this.sound.play('lose');
      this.end('Les envahisseurs ont atteint ta base');
    }
  }

  #updateDivers(dt) {
    this.diveTimer -= dt;
    if (this.diveTimer <= 0) {
      this.diveTimer = Math.max(1.5, randRange(DIVE.minDelay, DIVE.maxDelay) - this.wave * 0.3);
      const candidates = this.enemies.filter((enemy) => enemy.state === 'formation');
      if (candidates.length > 0) {
        const diver = choice(candidates);
        diver.state = 'diving';
        diver.hasFired = false;
      }
    }

    const shipCenter = this.shipX + SHIP.width / 2;
    for (const enemy of this.enemies) {
      if (enemy.state === 'diving') {
        const direction = Math.sign(shipCenter - (enemy.x + enemy.width / 2));
        enemy.x += direction * DIVE.sideSpeed * dt;
        enemy.y += (DIVE.speed + this.wave * 10) * dt;

        if (!enemy.hasFired && enemy.y > HEIGHT * 0.45) {
          enemy.hasFired = true;
          this.#enemyFire(enemy);
        }
        if (enemy.y > HEIGHT) {
          enemy.state = 'returning';
          enemy.y = -enemy.height;
        }
      } else if (enemy.state === 'returning') {
        const targetX = this.formation.x + enemy.slotX;
        const targetY = this.formation.y + enemy.slotY;
        const dx = targetX - enemy.x;
        const dy = targetY - enemy.y;
        const distance = Math.hypot(dx, dy);
        const step = DIVE.returnSpeed * dt;

        if (distance <= step) {
          enemy.state = 'formation';
        } else {
          enemy.x += (dx / distance) * step;
          enemy.y += (dy / distance) * step;
        }
      }
    }
  }

  #updateEnemyFire(dt) {
    this.fireTimer -= dt;
    if (this.fireTimer > 0) return;
    this.fireTimer = Math.max(0.35, randRange(0.6, 1.3) - this.wave * 0.07);

    // Only the lowest enemy of each column can shoot.
    const shooters = new Map();
    for (const enemy of this.enemies) {
      if (enemy.state !== 'formation') continue;
      const current = shooters.get(enemy.slotX);
      if (!current || enemy.slotY > current.slotY) shooters.set(enemy.slotX, enemy);
    }
    if (shooters.size > 0) this.#enemyFire(choice([...shooters.values()]));
  }

  #enemyFire(enemy) {
    this.enemyShots.push({
      x: enemy.x + enemy.width / 2 - ENEMY_SHOT.width / 2,
      y: enemy.y + enemy.height,
      width: ENEMY_SHOT.width,
      height: ENEMY_SHOT.height,
    });
  }

  /* ---------- Player ---------- */

  #updateShip(dt) {
    const direction = (this.input.isDown(...RIGHT_KEYS) ? 1 : 0) - (this.input.isDown(...LEFT_KEYS) ? 1 : 0);
    this.shipX = clamp(this.shipX + direction * SHIP.speed * dt, 8, WIDTH - SHIP.width - 8);

    this.cooldown = Math.max(0, this.cooldown - dt);
    this.invulnerableTime = Math.max(0, this.invulnerableTime - dt);

    const wantsToFire = this.input.isDown(...FIRE_KEYS) || this.input.wasPressed(...FIRE_KEYS);
    if (wantsToFire && this.cooldown === 0 && this.shots.length < SHOT.max) {
      this.shots.push({
        x: this.shipX + SHIP.width / 2 - SHOT.width / 2,
        y: SHIP.y - SHOT.height,
        width: SHOT.width,
        height: SHOT.height,
      });
      this.cooldown = SHOT.cooldown;
      this.sound.play('shoot');
    }
  }

  #updateShots(dt) {
    for (const shot of this.shots) shot.y -= SHOT.speed * dt;
    for (const shot of this.enemyShots) shot.y += (ENEMY_SHOT.speed + this.wave * 6) * dt;
    this.shots = this.shots.filter((shot) => shot.y + shot.height > 0);
    this.enemyShots = this.enemyShots.filter((shot) => shot.y < HEIGHT);
  }

  #updateStars(dt) {
    for (const star of this.stars) {
      star.y += star.speed * dt;
      if (star.y > HEIGHT) {
        star.y = 0;
        star.x = randRange(0, WIDTH);
      }
    }
  }

  /* ---------- Collisions ---------- */

  #checkCollisions() {
    for (const shot of this.shots) {
      const enemy = this.enemies.find((candidate) => rectsOverlap(shot, candidate));
      if (!enemy) continue;

      shot.hit = true;
      enemy.dead = true;
      const { points, color } = ENEMY_KINDS[enemy.kind];
      // Shooting a diving enemy is riskier, so it is worth double.
      this.score += enemy.state === 'formation' ? points : points * 2;
      this.particles.emit(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, { count: 16, color, speed: 170 });
      this.sound.play('explode');
    }
    this.shots = this.shots.filter((shot) => !shot.hit);
    this.enemies = this.enemies.filter((enemy) => !enemy.dead);

    if (this.invulnerableTime > 0 || this.isOver) return;

    const ship = shrinkRect({ x: this.shipX, y: SHIP.y, width: SHIP.width, height: SHIP.height }, 4);
    const shot = this.enemyShots.find((candidate) => rectsOverlap(candidate, ship));
    const rammer = this.enemies.find((candidate) => candidate.state === 'diving' && rectsOverlap(candidate, ship));

    if (shot || rammer) {
      if (shot) shot.y = HEIGHT + 100;
      if (rammer) this.enemies = this.enemies.filter((enemy) => enemy !== rammer);
      this.#loseLife();
    }
  }

  #loseLife() {
    this.lives -= 1;
    this.invulnerableTime = INVULNERABLE_DURATION;
    this.particles.emit(this.shipX + SHIP.width / 2, SHIP.y + SHIP.height / 2, {
      count: 30,
      color: PALETTE.primary,
      speed: 220,
    });
    this.sound.play('hit');

    if (this.lives <= 0) {
      this.end('Ton vaisseau a été détruit');
    }
  }

  /* ---------- Rendering ---------- */

  render(ctx) {
    ctx.fillStyle = '#05060f';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    for (const star of this.stars) {
      ctx.fillStyle = star.speed > 60 ? '#ffffff' : PALETTE.muted;
      ctx.fillRect(star.x, star.y, star.speed > 60 ? 2 : 1, star.speed > 60 ? 2 : 1);
    }

    for (const enemy of this.enemies) {
      drawEnemy(ctx, enemy, ENEMY_KINDS[enemy.kind].color, Math.floor(this.time * 3) % 2 === 0);
    }

    ctx.fillStyle = PALETTE.primary;
    for (const shot of this.shots) ctx.fillRect(shot.x, shot.y, shot.width, shot.height);
    ctx.fillStyle = PALETTE.danger;
    for (const shot of this.enemyShots) ctx.fillRect(shot.x, shot.y, shot.width, shot.height);

    const blinking = this.invulnerableTime > 0 && Math.floor(this.invulnerableTime * 10) % 2 === 0;
    if (!this.isOver && !blinking) drawShip(ctx, this.shipX, SHIP.y);

    this.particles.render(ctx);

    ctx.fillStyle = PALETTE.grid;
    ctx.fillRect(0, SHIP.y + SHIP.height + 12, WIDTH, 2);
    drawText(ctx, `Vague ${this.wave}`, WIDTH - 14, 26, { size: 14, align: 'right' });
    for (let i = 0; i < this.lives; i += 1) {
      drawShip(ctx, 14 + i * 26, 12, 0.55);
    }
  }
}

function drawShip(ctx, x, y, scale = 1) {
  const width = SHIP.width * scale;
  const height = SHIP.height * scale;
  ctx.fillStyle = PALETTE.success;
  ctx.beginPath();
  ctx.moveTo(x + width / 2, y);
  ctx.lineTo(x + width, y + height);
  ctx.lineTo(x + width / 2, y + height * 0.72);
  ctx.lineTo(x, y + height);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x + width / 2 - 2 * scale, y + height * 0.35, 4 * scale, 5 * scale);
}

function drawEnemy(ctx, enemy, color, frame) {
  const { x, y, width, height, kind } = enemy;
  ctx.fillStyle = color;

  if (kind === 'saucer') {
    ctx.beginPath();
    ctx.ellipse(x + width / 2, y + height * 0.62, width / 2, height * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + width / 2, y + height * 0.45, width * 0.22, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = frame ? PALETTE.primary : '#ffffff';
    for (const offset of [0.25, 0.5, 0.75]) ctx.fillRect(x + width * offset - 1.5, y + height * 0.6, 3, 3);
  } else if (kind === 'wasp') {
    ctx.fillRect(x + width * 0.35, y + 2, width * 0.3, height - 4);
    const wing = frame ? 0 : 4;
    ctx.fillRect(x, y + 4 + wing, width * 0.35, 6);
    ctx.fillRect(x + width * 0.65, y + 4 + wing, width * 0.35, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + width * 0.42, y + 6, 3, 3);
    ctx.fillRect(x + width * 0.55, y + 6, 3, 3);
  } else {
    ctx.beginPath();
    ctx.moveTo(x + width / 2, y);
    ctx.lineTo(x + width, y + height / 2);
    ctx.lineTo(x + width / 2, y + height);
    ctx.lineTo(x, y + height / 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.background;
    ctx.fillRect(x + width / 2 - 3, y + height / 2 - 3, 6, 6);
    if (frame) {
      ctx.fillStyle = color;
      ctx.fillRect(x - 3, y + height / 2 - 1, 3, 2);
      ctx.fillRect(x + width, y + height / 2 - 1, 3, 2);
    }
  }
}
