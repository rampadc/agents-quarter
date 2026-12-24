import type { AudibleWorker } from "./office-audio";

// Each recording gets one spatial channel. A group at the same board mustn't
// multiply the volume by the number of people standing there.
export class RoomCue {
  private buffer?: AudioBuffer;
  private gain: GainNode;
  private pan: StereoPannerNode;
  private next = 0;
  private owner?: string;
  constructor(
    private context: AudioContext,
    output: GainNode,
    signal: AbortSignal,
  ) {
    this.gain = context.createGain();
    this.gain.gain.value = 0;
    this.pan = context.createStereoPanner();
    this.gain.connect(this.pan).connect(output);
    const url = "/board.wav";
    void fetch(url, { signal })
      .then((response) => {
        if (!response.ok) throw new Error(response.statusText);
        return response.arrayBuffer();
      })
      .then((bytes) => context.decodeAudioData(bytes))
      .then((buffer) => {
        if (!signal.aborted) this.buffer = buffer;
      })
      .catch((error) => {
        if (!signal.aborted) console.warn("Could not load " + url, error);
      });
  }
  update(workers: readonly AudibleWorker[], now: number) {
    if (!this.buffer) return;
    const sources = workers
      .filter((w) => w.writing)
      .sort((a, b) => (b.level ?? 1) - (a.level ?? 1));
    const worker =
      now < this.next
        ? (sources.find((w) => w.id === this.owner) ?? sources[0])
        : (sources.find(
            (w) =>
              w.id !== this.owner &&
              (w.level ?? 1) >= (sources[0].level ?? 1) * 0.65,
          ) ?? sources[0]);
    if (!worker) {
      if (this.owner) this.gain.gain.setTargetAtTime(0, now, 0.045);
      this.owner = undefined;
      return;
    }
    this.gain.gain.setTargetAtTime(
      Math.sqrt(worker.level ?? 1) * 0.36,
      now,
      0.05,
    );
    this.pan.pan.setTargetAtTime(worker.pan ?? 0, now, 0.04);
    if (now < this.next) return;
    const source = this.context.createBufferSource();
    source.buffer = this.buffer;
    const length = 0.85;
    const offset = [0.25, 2.84, 4.92, 6.55][Math.floor(Math.random() * 4)];
    const env = this.context.createGain();
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(1, now + 0.025);
    env.gain.setValueAtTime(1, now + length - 0.055);
    env.gain.linearRampToValueAtTime(0, now + length);
    source.connect(env).connect(this.gain);
    source.start(now, offset, length);
    this.owner = worker.id;
    this.next = now + length + 1.4;
  }
}
