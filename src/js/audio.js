// Procedural music box, bells and sound effects with WebAudio. No audio files.
const A4 = 440;
const hz = m => A4 * Math.pow(2, (m - 69) / 12);
const N = { C3: 48, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, B3: 59, C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, B4: 71, C5: 72, D5: 74, E5: 76, F5: 77, G5: 79, A5: 81 };
const seq = (s) => s.trim().split(/\s+/).map(t => { const [n, d] = t.split(':'); return [n === 'r' ? null : N[n], +d]; });

// Public-domain carols, arranged as melody + one chord per bar.
export const SONGS = {
  jingle: {
    bpm: 112, beats: 4,
    melody: seq(`E4:1 E4:1 E4:2 E4:1 E4:1 E4:2 E4:1 G4:1 C4:1.5 D4:0.5 E4:4
      F4:1 F4:1 F4:1.5 F4:0.5 F4:1 E4:1 E4:1 E4:0.5 E4:0.5 E4:1 D4:1 D4:1 E4:1 D4:2 G4:2
      E4:1 E4:1 E4:2 E4:1 E4:1 E4:2 E4:1 G4:1 C4:1.5 D4:0.5 E4:4
      F4:1 F4:1 F4:1.5 F4:0.5 F4:1 E4:1 E4:1 E4:0.5 E4:0.5 G4:1 G4:1 F4:1 D4:1 C4:4`),
    chords: ['C', 'C', 'C', 'C', 'F', 'C', 'D', 'G', 'C', 'C', 'C', 'C', 'F', 'C', 'G', 'C'],
  },
  silent: {
    bpm: 66, beats: 3,
    melody: seq(`G4:1.5 A4:0.5 G4:1 E4:3 G4:1.5 A4:0.5 G4:1 E4:3 D5:2 D5:1 B4:3 C5:2 C5:1 G4:3
      A4:2 A4:1 C5:1.5 B4:0.5 A4:1 G4:1.5 A4:0.5 G4:1 E4:3 A4:2 A4:1 C5:1.5 B4:0.5 A4:1 G4:1.5 A4:0.5 G4:1 E4:3
      D5:2 D5:1 F5:1.5 D5:0.5 B4:1 C5:3 E5:3 C5:1 G4:1 E4:1 G4:1.5 F4:0.5 D4:1 C4:3 r:3`),
    chords: ['C', 'C', 'C', 'C', 'G', 'G', 'C', 'C', 'F', 'F', 'C', 'C', 'F', 'F', 'C', 'C', 'G', 'G', 'C', 'C', 'C', 'G', 'C', 'C'],
  },
  wish: {
    bpm: 132, beats: 3,
    melody: seq(`r:2 G4:1 C5:1 C5:0.5 D5:0.5 C5:0.5 B4:0.5 A4:1 A4:1 A4:1 D5:1 D5:0.5 E5:0.5 D5:0.5 C5:0.5 B4:1 G4:1 G4:1
      E5:1 E5:0.5 F5:0.5 E5:0.5 D5:0.5 C5:1 A4:1 G4:0.5 G4:0.5 A4:1 D5:1 B4:1 C5:2 r:1`),
    chords: ['C', 'C', 'F', 'D', 'G', 'E', 'A', 'F', 'G', 'C'],
  },
};
const CHORD = { C: [48, 55, 64], F: [53, 60, 69], G: [43, 55, 62], D: [50, 57, 66], E: [52, 59, 68], A: [45, 57, 64], Am: [45, 57, 60] };

