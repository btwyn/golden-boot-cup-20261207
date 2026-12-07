// Synthesised match-day sound: whistle, boot on ball, post ping, crowd
// bed and swell, goal horn. Everything is WebAudio oscillators and
// filtered noise — no audio files, no network requests.
export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdGain = null;
  let muted = false;

  // Browsers only let audio start from a user gesture, so the context is
  // built lazily on first use and resumed whenever it is suspended.
  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    // A gentle limiter keeps a goal horn over a roaring crowd from
    // clipping on small speakers.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -18;
    limiter.knee.value = 18;
    limiter.ratio.value = 6;
    master.connect(limiter).connect(ctx.destination);
    startCrowd();
    return true;
  }

  function noiseBuffer(seconds) {
    const frames = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // The crowd is a looped noise bed through a bandpass; its level is
  // ridden by setCrowd() as momentum swings.
  function startCrowd() {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(3);
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700;
    filter.Q.value = 0.4;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.015;
    source.connect(filter).connect(crowdGain).connect(master);
    source.start();
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ensure()) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function burst(dur, freq, vol, type = 'lowpass') {
    if (!ensure()) return;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(dur);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    source.connect(filter).connect(gain).connect(master);
    source.start(now);
  }

  return {
    unlock: ensure,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() { return muted; },
    /** Ride the crowd bed; level is 0..1 from the match momentum. */
    setCrowd(level) {
      if (!crowdGain) return;
      const target = 0.012 + Math.min(1, Math.max(0, level)) * 0.05;
      crowdGain.gain.setTargetAtTime(target, ctx.currentTime, 0.4);
    },
    whistle(long = false) {
      if (!ensure()) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 2350;
      // The pea in the whistle: a fast LFO worrying the pitch.
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 38;
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain).connect(osc.frequency);
      const hold = long ? 0.55 : 0.16;
      const end = long ? 0.7 : 0.24;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
      gain.gain.setValueAtTime(0.06, now + hold);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + end);
      osc.connect(gain).connect(master);
      osc.start(now);
      lfo.start(now);
      osc.stop(now + 0.8);
      lfo.stop(now + 0.8);
    },
    kick(power = 0.5) {
      const p = Math.min(1, Math.max(0, power));
      burst(0.09, 320 + p * 500, 0.12 + p * 0.2);
    },
    bounce() { burst(0.06, 500, 0.05); },
    post() {
      tone(1180, 0.5, 'sine', 0.14, 900);
      tone(1760, 0.35, 'sine', 0.06, 1400);
    },
    tackle() { burst(0.14, 260, 0.16); },
    cheer(big = false) {
      burst(big ? 2.4 : 1.1, 1100, big ? 0.34 : 0.16, 'bandpass');
      if (big) {
        tone(392, 0.5, 'triangle', 0.12);
        setTimeout(() => tone(523, 0.6, 'triangle', 0.12), 130);
        setTimeout(() => tone(659, 0.9, 'triangle', 0.14), 260);
      }
    },
    groan() {
      burst(1.2, 420, 0.18, 'bandpass');
      tone(220, 0.7, 'sine', 0.05, 165);
    },
    click() { tone(660, 0.06, 'triangle', 0.07); },
    card() { tone(880, 0.12, 'square', 0.05); },
  };
}
