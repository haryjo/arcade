/** Shared colours and drawing helpers, so every game feels part of the same arcade. */

export const PALETTE = Object.freeze({
  background: '#0d1021',
  surface: '#161a33',
  surfaceLight: '#232a52',
  grid: '#1d2244',
  text: '#e8ebff',
  muted: '#8a90b8',
  primary: '#ffd23f',
  secondary: '#3fc1ff',
  success: '#4ade80',
  danger: '#ff5d73',
  warning: '#ff9f43',
  violet: '#b388ff',
  pink: '#ff7eb6',
});

export const FONT_FAMILY = '"Segoe UI", system-ui, -apple-system, sans-serif';
export const MONO_FONT_FAMILY = 'ui-monospace, "Cascadia Mono", Consolas, monospace';

/**
 * Draws a single line of text.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} x
 * @param {number} y
 * @param {{ size?: number, color?: string, align?: CanvasTextAlign, baseline?: CanvasTextBaseline, weight?: string | number, mono?: boolean }} [options]
 */
export function drawText(
  ctx,
  text,
  x,
  y,
  { size = 16, color = PALETTE.text, align = 'left', baseline = 'alphabetic', weight = 700, mono = false } = {},
) {
  ctx.font = `${weight} ${size}px ${mono ? MONO_FONT_FAMILY : FONT_FAMILY}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(text, x, y);
}

/**
 * Fills a rounded rectangle.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @param {number} radius
 * @param {string} color
 */
export function fillRoundRect(ctx, x, y, width, height, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fill();
}

/**
 * Draws a bevelled block (used by grid based games).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} size
 * @param {string} color
 */
export function drawBlock(ctx, x, y, size, color) {
  const bevel = Math.max(2, Math.round(size / 8));
  ctx.fillStyle = color;
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.fillRect(x, y, size, bevel);
  ctx.fillRect(x, y, bevel, size);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.fillRect(x, y + size - bevel, size, bevel);
  ctx.fillRect(x + size - bevel, y, bevel, size);
}

/**
 * Mixes two RGB colours.
 * @param {[number, number, number]} from
 * @param {[number, number, number]} to
 * @param {number} t 0 = `from`, 1 = `to`.
 * @returns {string} CSS colour.
 */
export function mixColors(from, to, t) {
  const channel = (index) => Math.round(from[index] + (to[index] - from[index]) * t);
  return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
}
