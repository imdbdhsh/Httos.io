import type { AudioSettings } from '../types/game.ts';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private settings: AudioSettings = { masterEnabled: true, sfxVolume: 0.55, musicVolume: 0.25 };
  private musicTimer: number | null = null;
  private musicStep = 0;

  public updateSettings(next: AudioSettings): void {
    this.settings = { ...next };
    if (!next.masterEnabled || next.musicVolume <= 0.01) {
      this.stopMusic();
    }
  }

  private ensureCtx(): AudioContext | null {
    if (!this.settings.masterEnabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playSfx(
    _event: 'shoot' | 'heavy_shoot' | 'hit' | 'shape_break' | 'level_up' | 'evolve' | 'death' | 'boss_spawn' | 'boss_defeat' | 'ui_click',
    _weight = 1,
  ): void {
    // Sound effects removed per user request.
  }

  public startMusic(): void {
    if (!this.settings.masterEnabled || this.settings.musicVolume <= 0.01) return;
    if (this.musicTimer !== null || typeof window === 'undefined') return;

    const notes = [130.81, 164.81, 196.0, 246.94, 196.0, 164.81, 146.83, 196.0];
    this.musicTimer = window.setInterval(() => {
      if (!this.settings.masterEnabled || this.settings.musicVolume <= 0.01) return;
      const ctx = this.ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[this.musicStep % notes.length], now);
      this.musicStep++;
      const v = this.settings.musicVolume * 0.06;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(v, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.58);
    }, 620);
  }

  public stopMusic(): void {
    if (this.musicTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const soundEngine = new SoundEngine();
