// Harbor Kick — Street Cup: every sound, synthesized, no audio files.
// One job: WebAudio. A kick thump, the referee's whistle, the crowd's
// cheer on a goal and the winner's fanfare are all built from oscillators
// and filtered noise, so the game ships no sound assets and stays silent
// until the player first interacts (browsers demand a gesture).
export function createAudio() {
  const api = {
    ctx: null,
    muted: false,
    unlocked: false,
  };

  function ensure() {
    if (api.ctx) return api.ctx;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    api.ctx = new Ctor();
    return api.ctx;
  }

  // Call from the first key press or click: browsers keep the context
  // suspended until a gesture, and every sound below no-ops until then.
  function unlock() {
    const ctx = ensure();
    if (ctx && ctx.state === 'suspended') void ctx.resume();
    api.unlocked = true;
  }

  function noiseBuffer(ctx, seconds) {
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function tone(freq, dur, type, gain, when, slideTo) {
    const ctx = ensure();
    if (!ctx || api.muted) return;
    const t0 = ctx.currentTime + (when || 0);
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise(dur, gain, filterFreq, when, filterType) {
    const ctx = ensure();
    if (!ctx || api.muted) return;
    const t0 = ctx.currentTime + (when || 0);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, dur + 0.1);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType || 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.8;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.05);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(amp).connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  // A boot hitting the ball: low thump plus a short noise snap. Power
  // shots (power 1) hit harder and lower.
  function kick(power) {
    tone(150 - 60 * power, 0.12, 'sine', 0.5 + 0.4 * power, 0, 55);
    noise(0.08, 0.25 + 0.2 * power, 900, 0, 'lowpass');
  }

  // Two-tone referee whistle: short blast for kickoff, long for full time.
  function whistle(kind) {
    const blasts = kind === 'fulltime' ? [0, 0.35, 0.7] : [0];
    const dur = kind === 'fulltime' ? 0.3 : 0.22;
    for (const at of blasts) {
      tone(2350, dur, 'square', 0.10, at);
      tone(2480, dur, 'square', 0.06, at);
    }
  }

  // The crowd: a rising swell of noise that holds, then falls away.
  function cheer() {
    noise(2.4, 0.5, 700, 0);
    noise(2.4, 0.3, 1400, 0.1);
    tone(660, 0.5, 'triangle', 0.08, 0.05, 880);
  }

  // Winner's fanfare: a rising major arpeggio over the crowd.
  function fanfare() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((freq, i) => tone(freq, 0.35, 'triangle', 0.16, i * 0.14));
    noise(2.0, 0.3, 900, 0.2);
  }

  function blip() {
    tone(880, 0.07, 'triangle', 0.12, 0, 1174);
  }

  function toggleMute() {
    api.muted = !api.muted;
    return api.muted;
  }

  return { unlock, kick, whistle, cheer, fanfare, blip, toggleMute, api };
}
