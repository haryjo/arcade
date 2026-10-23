/**
 * The pixel display font draws accented capitals at lowercase height, so
 * titles shown with it drop their accents, like on arcade cabinets:
 * "Démineur" becomes "DEMINEUR".
 * @param {string} text
 */
export function toDisplayText(text) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase();
}

/**
 * Writes `text` in the display font while keeping the accented original for
 * assistive technologies.
 * @param {HTMLElement} element
 * @param {string} text
 */
export function setDisplayText(element, text) {
  element.textContent = toDisplayText(text);
  if (element.textContent === text) {
    element.removeAttribute('aria-label');
  } else {
    element.setAttribute('aria-label', text);
  }
}
