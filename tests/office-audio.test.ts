import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { getOfficeAudioActivity, OfficeAudio } from "../src/game/office-audio";
import { createWorkers } from "../src/game/simulation";

test("office sounds follow worker poses and visible talking signals", () => {
  const [mara, pip] = createWorkers();
  mara.status = "collaborating";
  pip.pose = "walk";

  assert.deepEqual(getOfficeAudioActivity([mara, pip]), {
    typing: [mara],
    walking: [pip],
    murmuring: [],
  });
  pip.position = { x: mara.position.x + 1, y: mara.position.y };
  assert.deepEqual(getOfficeAudioActivity([mara, pip]).murmuring, [mara]);
  assert.deepEqual(getOfficeAudioActivity([mara]).murmuring, []);
  assert.deepEqual(getOfficeAudioActivity([mara, pip], new Set()).murmuring, []);
  assert.deepEqual(getOfficeAudioActivity([mara, pip], new Set([pip.id])).murmuring, [pip]);
});

function mockBrowserAudio(t: TestContext) {
  class FakeAudioParam {
    value = 0;
    values: number[] = [];
    cancelScheduledValues() {}
    setValueAtTime(value: number) {
      this.value = value;
      this.values.push(value);
    }
    setTargetAtTime(value: number) { this.setValueAtTime(value); }
    exponentialRampToValueAtTime(value: number) { this.setValueAtTime(value); }
    linearRampToValueAtTime(value: number) { this.setValueAtTime(value); }
  }

  class FakeAudioNode {
    gain = new FakeAudioParam();
    frequency = new FakeAudioParam();
    Q = new FakeAudioParam();
    pan = new FakeAudioParam();
    type = "";
    starts: (number | undefined)[] = [];
    stops: (number | undefined)[] = [];
    onended?: () => void;
    connect(next: FakeAudioNode) { return next; }
    disconnect() {}
    start(time?: number) { this.starts.push(time); }
    stop(time?: number) { this.stops.push(time); }
  }

  const contexts: FakeAudioContext[] = [];
  class FakeAudioContext {
    state = "suspended";
    sampleRate = 8000;
    currentTime = 0;
    destination = new FakeAudioNode();
    gains: FakeAudioNode[] = [];
    filters: FakeAudioNode[] = [];
    panners: FakeAudioNode[] = [];
    oscillators: FakeAudioNode[] = [];
    finishResume!: () => void;

    constructor() { contexts.push(this); }
    createGain() {
      const node = new FakeAudioNode();
      this.gains.push(node);
      return node;
    }
    createBufferSource() { return new FakeAudioNode(); }
    createBiquadFilter() {
      const node = new FakeAudioNode();
      this.filters.push(node);
      return node;
    }
    createStereoPanner() {
      const node = new FakeAudioNode();
      this.panners.push(node);
      return node;
    }
    createOscillator() {
      const node = new FakeAudioNode();
      this.oscillators.push(node);
      return node;
    }
    createBuffer(_channels: number, length: number) {
      return { getChannelData: () => new Float32Array(length) };
    }
    resume() {
      return new Promise<void>((resolve) => {
        this.finishResume = () => {
          if (this.state !== "closed") this.state = "running";
          resolve();
        };
      });
    }
    async close() { this.state = "closed"; }
  }

  const page = Object.assign(new EventTarget(), { hidden: false });
  const browserGlobals = { AudioContext: FakeAudioContext, document: page };
  for (const [key, value] of Object.entries(browserGlobals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  return { contexts, page };
}

test("disabling or disposing audio invalidates an in-flight resume", async (t) => {
  const { contexts } = mockBrowserAudio(t);
  const audio = new OfficeAudio();
  const first = audio.enable();
  assert.equal(audio.enable(), first);
  audio.disable();
  assert.equal(await first, false);
  assert.equal(contexts[0].state, "closed");

  const second = audio.enable();
  contexts[0].finishResume();
  contexts[1].finishResume();
  assert.equal(await second, true);
  assert.equal(contexts[1].state, "running");
  audio.disable();

  const third = audio.enable();
  audio.dispose();
  assert.equal(await third, false);
  assert.equal(contexts[2].state, "closed");
  assert.equal(await audio.enable(), false);
});

test("conversation starts a pitched burst immediately, alternates speakers, and mutes on pause or hide", async (t) => {
  const { contexts, page } = mockBrowserAudio(t);
  const audio = new OfficeAudio();
  const enabled = audio.enable();
  const context = contexts[0];
  context.finishResume();
  assert.equal(await enabled, true);

  const workers = createWorkers();
  const talking = new Set(workers.map(({ id }) => id));
  audio.update(workers, false, new Set());
  assert.equal(context.oscillators.length, 0);

  context.currentTime = 0.01;
  audio.update(workers, false, talking);
  const first = context.oscillators[0];
  assert.deepEqual(first.starts, [0.01]);
  assert.equal(first.type, "sawtooth");
  assert.ok(first.frequency.values.length >= 6);
  assert.ok(new Set(first.frequency.values).size > 1);
  const formants = context.filters.filter((filter) => filter.Q.value === 3.4);
  assert.equal(formants.length, 2);
  assert.ok(formants.every((filter) => filter.type === "bandpass" && filter.frequency.values.length >= 3));
  const firstPan = context.panners.at(-1)!.pan.value;
  context.currentTime = 0.02;
  audio.update(workers, false, talking);
  assert.equal(context.oscillators.length, 1);

  first.onended?.();
  context.currentTime = 1.2;
  audio.update(workers, false, talking);
  const second = context.oscillators[1];
  assert.deepEqual(second.starts, [1.2]);
  assert.notEqual(context.panners.at(-1)!.pan.value, firstPan);

  const master = context.gains[0].gain;
  assert.ok(master.value > 0);
  audio.update(workers, true, talking);
  assert.equal(master.value, 0);
  assert.equal(second.stops.at(-1), undefined);
  assert.equal(context.oscillators.length, 2);

  audio.update(workers, false, talking);
  const third = context.oscillators[2];
  assert.ok(master.value > 0);
  page.hidden = true;
  page.dispatchEvent(new Event("visibilitychange"));
  assert.equal(master.value, 0);
  assert.equal(third.stops.at(-1), undefined);
  context.currentTime = 2.4;
  audio.update(workers, false, talking);
  assert.equal(context.oscillators.length, 3);

  page.hidden = false;
  page.dispatchEvent(new Event("visibilitychange"));
  audio.update(workers, false, talking);
  audio.update(workers, false, new Set());
  assert.equal(context.oscillators.length, 4);
  assert.equal(context.oscillators[3].stops.at(-1), undefined);
  audio.dispose();
});

test("Spatial conversation uses Classic chatter and stops when out of range", async (t) => {
  const { contexts } = mockBrowserAudio(t);
  t.mock.method(globalThis, "fetch", () => new Promise(() => {}));
  const audio = new OfficeAudio("/office-ac.wav", "/city-air.wav");
  audio.setOutside(false);
  const enabled = audio.enable();
  const context = contexts[0];
  context.finishResume();
  assert.ok(await enabled);
  const speaker = { ...createWorkers()[0], pose: "idle" as const, talking: true, pan: -0.72, level: 0.25 };
  audio.update([speaker], false);
  assert.equal(context.oscillators[0].type, "sawtooth");
  assert.equal(context.panners.at(-1)?.pan.value, -0.72);
  assert.ok(Math.max(...context.gains.at(-1)!.gain.values) <= 0.26);
  audio.update([], false);
  assert.equal(context.oscillators[0].stops.at(-1), undefined);
  audio.dispose();
});
