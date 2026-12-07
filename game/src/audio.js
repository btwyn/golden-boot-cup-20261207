// Match-day sound, synthesised live: whistle, boot on ball, post ping,
// net swish, crowd bed and swell, goal horn. WebAudio oscillators and
// filtered noise only — no audio files, no network requests.
//
// One-shots are declared as recipes in tables below; the engine just
// plays recipes, so adding a sound is adding a row.

const MASTER_LEVEL = 0.5;

// Tone recipes: [frequency, seconds, wave, volume, slideTo?]
const TONES = {
  postHigh: [1180, 0.5, 'sine', 0.14, 900],
  postLow: [1760, 0.35, 'sine', 0.06, 1400],
  groanFall: [220, 0.7, 'sine', 0.05, 165],
  click: [660, 0.06, 'triangle', 0.07],
  card: [880, 0.12, 'square', 0.05],
  saveThump: [180, 0.18, 'sine', 0.16, 110],
};

// Noise-burst recipes: [seconds, filterHz, volume, filterType]
const BURSTS = {
  bounce: [0.06, 500, 0.05, 'lowpass'],
  tackle: [0.14, 260, 0.16, 'lowpass'],
  net: [0.45, 2400, 0.12, 'highpass'],
  groan: [1.2, 420, 0.18, 'bandpass'],
};

const HORN_NOTES = [
  [392, 0.5, 0],
  [523, 0.6, 130],
  [659, 0.9, 260],
];

export function createAudio() {
  const rig = { ctx: null, master: null, crowdGain: null, muted: false };

  // Browsers only start audio from a user gesture, so the context is
  // built lazily on first use and resumed whenever suspended.
  function ensure() {
    if (rig.ctx) {
      if (rig.ctx.state === 'suspended') rig.ctx.resume();
      return true;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    rig.ctx = new AudioCtor();
    rig.master = rig.ctx.createGain();
    rig.master.gain.value = rig.muted ? 0 : MASTER_LEVEL;
    // A gentle limiter keeps horn-over-roar from clipping small speakers.
    const limiter = rig.ctx.createDynamicsCompressor();
    Object.assign(limiter.threshold, { value: -18 });
    limiter.knee.value = 18;
    limiter.ratio.value = 6;
    rig.master.connect(limiter);
    limiter.connect(rig.ctx.destination);
    startCrowdBed();
    return true;
  }

  function noiseBuffer(seconds) {
    const { ctx } = rig;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i += 1) {
      samples[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  // The crowd is looped noise through a bandpass; setCrowd() rides its
  // level as momentum swings.
  function startCrowdBed() {
    const { ctx } = rig;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(3);
    source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 700;
    band.Q.value = 0.4;
    rig.crowdGain = ctx.createGain();
    rig.crowdGain.gain.value = 0.015;
    source.connect(band);
    band.connect(rig.crowdGain);
    rig.crowdGain.connect(rig.master);
    source.start();
  }

  function envelope(gainNode, peak, seconds) {
    const now = rig.ctx.currentTime;
    gainNode.gain.setValueAtTime(peak, now);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    return now;
  }

  function playTone([freq, seconds, wave, volume, slideTo]) {
    if (!ensure()) return;
    const { ctx } = rig;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = envelope(gain, volume, seconds);
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + seconds);
    osc.connect(gain);
    gain.connect(rig.master);
    osc.start(now);
    osc.stop(now + seconds + 0.02);
  }

  function playBurst([seconds, filterHz, volume, filterType]) {
    if (!ensure()) return;
    const { ctx } = rig;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(seconds);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterHz;
    const gain = ctx.createGain();
    envelope(gain, volume, seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(rig.master);
    source.start();
  }

  function whistleBlast(long) {
    if (!ensure()) return;
    const { ctx } = rig;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = 2350;
    // The pea in the whistle: a fast LFO worrying the pitch.
    const pea = ctx.createOscillator();
    const peaDepth = ctx.createGain();
    pea.frequency.value = 38;
    peaDepth.gain.value = 260;
    pea.connect(peaDepth);
    peaDepth.connect(osc.frequency);
    const holdUntil = now + (long ? 0.55 : 0.16);
    const endAt = now + (long ? 0.7 : 0.24);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
    gain.gain.setValueAtTime(0.06, holdUntil);
    gain.gain.exponentialRampToValueAtTime(0.0001, endAt);
    osc.connect(gain);
    gain.connect(rig.master);
    osc.start(now);
    pea.start(now);
    osc.stop(now + 0.8);
    pea.stop(now + 0.8);
  }

  return {
    unlock: ensure,
    toggleMute() {
      rig.muted = !rig.muted;
      if (rig.master) rig.master.gain.value = rig.muted ? 0 : MASTER_LEVEL;
      return rig.muted;
    },
    get muted() { return rig.muted; },
    /** Ride the crowd bed; level runs 0..1 from match momentum. */
    setCrowd(level) {
      if (!rig.crowdGain) return;
      const clamped = Math.min(1, Math.max(0, level));
      rig.crowdGain.gain.setTargetAtTime(
        0.012 + clamped * 0.05, rig.ctx.currentTime, 0.4,
      );
    },
    whistle: whistleBlast,
    kick(power = 0.5) {
      const p = Math.min(1, Math.max(0, power));
      playBurst([0.09, 320 + p * 500, 0.12 + p * 0.2, 'lowpass']);
    },
    bounce() { playBurst(BURSTS.bounce); },
    post() {
      playTone(TONES.postHigh);
      playTone(TONES.postLow);
    },
    tackle() { playBurst(BURSTS.tackle); },
    net() { playBurst(BURSTS.net); },
    save() { playTone(TONES.saveThump); },
    cheer(big = false) {
      playBurst([big ? 2.4 : 1.1, 1100, big ? 0.34 : 0.16, 'bandpass']);
      if (!big) return;
      for (const [freq, seconds, delayMs] of HORN_NOTES) {
        setTimeout(() => playTone([freq, seconds, 'triangle', 0.13]), delayMs);
      }
    },
    groan() {
      playBurst(BURSTS.groan);
      playTone(TONES.groanFall);
    },
    click() { playTone(TONES.click); },
    card() { playTone(TONES.card); },
  };
}
