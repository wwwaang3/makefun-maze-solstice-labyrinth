/** Zero-asset offline Web Audio synthesizer for footsteps, Seals, Prism breaches, and Sentinel alerts. */
export class AudioSynth {
  constructor() {
    this.enabled = false;
    this.ctx = null;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) this.ensureContext();
    return this.enabled;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (Ctor) {
        try {
          this.ctx = new Ctor();
        } catch {
          this.ctx = null;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTone(freq, duration, type = 'sine', gainPeak = 0.08, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playFootstep() {
    this.playTone(115, 0.06, 'triangle', 0.035);
  }

  playSealAttune() {
    this.playTone(523.25, 0.25, 'sine', 0.08, 0);
    this.playTone(659.25, 0.28, 'sine', 0.07, 0.07);
    this.playTone(783.99, 0.35, 'triangle', 0.08, 0.14);
  }

  playPrismPhase() {
    this.playTone(440, 0.18, 'sine', 0.08, 0);
    this.playTone(880, 0.24, 'triangle', 0.08, 0.05);
    this.playTone(1318.5, 0.3, 'sine', 0.07, 0.1);
  }

  playCompassPing() {
    this.playTone(587.33, 0.22, 'sine', 0.065, 0);
    this.playTone(880, 0.3, 'sine', 0.055, 0.08);
  }

  playEchoCue() {
    this.playTone(220, 0.28, 'sine', 0.04, 0);
    this.playTone(196, 0.32, 'sine', 0.03, 0.12);
  }

  playSluiceLatch() {
    this.playTone(190, 0.14, 'sawtooth', 0.05, 0);
    this.playTone(330, 0.22, 'triangle', 0.06, 0.09);
  }

  playSentinelAlert() {
    this.playTone(185, 0.22, 'sawtooth', 0.08, 0);
    this.playTone(138.6, 0.3, 'sawtooth', 0.07, 0.11);
  }

  playVictoryFanfare() {
    [392, 493.88, 587.33, 783.99].forEach((f, idx) => {
      this.playTone(f, 0.42, 'triangle', 0.085, idx * 0.09);
    });
  }
}
