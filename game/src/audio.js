// Synthesised sound: every cue is an oscillator, no audio files.
// The context is created on the first user gesture, so it never blocks load.
let ctx = null;
let muted = false;

function ensure() {
  if (!ctx) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
    } catch (e) { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type, gain, when) {
  const ac = ensure();
  if (!ac || muted) return;
  const t0 = ac.currentTime + (when || 0);
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain || 0.12, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export function initAudio() { ensure(); }

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function playClick() { tone(720, 0.07, 'square', 0.05); }
export function playScanTick() { tone(980, 0.08, 'sine', 0.06); }
export function playDiscovery() {
  tone(523, 0.16, 'sine', 0.12, 0);
  tone(659, 0.16, 'sine', 0.12, 0.09);
  tone(784, 0.28, 'sine', 0.14, 0.18);
}
export function playBeacon() {
  tone(392, 0.2, 'sine', 0.12, 0);
  tone(523, 0.2, 'sine', 0.12, 0.12);
  tone(659, 0.2, 'sine', 0.12, 0.24);
  tone(1046, 0.5, 'sine', 0.12, 0.36);
}
export function playDamage() { tone(140, 0.22, 'sawtooth', 0.14); }
export function playDock() { tone(440, 0.12, 'sine', 0.1, 0); tone(660, 0.18, 'sine', 0.1, 0.1); }
