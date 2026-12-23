import Phaser from "phaser";
import { key, type Point } from "../navigation";
import { project, workerOrigins } from "./art";
import { readGuide } from "./guide";
import type { AvatarId } from "./simulation";
import { createWalk, isOpen, nearestOpen, tileOf, type Walk, type WalkMap } from "./walk";
import { roomLayout } from "./world-layout";

type Resident = { id: string; name: string; position: Point };
/** What the visitors need from the room they walk through. */
export interface VisitorHost extends Phaser.Scene {
  readonly workers: readonly Resident[];
  readonly calm: boolean;
  /** Draws a set of poses in the given clothes and returns the prefix of their names. */
  dress(name: string, avatar: AvatarId, clothes: number): string;
  depthAt(point: Point): number;
  select(id: string): void;
}

const reach = 1.6;
const steering: Record<string, Point | undefined> = {
  KeyW: { x: -1, y: -1 }, ArrowUp: { x: -1, y: -1 },
  KeyS: { x: 1, y: 1 }, ArrowDown: { x: 1, y: 1 },
  KeyA: { x: -1, y: 1 }, ArrowLeft: { x: -1, y: 1 },
  KeyD: { x: 1, y: -1 }, ArrowRight: { x: 1, y: -1 },
};
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** You and your companion. They are drawn in the room and never counted among its workers. */
export class Visitors {
  enabled = false;
  private following = true;
  private room = "";
  private map: WalkMap | null = null;
  private walk: Walk | null = null;
  private figures: Array<{ sprite: Phaser.GameObjects.Sprite; prefix: string; last: Point; stillFor: number }> = [];
  private lastKey?: KeyboardEvent;
  private marks!: Phaser.GameObjects.Graphics;
  private notebook?: Phaser.GameObjects.Image;
  private held = new Set<string>();
  /** The worker being walked to, and where they were when the route was made. */
  private visit: { id: string; tile: string } | null = null;
  private prompt = "";
  private farewell: { until: number } | null = null;

  constructor(private readonly host: VisitorHost) {
    this.marks = host.add.graphics();
    host.input.keyboard?.on("keydown", this.onKeyDown, this);
    host.input.keyboard?.on("keyup", (event: KeyboardEvent) => {
      if (this.held.delete(event.code)) this.steer();
    });
    host.game.events.on("blur", this.letGo, this);
    host.game.events.on("room-control", this.onControl, this);
    host.game.events.on("guide-look", this.dressCompanion, this);
    host.events.once("shutdown", () => {
      host.game.events.off("blur", this.letGo, this);
      host.game.events.off("room-control", this.onControl, this);
      host.game.events.off("guide-look", this.dressCompanion, this);
    });
  }

  /** Where the pair stand in this room, so it keeps its floor under them. */
  footprint(room: string): Point[] {
    return this.enabled && room === this.room && this.walk ? [this.walk.visitor, this.walk.companion] : [];
  }

  /** Returns true when this changed anything. */
  setEnabled(enabled: boolean) {
    if (enabled === this.enabled) return false;
    this.enabled = enabled;
    this.letGo();
    this.visit = null;
    this.farewell = null;
    this.marks.clear();
    for (const { sprite } of this.figures) sprite.destroy();
    this.figures = [];
    this.notebook?.destroy();
    this.notebook = undefined;
    if (enabled) {
      if (this.host.textures.exists("notebook")) this.notebook = this.host.add.image(0, 0, "notebook").setOrigin(0.5, 1);
      this.figures = [
        { prefix: this.host.dress("companion", "mara", readGuide().clothes) },
        { prefix: this.host.dress("visitor", "pip", 0xb95327) },
      ].map(({ prefix }) => ({
        prefix,
        sprite: this.host.add.sprite(0, 0, `${prefix}-idle-0`).setOrigin(workerOrigins.x, workerOrigins.y),
        last: { x: 0, y: 0 },
        stillFor: 0,
      }));
      if (this.map) this.enterAt(this.map, roomLayout.entrance);
    }
    this.say("");
    return true;
  }

  private dressCompanion(clothes: number) {
    const [companion] = this.figures;
    if (companion) companion.prefix = this.host.dress("companion", "mara", clothes);
  }

  /** Called whenever the furniture may have changed. A new room is entered from the lift. */
  arrange(room: string, map: WalkMap) {
    const arrived = room !== this.room;
    this.room = room;
    this.map = map;
    if (arrived || !this.walk) {
      this.visit = null;
      this.farewell = null;
      this.enterAt(map, roomLayout.entrance);
    } else if (isOpen(map, tileOf(this.walk.visitor))) this.walk.remap(map);
    else this.enterAt(map, this.walk.visitor);
    if (this.visit) this.walkToWorker(this.visit.id);
  }

  private enterAt(map: WalkMap, point: Point) {
    this.walk = createWalk(map, nearestOpen(map, point));
    this.steer();
  }

  /** Walks to whatever was clicked, or as near as the furniture allows. */
  walkTo(world: Point) {
    if (!this.enabled || !this.walk || !this.map) return;
    const across = (world.x - project(0, 0).x) / (project(1, 0).x - project(0, 0).x);
    const down = (world.y - project(0, 0).y) / (project(1, 0).y - project(0, 0).y);
    const tile = tileOf({ x: (across + down) / 2 - 0.5, y: (down - across) / 2 - 0.5 });
    if (tile.x < -1 || tile.y < -1 || tile.x > this.map.width || tile.y > this.map.height) return;
    this.visit = null;
    this.go(nearestOpen(this.map, tile, this.walk.visitor));
  }

