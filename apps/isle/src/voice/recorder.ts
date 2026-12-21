// Records the microphone through the page (the way the Camera card already uses the webcam), so Isle needs no audio
// crate. The stream exists only while you talk: macOS shows its mic dot for exactly that long.
import { WAV_RATE, resample, rms } from "./wav";

export interface Take { samples: Float32Array; seconds: number }
export const MAX_SECONDS = 60;

export class Recorder {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: ScriptProcessorNode | null = null;
  private chunks: Float32Array[] = [];
  private rate = 48000;
  /** Smoothed input level 0..1, for the bars in the pill. */
  level = 0;
  onLevel: ((l: number) => void) | null = null;
  onLimit: (() => void) | null = null;

  async start(deviceId?: string): Promise<void> {
    this.chunks = []; this.level = 0;
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } });
    this.ctx = new AudioContext();
    this.rate = this.ctx.sampleRate;
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.node = this.ctx.createScriptProcessor(2048, 1, 1);
    let total = 0;
    this.node.onaudioprocess = (e) => {
      const d = new Float32Array(e.inputBuffer.getChannelData(0));
      this.chunks.push(d); total += d.length;
      const r = Math.min(1, rms(d) * 7);
      this.level = r > this.level ? r : this.level * 0.82 + r * 0.18;
      this.onLevel?.(this.level);
      if (total / this.rate >= MAX_SECONDS) this.onLimit?.();
    };
    src.connect(this.node); this.node.connect(this.ctx.destination); // output stays silent: nothing is written to it
  }

  /** Stop, free the microphone, and hand back what was heard. */
  async stop(): Promise<Take> {
    const rate = this.rate, parts = this.chunks;
    this.chunks = [];
    this.node?.disconnect(); this.node = null;
    this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null;
    await this.ctx?.close().catch(() => {}); this.ctx = null;
    const n = parts.reduce((a, c) => a + c.length, 0), all = new Float32Array(n);
    let o = 0; for (const c of parts) { all.set(c, o); o += c.length; }
    const samples = resample(all, rate, WAV_RATE);
    this.level = 0;
    return { samples, seconds: samples.length / WAV_RATE };
  }

  cancel() { void this.stop(); }
}
