import { read, write } from './storage.js';

const HIGH_SCORES_KEY = 'highScores';

/**
 * @returns {Promise<Record<string, number>>} Best score per game id.
 */
export function getAllHighScores() {
  return read(HIGH_SCORES_KEY, {});
}

/**
 * @param {string} gameId
 * @returns {Promise<number>}
 */
export async function getHighScore(gameId) {
  const scores = await getAllHighScores();
  return scores[gameId] ?? 0;
}

/**
 * Stores `score` if it beats the current record.
 * @param {string} gameId
 * @param {number} score
 * @returns {Promise<{ best: number, isRecord: boolean }>}
 */
export async function submitScore(gameId, score) {
  const scores = await getAllHighScores();
  const previous = scores[gameId] ?? 0;

  if (score <= previous) {
    return { best: previous, isRecord: false };
  }

  await write(HIGH_SCORES_KEY, { ...scores, [gameId]: score });
  return { best: score, isRecord: true };
}
