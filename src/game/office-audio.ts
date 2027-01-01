import { RoomCue } from "./room-cues";
import { roomWidth, type PreviewWorker } from "./simulation";

export type AudibleWorker = Pick<PreviewWorker, "id" | "pose" | "position" | "status"> & {level?: number; pan?: number; talking?: boolean; writing?: boolean};

function isMurmuring(worker: AudibleWorker, workers: readonly AudibleWorker[], talkingIds?: ReadonlySet<string>) {
  if (talkingIds) return talkingIds.has(worker.id);
  if (worker.talking !== undefined) return worker.talking;
  if (worker.status !== "collaborating" && worker.status !== "delegating") return false;
  return workers.some((other) => other.id !== worker.id &&
    Math.hypot(other.position.x - worker.position.x, other.position.y - worker.position.y) <= 2.25);
}

export function getOfficeAudioActivity(
  workers: readonly AudibleWorker[],
  talkingIds?: ReadonlySet<string>,
) {
  return {
    typing: workers.filter((worker) => worker.pose === "type"),
    walking: workers.filter((worker) => worker.pose === "walk"),
    murmuring: workers.filter((worker) => isMurmuring(worker, workers, talkingIds)),
  };
}

const effects = {
  typing: { interval: 0.13, jitter: 0.23, duration: 0.038, frequency: 2450, gain: 0.22 },
  walking: { interval: 0.29, jitter: 0.19, duration: 0.105, frequency: 240, gain: 0.32 },
};
type Effect = keyof typeof effects;
const effectNames = Object.keys(effects) as Effect[];
const vowelFormants = [[420, 1500], [690, 1220], [380, 1050], [530, 1800]];

function stereoPan(context: AudioContext, x: number) {
  const pan = context.createStereoPanner();
  pan.pan.value = Math.max(-0.55, Math.min(0.55, (x / (roomWidth - 1) * 2 - 1) * 0.55));
  return pan;
}

type AudioSession = {
  context: AudioContext;
  noise: AudioBuffer;
  master: GainNode;
  indoor: GainNode;
  city?: GainNode;
  board?: RoomCue;
  pending: AbortController;
  ready: Promise<boolean>;
};

export class OfficeAudio {
  constructor(private readonly ambience?: string, private readonly exterior?: string) {}
  private outside = true;

  setOutside(outside: boolean) {
    if (this.outside === outside) return;
    this.outside = outside;
    const session = this.session;
    if (!session?.city) return;
    const now = session.context.currentTime;
    for (const bus of [session.city, session.indoor]) {
      const gain = bus.gain;
      const current = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(current, now);
      gain.linearRampToValueAtTime(Number((bus === session.city) === outside), now + 1);
    }
  }

  private session: AudioSession | undefined;
  private disposed = false;
  private audible = false;
  private occupied = false;
  private paused = false;
  private nextUpdate = 0;
  private nextSound: Record<Effect, number> = { typing: 0, walking: 0 };
  private voiceEnds: number[] = [];
  private nextMurmur = 0;
  private lastSpeaker: string | undefined;
  private murmur: OscillatorNode | undefined;

  get running() {
    return this.session?.context.state === "running";
  }

  resumeIfInterrupted() {
    const context = this.session?.context;
    if (context && context.state !== "running" && context.state !== "closed")
      void context.resume().catch(() => {});
  }