export class Audio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.musicOn = true;
    this.layers = { bells: 0, pad: 0.6, sleigh: 0 };
    this.song = 'jingle';
    this.speed = 0;
    this.nextNote = 0; this.noteIdx = 0; this.beatPos = 0;
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.enabled ? 0.9 : 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.music = ctx.createGain(); this.music.gain.value = 0.42; this.music.connect(this.master);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 0.8; this.sfx.connect(this.master);
    // a small hall: feedback delays through a lowpass
    this.verb = ctx.createGain(); this.verb.gain.value = 0.32;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    this.verb.connect(lp);
    [0.113, 0.171, 0.237].forEach((t, i) => {
      const d = ctx.createDelay(1); d.delayTime.value = t;
      const fb = ctx.createGain(); fb.gain.value = 0.42 - i * 0.06;
      lp.connect(d); d.connect(fb); fb.connect(d); d.connect(this.master);
    });
    const len = ctx.sampleRate * 1.2, nb = ctx.createBuffer(1, len, ctx.sampleRate), ch = nb.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    this.noise = nb;
    this.nextNote = ctx.currentTime + 0.25;
    this.timer = setInterval(() => this.schedule(), 60);
  }
  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.08);
  }
  setSong(name) {
    if (!SONGS[name] || name === this.song) return;
    this.song = name; this.noteIdx = 0; this.beatPos = 0;
    if (this.ctx) this.nextNote = this.ctx.currentTime + 0.6;
  }
  // ---- sequencer ----
  schedule() {
    const ctx = this.ctx; if (!ctx || !this.enabled) { if (ctx) this.nextNote = ctx.currentTime + 0.1; return; }
    const S = SONGS[this.song];
    const spb = 60 / S.bpm;
    while (this.nextNote < ctx.currentTime + 0.25) {
      const [m, d] = S.melody[this.noteIdx];
      const t = this.nextNote;
      const bar = Math.floor(this.beatPos / S.beats);
      if (this.musicOn) {
        if (m) this.musicBox(hz(m + 12), t, 0.2, d * spb);
        if (m && this.layers.bells > 0.5 && (this.beatPos % 1 === 0)) this.bell(hz(m + 24), t + 0.002, 0.05 * this.layers.bells, 1.8);
        if (Math.abs(this.beatPos - bar * S.beats) < 1e-6) {
          const c = CHORD[S.chords[bar % S.chords.length]];
          this.pad(c.map(hz), t, S.beats * spb, 0.05 * this.layers.pad);
          this.pluck(hz(c[0] - 12 + 12), t, 0.12);
        } else if (Math.abs((this.beatPos % 1)) < 1e-6 && this.song === 'jingle') {
          const c = CHORD[S.chords[bar % S.chords.length]];
          this.pluck(hz(c[(Math.floor(this.beatPos) % 2) + 1] - 12), t, 0.05);
        }
        if (this.layers.sleigh > 0.05 && this.beatPos % 0.5 === 0) this.jingle(t, 0.05 * this.layers.sleigh);
      }
      this.nextNote += d * spb; this.beatPos += d;
      this.noteIdx++;
      if (this.noteIdx >= S.melody.length) { this.noteIdx = 0; this.beatPos = 0; }
    }
  }
  // ---- instruments ----
  env(g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
  osc(type, f, t, dur, peak, dest, a = 0.005) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.connect(g); g.connect(dest);
    this.env(g, t, a, peak, dur); o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  musicBox(f, t, v, len) {
    const dur = Math.max(1.2, len * 1.6);
    this.osc('sine', f, t, dur, v, this.music);
    this.osc('sine', f * 2.01, t, dur * 0.35, v * 0.25, this.music);
    this.osc('triangle', f * 3.98, t, 0.12, v * 0.12, this.music, 0.002);
    this.osc('sine', f, t, dur, v * 0.5, this.verb);
  }
  pluck(f, t, v) { this.osc('triangle', f, t, 0.6, v, this.music, 0.004); }
  pad(fs, t, dur, v) {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.connect(this.music); lp.connect(this.verb);
    for (const f of fs) for (const det of [-5, 5]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; o.connect(g); g.connect(lp);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.05);
      o.start(t); o.stop(t + dur * 1.1);
    }
  }
  bell(f, t, v = 0.2, dur = 3, dest) {
    const out = dest || this.sfx;
    [[1, 1], [2.0, 0.5], [2.76, 0.4], [5.4, 0.22], [8.9, 0.1]].forEach(([r, a], i) => {
      this.osc('sine', f * r, t, dur / (1 + i * 0.6), v * a, out, 0.002);
    });
    this.osc('sine', f, t, dur, v * 0.6, this.verb, 0.002);
  }
  noiseBurst(t, dur, v, freq, q = 1, type = 'bandpass', dest) {
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); src.connect(f); f.connect(g); g.connect(dest || this.sfx);
    this.env(g, t, 0.004, v, dur);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
    return { src, f, g };
  }
  jingle(t, v) {
    for (let i = 0; i < 3; i++) this.noiseBurst(t + i * 0.018 + Math.random() * 0.01, 0.12, v, 7000 + Math.random() * 3000, 6, 'bandpass', this.music);
  }
  // ---- effects ----
  play(name, opt = {}) {
    const ctx = this.ctx; if (!ctx || !this.enabled) return;
    const t = ctx.currentTime + 0.01;
    switch (name) {
      case 'click': this.osc('triangle', 880, t, 0.08, 0.12, this.sfx); break;
      case 'open': this.osc('sine', 520, t, 0.25, 0.14, this.sfx); this.osc('sine', 780, t + 0.06, 0.3, 0.12, this.sfx); break;
      case 'close': this.osc('sine', 600, t, 0.2, 0.1, this.sfx); this.osc('sine', 400, t + 0.05, 0.25, 0.1, this.sfx); break;
      case 'catch': { const f = 660 * Math.pow(2, (opt.step || 0) / 12); this.osc('sine', f, t, 0.35, 0.2, this.sfx); this.osc('sine', f * 1.5, t + 0.05, 0.4, 0.14, this.sfx); this.bell(f * 2, t, 0.05, 0.8); break; }
      case 'toss': this.noiseBurst(t, 0.25, 0.15, 1400, 2, 'bandpass'); this.osc('sine', 300, t, 0.2, 0.08, this.sfx); break;
      case 'deliver': {
        const base = 523 * Math.pow(2, (opt.step || 0) / 12);
        [0, 4, 7, 12].forEach((s, i) => this.bell(base * Math.pow(2, s / 12), t + i * 0.07, 0.11, 1.8));
        break;
      }
      case 'perfect': [0, 7, 12, 16, 19].forEach((s, i) => this.bell(784 * Math.pow(2, s / 12), t + i * 0.05, 0.08, 1.6)); break;
      case 'miss': this.osc('triangle', 330, t, 0.25, 0.1, this.sfx); this.osc('triangle', 262, t + 0.12, 0.35, 0.1, this.sfx); break;
      case 'jump': this.noiseBurst(t, 0.35, 0.18, 900, 0.8, 'lowpass'); break;
      case 'land': this.noiseBurst(t, 0.3, 0.3, 500, 0.7, 'lowpass'); this.osc('sine', 90, t, 0.2, 0.25, this.sfx); break;
      case 'poof': this.noiseBurst(t, 0.5, 0.3, 700, 0.6, 'lowpass'); break;
      case 'bump': this.osc('sine', 120, t, 0.18, 0.25, this.sfx); this.noiseBurst(t, 0.2, 0.15, 400, 1, 'lowpass'); break;
      case 'lamp': this.osc('sine', 1046 + (opt.step || 0) * 30, t, 0.5, 0.05, this.sfx); break;
      case 'boost': this.noiseBurst(t, 0.6, 0.18, 3000, 0.5, 'highpass'); this.osc('sine', 440, t, 0.4, 0.08, this.sfx).frequency.exponentialRampToValueAtTime(880, t + 0.3); break;
      case 'slide': { const n = this.noiseBurst(t, 0.5, 0.12, 2400, 1.5, 'bandpass'); n.f.frequency.exponentialRampToValueAtTime(900, t + 0.45); break; }
      case 'thunk': this.osc('sine', 180, t, 0.15, 0.25, this.sfx); this.noiseBurst(t, 0.12, 0.12, 2500, 2); break;
      case 'lantern': this.bell(880, t, 0.12, 2); this.bell(1318, t + 0.1, 0.09, 2); break;
      case 'solve': [0, 4, 7, 11, 14].forEach((s, i) => this.bell(523 * Math.pow(2, s / 12), t + i * 0.11, 0.12, 2.2)); break;
      case 'pipe': this.osc('sine', 300 + Math.random() * 40, t, 0.08, 0.02, this.sfx); break;
      case 'sprinkle': for (let i = 0; i < 4; i++) this.osc('sine', 2000 + Math.random() * 2000, t + i * 0.02, 0.06, 0.03, this.sfx); break;
      case 'oven': this.noiseBurst(t, 1.4, 0.1, 400, 0.5, 'lowpass'); this.bell(1760, t + 1.2, 0.1, 1.2); break;
      case 'unlock': [0, 7, 12].forEach((s, i) => this.bell(659 * Math.pow(2, s / 12), t + i * 0.09, 0.1, 2)); break;
      case 'towerbell': this.bell(hz(opt.note || 60), t, opt.v || 0.35, 5); break;
      case 'firework': {
        const n = this.noiseBurst(t, 1.2, 0.35 * (opt.v || 1), 1500, 0.4, 'lowpass');
        n.f.frequency.exponentialRampToValueAtTime(200, t + 1);
        for (let i = 0; i < 8; i++) this.noiseBurst(t + 0.25 + Math.random() * 0.7, 0.05, 0.05, 5000, 2);
        break;
      }
      case 'whoosh': { const n = this.noiseBurst(t, 1.0, 0.18, 300, 0.7, 'bandpass'); n.f.frequency.exponentialRampToValueAtTime(2200, t + 0.9); break; }
      case 'door': this.osc('triangle', 220, t, 0.15, 0.1, this.sfx); this.bell(1568, t + 0.05, 0.05, 1); break;
      case 'meow': { const o = this.osc('sawtooth', 700, t, 0.4, 0.04, this.sfx, 0.05); o.frequency.linearRampToValueAtTime(1000, t + 0.12); o.frequency.linearRampToValueAtTime(600, t + 0.38); break; }
      default: break;
    }
  }
  // Continuous runner hiss scaled by sled speed.
  setSledSpeed(v) {
    if (!this.ctx) return;
    if (!this.hiss) {
      const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.5;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.sfx); src.start();
      this.hiss = { g, f };
    }
    const k = Math.min(1, v / 26);
    this.hiss.g.gain.setTargetAtTime(this.enabled ? k * 0.07 : 0, this.ctx.currentTime, 0.1);
    this.hiss.f.frequency.setTargetAtTime(1200 + k * 2600, this.ctx.currentTime, 0.1);
    this.layers.sleigh = k;
  }
}
