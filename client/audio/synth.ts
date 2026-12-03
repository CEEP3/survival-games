// Synthétiseur Web Audio : tous les sons sont générés en code (oscillateurs, bruit filtré, enveloppes).
import { prefs, onPrefs } from '../settings';

let ctx: AudioContext | null = null;
let master: GainNode;
let sfxBus: GainNode;
let musicBus: GainNode;
let reverb: ConvolverNode;
let reverbSend: GainNode;
let noiseBuf: AudioBuffer;

function applyVolumes() {
  if (!ctx) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(prefs.master, t, 0.05);
  sfxBus.gain.setTargetAtTime(prefs.sfx, t, 0.05);
  musicBus.gain.setTargetAtTime(prefs.music * 0.55, t, 0.05);
}
onPrefs(applyVolumes);

/** Crée le contexte audio (à appeler après un geste utilisateur). */
export function unlockAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return;
  }
  try {
    ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  } catch {
    return;
  }
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  comp.connect(ctx.destination);
  master = ctx.createGain();
  master.connect(comp);
  sfxBus = ctx.createGain();
  sfxBus.connect(master);
  musicBus = ctx.createGain();
  musicBus.connect(master);
  // réverbération : réponse impulsionnelle générée (bruit à décroissance exponentielle)
  reverb = ctx.createConvolver();
  const len = ctx.sampleRate * 2.6;
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  reverb.buffer = ir;
  reverbSend = ctx.createGain();
  reverbSend.gain.value = 0.35;
  reverbSend.connect(reverb);
  reverb.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  applyVolumes();
  music.attach();
}

interface Out {
  node: AudioNode;
  t: number;
}

function out(pan = 0, vol = 1, rev = 0, bus?: GainNode): Out | null {
  if (!ctx || ctx.state !== 'running') return null;
  const g = ctx.createGain();
  g.gain.value = vol;
  let node: AudioNode = g;
  if (pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    g.connect(p);
    p.connect(bus ?? sfxBus);
    node = g;
  } else g.connect(bus ?? sfxBus);
  if (rev > 0) {
    const s = ctx.createGain();
    s.gain.value = rev;
    g.connect(s);
    s.connect(reverbSend);
  }
  return { node, t: ctx.currentTime };
}

function env(param: AudioParam, t: number, a: number, peak: number, d: number, sus = 0, rel = 0.05, hold = 0) {
  param.setValueAtTime(0.0001, t);
  param.linearRampToValueAtTime(peak, t + a);
  param.exponentialRampToValueAtTime(Math.max(0.0001, sus || 0.0001), t + a + d);
  if (hold > 0 && sus > 0) {
    param.setValueAtTime(sus, t + a + d + hold);
    param.exponentialRampToValueAtTime(0.0001, t + a + d + hold + rel);
  }
}

function tone(o: Out, freq: number, type: OscillatorType, dur: number, opts: { a?: number; peak?: number; glide?: number; delay?: number; detune?: number } = {}) {
  const c = ctx!;
  const t = o.t + (opts.delay ?? 0);
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (opts.detune) osc.detune.value = opts.detune;
  if (opts.glide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.glide), t + dur);
  const g = c.createGain();
  env(g.gain, t, opts.a ?? 0.005, opts.peak ?? 0.3, dur);
  osc.connect(g);
  g.connect(o.node);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function noise(o: Out, dur: number, opts: { type?: BiquadFilterType; freq?: number; q?: number; peak?: number; glide?: number; a?: number; delay?: number } = {}) {
  const c = ctx!;
  const t = o.t + (opts.delay ?? 0);
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = opts.type ?? 'lowpass';
  f.frequency.setValueAtTime(opts.freq ?? 1000, t);
  if (opts.glide) f.frequency.exponentialRampToValueAtTime(opts.glide, t + dur);
  f.Q.value = opts.q ?? 1;
  const g = c.createGain();
  env(g.gain, t, opts.a ?? 0.003, opts.peak ?? 0.3, dur);
  src.connect(f);
  f.connect(g);
  g.connect(o.node);
  src.start(t, Math.random());
  src.stop(t + dur + 0.05);
}

export type SfxName =
  | 'ui' | 'swing' | 'fists' | 'axe' | 'spear' | 'bowDraw' | 'bow' | 'throw' | 'sling' | 'hit' | 'armor'
  | 'foghorn' | 'gong' | 'cannon' | 'step_grass' | 'step_sand' | 'step_snow' | 'step_water' | 'step_stone' | 'step_wood'
  | 'chest' | 'pickup' | 'heal' | 'drink' | 'dodge' | 'trap' | 'eruption' | 'land' | 'announce' | 'victory'
  | 'countdown' | 'zone' | 'eat' | 'vest' | 'deny' | 'mutt' | 'splash';