  enable(mobile = false): Promise<boolean> {
    if (this.disposed || typeof AudioContext === "undefined") return Promise.resolve(false);
    if (this.session) return this.session.ready;

    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      const master = context.createGain();
      master.gain.value = 0;
      master.connect(context.destination);
      const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

      const audioContext = context;
      const pending = new AbortController();
      const city = this.exterior ? context.createGain() : undefined;
      const indoor = city ? context.createGain() : master;
      if (city) {
        city.gain.value = Number(this.outside);
        indoor.gain.value = Number(!this.outside);
        city.connect(master);
        indoor.connect(master);
      }
      // Both loops keep their place while the camera travels between views.
      async function loop(url: string, bus: GainNode) {
        try {
          const response = await fetch(url, {signal: pending.signal});
          if (!response.ok) throw new Error(response.statusText);
          const buffer = await audioContext.decodeAudioData(await response.arrayBuffer());
          if (pending.signal.aborted) return;
          const source = audioContext.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          source.connect(bus);
          source.start();
          return true;
        } catch (error) {
          if (!pending.signal.aborted) console.warn("Could not load ambience", url, error);
          return false;
        }
      }
      let activeLoop: Promise<boolean | undefined> | undefined;
      if (this.ambience) {
        const officeLoop = loop(this.ambience, indoor);
        const cityLoop = city && this.exterior ? loop(this.exterior, city) : undefined;
        if (mobile) activeLoop = this.outside && cityLoop ? cityLoop : officeLoop;
      } else {
        const fan = context.createBufferSource();
        fan.buffer = noise;
        fan.loop = true;
        const filter = context.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 315;
        const level = context.createGain();
        level.gain.value = 0.16;
        fan.connect(filter).connect(level).connect(master);
        fan.start();

      }
      const cancelled = new Promise<boolean>((resolve) => {
        pending.signal.addEventListener("abort", () => resolve(false), { once: true });
      });
      const resumed = context.resume().then(() => {
        if (this.session?.context !== audioContext) return false;
        this.syncAudibility();
        return true;
      }).catch(() => {
        if (this.session?.context === audioContext) this.disable();
        return false;
      });
      const started = activeLoop
        ? Promise.all([resumed, activeLoop]).then(([ok, loaded]) =>
            ok && !!loaded && audioContext.state === "running")
        : resumed;
      const ready = Promise.race([started, cancelled]);
      const board = city ? new RoomCue(context, indoor, pending.signal) : undefined;
      this.session = { context, noise, master, indoor, city, board, pending, ready };
      document.addEventListener("visibilitychange", this.syncAudibility);
      return ready;
    } catch {
      if (context && context.state !== "closed") void context.close().catch(() => {});
      return Promise.resolve(false);
    }
  }

  disable() {
    const session = this.session;
    if (!session) return;
    this.session = undefined;
    session.pending.abort();
    this.audible = false;
    this.occupied = false;
    this.nextUpdate = 0;
    for (const effect of effectNames) this.nextSound[effect] = 0;
    this.voiceEnds = [];
    this.stopMurmur();
    document.removeEventListener("visibilitychange", this.syncAudibility);
    session.master.disconnect();
    if (session.context.state !== "closed") void session.context.close().catch(() => {});
  }

  update(workers: readonly AudibleWorker[], paused: boolean, talkingIds?: ReadonlySet<string>) {
    const session = this.session;
    if (!session) return;
    this.occupied = !!this.ambience || workers.length > 0;
    this.paused = paused;
    this.syncAudibility();
    if (!this.audible || session.context.state !== "running") return;
    const now = session.context.currentTime;
    this.updateConversation(session, workers, talkingIds, now);
    if (now < this.nextUpdate) return;
    this.nextUpdate = now + 0.05;
    session.board?.update(workers, now);
    this.voiceEnds = this.voiceEnds.filter((end) => end > now);

    for (const effect of effectNames) {
      if (now < this.nextSound[effect] || this.voiceEnds.length >= 3 || (effect === "typing" && !session.city && this.murmur)) continue;
      const candidates = workers.filter((worker) => worker.pose === (effect === "typing" ? "type" : "walk"));
      if (!candidates.length) continue;
      const sound = effects[effect];
      const worker = candidates[Math.floor(Math.random() * candidates.length)];
      this.play(session, effect, worker.position.x, now, worker.level, worker.pan);
      this.nextSound[effect] = now + sound.interval / Math.min(candidates.length, 2) + Math.random() * sound.jitter;
    }
  }

  dispose() {
    this.disposed = true;
    this.disable();
  }

  private syncAudibility = () => {
    if (!this.session) return;
    const audible = this.occupied && !this.paused && !document.hidden;
    if (this.audible === audible) return;
    this.audible = audible;
    const { context, master } = this.session;
    master.gain.cancelScheduledValues(context.currentTime);
    if (audible) master.gain.setTargetAtTime(0.28, context.currentTime, 0.025);
    else {
      master.gain.setValueAtTime(0, context.currentTime);
      this.stopMurmur();
    }
  };

  private stopMurmur() {
    this.murmur?.stop();
    this.murmur = undefined;
    this.lastSpeaker = undefined;
    this.nextMurmur = 0;
  }

  private updateConversation(
    session: AudioSession,
    workers: readonly AudibleWorker[],
    talkingIds: ReadonlySet<string> | undefined,
    now: number,
  ) {
    const speakers = talkingIds?.size === 0 ? [] : workers.filter((worker) => isMurmuring(worker, workers, talkingIds));
    if (this.lastSpeaker && !speakers.some(({ id }) => id === this.lastSpeaker)) this.stopMurmur();
    if (!speakers.length || now < this.nextMurmur) return;
    const alternatives = speakers.filter(({ id }) => id !== this.lastSpeaker);
    const candidates = alternatives.length ? alternatives : speakers;
    const speaker = candidates[Math.floor(Math.random() * candidates.length)];
    this.lastSpeaker = speaker.id;
    this.playMurmur(session, speaker, now);
  }

  private playMurmur({ context, indoor }: AudioSession, speaker: AudibleWorker, now: number) {
    const source = context.createOscillator();
    source.type = "sawtooth";
    const formants = [context.createBiquadFilter(), context.createBiquadFilter()];
    const envelope = context.createGain();
    envelope.gain.value = 0;
    const pan = stereoPan(context, speaker.position.x);
    if (speaker.pan !== undefined) pan.pan.value = speaker.pan;
    const volume = Math.sqrt(speaker.level ?? 1);
    for (const filter of formants) {
      filter.type = "bandpass";
      filter.Q.value = 3.4;
      source.connect(filter).connect(envelope);
    }
    envelope.connect(pan).connect(indoor);

    const basePitch = 114 + Math.random() * 77;
    const syllables = 3 + Math.floor(Math.random() * 2);
    let end = now;
    for (let i = 0; i < syllables; i++) {
      const at = end;
      const length = 0.10 + Math.random() * 0.065;
      const pitch = basePitch * (0.91 + Math.random() * 0.2);
      const vowel = vowelFormants[Math.floor(Math.random() * vowelFormants.length)];
      source.frequency.setValueAtTime(pitch, at);
      source.frequency.linearRampToValueAtTime(pitch * (i === syllables - 1 ? 0.8 : 1.12), at + length);
      formants.forEach((filter, index) => filter.frequency.setValueAtTime(vowel[index], at));
      envelope.gain.setValueAtTime(0.0001, at);
      envelope.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * (0.35 + Math.random() * 0.17)), at + 0.025);
      envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
      end += length + 0.027;
    }

    source.onended = () => {
      if (this.murmur === source) this.murmur = undefined;
      source.disconnect();
      for (const filter of formants) filter.disconnect();
      envelope.disconnect();
      pan.disconnect();
    };
    source.start(now);
    source.stop(end);
    this.murmur = source;
    this.nextMurmur = end + 0.13 + Math.random() * 0.2;
  }

  private play({ context, noise, indoor }: AudioSession, effect: Effect, x: number, now: number, level = 1, balance?: number) {
    const sound = effects[effect];
    const duration = sound.duration * (0.82 + Math.random() * 0.36);
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = sound.frequency * (0.77 + Math.random() * 0.46);
    filter.Q.value = 0.7;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0001, level * sound.gain * (0.7 + Math.random() * 0.3)), now + 0.003);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    const pan = stereoPan(context, x);
    if (balance !== undefined) pan.pan.value = balance;
    source.connect(filter).connect(envelope).connect(pan).connect(indoor);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      envelope.disconnect();
      pan.disconnect();
    };
    source.start(now, Math.random(), duration);
    this.voiceEnds.push(now + duration);
  }
}
