import type Phaser from "phaser";
import { project } from "./art";
import { buildNightArt, clockAt, dayRoom, liftAt, paintNight, roomArt, roomOutline, type Pool } from "./night-art";
import { chooseGestures, hourAt, isLive, lampLit, lastSeen, pairKey, phaseAt, type Gesture, type Light, type Phase } from "./office-hours";
import { roomWidth, workerNotice } from "./simulation";
import { observedConversations, type OfficeState, type ScopedWorker } from "./world-layout";
import type { Point } from "../navigation";

export type Seat = { id: string; worker: ScopedWorker; anchor: Point; far: boolean; depth: number; alpha: number };
/** What the late shift needs from the room it lights. */
export interface AtmosphereHost extends Phaser.Scene {
  readonly elapsed: number;
  readonly connection: boolean;
  readonly lively: boolean;
  readonly roomExtent: number;
  occupiedSeats(): Seat[];
  /** Where a worker's hands are, or null when they cannot be seen. */
  hands(id: string): Point | null;
  /** Swaps in the room drawn for daylight, or puts the usual one back. */
  dressRoom(texture: string | null): void;
}
type Desk = { lamp: Phaser.GameObjects.Image; seen: Phaser.GameObjects.Text };
const gestureTime = 2.4;
const aboveRoom = 400;
const aboveNight = 498;

/** Time of day, lamps and shared coffees. All of it goes when Tower view is off, and none of it is recorded. */
export class Atmosphere {
  private light: Light | null = null;
  private phase: Phase = "dusk";
  private fixtures: Phaser.GameObjects.GameObject[] = [];
  private clock!: Phaser.GameObjects.Graphics;
  private night!: Phaser.GameObjects.Image;
  private desks = new Map<string, Desk>();
  private cans: Phaser.GameObjects.Image[] = [];
  private gestures: Gesture[] = [];
  private rested = new Map<string, number>();
  private painted = "";
  private told = "";

  constructor(private readonly host: AtmosphereHost) {}

  /** Null puts the office back as it was. */
  setLight(light: Light | null) {
    if (light === this.light) return;
    const wasOn = this.light !== null;
    this.light = light;
    this.told = "";
    if (light && !wasOn) this.open();
    if (!light) this.close();
  }

  private open() {
    const { add, textures } = this.host;
    buildNightArt(this.host);
    if (!textures.exists("night")) textures.createCanvas("night", roomArt.width, roomArt.height);
    this.clock = add.graphics().setDepth(2);
    this.night = add.image(0, 0, "night").setOrigin(0).setDepth(aboveRoom);
    this.cans = Array.from({ length: 4 }, () => add.image(0, 0, "coffee-can").setOrigin(0.5, 1).setDepth(aboveNight).setVisible(false));
    this.fixtures = [this.clock, this.night, ...this.cans, add.image(liftAt.x, liftAt.y, "lift-doors").setOrigin(0.5, 80 / 96).setDepth(2)];
  }

  private close() {
    for (const fixture of this.fixtures) fixture.destroy();
    for (const id of [...this.desks.keys()]) this.clearDesk(id);
    this.fixtures = [];
    this.gestures = [];
    this.painted = "";
    this.host.dressRoom(null);
  }

  private clearDesk(id: string) {
    const desk = this.desks.get(id);
    desk?.lamp.destroy();
    desk?.seen.destroy();
    this.desks.delete(id);
  }

  /** Offers newly reported exchanges to be acted out. Older ones arriving late are left alone. */
  greet(before: OfficeState["events"], after: OfficeState["events"], records: ReadonlyMap<string, ScopedWorker>) {
    if (!this.light || !this.host.lively || !after) return;
    const { elapsed, connection } = this.host;
    const now = performance.now() / 1000;
    const exchanges = after.filter(({ type }) => type !== "subagent.completed");
    const known = observedConversations([], exchanges, records).map(pairKey);
    const live = exchanges.filter(({ occurredAt }) => occurredAt && isLive({ occurredAt }, Date.now()));
    // Coffee is for people who have worked together before.
    const pairs = observedConversations(before, live, records).filter((ids) => known.filter((key) => key === pairKey(ids)).length > 1);
    const chosen = chooseGestures(pairs, {
      playing: this.gestures, rested: this.rested, elapsed, now, lasts: gestureTime,
      busy: (id) => !connection || !this.host.hands(id) || records.get(id)!.status === "disconnected" || workerNotice(records.get(id)!) === "attention",
    });
    for (const gesture of chosen) this.rested.set(pairKey(gesture.ids), now);
    this.gestures = [...this.gestures.filter(({ until }) => until > elapsed), ...chosen];
  }

