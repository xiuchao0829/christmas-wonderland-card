/**
 * Pure-Code Web Audio Fairy-Tale Christmas Music Box & Spatial Micro-SFX Synthesizer:
 * Zero external MP3 downloads; gentle celesta/music-box harmonics fade in on first interaction,
 * paired with soft snow-step shimmer, star-perch wind-chime, Polaroid paper flip, and tree-hang arpeggio.
 */
class MusicBoxAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private started = false;
  private loopTimer: number | null = null;
  private noteIndex = 0;
  private lastStepSoundTime = 0;
  private treeLightingUntil = 0;

  // Dreamy winter music-box waltz motif (F major / D minor pentatonic celesta voicing in Hz)
  private readonly melody: Array<{ freq: number; harmony?: number; dur: number }> = [
    { freq: 523.25, harmony: 349.23, dur: 0.75 }, // C5 + F4
    { freq: 659.25, dur: 0.75 }, // E5
    { freq: 587.33, dur: 0.75 }, // D5
    { freq: 523.25, harmony: 261.63, dur: 0.75 }, // C5 + C4
    { freq: 698.46, dur: 0.75 }, // F5
    { freq: 659.25, harmony: 329.63, dur: 0.75 }, // E5 + E4
    { freq: 587.33, dur: 1.45 }, // D5
    { freq: 440.0, harmony: 293.66, dur: 0.75 }, // A4 + D4
    { freq: 523.25, dur: 0.75 }, // C5
    { freq: 659.25, dur: 0.75 }, // E5
    { freq: 587.33, harmony: 349.23, dur: 0.75 }, // D5 + F4
    { freq: 523.25, dur: 0.75 }, // C5
    { freq: 440.0, dur: 0.75 }, // A4
    { freq: 392.0, harmony: 261.63, dur: 1.5 }, // G4 + C4
    { freq: 523.25, harmony: 349.23, dur: 0.75 }, // C5 + F4
    { freq: 698.46, dur: 0.75 }, // F5
    { freq: 783.99, dur: 0.75 }, // G5
    { freq: 880.0, harmony: 440.0, dur: 1.1 }, // A5 + A4
    { freq: 783.99, dur: 0.75 }, // G5
    { freq: 698.46, harmony: 349.23, dur: 1.65 }, // F5 + F4
  ];

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.34;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlockAndStart(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.started) return;
    this.started = true;
    this.scheduleNextMelodyNote();
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    const ctx = this.ensureContext();
    if (ctx && this.masterGain) {
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0.0001 : 0.34, now, 0.08);
    }
    if (!this.muted && !this.started) {
      this.unlockAndStart();
    }
    return this.muted;
  }

  private playMusicBoxTine(freq: number, gainLevel: number, decaySec: number, delaySec = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || this.muted) return;
    const t0 = ctx.currentTime + delaySec;

    // Fundamental sine + delicate bell 3rd-overtone ping
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const env = ctx.createGain();
    const overEnv = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.996, t0);

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gainLevel, t0 + 0.014);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + decaySec);

    overEnv.gain.setValueAtTime(0.0001, t0);
    overEnv.gain.linearRampToValueAtTime(gainLevel * 0.16, t0 + 0.008);
    overEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.min(0.24, decaySec * 0.25));

    osc.connect(env);
    overtone.connect(overEnv);
    env.connect(this.masterGain);
    overEnv.connect(this.masterGain);

    osc.start(t0);
    overtone.start(t0);
    osc.stop(t0 + decaySec + 0.05);
    overtone.stop(t0 + Math.min(0.3, decaySec));
  }

  private scheduleNextMelodyNote = (): void => {
    if (!this.started) return;
    const item = this.melody[this.noteIndex % this.melody.length];
    this.noteIndex++;

    if (!this.muted && this.ctx?.state === 'running') {
      const level = this.ctx.currentTime < this.treeLightingUntil ? 0.034 : 0.11;
      this.playMusicBoxTine(item.freq, level, 2.2, 0);
      if (item.harmony) {
        this.playMusicBoxTine(item.harmony, level * 0.5, 2.5, 0.03);
      }
    }

    this.loopTimer = window.setTimeout(this.scheduleNextMelodyNote, item.dur * 1000);
  };

  /** Soft crystalline stardust + muffled snow crunch when gliding forward */
  playTravelShimmer(speedNorm: number): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    if (this.ctx.currentTime < this.treeLightingUntil) return;
    const now = performance.now();
    if (now - this.lastStepSoundTime < 340 || speedNorm < 0.12) return;
    this.lastStepSoundTime = now;

    const pentatonic = [1046.5, 1174.66, 1318.51, 1396.91, 1567.98];
    const f = pentatonic[Math.floor(Math.random() * pentatonic.length)];
    this.playMusicBoxTine(f, 0.032 * Math.min(1, speedNorm), 0.55, 0);
  }

  /** Gentle bell chime when Guiding Star lands on a vignette */
  playStarPerchChime(): void {
    this.ensureContext();
    if (this.muted) return;
    this.playMusicBoxTine(880, 0.075, 1.1, 0);
    this.playMusicBoxTine(1318.51, 0.065, 1.3, 0.09);
  }

  /** Warm cardstock paper flip + gentle chime when flipping a Polaroid card */
  playCardFlip(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;

    // Short filtered white-noise swish simulating thick Polaroid cardstock
    const len = Math.floor(ctx.sampleRate * 0.085);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      ch[i] = (Math.random() * 2 - 1) * env * 0.25;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1450;
    filter.Q.value = 1.4;

    const g = ctx.createGain();
    g.gain.value = 0.22;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start();

    this.playMusicBoxTine(1046.5, 0.045, 0.65, 0.03);
  }

  /** F major, opening from a soft fifth into the higher bells as the crown lights up. */
  playTreeLighting(): void {
    // Animation events cannot unlock mobile audio. Don't queue a delayed chime on resume.
    const ctx = this.ctx;
    if (this.muted || ctx?.state !== 'running' || ctx.currentTime < this.treeLightingUntil) return;
    this.treeLightingUntil = ctx.currentTime + 2.85;
    this.playMusicBoxTine(349.23, 0.063, 2.85);
    this.playMusicBoxTine(523.25, 0.071, 2.7, 0.12);
    this.playMusicBoxTine(698.46, 0.074, 2.64, 0.27);
    this.playMusicBoxTine(880, 0.061, 2.46, 0.44);
    this.playMusicBoxTine(1046.5, 0.052, 2.29, 0.66);
    this.playMusicBoxTine(1396.91, 0.033, 2.05, 0.92);
  }

  /** Radiant ascending harp/celesta arpeggio when hanging a new wish onto the Giant Wishing Tree */
  playWishHangCelebration(): void {
    const ctx = this.ensureContext();
    if (this.muted || !ctx) return;
    const level = ctx.currentTime < this.treeLightingUntil ? 0.025 : 0.095;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((f, idx) => {
      this.playMusicBoxTine(f, level, 1.9, idx * 0.085);
    });
  }

  dispose(): void {
    this.started = false;
    this.treeLightingUntil = 0;
    if (this.loopTimer !== null) {
      clearTimeout(this.loopTimer);
      this.loopTimer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const musicBoxAudio = new MusicBoxAudioEngine();