/** Joue un effet. `pan` : -1 (gauche) à 1 (droite). */
export function sfx(name: SfxName, pan = 0, vol = 1) {
  const o = out(pan, vol, 0);
  if (!o) return;
  switch (name) {
    case 'ui':
      tone(o, 880, 'square', 0.04, { peak: 0.08 });
      tone(o, 1320, 'square', 0.03, { peak: 0.05, delay: 0.03 });
      break;
    case 'swing':
      noise(o, 0.13, { type: 'highpass', freq: 1800, glide: 6000, peak: 0.22 });
      tone(o, 320, 'triangle', 0.05, { peak: 0.12, delay: 0.08, glide: 180 });
      break;
    case 'fists':
      noise(o, 0.08, { type: 'lowpass', freq: 900, peak: 0.25 });
      tone(o, 140, 'sine', 0.08, { peak: 0.25, glide: 70 });
      break;
    case 'axe':
      noise(o, 0.16, { type: 'bandpass', freq: 900, glide: 300, peak: 0.25 });
      tone(o, 95, 'sine', 0.22, { peak: 0.45, glide: 45, delay: 0.06 });
      break;
    case 'spear':
      noise(o, 0.2, { type: 'bandpass', freq: 700, glide: 2400, q: 2, peak: 0.25 });
      break;
    case 'bowDraw':
      tone(o, 180, 'sawtooth', 0.35, { peak: 0.04, glide: 320, a: 0.1 });
      break;
    case 'bow':
      tone(o, 210, 'triangle', 0.18, { peak: 0.3, glide: 120 });
      noise(o, 0.35, { type: 'bandpass', freq: 5000, glide: 1500, q: 6, peak: 0.12, delay: 0.02 });
      break;
    case 'throw':
      noise(o, 0.18, { type: 'bandpass', freq: 1200, glide: 3500, q: 3, peak: 0.2 });
      break;
    case 'sling':
      noise(o, 0.25, { type: 'bandpass', freq: 600, glide: 1600, q: 8, peak: 0.15 });
      tone(o, 500, 'triangle', 0.05, { peak: 0.1, delay: 0.2 });
      break;
    case 'hit':
      noise(o, 0.09, { type: 'lowpass', freq: 1600, peak: 0.35 });
      tone(o, 170, 'square', 0.07, { peak: 0.18, glide: 90 });
      break;
    case 'armor':
      tone(o, 1180, 'square', 0.09, { peak: 0.1 });
      tone(o, 1730, 'square', 0.07, { peak: 0.07 });
      noise(o, 0.05, { type: 'highpass', freq: 3000, peak: 0.15 });
      break;
    case 'foghorn': {
      const r = out(pan, vol, 0.4)!;
      for (const f of [110, 111.6, 165.5]) {
        const c = ctx!;
        const osc = c.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = f;
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 520;
        const g = c.createGain();
        env(g.gain, r.t, 0.15, 0.12, 0.2, 0.1, 0.5, 1.2);
        osc.connect(lp);
        lp.connect(g);
        g.connect(r.node);
        osc.start(r.t);
        osc.stop(r.t + 2.2);
      }
      break;
    }
    case 'gong': {
      const r = out(0, vol, 0.7)!;
      const base = 98;
      [1, 2.76, 5.4, 8.93, 1.5, 3.9].forEach((m, i) => tone(r, base * m, 'sine', 4.5 - i * 0.5, { peak: 0.22 / (1 + i * 0.6), a: 0.004 }));
      noise(r, 0.25, { type: 'bandpass', freq: 400, peak: 0.25 });
      break;
    }
    case 'cannon': {
      const r = out(pan, vol, 0.8)!;
      tone(r, 70, 'sine', 1.3, { peak: 0.9, glide: 28 });
      tone(r, 120, 'triangle', 0.4, { peak: 0.4, glide: 40 });
      noise(r, 0.9, { type: 'lowpass', freq: 1400, glide: 120, peak: 0.7 });
      break;
    }
    case 'step_grass':
      noise(o, 0.05, { type: 'bandpass', freq: 2400, q: 1.5, peak: 0.05 });
      break;
    case 'step_sand':
      noise(o, 0.07, { type: 'highpass', freq: 3500, peak: 0.05 });
      break;
    case 'step_snow':
      noise(o, 0.08, { type: 'bandpass', freq: 1200, q: 0.8, peak: 0.07 });
      break;
    case 'step_water':
      noise(o, 0.1, { type: 'bandpass', freq: 800, glide: 1800, q: 4, peak: 0.07 });
      break;
    case 'step_stone':
      tone(o, 220 + Math.random() * 40, 'triangle', 0.03, { peak: 0.05 });
      break;
    case 'step_wood':
      tone(o, 160 + Math.random() * 30, 'square', 0.03, { peak: 0.04 });
      break;
    case 'splash':
      noise(o, 0.25, { type: 'bandpass', freq: 900, glide: 2500, q: 2, peak: 0.15 });
      break;
    case 'chest':
      tone(o, 110, 'sawtooth', 0.25, { peak: 0.06, glide: 180, a: 0.05 });
      tone(o, 200, 'square', 0.05, { peak: 0.12, delay: 0.25 });
      noise(o, 0.06, { type: 'lowpass', freq: 800, peak: 0.2, delay: 0.25 });
      break;
    case 'pickup':
      tone(o, 660, 'square', 0.06, { peak: 0.1 });
      tone(o, 990, 'square', 0.08, { peak: 0.1, delay: 0.06 });
      break;
    case 'heal':
      [523, 659, 784, 1046].forEach((f, i) => tone(o, f, 'sine', 0.25, { peak: 0.12, delay: i * 0.07 }));
      break;
    case 'eat':
      for (let i = 0; i < 3; i++) noise(o, 0.05, { type: 'bandpass', freq: 1500, q: 2, peak: 0.12, delay: i * 0.12 });
      break;
    case 'drink':
      for (let i = 0; i < 4; i++) tone(o, 300 + i * 60, 'sine', 0.08, { peak: 0.12, glide: 600 + i * 80, delay: i * 0.09 });
      break;
    case 'vest':
      noise(o, 0.15, { type: 'lowpass', freq: 600, peak: 0.2 });
      tone(o, 900, 'square', 0.06, { peak: 0.06, delay: 0.12 });
      break;
    case 'dodge':
      noise(o, 0.14, { type: 'bandpass', freq: 600, glide: 1800, q: 1.5, peak: 0.15 });
      break;
    case 'trap':
      noise(o, 0.04, { type: 'highpass', freq: 2000, peak: 0.4 });
      tone(o, 90, 'square', 0.15, { peak: 0.25, glide: 50 });
      break;
    case 'eruption': {
      const r = out(pan, vol, 0.5)!;
      noise(r, 1.2, { type: 'lowpass', freq: 300, glide: 900, peak: 0.6, a: 0.05 });
      tone(r, 50, 'sine', 1.0, { peak: 0.5, glide: 35 });
      break;
    }
    case 'land':
      noise(o, 0.12, { type: 'lowpass', freq: 500, peak: 0.3 });
      tone(o, 880, 'sine', 0.3, { peak: 0.1, delay: 0.1 });
      tone(o, 1320, 'sine', 0.3, { peak: 0.08, delay: 0.18 });
      break;
    case 'announce':
      [392, 523, 659].forEach((f, i) => tone(o, f, 'sawtooth', 0.22, { peak: 0.07, delay: i * 0.12, a: 0.02 }));
      tone(o, 784, 'sawtooth', 0.5, { peak: 0.07, delay: 0.36, a: 0.02 });
      break;
    case 'victory': {
      const r = out(0, vol, 0.4)!;
      const mel = [523, 659, 784, 1046, 784, 1046, 1318];
      mel.forEach((f, i) => tone(r, f, 'square', 0.3, { peak: 0.08, delay: i * 0.16 }));
      [262, 330, 392].forEach((f) => tone(r, f, 'triangle', 1.6, { peak: 0.1, delay: 1.0 }));
      break;
    }
    case 'countdown':
      tone(o, 440, 'square', 0.1, { peak: 0.08 });
      break;
    case 'zone':
      tone(o, 220, 'sawtooth', 0.6, { peak: 0.05, glide: 180, a: 0.1 });
      tone(o, 223, 'sawtooth', 0.6, { peak: 0.05, glide: 182, a: 0.1 });
      break;
    case 'deny':
      tone(o, 160, 'square', 0.12, { peak: 0.08 });
      break;
    case 'mutt':
      noise(o, 0.3, { type: 'bandpass', freq: 500, glide: 300, q: 5, peak: 0.2 });
      tone(o, 140, 'sawtooth', 0.3, { peak: 0.08, glide: 90 });
      break;
  }
}

