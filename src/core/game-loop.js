/** Longest frame we simulate, so a backgrounded tab does not fast-forward the game. */
const MAX_FRAME_TIME = 0.25;

/**
 * Fixed-timestep game loop.
 *
 * `update` always receives the same `step` (1/60 s by default), which keeps
 * physics deterministic whatever the screen refresh rate. `render` runs once
 * per animation frame.
 */
export class GameLoop {
  #update;
  #render;
  #step;
  #accumulator = 0;
  #lastTime = 0;
  #frameId = null;

  /**
   * @param {{ update: (dt: number) => void, render: () => void, step?: number }} options
   */
  constructor({ update, render, step = 1 / 60 }) {
    this.#update = update;
    this.#render = render;
    this.#step = step;
  }

  get running() {
    return this.#frameId !== null;
  }

  start() {
    if (this.running) return;
    this.#lastTime = performance.now();
    this.#accumulator = 0;
    this.#frameId = requestAnimationFrame(this.#frame);
  }

  stop() {
    if (this.#frameId !== null) cancelAnimationFrame(this.#frameId);
    this.#frameId = null;
  }

  #frame = (now) => {
    const elapsed = Math.min((now - this.#lastTime) / 1000, MAX_FRAME_TIME);
    this.#lastTime = now;
    this.#accumulator += elapsed;

    while (this.#accumulator >= this.#step && this.running) {
      this.#update(this.#step);
      this.#accumulator -= this.#step;
    }

    if (!this.running) return;
    this.#render();
    this.#frameId = requestAnimationFrame(this.#frame);
  };
}