  update() {
    if (!this.light) return;
    const { host } = this;
    const hour = hourAt(this.light, new Date());
    const minute = `${Math.round(hour * 60)}:${host.roomExtent}`;
    if (minute !== this.told) {
      this.told = minute;
      this.phase = phaseAt(hour);
      this.drawClock(hour);
      host.dressRoom(this.phase === "day" ? dayRoom(host.roomExtent) : null);
    }
    this.lightDesks();
    this.shareCoffee();
  }

  private drawClock(hour: number) {
    const { x, y } = clockAt(this.host.roomExtent);
    const hand = (turn: number, length: number, width: number, color: number) =>
      this.clock.lineStyle(width, color).lineBetween(x, y, x + Math.sin(turn * Math.PI * 2) * length, y - Math.cos(turn * Math.PI * 2) * length);
    this.clock.clear().fillStyle(0x2c2027).fillCircle(x, y, 8).fillStyle(0xf6f1df).fillCircle(x, y, 6.5);
    hand((hour % 12) / 12, 3.5, 2, 0x2c2027);
    hand(hour % 1, 5.5, 1, 0xb95327);
  }

  private lightDesks() {
    const { host, phase } = this;
    const seats = host.occupiedSeats();
    const present = new Set(seats.map(({ id }) => id));
    for (const id of [...this.desks.keys()]) if (!present.has(id)) this.clearDesk(id);
    const pools: Pool[] = [{ x: liftAt.x + 20, y: liftAt.y + 14, reach: 74, warm: true }, { x: project(0.5, 6.5).x, y: project(0.5, 6.5).y + 8, reach: 70, warm: false }];
    for (const { id, worker, anchor, far, depth, alpha } of seats) {
      const at = project(anchor.x, anchor.y);
      const spot = far ? { x: at.x - 19, y: at.y - 40 } : { x: at.x + 20, y: at.y - 16 };
      const desk = this.desks.get(id) ?? this.addDesk(id);
      const lit = lampLit(worker, host.connection);
      desk.lamp.setTexture(lit ? "desk-lamp-lit" : "desk-lamp").setPosition(spot.x, spot.y).setDepth(depth + 0.05).setAlpha(alpha);
      const stale = worker.status === "disconnected" && worker.lastObservedAt;
      desk.seen.setVisible(Boolean(stale) && alpha === 1).setPosition(at.x, at.y - 58);
      if (stale) desk.seen.setText(lastSeen(stale, new Date()));
      if (lit && alpha > 0.5) pools.push({ x: spot.x, y: spot.y + 4, reach: 96, warm: true });
    }
    const signature = JSON.stringify([phase, host.roomExtent, pools]);
    if (signature === this.painted) return;
    this.painted = signature;
    this.night.setVisible(phase === "night");
    if (phase !== "night") return;
    const room = host.textures.get(host.roomExtent === roomWidth ? "room" : `room-${host.roomExtent}`).getSourceImage() as HTMLCanvasElement;
    paintNight(host.textures.get("night") as Phaser.Textures.CanvasTexture, roomOutline(room), host.roomExtent, pools);
  }

  private addDesk(id: string): Desk {
    const { add } = this.host;
    const desk = {
      lamp: add.image(0, 0, "desk-lamp").setOrigin(0.5, 28 / 32),
      seen: add.text(0, 0, "", { fontFamily: "ui-monospace, Menlo, Consolas, monospace", fontSize: "9px", color: "#f6f1df", backgroundColor: "#14212a", padding: { x: 3, y: 1 }, resolution: 3 })
        .setOrigin(0.5).setDepth(aboveNight),
    };
    this.desks.set(id, desk);
    return desk;
  }

  private shareCoffee() {
    const { host } = this;
    if (!host.lively) this.gestures = [];
    this.gestures = this.gestures.filter(({ until }) => until > host.elapsed);
    const lifted = this.gestures.flatMap(({ ids, until }) => ids.map((id) => ({ hands: host.hands(id), left: until - host.elapsed })));
    this.cans.forEach((can, index) => {
      const place = lifted[index];
      can.setVisible(Boolean(place?.hands));
      if (!place?.hands) return;
      const raise = Math.sin(Math.PI * (1 - place.left / gestureTime));
      can.setPosition(Math.round(place.hands.x), Math.round(place.hands.y - raise * 7));
    });
  }

  snapshot() {
    if (!this.light) return null;
    return {
      light: this.light, phase: this.phase, dark: this.night.visible,
      lamps: [...this.desks].filter(([, { lamp }]) => lamp.texture.key === "desk-lamp-lit").map(([id]) => id),
      lastSeen: [...this.desks].flatMap(([, { seen }]) => (seen.visible ? [seen.text] : [])),
      gestures: this.gestures.map(({ ids }) => ids),
      cans: this.cans.filter(({ visible }) => visible).length,
    };
  }
}
