/**
 * Prepares a canvas for crisp rendering on high-DPI screens.
 *
 * Games always draw in logical pixels (`width` x `height`); the backing store
 * is scaled by `devicePixelRatio` and CSS takes care of fitting it on screen.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {number} width Logical width.
 * @param {number} height Logical height.
 * @returns {CanvasRenderingContext2D}
 */
export function setupCanvas(canvas, width, height) {
  const ratio = window.devicePixelRatio || 1;

  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  canvas.style.aspectRatio = `${width} / ${height}`;
  canvas.style.setProperty('--logical-width', `${width}px`);
  canvas.style.setProperty('--aspect-ratio', String(width / height));

  const context = canvas.getContext('2d');
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.imageSmoothingEnabled = false;
  return context;
}

/**
 * Converts a mouse position into the canvas' logical coordinates.
 * @param {HTMLCanvasElement} canvas
 * @param {{ width: number, height: number }} size Logical size.
 * @param {number} clientX
 * @param {number} clientY
 * @returns {{ x: number, y: number }}
 */
export function toLogicalPoint(canvas, size, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * size.width,
    y: ((clientY - rect.top) / rect.height) * size.height,
  };
}
