// Zero-budget WebAudio SFX (Real Chess quiet cues vs Physics Chess comic impact/topple)
class SoundEngine {
  constructor() { this.muted = false; this.ctx = null; }
  ensure() {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== "undefined") {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    return this.ctx;
  }
  tone(freq, dur = 0.08, type = "sine", gain = 0.12) {
    const c = this.ensure();
    if (!c) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g); g.connect(c.destination);
    o.start(); o.stop(c.currentTime + dur);
  }
  playMove() { this.tone(420, 0.05, "triangle", 0.09); }
  playCapture() { this.tone(240, 0.09, "sawtooth", 0.11); }
  playCheck() { this.tone(660, 0.12, "sine", 0.12); setTimeout(() => this.tone(880, 0.12, "sine", 0.1), 70); }
  playStrike() { this.tone(180, 0.11, "sawtooth", 0.15); }
  playTopple() { this.tone(130, 0.14, "square", 0.12); setTimeout(() => this.tone(95, 0.16, "triangle", 0.14), 60); }
  playRevive() { this.tone(523, 0.08, "sine", 0.12); setTimeout(() => this.tone(784, 0.14, "sine", 0.12), 80); }
}
export const sfx = new SoundEngine();
