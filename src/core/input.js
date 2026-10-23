import { toLogicalPoint } from './canvas.js';

/** Keys whose default browser behaviour (scrolling) must not fire while playing. */
const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

/**
 * Keyboard and mouse state for one game session.
 *
 * - `isDown(code)` is true while a key is held.
 * - `wasPressed(code)` is true during the single update step after the key went down.
 * - `consumeClicks()` returns the clicks that happened since the last call.
 *
 * Keys are identified by `KeyboardEvent.code` ("ArrowUp", "KeyW", "Space"...),
 * so controls work the same on AZERTY and QWERTY keyboards.
 */
export class Input {
  #canvas;
  #size;
  #down = new Set();
  #pressed = new Set();
  #clicks = [];
  #pointer = { x: 0, y: 0, moved: false };

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ width: number, height: number }} size Logical size of the canvas.
   */
  constructor(canvas, size) {
    this.#canvas = canvas;
    this.#size = size;
  }

  attach() {
    window.addEventListener('keydown', this.#onKeyDown);
    window.addEventListener('keyup', this.#onKeyUp);
    window.addEventListener('blur', this.#onBlur);
    this.#canvas.addEventListener('mousedown', this.#onMouseDown);
    this.#canvas.addEventListener('mousemove', this.#onMouseMove);
    this.#canvas.addEventListener('contextmenu', this.#onContextMenu);
  }

  detach() {
    window.removeEventListener('keydown', this.#onKeyDown);
    window.removeEventListener('keyup', this.#onKeyUp);
    window.removeEventListener('blur', this.#onBlur);
    this.#canvas.removeEventListener('mousedown', this.#onMouseDown);
    this.#canvas.removeEventListener('mousemove', this.#onMouseMove);
    this.#canvas.removeEventListener('contextmenu', this.#onContextMenu);
    this.#onBlur();
  }

  /** @param {...string} codes */
  isDown(...codes) {
    return codes.some((code) => this.#down.has(code));
  }

  /** @param {...string} codes */
  wasPressed(...codes) {
    return codes.some((code) => this.#pressed.has(code));
  }

  /** @returns {Array<{ x: number, y: number, button: number }>} */
  consumeClicks() {
    const clicks = this.#clicks;
    this.#clicks = [];
    return clicks;
  }

  /** Last known mouse position, in logical pixels. */
  get pointer() {
    return this.#pointer;
  }

  /** Must be called after each update step. */
  endFrame() {
    this.#pressed.clear();
    this.#pointer.moved = false;
  }

  #onKeyDown = (event) => {
    if (GAME_KEYS.has(event.code)) event.preventDefault();
    if (!event.repeat) this.#pressed.add(event.code);
    this.#down.add(event.code);
  };

  #onKeyUp = (event) => {
    this.#down.delete(event.code);
  };

  #onBlur = () => {
    this.#down.clear();
    this.#pressed.clear();
    this.#clicks = [];
  };

  #onMouseDown = (event) => {
    event.preventDefault();
    const point = toLogicalPoint(this.#canvas, this.#size, event.clientX, event.clientY);
    this.#clicks.push({ ...point, button: event.button });
  };

  #onMouseMove = (event) => {
    const point = toLogicalPoint(this.#canvas, this.#size, event.clientX, event.clientY);
    this.#pointer.x = point.x;
    this.#pointer.y = point.y;
    this.#pointer.moved = true;
  };

  #onContextMenu = (event) => {
    event.preventDefault();
  };
}

/**
 * Input that never reports anything, used to render games without a player
 * (menu previews).
 */
export const idleInput = Object.freeze({
  isDown: () => false,
  wasPressed: () => false,
  consumeClicks: () => [],
  pointer: Object.freeze({ x: -1, y: -1, moved: false }),
  endFrame() {},
});
