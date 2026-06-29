export type ThereminConfig = {
  minFrequencyHz: number;
  maxFrequencyHz: number;
  waveform: OscillatorType;
};

const MAX_OUTPUT_GAIN = 0.25;
const PITCH_SMOOTHING_SECONDS = 0.03;
const VOLUME_SMOOTHING_SECONDS = 0.05;
const FADE_OUT_SECONDS = 0.1;
const SILENCE_GAIN = 0.0001;

export class ThereminAudio {
  private context: AudioContext | null = null;
  private oscillator: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private config: ThereminConfig;
  private muted = false;
  private controlActive = false;
  private targetVolume = 0;
  private currentFrequencyHz: number;

  constructor(config: ThereminConfig) {
    this.config = config;
    this.currentFrequencyHz = config.minFrequencyHz;
  }

  get started(): boolean {
    return this.context !== null;
  }

  async start(): Promise<void> {
    if (!this.context) {
      this.context = new AudioContext();
      this.gain = this.context.createGain();
      this.gain.gain.setValueAtTime(SILENCE_GAIN, this.context.currentTime);
      this.gain.connect(this.context.destination);
      this.createOscillator();
    }

    if (this.context.state !== "running") {
      await this.context.resume();
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGain(this.controlActive ? this.targetVolume : 0, VOLUME_SMOOTHING_SECONDS);
  }

  setControlActive(controlActive: boolean): void {
    this.controlActive = controlActive;
    const smoothing = controlActive ? VOLUME_SMOOTHING_SECONDS : FADE_OUT_SECONDS;
    this.applyGain(controlActive ? this.targetVolume : 0, smoothing);
  }

  updateConfig(config: ThereminConfig): void {
    this.config = config;
    if (this.oscillator) {
      this.oscillator.type = config.waveform;
    }
    this.updateFrequency(this.currentFrequencyHz);
  }

  updateSound(frequencyHz: number, volume: number): void {
    this.currentFrequencyHz = frequencyHz;
    this.targetVolume = Math.max(0, Math.min(1, volume));
    this.updateFrequency(frequencyHz);
    this.applyGain(this.controlActive ? this.targetVolume : 0, VOLUME_SMOOTHING_SECONDS);
  }

  private createOscillator(): void {
    if (!this.context || !this.gain) {
      return;
    }

    this.oscillator = this.context.createOscillator();
    this.oscillator.type = this.config.waveform;
    this.oscillator.frequency.setValueAtTime(this.currentFrequencyHz, this.context.currentTime);
    this.oscillator.connect(this.gain);
    this.oscillator.start();
  }

  private updateFrequency(frequencyHz: number): void {
    if (!this.context || !this.oscillator) {
      return;
    }

    const now = this.context.currentTime;
    const safeFrequency = Math.max(1, frequencyHz);
    this.oscillator.frequency.cancelScheduledValues(now);
    this.oscillator.frequency.setTargetAtTime(safeFrequency, now, PITCH_SMOOTHING_SECONDS);
  }

  private applyGain(volume: number, smoothingSeconds: number): void {
    if (!this.context || !this.gain) {
      return;
    }

    const now = this.context.currentTime;
    const targetGain = this.muted ? SILENCE_GAIN : Math.max(SILENCE_GAIN, volume * MAX_OUTPUT_GAIN);
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setTargetAtTime(targetGain, now, smoothingSeconds);
  }
}
