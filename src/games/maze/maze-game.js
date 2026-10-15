import { Game } from '../../core/game.js';
import { choice } from '../../core/math.js';
import { PALETTE, drawText } from '../../core/draw.js';
import { MAZE_LAYOUT, TILE_TYPES } from './maze-layout.js';

const TILE = 22;
const COLS = MAZE_LAYOUT[0].length;
const ROWS = MAZE_LAYOUT.length;
const STATUS_BAR = 30;
const WIDTH = COLS * TILE;
const HEIGHT = ROWS * TILE + STATUS_BAR;

const START_LIVES = 3;
const READY_DURATION = 1.6;
const DEATH_DURATION = 1.4;
const POPUP_DURATION = 0.9;
const COLLISION_DISTANCE = 0.6;

/* Speeds in tiles per second. */
const PLAYER_SPEED = 7.4;
const PLAYER_SPEED_PER_LEVEL = 0.2;
const PLAYER_MAX_SPEED = 8.6;
const BUG_SPEED = 6.2;
const BUG_SPEED_PER_LEVEL = 0.35;
const BUG_MAX_SPEED = 8.4;
const FRIGHTENED_SPEED = 3.8;
const EATEN_SPEED = 13;
const LEAVING_SPEED = 4;

const DOT_POINTS = 10;
const ENERGIZER_POINTS = 50;
const BUG_POINTS = 200;
const FRIGHTENED_DURATION = 7;
const FRIGHTENED_DECREASE_PER_LEVEL = 0.6;
const FRIGHTENED_MIN_DURATION = 2.5;

/** Alternating behaviour of the bugs: scatter to their corner, then chase. */
const MODE_SCHEDULE = [
  { mode: 'scatter', duration: 7 },
  { mode: 'chase', duration: 20 },
  { mode: 'scatter', duration: 5 },
  { mode: 'chase', duration: Infinity },
];

const UP = { x: 0, y: -1 };
const DOWN = { x: 0, y: 1 };
const LEFT = { x: -1, y: 0 };
const RIGHT = { x: 1, y: 0 };
/** Order used to break ties when several directions are equally good. */
const DIRECTIONS = [UP, LEFT, DOWN, RIGHT];

const DIRECTION_KEYS = [
  [['ArrowUp', 'KeyW'], UP],
  [['ArrowDown', 'KeyS'], DOWN],
  [['ArrowLeft', 'KeyA'], LEFT],
  [['ArrowRight', 'KeyD'], RIGHT],
];

const isOpposite = (a, b) => a && b && a.x === -b.x && a.y === -b.y;
const distanceSquared = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/** Parses the text layout once. */
function parseLayout() {
  const layout = { playerStart: null, door: null, houseCells: [] };
  MAZE_LAYOUT.forEach((row, y) =>
    [...row].forEach((tile, x) => {
      if (tile === TILE_TYPES.PLAYER) layout.playerStart = { x, y };
      if (tile === TILE_TYPES.DOOR) layout.door = { x, y };
      if (tile === TILE_TYPES.HOUSE) layout.houseCells.push({ x, y });
    }),
  );
  layout.exit = { x: layout.door.x, y: layout.door.y - 1 };
  layout.houseCenter = layout.houseCells[Math.floor(layout.houseCells.length / 2)];
  return layout;
}

const LAYOUT = parseLayout();

/**
 * Each bug has its own personality when chasing.
 * `target` returns the tile it heads to in chase mode.
 */
const BUG_PROFILES = [
  {
    name: 'Rouge',
    color: PALETTE.danger,
    corner: { x: COLS - 2, y: -2 },
    release: 0,
    target: ({ player }) => player,
  },
  {
    name: 'Rose',
    color: PALETTE.pink,
    corner: { x: 1, y: -2 },
    release: 2,
    target: ({ player, playerDirection }) => ({ x: player.x + playerDirection.x * 4, y: player.y + playerDirection.y * 4 }),
  },
  {
    name: 'Cyan',
    color: PALETTE.secondary,
    corner: { x: COLS - 1, y: ROWS },
    release: 5,
    // Mirrors the red bug around a point ahead of the player: they pincer you.
    target: ({ player, playerDirection, leader }) => {
      const pivot = { x: player.x + playerDirection.x * 2, y: player.y + playerDirection.y * 2 };
      return { x: pivot.x * 2 - leader.x, y: pivot.y * 2 - leader.y };
    },
  },
  {
    name: 'Orange',
    color: PALETTE.warning,
    corner: { x: 0, y: ROWS },
    release: 8,
    // Chases from afar, gets shy up close.
    target: ({ player, self, corner }) => (distanceSquared(player, self) > 36 ? player : corner),
  },
];