// =============================================================================
//  Musique : séquenceur simple (thème d'accueil et ambiances de biome)
// =============================================================================
type Track = 'title' | 'game' | 'none';

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

class Music {
  private track: Track = 'none';
  private biome = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private next = 0;
  private step = 0;
  private night = false;
  attach() {
    if (this.track !== 'none') this.play(this.track, true);
  }
  setBiome(b: number) {
    this.biome = b;
  }
  setNight(n: boolean) {
    this.night = n;
  }
  play(track: Track, force = false) {
    if (this.track === track && !force) return;
    this.track = track;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (track === 'none' || !ctx) return;
    this.next = ctx.currentTime + 0.1;
    this.step = 0;
    this.timer = setInterval(() => this.schedule(), 50);
  }
  private schedule() {
    if (!ctx || ctx.state !== 'running') return;
    while (this.next < ctx.currentTime + 0.25) {
      if (this.track === 'title') this.titleStep(this.next, this.step);
      else this.ambientStep(this.next, this.step);
      const bpm = this.track === 'title' ? 92 : 70;
      this.next += 60 / bpm / 2;
      this.step++;
    }
  }
  private voice(t: number, freq: number, type: OscillatorType, dur: number, peak: number, cutoff = 2400) {
    const c = ctx!;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.min(0.08, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(f);
    f.connect(g);
    g.connect(musicBus);
    const s = c.createGain();
    s.gain.value = 0.3;
    g.connect(s);
    s.connect(reverbSend);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }
  private titleStep(t: number, i: number) {
    // Thème héroïque en ré dorien
    const mel = [62, -1, 69, -1, 67, 69, 72, -1, 71, -1, 69, 67, 69, -1, -1, -1, 62, -1, 65, 67, 69, -1, 74, -1, 72, 71, 69, -1, 67, -1, -1, -1];
    const bass = [38, 38, 41, 41, 43, 43, 36, 36];
    const n = mel[i % mel.length];
    if (n > 0) this.voice(t, NOTE(n), 'square', 0.5, 0.045, 1800);
    if (i % 4 === 0) this.voice(t, NOTE(bass[(i / 4) % bass.length]), 'triangle', 1.4, 0.12, 900);
    if (i % 8 === 0) for (const k of [0, 3, 7]) this.voice(t, NOTE(bass[(i / 4) % bass.length] + 24 + k), 'sawtooth', 2.6, 0.012, 1100);
    if (i % 2 === 1) {
      // tambour discret
      const c = ctx!;
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = i % 8 === 7 ? 200 : 2500;
      const g = c.createGain();
      g.gain.setValueAtTime(i % 8 === 7 ? 0.12 : 0.02, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      src.connect(f);
      f.connect(g);
      g.connect(musicBus);
      src.start(t, Math.random());
      src.stop(t + 0.15);
    }
  }
  private ambientStep(t: number, i: number) {
    // gammes par biome (pentatoniques / modales)
    const scales: number[][] = [
      [60, 62, 64, 67, 69], // plaine
      [57, 60, 62, 64, 67], // forêt
      [62, 64, 66, 69, 71], // savane
      [61, 62, 65, 67, 68], // désert (phrygien)
      [52, 55, 57, 59, 62], // canyon
      [72, 74, 76, 79, 81], // toundra (cloches aiguës)
      [48, 51, 53, 55, 58], // marais (grave)
      [45, 48, 49, 52, 53], // volcan (sombre)
      [60, 64, 67, 69, 71], // lac
    ];
    const sc = scales[this.biome] ?? scales[0];
    const root = sc[0] - (this.night ? 3 : 0);
    if (i % 16 === 0) {
      for (const k of [0, 7, 12]) this.voice(t, NOTE(root - 12 + k), 'sawtooth', 8, 0.012, this.night ? 500 : 800);
    }
    if (Math.random() < (this.night ? 0.18 : 0.3) && i % 2 === 0) {
      const n = sc[Math.floor(Math.random() * sc.length)] + (Math.random() < 0.3 ? 12 : 0) - (this.night ? 3 : 0);
      this.voice(t, NOTE(n), this.biome === 5 ? 'sine' : 'triangle', 1.6, 0.05, 2000);
    }
  }
}

export const music = new Music();
