const AUDIO_STORAGE_KEY = 'ashen_survivor_audio_v1';

interface SavedAudioSettings {
  volume: number;
  muted: boolean;
}

export class DarkAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmNodes: AudioNode[] = [];
  private noiseBuffer: AudioBuffer | null = null;
  private bgmStarted = false;
  private bossMode = false;
  private lastRuneSfx = 0;
  private lastHitSfx = 0;
  private lastEnemyHitSfx = 0;
  private lastKillSfx = 0;
  private runeStreak = 0;

  volume = 0.55;
  muted = false;

  constructor() {
    this.loadSettings();
  }

  private loadSettings(): void {
    try {
      const raw = localStorage.getItem(AUDIO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SavedAudioSettings>;
        if (typeof parsed.volume === 'number') this.volume = Math.max(0, Math.min(1, parsed.volume));
        if (typeof parsed.muted === 'boolean') this.muted = parsed.muted;
      }
    } catch {
      // ignore
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify({ volume: this.volume, muted: this.muted }));
    } catch {
      // ignore
    }
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.22;
      this.bgmGain.connect(this.masterGain);

      // 共通ノイズバッファ
      const sampleRate = this.ctx.sampleRate;
      const len = sampleRate * 1.2;
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.bgmStarted) {
      this.startAmbientBgm();
    }
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
    this.saveSettings();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
    this.saveSettings();
  }

  setBossMode(active: boolean): void {
    if (this.bossMode === active) return;
    this.bossMode = active;
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(active ? 0.34 : 0.22, this.ctx.currentTime, 0.8);
    }
  }

  private startAmbientBgm(): void {
    if (!this.ctx || !this.bgmGain || this.bgmStarted) return;
    this.bgmStarted = true;
    const now = this.ctx.currentTime;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.Q.value = 1.6;
    filter.connect(this.bgmGain);

    // 不穏な重低音ドローン（D2, A2, F2 のうねり）
    const freqs = [73.42, 110.0, 87.31, 146.83];
    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = freqs[i];
      osc.detune.value = (i - 1.5) * 6;

      const g = this.ctx.createGain();
      g.gain.value = i === 0 ? 0.26 : i === 1 ? 0.14 : 0.08;
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      this.bgmNodes.push(osc, g);
    }

    // ゆっくりとした呼吸LFO
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 150;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start(now);
    this.bgmNodes.push(lfo, lfoGain);
  }

  playSfx(name: string): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    switch (name) {
      case 'slash':
        this.playFilteredNoise(0.16, 1200, 260, 0.2);
        break;
      case 'blackflame':
        this.playFilteredNoise(0.32, 650, 120, 0.26);
        this.playTone(130, 52, 0.35, 'sawtooth', 0.16);
        break;
      case 'glintstone':
        this.playTone(920, 540, 0.11, 'sine', 0.08);
        this.playTone(1380, 760, 0.09, 'triangle', 0.05);
        break;
      case 'azur':
        this.playTone(620, 1180, 0.22, 'sawtooth', 0.08);
        this.playTone(1240, 880, 0.25, 'sine', 0.09);
        break;
      case 'discus':
        this.playTone(520, 780, 0.2, 'triangle', 0.09);
        this.playTone(1040, 780, 0.25, 'sine', 0.06);
        break;
      case 'bell':
        this.playTone(660, 655, 0.65, 'sine', 0.12);
        this.playTone(1320, 1308, 0.5, 'sine', 0.06);
        break;
      case 'frenzy':
        this.playTone(210, 340, 0.22, 'sawtooth', 0.07);
        break;
      case 'frenzy_boom':
        this.playFilteredNoise(0.35, 900, 140, 0.22);
        this.playTone(160, 48, 0.38, 'sawtooth', 0.16);
        break;
      case 'blood':
        this.playFilteredNoise(0.18, 2200, 450, 0.18);
        this.playTone(260, 95, 0.16, 'triangle', 0.12);
        break;
      case 'rune': {
        if (now - this.lastRuneSfx < 0.055) return;
        if (now - this.lastRuneSfx > 0.42) {
          this.runeStreak = 0;
        } else {
          this.runeStreak = Math.min(11, this.runeStreak + 1);
        }
        this.lastRuneSfx = now;
        const scale = [587.33, 659.25, 739.99, 880, 987.77, 1174.66, 1318.51, 1479.98, 1760, 1975.53, 2349.32, 2637.02];
        const pitch = scale[this.runeStreak];
        this.playTone(pitch, pitch * 1.04, 0.11, 'sine', 0.065);
        break;
      }
      case 'hit': {
        if (now - this.lastEnemyHitSfx < 0.045) return;
        this.lastEnemyHitSfx = now;
        this.playFilteredNoise(0.065, 1600, 480, 0.09);
        this.playTone(210, 95, 0.055, 'triangle', 0.06);
        break;
      }
      case 'crit': {
        if (now - this.lastEnemyHitSfx < 0.045) return;
        this.lastEnemyHitSfx = now;
        this.playTone(1180, 620, 0.14, 'triangle', 0.12);
        this.playFilteredNoise(0.085, 2800, 620, 0.11);
        break;
      }
      case 'kill': {
        if (now - this.lastKillSfx < 0.05) return;
        this.lastKillSfx = now;
        this.playTone(165, 58, 0.11, 'sawtooth', 0.085);
        this.playFilteredNoise(0.11, 950, 180, 0.11);
        break;
      }
      case 'pot_break':
        this.playFilteredNoise(0.18, 2200, 520, 0.22);
        this.playTone(420, 140, 0.12, 'triangle', 0.14);
        break;
      case 'lightning':
        this.playFilteredNoise(0.42, 3200, 140, 0.34);
        this.playTone(180, 38, 0.45, 'sawtooth', 0.24);
        break;
      case 'fever':
        this.playArpeggio([293.66, 440, 587.33, 739.99, 880, 1174.66], 0.065, 0.55, 0.14);
        break;
      case 'hurt': {
        if (now - this.lastHitSfx < 0.12) return;
        this.lastHitSfx = now;
        this.playTone(135, 42, 0.22, 'sawtooth', 0.24);
        this.playFilteredNoise(0.14, 520, 110, 0.2);
        break;
      }
      case 'down':
        this.playTone(190, 58, 0.9, 'sawtooth', 0.22);
        this.playTone(120, 45, 1.1, 'triangle', 0.2);
        break;
      case 'revive':
        this.playChord([293.66, 440, 587.33, 739.99], 0.9, 'sine', 0.11);
        break;
      case 'level_up':
        this.playChord([293.66, 440, 587.33], 1.15, 'triangle', 0.12);
        this.playTone(880, 875, 1.4, 'sine', 0.08);
        break;
      case 'chest':
      case 'evolve':
        this.playArpeggio([293.66, 369.99, 440, 587.33, 739.99, 880], 0.09, 0.8, 0.12);
        break;
      case 'boss_spawn':
        this.playTone(98, 46, 1.8, 'sawtooth', 0.26);
        this.playTone(146.83, 73.42, 1.7, 'triangle', 0.18);
        break;
      case 'boss_slam':
        this.playFilteredNoise(0.45, 500, 70, 0.34);
        this.playTone(115, 32, 0.55, 'sine', 0.32);
        break;
      case 'defeat':
        this.playChord([110, 116.54, 155.56], 2.8, 'sawtooth', 0.16);
        break;
      case 'victory':
        this.playChord([146.83, 220, 293.66, 369.99, 440, 587.33], 3.2, 'triangle', 0.12);
        break;
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(volume, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  private playFilteredNoise(
    duration: number,
    startFreq: number,
    endFreq: number,
    volume: number
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    filter.Q.value = 1.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(volume, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.04);
  }

  private playChord(freqs: number[], duration: number, type: OscillatorType, vol: number): void {
    const per = vol / Math.sqrt(freqs.length);
    for (const f of freqs) {
      this.playTone(f, f * 0.996, duration, type, per);
    }
  }

  private playArpeggio(freqs: number[], stepSec: number, noteDur: number, vol: number): void {
    if (!this.ctx || !this.masterGain) return;
    freqs.forEach((f, idx) => {
      window.setTimeout(() => {
        this.playTone(f, f, noteDur, 'triangle', vol);
      }, idx * stepSec * 1000);
    });
  }
}
