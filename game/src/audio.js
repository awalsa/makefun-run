// MakeFun Run — all sound is synthesised in WebAudio: no audio files, no
// network, nothing to download. Created on the first user gesture.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let windGain = null;
  let windSrc = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
    } catch {
      return false;
    }
    started = true;
    const master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);

    // Engine: two detuned saws through a low-pass, pitch follows throttle.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 62;
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'sawtooth';
    engineOsc2.frequency.value = 93;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    engineOsc2.start();

    // Wind: looped noise through a band-pass, louder with speed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    windSrc = ctx.createBufferSource();
    windSrc.buffer = buf;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start();
    return true;
  }

  function tone(freq, at, dur, type = 'sine', vol = 0.25) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(vol, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  return {
    /** Call from a click or keypress: browsers only allow audio after one. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    /** Continuous engine + wind, from the live state. */
    update(throttle, speed, flying) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const on = flying && !muted;
      engineGain.gain.setTargetAtTime(on ? 0.05 + throttle * 0.09 : 0, t, 0.1);
      engineOsc.frequency.setTargetAtTime(58 + throttle * 46, t, 0.1);
      engineOsc2.frequency.setTargetAtTime(87 + throttle * 68, t, 0.1);
      windGain.gain.setTargetAtTime(on ? Math.min(0.14, speed * 0.0016) : 0, t, 0.15);
    },
    ring() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      tone(660, t, 0.35, 'sine', 0.22);
      tone(990, t + 0.09, 0.45, 'sine', 0.2);
    },
    land() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.11, 0.5, 'triangle', 0.2));
    },
    crash() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      tone(70, t, 0.7, 'sine', 0.5);
      tone(48, t + 0.05, 0.9, 'sine', 0.4);
    },
    click() {
      if (!ctx || muted) return;
      tone(880, ctx.currentTime, 0.08, 'square', 0.08);
    },
    setMuted(m) {
      muted = m;
      if (ctx) this.update(0, 0, false);
    },
    get muted() {
      return muted;
    },
  };
}
