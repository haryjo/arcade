/** Small math helpers shared by the games. */

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function lerp(from, to, t) {
  return from + (to - from) * t;
}

/** Random float in [min, max). */
export function randRange(min, max) {
  return min + Math.random() * (max - min);
}

/** Random integer in [min, max] (both inclusive). */
export function randInt(min, max) {
  return Math.floor(randRange(min, max + 1));
}

/**
 * @template T
 * @param {readonly T[]} items
 * @returns {T}
 */
export function choice(items) {
  return items[Math.floor(Math.random() * items.length)];
}

/**
 * Fisher-Yates shuffle, returns a new array.
 * @template T
 * @param {readonly T[]} items
 * @returns {T[]}
 */
export function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Axis-aligned rectangle overlap test.
 * @param {{ x: number, y: number, width: number, height: number }} a
 * @param {{ x: number, y: number, width: number, height: number }} b
 */
export function rectsOverlap(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/**
 * Returns a copy of `rect` shrunk by `amount` on every side (forgiving hitboxes).
 * @param {{ x: number, y: number, width: number, height: number }} rect
 * @param {number} amount
 */
export function shrinkRect(rect, amount) {
  return {
    x: rect.x + amount,
    y: rect.y + amount,
    width: Math.max(0, rect.width - amount * 2),
    height: Math.max(0, rect.height - amount * 2),
  };
}

/**
 * Circle vs rectangle overlap test.
 * @param {{ x: number, y: number, radius: number }} circle
 * @param {{ x: number, y: number, width: number, height: number }} rect
 */
export function circleRectOverlap(circle, rect) {
  const nearestX = clamp(circle.x, rect.x, rect.x + rect.width);
  const nearestY = clamp(circle.y, rect.y, rect.y + rect.height);
  const dx = circle.x - nearestX;
  const dy = circle.y - nearestY;
  return dx * dx + dy * dy < circle.radius * circle.radius;
}
