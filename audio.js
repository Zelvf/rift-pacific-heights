// Public-domain score: Bach WTC I, Prelude in C minor BWV 847.
// Breitkopf & Härtel 1866, Mutopia #550, transcription by Davide Castellone.
// Slower electronic keyboard rendering, looped without additional notes.
import notes from "./bwv847.json";
let ctx,
  bus,
  score,
  noise,
  at = 0,
  n = 0,
  origin = 0;
const sliders = ["effects", "music"].map((id) => document.getElementById(id));
function levels() {
  sliders.forEach((s, i) => {
    const value = s.value / 100;
    localStorage["rift-" + s.id] = s.value;
    if (ctx)
      (i ? score : bus).gain.setTargetAtTime(
        value * value,
        ctx.currentTime,
        0.018,
      );
  });
}
for (const el of sliders) {
  el.value = localStorage["rift-" + el.id] ?? el.value;
  el.oninput = () => {
    unlock();
    levels();
  };
}
export function unlock() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: "interactive" });
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -12;
    limit.ratio.value = 8;
    limit.attack.value = 0.002;
    limit.release.value = 0.18;
    const master = ctx.createGain();
    master.gain.value = 0.64;
    limit.connect(master);
    master.connect(ctx.destination);
    bus = ctx.createGain();
    bus.connect(limit);
    score = ctx.createGain();
    score.connect(limit);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    let samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    levels();
    origin = ctx.currentTime + 0.1;
    setInterval(schedule, 70);
  }
  if (ctx.state !== "running") ctx.resume().catch(() => {});
}
function schedule() {
  if (ctx.state !== "running") return;
  let now = ctx.currentTime;
  const beat = 0.625;
  while ((at = origin + notes[n][0] * beat) < now + 0.35) {
    const [, pitch, length] = notes[n];
    if (at >= now - 0.04 && +sliders[1].value) {
      const osc = ctx.createOscillator(),
        g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
      osc.connect(g);
      g.connect(score);
      const end = at + length * beat + 0.39;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.42, at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.start(at);
      osc.stop(end + 0.01);
    }
    if (++n === notes.length) {
      n = 0;
      origin += 152 * beat;
    }
  }
}
function burst(delay, duration, cutoff, level, pan = 0, thud = 0) {
  if (!ctx || !+sliders[0].value) return;
  const start = ctx.currentTime + delay;
  const source = thud ? ctx.createOscillator() : ctx.createBufferSource(),
    f = ctx.createBiquadFilter(),
    g = ctx.createGain(),
    pos = ctx.createStereoPanner();
  if (thud) {
    source.frequency.setValueAtTime(thud, start);
    source.frequency.exponentialRampToValueAtTime(33, start + duration);
  } else source.buffer = noise;
  f.type = "lowpass";
  f.frequency.setValueAtTime(cutoff, start);
  f.frequency.exponentialRampToValueAtTime(
    Math.max(90, cutoff * 0.14),
    start + duration,
  );
  g.gain.setValueAtTime(0.00001, start);
  g.gain.linearRampToValueAtTime(level, start + 0.003);
  g.gain.exponentialRampToValueAtTime(0.00001, start + duration);
  pos.pan.value = Math.max(-1, Math.min(1, pan));
  source.connect(f).connect(g).connect(pos).connect(bus);
  if (thud) source.start(start);
  else source.start(start, Math.random() * 0.45);
  source.stop(start + duration + 0.02);
}
export function blast(sniper = false, vol = 1, pan = 0) {
  burst(0, 0.18, 12000, 1.8 * vol, pan);
  burst(0, sniper ? 0.63 : 0.33, 370, 0.9 * vol, pan, sniper ? 164 : 220);
  burst(0.01, sniper ? 1.22 : 0.63, 1700, 1.8 * vol, pan);
  burst(0.095, 0.5, 2800, 0.39 * vol, -pan);
  burst(0.22, 0.55, 1140, 0.27 * vol, pan);
  burst(0.14, 0.07, 7000, 0.24 * vol, pan);
}
export function step(level = 1, pan = 0) {
  burst(0, 0.19, 340, 0.43 * level, pan, 125);
  burst(0.012, 0.18, 1450, 0.8 * level, pan);
  burst(0.068, 0.12, 3100, 0.19 * level, pan);
}
export function reload() {
  burst(0, 0.23, 550, 0.57, 0, 174);
  burst(0.36, 0.29, 2800, 0.61, 0.32);
  burst(0.91, 0.14, 5200, 0.67, -0.18);
  burst(1.27, 0.2, 1300, 0.65, 0, 255);
  for (const t of [0, 0.085, 0.62, 0.7, 1.21]) {
    burst(t, 0.12, 6800, 0.61);
    burst(t + 0.015, 0.11, 780, 0.32, 0, 330);
  }
}
export function impact(hit) {
  burst(0, hit ? 0.115 : 0.37, hit ? 8900 : 650, 1.05);
  burst(0.017, hit ? 0.09 : 0.38, 1200, 0.48, 0, hit ? 990 : 95);
}
export function sample() {
  unlock();
  blast(true);
  setTimeout(() => step(), 800);
}
export function soundToggle() {
  const f = sliders[0];
  f.value = +f.value ? 0 : 85;
  levels();
}
export function foley(kind, volume = 1) {
  if (kind === "down") {
    burst(0, 1.3, 540, 0.85, 0, 140);
    burst(0.08, 1.4, 610, 0.65);
    burst(0.72, 0.55, 240, 0.45, 0, 90);
  }
  if (kind === "frag") {
    burst(0, 0.2, 4100, 0.45);
    burst(0.04, 0.26, 1950, 0.56, 0, 385);
  }
  if (kind === "bird") {
    for (const t of [0, 0.095, 0.16]) {
      burst(t, 0.095, 2100, 0.27 * volume, 0, 830);
      burst(t, 0.24, 1300, 0.4 * volume);
    }
  }
  if (kind === "crate") {
    for (let i = 0; i < 5; i++)
      burst(i * 0.051, 0.36, 1820, 0.6 * volume, Math.random() - 0.5);
    burst(0, 0.32, 800, 0.55 * volume, 0, 155);
  }
  if (kind === "lamp") {
    for (let i = 0; i < 9; i++)
      burst(i * 0.032, 0.14, 10900, 0.46 * volume, Math.random() - 0.5);
  }
  if (kind === "rage") {
    burst(0.015, 0.26, 200, 0.68, 0, 108);
    burst(0.042, 0.33, 6800, 0.71);
    burst(0.12, 0.41, 1700, 0.36, -0.52);
  }
  if (kind === "ladder") {
    burst(0, 0.14, 950, 0.28, 0, 600);
    burst(0.04, 0.1, 6000, 0.21);
  }
}