  walkToWorker(id: string) {
    const worker = this.host.workers.find((resident) => resident.id === id);
    if (!this.enabled || !worker || !this.walk || !this.map) return;
    this.visit = { id, tile: key(tileOf(worker.position)) };
    this.go(nearestOpen(this.map, tileOf(worker.position), this.walk.visitor));
  }

  private go(tile: Point) {
    if (!this.walk?.goTo(tile)) {
      this.visit = null;
      return;
    }
    // With reduced motion the pair arrive at once.
    if (this.host.calm) this.walk.step(30);
  }

  private steer() {
    let x = 0;
    let y = 0;
    for (const code of this.held) {
      x += steering[code]!.x;
      y += steering[code]!.y;
    }
    if (this.held.size) this.visit = null;
    this.walk?.steer(Math.sign(x) as -1 | 0 | 1, Math.sign(y) as -1 | 0 | 1);
  }

  /** Releases the walking keys. A trip to a worker carries on behind an open panel. */
  private letGo() {
    if (!this.held.size) return;
    if (!this.held.size) return;
    this.held.clear();
    this.steer();
  }

  private onKeyDown(event: KeyboardEvent) {
    if (!this.enabled) return;
    // macOS sends no keyup for a letter released while Command is down.
    if (event.metaKey || event.ctrlKey || event.altKey) return this.letGo();
    if (event.target instanceof HTMLElement && event.target.closest("input,textarea,select,button")) return;
    if (steering[event.code]) {
      event.preventDefault();
      if (event.repeat) return;
      this.held.add(event.code);
      this.steer();
    } else if (event.repeat || event === this.lastKey) return;
    // Phaser hands over a key twice when another one arrives in the same frame.
    this.lastKey = event;
    if (event.code === "Enter") this.offer()?.accept();
    else if (event.code === "KeyC") this.following = !this.following;
  }

  private onControl(command: string) {
    if (command.startsWith("walk:")) this.walkToWorker(command.slice(5));
  }

  private nearby() {
    if (!this.walk) return null;
    const { visitor } = this.walk;
    return this.host.workers
      .filter((worker) => distance(worker.position, visitor) <= reach)
      .sort((a, b) => distance(a.position, visitor) - distance(b.position, visitor))[0] ?? null;
  }
  private get atLift() {
    return Boolean(this.walk && distance(this.walk.visitor, roomLayout.entrance) < 0.8);
  }
  /** What Enter would do here. */
  private offer(): { text: string; accept: () => void } | null {
    if (this.atLift)
      return { text: "Enter: take the lift", accept: () => this.host.game.events.emit("room-control", "tower") };
    const worker = this.nearby();
    return worker && { text: `Enter: see what ${worker.name} is doing`, accept: () => this.host.select(worker.id) };
  }

  update(seconds: number) {
    if (!this.enabled || !this.walk || !this.map) return;
    if (!this.host.input.enabled) this.letGo();
    this.keepVisit();
    this.walk.step(seconds);
    if (!this.walk.walking) this.visit = null;
    this.draw(seconds);
    if (this.farewell && this.host.time.now > this.farewell.until) this.farewell = null;
    this.say(this.farewell ? "They have left this floor" : this.offer()?.text ?? "Click or hold W A S D to walk");
  }

  /** Follows the worker by identity. Whoever sits in their old seat is never mistaken for them. */
  private keepVisit() {
    if (!this.visit || !this.walk) return;
    const worker = this.host.workers.find(({ id }) => id === this.visit!.id);
    if (!worker) {
      this.farewell = { until: this.host.time.now + 4000 };
      this.visit = null;
      this.walk.steer(0, 0);
    } else if (key(tileOf(worker.position)) !== this.visit.tile) this.walkToWorker(worker.id);
  }

  private draw(seconds: number) {
    this.marks.clear();
    const { visitor, companion } = this.walk!;
    this.figures.forEach((figure, index) => {
      const place = index ? visitor : companion;
      const { sprite, prefix, last } = figure;
      sprite.setVisible(index === 1 || this.following);
      const anchor = { x: place.x + 0.5, y: place.y + 0.5 };
      const at = project(anchor.x, anchor.y);
      const across = place.x - place.y - (last.x - last.y);
      figure.stillFor = distance(place, last) > 0.002 ? 0 : figure.stillFor + seconds;
      figure.last = { ...place };
      sprite.setPosition(Math.round(at.x), Math.round(at.y)).setDepth(this.host.depthAt(anchor) + 2);
      if (Math.abs(across) > 0.002) sprite.setFlipX(across < 0);
      sprite.play(`${prefix}-${figure.stillFor < 0.1 ? "walk" : "idle"}`, true);
      if (this.host.calm) sprite.anims.pause();
      if (!index) this.notebook?.setVisible(sprite.visible).setPosition(sprite.x + (sprite.flipX ? -7 : 7), sprite.y - 17).setDepth(sprite.depth + 0.5);
      if (!sprite.visible) return;
      this.marks.setDepth(1).lineStyle(2, index ? 0xe07a45 : 0x8fb594, 1).strokeEllipse(at.x, at.y, 26, 13);
    });
  }

  private say(prompt: string) {
    if (!this.enabled) prompt = "";
    if (prompt === this.prompt) return;
    this.prompt = prompt;
    this.host.game.events.emit("room-prompt", prompt);
  }

  snapshot() {
    if (!this.enabled || !this.walk) return null;
    const { visitor, companion, walking } = this.walk;
    return { visitor: { ...visitor }, companion: { ...companion }, walking, following: this.following, prompt: this.prompt };
  }
}
