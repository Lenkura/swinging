let actx = null;
let masterGain = null;
let muted = false;
try { muted = localStorage.getItem('yoyo_muted') === '1'; } catch { /* storage unavailable */ }

function ctx() {
  if (!actx) actx = new AudioContext();
  if (actx.state === 'suspended') actx.resume();
  return actx;
}

// Shared output bus: every sound routes through one gain (mute) into a
// compressor, so stacked layers (a shatter over a big hit) squash instead of
// hard-clipping at the destination.
function master() {
  const ac = ctx();
  if (!masterGain) {
    masterGain = ac.createGain();
    masterGain.gain.value = muted ? 0 : 1;
    const comp = ac.createDynamicsCompressor();
    masterGain.connect(comp);
    comp.connect(ac.destination);
  }
  return masterGain;
}

export function setMuted(m) {
  muted = m;
  try { localStorage.setItem('yoyo_muted', m ? '1' : '0'); } catch { /* storage unavailable */ }
  if (masterGain) masterGain.gain.value = m ? 0 : 1;
}

export function isMuted() { return muted; }

function noise(duration) {
  const ac = ctx();
  const size = Math.ceil(ac.sampleRate * duration);
  const buf = ac.createBuffer(1, size, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  return src;
}

// An oscillator whose pitch falls (or rises) exponentially from `from` to `to`
// by t + at.
function tone(t, type, from, to, at) {
  const osc = ctx().createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + at);
  return osc;
}

// One voice of a sound: src -> optional biquad -> decaying gain -> master,
// played from t to t + stop. The gain starts at `peak` and ramps exponentially
// to 0.001 by t + decay. filter: { type, freq, to?, at?, Q?, gain? } - with
// `to`, the cutoff ramps exponentially from freq to `to` by t + at; without
// it, the cutoff holds at freq.
function layer(t, src, { filter, peak, decay, stop }) {
  const ac = ctx();
  let node = src;
  if (filter) {
    const f = ac.createBiquadFilter();
    f.type = filter.type;
    if (filter.to === undefined) {
      f.frequency.value = filter.freq;
    } else {
      f.frequency.setValueAtTime(filter.freq, t);
      f.frequency.exponentialRampToValueAtTime(filter.to, t + filter.at);
    }
    if (filter.Q !== undefined) f.Q.value = filter.Q;
    if (filter.gain !== undefined) f.gain.value = filter.gain;
    node.connect(f);
    node = f;
  }
  const g = ac.createGain();
  g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + decay);
  node.connect(g);
  g.connect(master());
  src.start(t);
  src.stop(t + stop);
}

// rat squeak + wet thud on impact. Layers scale with intensity; `big` (a hit
// over the shake gate) adds the crunch. The combo used to drive the escalating
// layers and gate the crunch at 3+; it was removed on 2026-10-11 (it paid for
// rapid taps), and the crunch now marks a big hit instead - the thing the game
// rewards. Every other layer keeps its old single-hit value.
export function playHit(materialKey, intensity = 0.5, big = false) {
  const t = ctx().currentTime;

  // ── Squeak ────────────────────────────────────────────────────────────────
  // Sawtooth: richer harmonic content than triangle = more rodent character.
  // Pitch climbs with intensity then drops sharply — sounds like a harder hit.
  // The lowpass keeps the body and removes the very brightest aliasing.
  const p = 1300 + intensity * 600;
  layer(t, tone(t, 'sawtooth', p, p * 0.32, 0.11), {
    filter: { type: 'lowpass', freq: p * 2.2, to: p * 0.6, at: 0.1 },
    peak: 0.24, decay: 0.14, stop: 0.15,
  });

  // ── Deep body thud ────────────────────────────────────────────────────────
  // Lowpass noise; volume grows with intensity.
  // Material determines the resonant character of the body hit.
  const c = { glass: 160, wood: 95, steel: 55 }[materialKey] ?? 115;
  layer(t, noise(0.18), {
    filter: { type: 'lowpass', freq: c * 1.7, to: c * 0.22, at: 0.15 },
    peak: 0.65 * intensity, decay: 0.18, stop: 0.19,
  });

  // ── Flesh/wet mid layer ───────────────────────────────────────────────────
  // Bandpass noise in the 200–600 Hz range — this is what makes it sound wet
  // rather than a dry crack.
  layer(t, noise(0.12), {
    filter: { type: 'bandpass', freq: 355, to: 160, at: 0.1, Q: 1.4 },
    peak: 0.35 * intensity, decay: 0.12, stop: 0.13,
  });

  // ── Crunch layer (big hits) ───────────────────────────────────────────────
  // Short mid-high burst with peaking EQ — adds the gristle and bite of a
  // harder, angrier impact. At the strength a 3-combo used to give it (0.4).
  if (big) {
    layer(t, noise(0.08), {
      filter: { type: 'peaking', freq: 970, Q: 2.5, gain: 14 },
      peak: 0.32 * 0.4, decay: 0.08, stop: 0.09,
    });
  }
}