// Layered metallic impacts using the same inharmonic resonances as the trailer.
let creditBuffer;
export function creditSound() {
  if (!ctx || !+sliders[0].value) return;
  if (!creditBuffer) {
    const rate = ctx.sampleRate;
    creditBuffer = ctx.createBuffer(1, Math.ceil(rate * 0.65), rate);
    const data = creditBuffer.getChannelData(0);
    for (const [delay, level] of [
      [0, 1],
      [0.06, 0.82],
      [0.12, 0.59],
      [0.21, 0.24],
    ]) {
      const offset = Math.round(delay * rate);
      for (const [frequency, decay] of [
        [2784, 17],
        [4385, 25],
        [6204, 44],
        [1580, 21],
        [7320, 91],
      ]) {
        const hz = frequency * (0.98 + 0.04 * Math.random());
        for (let j = 0; j < rate * 0.4; j++) {
          const t = j / rate;
          data[offset + j] +=
            0.079 *
            level *
            Math.sin(2 * Math.PI * hz * t) *
            Math.exp(-decay * t);
        }
      }
      for (let j = 0; j < rate * 0.04; j++)
        data[offset + j] +=
          (Math.random() - 0.5) * level * 0.46 * Math.exp((-180 * j) / rate);
    }
  }
  const source = ctx.createBufferSource();
  source.buffer = creditBuffer;
  source.connect(bus);
  source.start(ctx.currentTime + 0.08);
  burst(0.08, 0.23, 380, 0.52, 0, 150);
}