/**
 * Maze chase: eat every dot while four bugs with distinct personalities hunt
 * you. Energizers turn the tables for a few seconds.
 */
export class MazeGame extends Game {
  static meta = {
    id: 'croqueur',
    title: 'Croqueur',
    description: 'Avale toutes les pastilles du labyrinthe en échappant aux quatre bestioles.',
    icon: '👾',
    width: WIDTH,
    height: HEIGHT,
    controls: [['↑ ↓ ← → / ZQSD', 'Se déplacer (anticiper les virages)']],
  };

  reset() {
    super.reset();
    this.lives = START_LIVES;
    this.level = 1;
    this.time = 0;
    this.#loadLevel();
  }

  update(dt) {
    this.time += dt;
    this.#readDirection();
    this.#updatePopups(dt);

    if (this.deathTimer > 0) {
      this.#updateDeath(dt);
      return;
    }
    if (this.readyTimer > 0) {
      this.readyTimer -= dt;
      return;
    }

    this.#updateModes(dt);
    this.#moveEntity(this.player, this.#playerSpeed() * dt, (entity) => this.#choosePlayerDirection(entity), (entity) =>
      this.#onPlayerTile(entity),
    );
    if (this.isOver || this.readyTimer > 0) return;

    for (const bug of this.bugs) this.#updateBug(bug, dt);
    this.#checkCollisions();
  }

  /* ---------- Level setup ---------- */

  #loadLevel() {
    this.items = MAZE_LAYOUT.map((row) =>
      [...row].map((tile) => (tile === TILE_TYPES.DOT || tile === TILE_TYPES.ENERGIZER ? tile : null)),
    );
    this.remaining = this.items.flat().filter(Boolean).length;
    this.#resetActors();
  }

  #resetActors() {
    this.player = { x: LAYOUT.playerStart.x, y: LAYOUT.playerStart.y, dir: null, progress: 0, nextDir: LEFT };
    this.facing = LEFT;

    const housePositions = [LAYOUT.exit, ...LAYOUT.houseCells];
    this.bugs = BUG_PROFILES.map((profile, index) => ({
      profile,
      x: housePositions[index].x,
      y: housePositions[index].y,
      dir: null,
      progress: 0,
      state: index === 0 ? 'active' : 'house',
      releaseTimer: profile.release,
      frightened: false,
    }));

    this.modeIndex = 0;
    this.modeTimer = MODE_SCHEDULE[0].duration;
    this.frightenedTimer = 0;
    this.combo = 0;
    this.readyTimer = READY_DURATION;
    this.deathTimer = 0;
    this.popups = [];
  }

  /* ---------- Grid helpers ---------- */

  #tileAt(x, y) {
    if (y < 0 || y >= ROWS || x < 0 || x >= COLS) return TILE_TYPES.WALL;
    return MAZE_LAYOUT[y][x];
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {boolean} canUseHouse Bugs leaving or returning home may cross the door.
   */
  #isWalkable(x, y, canUseHouse = false) {
    const tile = this.#tileAt(x, y);
    if (tile === TILE_TYPES.WALL) return false;
    if (tile === TILE_TYPES.DOOR || tile === TILE_TYPES.HOUSE) return canUseHouse;
    return true;
  }

  /** Position in tiles, interpolated between the current and the next tile. */
  #positionOf(entity) {
    const dir = entity.dir ?? { x: 0, y: 0 };
    return { x: entity.x + dir.x * entity.progress, y: entity.y + dir.y * entity.progress };
  }

  /**
   * Moves an entity tile by tile. At each tile centre, `chooseDirection` picks
   * where to go next (null = stop) and `onTile` reacts to the arrival.
   */
  #moveEntity(entity, distance, chooseDirection, onTile = () => {}) {
    if (!entity.dir) {
      entity.dir = chooseDirection(entity);
      if (!entity.dir) return;
    }

    entity.progress += distance;
    while (entity.progress >= 1) {
      entity.x += entity.dir.x;
      entity.y += entity.dir.y;
      entity.progress -= 1;
      onTile(entity);

      const next = chooseDirection(entity);
      if (!next) {
        entity.dir = null;
        entity.progress = 0;
        return;
      }
      entity.dir = next;
    }
  }

  /** Turns around immediately, mid-tile. */
  #reverse(entity) {
    if (!entity.dir) return;
    entity.x += entity.dir.x;
    entity.y += entity.dir.y;
    entity.dir = { x: -entity.dir.x, y: -entity.dir.y };
    entity.progress = 1 - entity.progress;
  }

  /* ---------- Player ---------- */

  #playerSpeed() {
    return Math.min(PLAYER_MAX_SPEED, PLAYER_SPEED + (this.level - 1) * PLAYER_SPEED_PER_LEVEL);
  }

  #readDirection() {
    const pressed = DIRECTION_KEYS.find(([keys]) => this.input.wasPressed(...keys));
    if (!pressed) return;

    const direction = pressed[1];
    this.player.nextDir = direction;
    // Reversing never has to wait for the next tile.
    if (isOpposite(direction, this.player.dir) && this.deathTimer <= 0 && this.readyTimer <= 0) {
      this.#reverse(this.player);
    }
  }

  #choosePlayerDirection(player) {
    const { nextDir, dir } = player;
    if (nextDir && this.#isWalkable(player.x + nextDir.x, player.y + nextDir.y)) return nextDir;
    if (dir && this.#isWalkable(player.x + dir.x, player.y + dir.y)) return dir;
    return null;
  }

  #onPlayerTile(player) {
    if (player.dir) this.facing = player.dir;

    const item = this.items[player.y][player.x];
    if (!item) return;

    this.items[player.y][player.x] = null;
    this.remaining -= 1;

    if (item === TILE_TYPES.ENERGIZER) {
      this.score += ENERGIZER_POINTS;
      this.#frightenBugs();
    } else {
      this.score += DOT_POINTS;
      if (this.remaining % 2 === 0) this.sound.play('eat');
    }

    if (this.remaining === 0) {
      this.level += 1;
      this.score += 1000;
      this.sound.play('win');
      this.#loadLevel();
    }
  }

  /* ---------- Bugs ---------- */

  #bugSpeed() {
    return Math.min(BUG_MAX_SPEED, BUG_SPEED + (this.level - 1) * BUG_SPEED_PER_LEVEL);
  }

  #frightenBugs() {
    this.sound.play('powerup');
    this.combo = 0;
    this.frightenedTimer = Math.max(
      FRIGHTENED_MIN_DURATION,
      FRIGHTENED_DURATION - (this.level - 1) * FRIGHTENED_DECREASE_PER_LEVEL,
    );
    for (const bug of this.bugs) {
      if (bug.state === 'active') {
        bug.frightened = true;
        this.#reverse(bug);
      }
    }
  }

  #updateModes(dt) {
    if (this.frightenedTimer > 0) {
      this.frightenedTimer -= dt;
      if (this.frightenedTimer <= 0) {
        for (const bug of this.bugs) bug.frightened = false;
      }
      return; // The schedule is paused while bugs are frightened.
    }

    this.modeTimer -= dt;
    if (this.modeTimer <= 0 && this.modeIndex < MODE_SCHEDULE.length - 1) {
      this.modeIndex += 1;
      this.modeTimer = MODE_SCHEDULE[this.modeIndex].duration;
      for (const bug of this.bugs) {
        if (bug.state === 'active') this.#reverse(bug);
      }
    }
  }

  #updateBug(bug, dt) {
    if (bug.state === 'house') {
      bug.releaseTimer -= dt;
      if (bug.releaseTimer <= 0) bug.state = 'leaving';
      return;
    }

    let speed = this.#bugSpeed();
    if (bug.state === 'eaten') speed = EATEN_SPEED;
    else if (bug.state === 'leaving') speed = LEAVING_SPEED;
    else if (bug.frightened) speed = FRIGHTENED_SPEED;

    this.#moveEntity(bug, speed * dt, (entity) => this.#chooseBugDirection(entity), (entity) => this.#onBugTile(entity));
  }

  #onBugTile(bug) {
    if (bug.state === 'leaving' && bug.x === LAYOUT.exit.x && bug.y === LAYOUT.exit.y) {
      bug.state = 'active';
    } else if (bug.state === 'eaten' && bug.x === LAYOUT.houseCenter.x && bug.y === LAYOUT.houseCenter.y) {
      bug.state = 'leaving';
      bug.frightened = false;
    }
  }

  #bugTarget(bug) {
    switch (bug.state) {
      case 'leaving':
        return LAYOUT.exit;
      case 'eaten':
        return LAYOUT.houseCenter;
      default:
        break;
    }

    const { profile } = bug;
    if (MODE_SCHEDULE[this.modeIndex].mode === 'scatter') return profile.corner;

    return profile.target({
      player: { x: this.player.x, y: this.player.y },
      playerDirection: this.facing,
      leader: this.bugs[0],
      self: bug,
      corner: profile.corner,
    });
  }

  /** Bugs never reverse on their own; at a junction they take the step closest to their target. */
  #chooseBugDirection(bug) {
    const canUseHouse = bug.state === 'leaving' || bug.state === 'eaten';
    const open = DIRECTIONS.filter((dir) => this.#isWalkable(bug.x + dir.x, bug.y + dir.y, canUseHouse));
    const forward = open.filter((dir) => !isOpposite(dir, bug.dir));
    const options = forward.length > 0 ? forward : open;
    if (options.length === 0) return null;

    if (bug.frightened && bug.state === 'active') return choice(options);

    const target = this.#bugTarget(bug);
    let best = options[0];
    let bestDistance = Infinity;
    for (const dir of options) {
      const distance = distanceSquared({ x: bug.x + dir.x, y: bug.y + dir.y }, target);
      if (distance < bestDistance) {
        best = dir;
        bestDistance = distance;
      }
    }
    return best;
  }

  /* ---------- Collisions, death and popups ---------- */

  #checkCollisions() {
    const playerPosition = this.#positionOf(this.player);

    for (const bug of this.bugs) {
      if (bug.state !== 'active') continue;

      const bugPosition = this.#positionOf(bug);
      if (distanceSquared(playerPosition, bugPosition) > COLLISION_DISTANCE ** 2) continue;

      if (bug.frightened) {
        this.combo += 1;
        const points = BUG_POINTS * 2 ** (this.combo - 1);
        this.score += points;
        bug.state = 'eaten';
        bug.frightened = false;
        this.popups.push({ ...bugPosition, text: String(points), timer: POPUP_DURATION });
        this.sound.play('clear');
      } else {
        this.lives -= 1;
        this.deathTimer = DEATH_DURATION;
        this.sound.play('lose');
        return;
      }
    }
  }

  #updateDeath(dt) {
    this.deathTimer -= dt;
    if (this.deathTimer > 0) return;

    if (this.lives <= 0) {
      this.end('Les bestioles ont eu ta peau');
    } else {
      this.#resetActors();
    }
  }

  #updatePopups(dt) {
    for (const popup of this.popups) popup.timer -= dt;
    this.popups = this.popups.filter((popup) => popup.timer > 0);
  }

  /* ---------- Rendering ---------- */

  render(ctx) {
    ctx.fillStyle = '#05060f';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    this.#renderWalls(ctx);
    this.#renderItems(ctx);
    this.#renderPlayer(ctx);
    if (this.deathTimer <= 0) {
      for (const bug of this.bugs) this.#renderBug(ctx, bug);
    }

    for (const popup of this.popups) {
      drawText(ctx, popup.text, (popup.x + 0.5) * TILE, (popup.y + 0.5) * TILE - (1 - popup.timer) * 10, {
        size: 13,
        color: PALETTE.secondary,
        align: 'center',
        baseline: 'middle',
      });
    }

    if (this.readyTimer > 0 && this.deathTimer <= 0) {
      drawText(ctx, 'PRÊT ?', WIDTH / 2, (LAYOUT.playerStart.y - 3.5) * TILE, {
        size: 18,
        color: PALETTE.primary,
        align: 'center',
        baseline: 'middle',
        weight: 800,
      });
    }

    this.#renderStatusBar(ctx);
  }

  #renderWalls(ctx) {
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        const tile = this.#tileAt(x, y);
        const left = x * TILE;
        const top = y * TILE;

        if (tile === TILE_TYPES.DOOR) {
          ctx.fillStyle = PALETTE.pink;
          ctx.fillRect(left, top + TILE / 2 - 2, TILE, 4);
          continue;
        }
        if (tile !== TILE_TYPES.WALL) continue;

        ctx.fillStyle = '#121a4a';
        ctx.fillRect(left, top, TILE, TILE);

        // Outline only the edges that face a corridor.
        ctx.fillStyle = '#3d5afe';
        if (this.#tileAt(x, y - 1) !== TILE_TYPES.WALL && y > 0) ctx.fillRect(left, top, TILE, 2);
        if (this.#tileAt(x, y + 1) !== TILE_TYPES.WALL && y < ROWS - 1) ctx.fillRect(left, top + TILE - 2, TILE, 2);
        if (this.#tileAt(x - 1, y) !== TILE_TYPES.WALL && x > 0) ctx.fillRect(left, top, 2, TILE);
        if (this.#tileAt(x + 1, y) !== TILE_TYPES.WALL && x < COLS - 1) ctx.fillRect(left + TILE - 2, top, 2, TILE);
      }
    }
  }

  #renderItems(ctx) {
    const pulse = 1 + Math.sin(this.time * 8) * 0.2;
    this.items.forEach((row, y) =>
      row.forEach((item, x) => {
        if (!item) return;
        const centerX = (x + 0.5) * TILE;
        const centerY = (y + 0.5) * TILE;
        ctx.fillStyle = item === TILE_TYPES.ENERGIZER ? PALETTE.primary : '#f3d9b1';
        ctx.beginPath();
        ctx.arc(centerX, centerY, item === TILE_TYPES.ENERGIZER ? 6 * pulse : 2.5, 0, Math.PI * 2);
        ctx.fill();
      }),
    );
  }

  /** The hero: a green blob with big eyes looking where it goes. */
  #renderPlayer(ctx) {
    const position = this.#positionOf(this.player);
    const centerX = (position.x + 0.5) * TILE;
    const centerY = (position.y + 0.5) * TILE;
    const shrink = this.deathTimer > 0 ? this.deathTimer / DEATH_DURATION : 1;
    const radius = TILE * 0.45 * shrink;
    if (radius <= 0.5) return;

    const squish = this.player.dir ? 1 + Math.sin(this.time * 18) * 0.06 : 1;
    ctx.fillStyle = PALETTE.success;
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, radius * squish, radius / squish, 0, 0, Math.PI * 2);
    ctx.fill();

    const look = this.facing;
    for (const side of [-1, 1]) {
      const eyeX = centerX + side * radius * 0.38 + look.x * radius * 0.15;
      const eyeY = centerY - radius * 0.15 + look.y * radius * 0.15;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, radius * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.background;
      ctx.beginPath();
      ctx.arc(eyeX + look.x * radius * 0.12, eyeY + look.y * radius * 0.12, radius * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Bugs: spiky round critters. Frightened ones turn blue, eaten ones are just eyes. */
  #renderBug(ctx, bug) {
    const position = this.#positionOf(bug);
    const centerX = (position.x + 0.5) * TILE;
    const centerY = (position.y + 0.5) * TILE;
    const radius = TILE * 0.4;

    if (bug.state !== 'eaten') {
      let color = bug.profile.color;
      if (bug.frightened) {
        const flashing = this.frightenedTimer < 2 && Math.floor(this.frightenedTimer * 6) % 2 === 0;
        color = flashing ? '#ffffff' : '#4b5bff';
      }

      ctx.fillStyle = color;
      ctx.beginPath();
      const spikes = 8;
      const wobble = this.time * 6;
      for (let i = 0; i <= spikes * 2; i += 1) {
        const angle = (i / (spikes * 2)) * Math.PI * 2 + wobble * 0.1;
        const length = i % 2 === 0 ? radius * 1.12 : radius * 0.86;
        const px = centerX + Math.cos(angle) * length;
        const py = centerY + Math.sin(angle) * length;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }

    const look = bug.dir ?? DOWN;
    for (const side of [-1, 1]) {
      const eyeX = centerX + side * radius * 0.38;
      const eyeY = centerY - radius * 0.1;
      ctx.fillStyle = bug.frightened ? '#ffd2d2' : '#ffffff';
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, radius * 0.3, 0, Math.PI * 2);
      ctx.fill();
      if (!bug.frightened) {
        ctx.fillStyle = '#10132a';
        ctx.beginPath();
        ctx.arc(eyeX + look.x * radius * 0.13, eyeY + look.y * radius * 0.13, radius * 0.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  #renderStatusBar(ctx) {
    const top = ROWS * TILE;
    ctx.fillStyle = PALETTE.surface;
    ctx.fillRect(0, top, WIDTH, STATUS_BAR);

    for (let i = 0; i < this.lives; i += 1) {
      ctx.fillStyle = PALETTE.success;
      ctx.beginPath();
      ctx.arc(18 + i * 22, top + STATUS_BAR / 2, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    drawText(ctx, `Niveau ${this.level}`, WIDTH - 12, top + STATUS_BAR / 2 + 1, {
      size: 14,
      align: 'right',
      baseline: 'middle',
    });
  }
}
