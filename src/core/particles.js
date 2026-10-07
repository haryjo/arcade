import { randRange } from './math.js';

/**
 * Lightweight particle system for explosions, sparks and debris.
 */
export class ParticleSystem {
  /** @type {Array<{ x: number, y: number, vx: number, vy: number, life: number, maxLife: number, size: number, color: string, gravity: number }>} */
  #particles = [];

  /**
   * Emits a burst of particles.
   * @param {number} x
   * @param {number} y
   * @param {{ count?: number, color?: string, speed?: number, life?: number, size?: number, gravity?: number }} [options]
   */
  emit(x, y, { count = 12, color = '#ffffff', speed = 160, life = 0.6, size = 3, gravity = 0 } = {}) {
    for (let i = 0; i < count; i += 1) {
      const angle = randRange(0, Math.PI * 2);
      const velocity = randRange(speed * 0.3, speed);
      const maxLife = randRange(life * 0.6, life);
      this.#particles.push({
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        life: maxLife,
        maxLife,
        size,
        color,
        gravity,
      });
    }
  }

  /** @param {number} dt */
  update(dt) {
    for (const particle of this.#particles) {
      particle.vy += particle.gravity * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.life -= dt;
    }
    this.#particles = this.#particles.filter((particle) => particle.life > 0);
  }

  /** @param {CanvasRenderingContext2D} ctx */
  render(ctx) {
    ctx.save();
    for (const particle of this.#particles) {
      ctx.globalAlpha = particle.life / particle.maxLife;
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x - particle.size / 2, particle.y - particle.size / 2, particle.size, particle.size);
    }
    ctx.restore();
  }

  clear() {
    this.#particles = [];
  }
}
