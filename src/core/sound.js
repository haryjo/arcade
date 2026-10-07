/**
 * Retro sound effects synthesised with the Web Audio API.
 * No audio files: everything works offline and weighs nothing.
 */

/** @typedef {{ type: OscillatorType, from: number, to: number, duration: number, volume: number }} SoundPreset */

/** @type {Record<string, SoundPreset>} */
const PRESETS = {
  jump: { type: 'square', from: 420, to: 760, duration: 0.09, volume: 0.1 },
  point: { type: 'square', from: 880, to: 1320, duration: 0.08, volume: 0.08 },
  eat: { type: 'triangle', from: 600, to: 950, duration: 0.06, volume: 0.15 },
  bounce: { type: 'square', from: 320, to: 300, duration: 0.04, volume: 0.07 },
  move: { type: 'triangle', from: 260, to: 240, duration: 0.03, volume: 0.08 },
  rotate: { type: 'triangle', from: 520, to: 620, duration: 0.04, volume: 0.08 },
  shoot: { type: 'square', from: 900, to: 280, duration: 0.08, volume: 0.05 },
  hit: { type: 'sawtooth', from: 220, to: 60, duration: 0.25, volume: 0.12 },
  explode: { type: 'sawtooth', from: 160, to: 35, duration: 0.35, volume: 0.12 },
  powerup: { type: 'triangle', from: 500, to: 1500, duration: 0.25, volume: 0.12 },
  clear: { type: 'triangle', from: 700, to: 1400, duration: 0.18, volume: 0.12 },
  click: { type: 'square', from: 700, to: 690, duration: 0.025, volume: 0.05 },
  lose: { type: 'triangle', from: 440, to: 110, duration: 0.5, volume: 0.14 },
  win: { type: 'triangle', from: 520, to: 1560, duration: 0.45, volume: 0.12 },
};

export class Sound {
  /** @type {AudioContext | null} */
  #context = null;

  enabled = true;

  /**
   * Plays a named effect. Unknown names are ignored.
   * @param {keyof typeof PRESETS} name
   */
  play(name) {
    if (!this.enabled) return;

    const preset = PRESETS[name];
    const context = preset && this.#getContext();
    if (!context) return;

    const start = context.currentTime;
    const end = start + preset.duration;
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = preset.type;
    oscillator.frequency.setValueAtTime(preset.from, start);
    oscillator.frequency.exponentialRampToValueAtTime(preset.to, end);
    gain.gain.setValueAtTime(preset.volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(end + 0.02);
  }

  /** Lazily creates the AudioContext: browsers only allow it after a user gesture. */
  #getContext() {
    if (!this.#context) {
      const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!AudioContextClass) return null;
      this.#context = new AudioContextClass();
    }

    if (this.#context.state === 'suspended') {
      this.#context.resume().catch(() => {});
    }
    return this.#context;
  }
}