// wet splat — layered for a meaty, splattering impact
export function playShatter() {
  const t = ctx().currentTime;

  // Layer 1: deep impact thud
  layer(t, noise(0.3), {
    filter: { type: 'lowpass', freq: 220, to: 40, at: 0.3 },
    peak: 1.3, decay: 0.3, stop: 0.35,
  });

  // Layer 2: wet flesh squelch — mid noise sweep
  layer(t, noise(0.45), {
    filter: { type: 'bandpass', freq: 700, to: 140, at: 0.4, Q: 1.2 },
    peak: 0.9, decay: 0.45, stop: 0.5,
  });

  // Layer 3: high-frequency spray burst — the "wet" splatter
  layer(t, noise(0.18), {
    filter: { type: 'highpass', freq: 3500 },
    peak: 0.65, decay: 0.18, stop: 0.2,
  });

  // Layer 4: resonant flesh thwap — sine descending from 160 → 28 Hz
  layer(t, tone(t, 'sine', 160, 28, 0.18), { peak: 0.55, decay: 0.18, stop: 0.2 });

  // Layer 5: brief dying squeal (subdued — splat is the star)
  layer(t, tone(t, 'sawtooth', 900, 180, 0.22), { peak: 0.14, decay: 0.22, stop: 0.24 });
}

/**
 * Blade scrape - a crossing too slow to cut. Deliberately thin and short: it
 * fires whenever the tail brushes a blade, so it has to sit under the whoosh
 * without ever competing with the cut. Bright highpassed noise, no body.
 */
export function playBladeGraze(intensity = 0.5) {
  const t = ctx().currentTime;
  layer(t, noise(0.09), {
    filter: { type: 'highpass', freq: 2600, to: 5200, at: 0.08 },
    peak: 0.05 + 0.13 * Math.max(0, Math.min(1, intensity)), decay: 0.09, stop: 0.1,
  });
}

// dull metallic clang — used for shield hits that don't break (TOO SLOW!)
export function playShieldBlock() {
  const t = ctx().currentTime;

  // Short bandpass noise: the hollow thud of glass that didn't break
  layer(t, noise(0.14), {
    filter: { type: 'bandpass', freq: 420, to: 180, at: 0.12, Q: 1.8 },
    peak: 0.45, decay: 0.14, stop: 0.15,
  });

  // Descending tone: the "not enough" deflection feel
  layer(t, tone(t, 'triangle', 520, 95, 0.13), { peak: 0.18, decay: 0.13, stop: 0.14 });
}

// bright glass shatter — used when a shield breaks
export function playShieldBreak() {
  const t = ctx().currentTime;

  // High-frequency crack burst — the glass fracturing
  layer(t, noise(0.12), {
    filter: { type: 'highpass', freq: 2800 },
    peak: 0.85, decay: 0.12, stop: 0.13,
  });

  // Ringing glass tone — sustained ring after the crack
  layer(t, tone(t, 'sine', 1200, 680, 0.28), { peak: 0.22, decay: 0.28, stop: 0.30 });

  // Low impact thud underneath
  layer(t, noise(0.08), {
    filter: { type: 'lowpass', freq: 180, to: 60, at: 0.08 },
    peak: 0.55, decay: 0.08, stop: 0.09,
  });
}

// Continuous swing whoosh — one looping noise source whose loudness and
// brightness follow the normalized (0-1) swing speed each frame. Tracks the
// meter value rather than absolute px/step, so it inherits the meter's
// calibration instead of baking in its own speed assumptions.
let whoosh = null;

export function startWhoosh() {
  if (whoosh) stopWhoosh();
  const src = noise(1);
  src.loop = true;
  const ac = ctx();
  const lpf = ac.createBiquadFilter();
  lpf.type = 'lowpass';
  lpf.frequency.value = 200;
  const gain = ac.createGain();
  gain.gain.value = 0;
  src.connect(lpf); lpf.connect(gain); gain.connect(master());
  src.start();
  whoosh = { src, lpf, gain };
}

export function updateWhoosh(normalizedSpeed) {
  if (!whoosh) return;
  const t = ctx().currentTime;
  // Dead zone below ~12% keeps an idle hanging rat silent
  const s = Math.max(0, normalizedSpeed - 0.12) / 0.88;
  // Ceiling 0.2 (was 0.5) and a darker top (1400 Hz, was 2400), 2026-10-12: the
  // meter saturates at pushMaxSpeed (140-165) while human swings peak at 270-440,
  // so the whoosh sat at its ceiling for most of every swing and buried the hits.
  whoosh.gain.gain.setTargetAtTime(Math.pow(s, 1.6) * 0.2, t, 0.06);
  whoosh.lpf.frequency.setTargetAtTime(200 + s * 1200, t, 0.06);
}

export function stopWhoosh() {
  if (!whoosh) return;
  const t = ctx().currentTime;
  whoosh.gain.gain.setTargetAtTime(0, t, 0.05);
  whoosh.src.stop(t + 0.3);
  whoosh = null;
}
