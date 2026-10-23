/** Shared colours and drawing helpers, so every game feels part of the same arcade. */

export const PALETTE = Object.freeze({
  background: '#0a0a0c',
  surface: '#141419',
  surfaceLight: '#24242c',
  grid: '#1c1c23',
  text: '#f2f2f2',
  muted: '#8c8c99',
  primary: '#ffd23f',
  secondary: '#29d3ff',
  success: '#4ade80',
  danger: '#ff3b4f',
  warning: '#ff9f1c',
  violet: '#b388ff',
  pink: '#ff7eb6',
});

/** Pixel font bundled with the arcade (src/arcade/fonts). */
export const PIXEL_FONT_FAMILY = '"VT323", ui-monospace, monospace';

/** VT323 renders small for its size: sizes given to drawText are scaled up to stay readable. */
const PIXEL_FONT_SCALE = 1.4;

/**
 * Draws a single line of text with the arcade pixel font.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} x
 * @param {number} y
 * @param {{ size?: number, color?: string, align?: CanvasTextAlign, baseline?: CanvasTextBaseline }} [options]
 */
export function drawText(ctx, text, x, y, { size = 16, color = PALETTE.text, align = 'left', baseline = 'alphabetic' } = {}) {
  ctx.font = `${Math.round(size * PIXEL_FONT_SCALE)}px ${PIXEL_FONT_FAMILY}`;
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
