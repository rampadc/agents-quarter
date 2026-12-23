import Phaser from "phaser";
import { Movement, type Point } from "../navigation";
import { buildArt, project, propOrigins, workerOrigins } from "./art";
import {
  displayWorkerState,
  roomHeight,
  roomWidth,
  seatedWorkerPoses,
  shouldExitOffice,
  stepWorkers,
  wasWorkFinished,
  workerNotice,
  workerPoses,
  type AvatarId,
  type PreviewWorker,
} from "./simulation";
import { Atmosphere, type Seat } from "./atmosphere";
import type { Light } from "./office-hours";
import { Visitors } from "./visitors";
import {
  fixedFurnishings,
  observedConversations,
  planningTiles,
  resolveRoom,
  roomLayout,
  roomNavigation,
  roomWidthFor,
  RoomSeats,
  walkingMap,
  type OfficeState,
  type ScopedWorker,
  type SeatFacing,
} from "./world-layout";

const poses = workerPoses;
const seatedFacings = ["front", "back"] as const;
const avatarPoses = [
  ...poses.map((pose) => ({ pose, texture: pose, facing: null })),
  ...seatedFacings.flatMap((facing) =>
    seatedWorkerPoses.map((pose) => ({ pose, texture: `${facing}-${pose}`, facing }))),
];
const groundDepth = ({ x, y }: Point) => 100 + (x + y - 1) * 10;
const completionPause = 4;
const packingTime = 1.4;
const roomBuildTime = 0.65;
const conversationTime = 2.8;
const classColors = {
  principal: 0x9f727c,
  specialist: 0x77869b,
  associate: 0x6b93aa,
  grunt: 0xb08b59,
  unknown: 0x8d8093,
};
const reasoningPips: Record<string, number> = {
  none: 0,
  minimal: 1,
  low: 2,
  medium: 3,
  high: 4,
  xhigh: 5,
  "extra high": 5,
  max: 5,
};
const skinColors = [
  0xd89b72, 0xb88162, 0x9e6048, 0xe8ad76, 0x7b4938, 0xcb8e69, 0xedb396,
  0x98665b,
];
const hairColors = [
  0x543f39, 0x3f2c36, 0x7e5037, 0xa67550, 0x57474e, 0x423739, 0x9d8d80,
  0x874a36,
];
const wearShades = [0.88, 1, 1.1, 0.8, 1.18, 0.95, 1.05, 1.25];
const originalColors = {
  mara: [
    [0x985844, 0xc58a67, 0xe6aa7c],
    [0x3f2a34, 0x71505a, 0x855d66],
    [0xad5a5e, 0xe28977, 0x713e52],
  ],
  pip: [
    [0xc48559, 0xe8ad76, 0xffd39a],
    [0x5d3c34, 0x996347],
    [0x547891, 0x83a6b3, 0x344c68, 0x466986, 0x668fa5, 0x789dad, 0x344d67],
  ],
};
type Accessory = "glasses" | "coat" | "headset" | "badge";
const classAccessory: Record<keyof typeof classColors, Accessory | null> = {
  principal: "glasses",
  specialist: "coat",
  associate: "headset",
  grunt: "badge",
  unknown: null,
};
function roleAccessory(role: string): Accessory | null {
  if (/research|analys/i.test(role)) return "coat";
  if (/review|architect/i.test(role)) return "glasses";
  if (/coordinat|delegat|collaborat/i.test(role)) return "headset";
  if (/test|tool|engineer/i.test(role)) return "badge";
  return null;
}

function drawUniform(
  context: CanvasRenderingContext2D,
  pose: (typeof poses)[number],
  frame: number,
  accessories: readonly Accessory[],
  rank: number,
  seated: boolean,
) {
  const moving = !seated && (pose === "walk" || pose === "carry");
  const bob = seated || pose === "type" ? 5 : moving && frame % 2 === 1 ? -1 : 0;
  const look = pose === "idle" ? [0, -1, 1, 0][frame] : pose === "type" ? 1 : 0;
  if (accessories.includes("coat")) {
    context.fillStyle = "#ddd0c3";
    context.fillRect(20, 31 + bob, 2, 2);
    context.fillRect(21, 33 + bob, 2, 2);
    context.fillRect(22, 35 + bob, 2, 3);
    context.fillRect(29, 32 + bob, 2, 2);
    context.fillRect(28, 34 + bob, 2, 2);
  }
  if (accessories.includes("headset")) {
    context.fillStyle = "#3c3445";
    context.fillRect(13, 19 + bob, 3, 6);
    context.fillRect(16, 24 + bob, 2, 2);
    context.fillRect(18, 25 + bob, 3, 1);
    context.fillStyle = "#b2a6a3";
    context.fillRect(13, 20 + bob, 1, 3);
  }
  if (accessories.includes("glasses")) {
    context.fillStyle = "#4e3b45";
    for (const x of [23 + look, 31 + look]) {
      context.fillRect(x, 19 + bob, 6, 1);
      context.fillRect(x, 20 + bob, 1, 3);
      context.fillRect(x + 5, 20 + bob, 1, 3);
      context.fillRect(x + 1, 23 + bob, 4, 1);
    }
    context.fillRect(29 + look, 21 + bob, 2, 1);
  }
  if (accessories.includes("badge")) {
    context.fillStyle = "#d7ac7c";
    context.fillRect(17, 35 + bob, 4, 3);
    context.fillStyle = "#6f5260";
    context.fillRect(18, 36 + bob, 2, 1);
  }
  context.fillStyle = "#f1c784";
  for (let pip = 0; pip < rank; pip++)
    context.fillRect(19 + pip * 2, 41 + bob, 1, 1);
}
const channels = (color: number) => [
  (color >> 16) & 255,
  (color >> 8) & 255,
  color & 255,
];
function paletteShift(base: number, source: number, target: number) {
  const from = channels(source),
    to = channels(target);
  return channels(base).map((channel, index) =>
    Phaser.Math.Clamp(channel - from[index] + to[index], 16, 255),
  );
}

type RoomSnapshot = {
  state: OfficeState;
  scopeId: string | null;
  projectId?: string | null;
  lobby?: boolean;
  connection?: boolean;
};
type Actor = {
  worker: PreviewWorker;
  movement: Movement;
  arrivesAt: number;
  buildAt: number;
  reservation: NonNullable<ReturnType<RoomSeats["get"]>>;
  atBoard: boolean;
  talkingFrom: number;
  talkingUntil: number;
  departure?: { readyAt: number; packAt?: number; leaveAt?: number };
};

type Workstation = {
  desk: Phaser.GameObjects.Image;
  origin: Point;
  seats: Map<string, {
    actor: Actor;
    equipment: Phaser.GameObjects.Image;
    chair: Phaser.GameObjects.Image;
  }>;
};

export class OfficeScene extends Phaser.Scene {
  workers: PreviewWorker[] = [];
  sprites = new Map<string, Phaser.GameObjects.Sprite>();
  paused = false;
  speed = 1;
  mode: "demo" | "real" = "real";
  connection = false;
  roomName = "Waiting for observations";
  observation: OfficeState | null = null;
  selectedProjectId: string | null = null;
  roomScopeId: string | null = null;
  roomPage = 0;
  pageCount = 1;
  roomPopulation = this.workers.length;
  elapsed = 0;
  selected: string | null = null;
  /** Where the worker card ends on screen. It opens from the top left. */
  card = { right: 0, bottom: 0 };
  userZoom = 1;
  fitZoom = 1;
  private ring!: Phaser.GameObjects.Graphics;
  private marker = new Map<string, Phaser.GameObjects.Graphics>();
  private notices = new Map<string, Phaser.GameObjects.Image>();
  private speechBubbles = new Map<string, Phaser.GameObjects.Image>();
  private desks = new Map<number, Workstation>();
  private roomFloor!: Phaser.GameObjects.Image;
  private previousFloor?: Phaser.GameObjects.Image;
  private previousExtent = 0;
  private buildRoomAt = 0;
  private extent = roomWidthFor([]);
  private fixedProps: Array<{ minWidth: number; image: Phaser.GameObjects.Image }> = [];
  private live = false;
  private ambient = true;
  private reducedMotion = false;
  private theme: "office" | "workshop" = "office";
  private reservations = new Map<string, RoomSeats>();
  private seats = new RoomSeats();
  private records = new Map<string, ScopedWorker>();
  private actors = new Map<string, Actor>();
  private avatarTextures = new Set<string>();
  private catalogueTextures = new Set<string>();
  private nextArrival = 0;
  private roomSignature = "";
  private visitors!: Visitors;
  private atmosphere!: Atmosphere;
  private roomTexture: string | null = null;
  private dragStart?: { x: number; y: number; sx: number; sy: number };
  constructor() {
    super("office");
  }
  create() {
    if (!this.textures.exists("room")) buildArt(this);
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.ambient = !this.reducedMotion;
    this.cameras.main.setRoundPixels(true);
    if (!this.textures.exists("office-background-dots")) {
      const pattern = document.createElement("canvas");
      pattern.width = 48;
      pattern.height = 48;
      const context = pattern.getContext("2d")!;
      context.fillStyle = "#87828d";
      context.fillRect(12, 0, 1, 1);
      context.fillRect(36, 24, 1, 1);
      this.textures.addCanvas("office-background-dots", pattern);
    }
    this.add
      .tileSprite(354, 210, 3500, 2500, "office-background-dots")
      .setAlpha(0.055)
      .setDepth(-100);
    this.roomFloor = this.add.image(0, 0, this.floorTexture()).setOrigin(0).setDepth(0);
    this.fixedProps = fixedFurnishings.map(({ type, x, y }) => ({
      minWidth: x + 1,
      image: this.addProp(type, { x: x + 0.5, y: y + 0.5 }),
    }));
    this.updateFloor();
    for (const w of this.workers) {
      this.prepareAvatar(w);
      this.addWorker(w);
    }
    this.ring = this.add.graphics();
    this.input.setDefaultCursor("grab");
    this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      if (p.y < 95 || p.y > this.scale.height - 100) return;
      this.dragStart = {
        x: p.x,
        y: p.y,
        sx: this.cameras.main.scrollX,
        sy: this.cameras.main.scrollY,
      };
    });
    this.input.on("pointermove", (p: Phaser.Input.Pointer) => {
      if (!p.isDown || !this.dragStart) return;
      const c = this.cameras.main;
      c.scrollX = this.dragStart.sx - (p.x - this.dragStart.x) / c.zoom;
      c.scrollY = this.dragStart.sy - (p.y - this.dragStart.y) / c.zoom;
    });
    this.visitors = new Visitors(this);
    this.atmosphere = new Atmosphere(this);
    this.input.on("pointerup", (p: Phaser.Input.Pointer, under: unknown[]) => {
      if (!under.length && this.dragStart && this.isClick()) this.visitors.walkTo({ x: p.worldX, y: p.worldY });
      this.time.delayedCall(1, () => (this.dragStart = undefined));
    });
    this.input.on(
      "wheel",
      (_p: unknown, _o: unknown, _dx: number, dy: number) =>
        this.zoom(dy > 0 ? -0.12 : 0.12),
    );
    this.game.events.on("room-control", this.control, this);
    this.game.events.on("office-state", this.onOfficeState, this);
    this.game.events.on("office-connection", this.setConnection, this);
    this.game.events.on("office-focus", this.focusWorker, this);
    this.game.events.on("office-navigation", this.onNavigation, this);
    this.scale.on("resize", this.fit, this);
    this.fit();
    this.scene.launch("hud");
    this.input.keyboard?.on("keydown", (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        (e.target.closest("input,textarea,select,button") ||
          e.target.isContentEditable)
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        this.control("pause");
      } else if (e.code === "KeyF" || e.code === "Digit0") this.control("fit");
      else if (e.code === "Equal") this.control("in");
      else if (e.code === "Minus") this.control("out");
      else if (e.code === "KeyE")
        this.game.events.emit("room-control", "elevator");
      else if (e.code === "KeyT")
        this.game.events.emit("room-control", "tower");
      else if (e.code === "KeyG")
        this.game.events.emit("room-control", "guide");
      else if (e.code === "KeyH") this.game.events.emit("room-control", "hud");
      else if (e.code === "Escape") {
        this.select(null);
        this.game.events.emit("room-control", "escape");
      } else if (e.code === "Digit1") this.focusWorker(this.workers[0]?.id ?? "");
      else if (e.code === "Digit2") this.focusWorker(this.workers[1]?.id ?? "");
      else if (e.code === "PageDown")
        this.game.events.emit("room-control", "project-next");
      else if (e.code === "PageUp")
        this.game.events.emit("room-control", "project-prev");
    });
    this.events.once("shutdown", () => {
      this.game.events.off("room-control", this.control, this);
      this.game.events.off("office-state", this.onOfficeState, this);
      this.game.events.off("office-connection", this.setConnection, this);
      this.game.events.off("office-focus", this.focusWorker, this);
      this.game.events.off("office-navigation", this.onNavigation, this);
      this.scale.off("resize", this.fit, this);
    });
    this.game.events.emit("office-ready");
  }
  private addProp(type: string, anchor: Point) {
    const point = project(anchor.x, anchor.y);
    return this.add
      .image(point.x, point.y, type)
      .setOrigin(propOrigins.x, propOrigins.y)
      .setDepth(groundDepth(anchor));
  }

  private floorTexture() {
    if (this.roomTexture) return `room-day-${this.extent}`;
    return this.extent === roomWidth ? "room" : `room-${this.extent}`;
  }

  private refreshFloor(animate: boolean) {
    const actors = [...this.actors.values()];
    const width = roomWidthFor(
      actors.map(({ reservation }) => reservation.index),
      [...actors.flatMap(({ movement }) => [movement.position, ...movement.path]), ...this.visitors.footprint(this.pageKey)],
    );
    if (width === this.extent && animate) return;
    const oldWidth = this.extent;
    this.extent = width;
    this.previousFloor?.destroy();
    this.previousFloor = undefined;
    if (width > oldWidth && animate && !this.reducedMotion) {
      this.previousFloor = this.roomFloor.setAlpha(1).setDepth(-1);
      this.previousExtent = oldWidth;
      this.roomFloor = this.add.image(0, 0, this.floorTexture()).setOrigin(0).setAlpha(0);
      this.buildRoomAt = this.elapsed;
    } else {
      this.roomFloor.setTexture(this.floorTexture()).setAlpha(1);
    }
    if (width !== oldWidth) {
      const delta = width - oldWidth;
      this.fitZoom = this.roomFitZoom();
      this.cameras.main.setZoom(this.fitZoom * this.userZoom);
      this.cameras.main.scrollX += delta * 12;
      this.cameras.main.scrollY += delta * 6;
    }
    this.updateFloor();
  }

  private updateFloor() {
    const progress = this.previousFloor
      ? Phaser.Math.Clamp((this.elapsed - this.buildRoomAt) / roomBuildTime, 0, 1)
      : 1;
    this.roomFloor.setAlpha(progress);
    for (const { minWidth, image } of this.fixedProps) {
      const visible = minWidth <= this.extent;
      image.setVisible(visible);
      image.setAlpha(visible && this.previousFloor && minWidth > this.previousExtent ? progress : 1);
    }
    if (progress === 1) {
      this.previousFloor?.destroy();
      this.previousFloor = undefined;
    }
  }

  private refreshDesks() {
    const occupied = new Map<number, Actor[]>();
    for (const actor of this.actors.values()) {
      const index = actor.reservation.workstation;
      if (!occupied.has(index)) occupied.set(index, []);
      occupied.get(index)!.push(actor);
    }
    for (const [index, station] of this.desks) {
      const members = occupied.get(index) ?? [];
      for (const [id, { actor, chair, equipment }] of station.seats) {
        if (members.includes(actor)) continue;
        chair.destroy();
        equipment.destroy();
        station.seats.delete(id);
      }
      if (members.length) continue;
      station.desk.destroy();
      this.desks.delete(index);
    }
    for (const [index, members] of occupied) {
      const { islandOrigin } = members[0].reservation.desk;
      const texture = this.theme === "workshop" ? "shared-workbench" : "shared-desk";
      const station = this.desks.get(index) ?? {
        desk: this.addProp(texture, islandOrigin),
        origin: islandOrigin,
        seats: new Map(),
      };
      station.desk.setTexture(texture);
      this.desks.set(index, station);
      for (const actor of members) {
        const { id } = actor.worker;
        const { chairAnchor, equipmentAnchor, facing } = actor.reservation.desk;
        const far = facing === "front";
        const equipmentTexture = far ? "shared-desk-equipment-far" : "shared-desk-equipment";
        const chairTexture = far ? "chair-far" : "chair";
        const props = station.seats.get(id) ?? {
          actor,
          equipment: this.addProp(equipmentTexture, equipmentAnchor),
          chair: this.addProp(chairTexture, chairAnchor),
        };
        props.equipment.setTexture(equipmentTexture)
          .setX(project(equipmentAnchor.x, equipmentAnchor.y).x)
          .setDepth(station.desk.depth + 0.1 + actor.reservation.seat * 0.01);
        props.chair.setTexture(chairTexture)
          .setX(project(chairAnchor.x, chairAnchor.y).x)
          .setDepth(groundDepth(chairAnchor) + (far ? -1 : 3.5));
        station.seats.set(id, props);
      }
    }
    this.updateDesks();
  }

  private updateDesks() {
    const progress = (start: number, duration: number) =>
      Phaser.Math.Clamp((this.elapsed - start) / duration, 0, 1);
    const animate = (image: Phaser.GameObjects.Image, y: number, build: number, away: number) => {
      const alpha = build * (1 - away);
      const rise = this.reducedMotion ? 0 : 9 * (1 - build) + away * 8;
      image.setY(Math.round(y - rise)).setAlpha(alpha).setVisible(alpha > 0);
    };
    for (const { desk, origin, seats } of this.desks.values()) {
      let tableBuild = 0;
      let tableAway = 1;
      for (const { actor, chair, equipment } of seats.values()) {
        const { departure, buildAt, reservation } = actor;
        const { chairAnchor, equipmentAnchor } = reservation.desk;
        const pack = departure?.packAt === undefined ? 0 : progress(departure.packAt, packingTime);
        const away = departure?.leaveAt === undefined ? 0 : progress(departure.leaveAt + 0.45, 0.55);
        const build = (delay: number) => this.reducedMotion ? 1 : progress(buildAt + delay, 0.4);
        tableBuild = Math.max(tableBuild, build(0));
        tableAway = Math.min(tableAway, away);
        animate(chair, project(chairAnchor.x, chairAnchor.y).y, build(0.17), away);
        animate(equipment, project(equipmentAnchor.x, equipmentAnchor.y).y, build(0.37), pack);
      }
      animate(desk, project(origin.x, origin.y).y, tableBuild, tableAway);
    }
  }

  cataloguePortrait(
    workerClass: string,
    rank: string,
    role: string,
    skin = 2,
    hair = 1,
  ): string {
    if (!this.textures.exists("room")) return "";
    const knownClass = Object.hasOwn(classColors, workerClass)
      ? (workerClass as keyof typeof classColors)
      : "unknown";
    const knownRank = Object.hasOwn(reasoningPips, rank) ? rank : "none";
    const worker: PreviewWorker = {
      id: "catalogue",
      name: "",
      role,
      task: "",
      pose: "idle",
      avatarId: "mara",
      portraitKey: "",
      position: roomLayout.entrance,
      path: [],
      phase: 0,
      elapsed: 0,
      metadata: {
        id: "catalogue",
        name: "",
        type: "employee",
        projectId: null,
        status: "idle",
        projectName: null,
        workerClass: knownClass,
        reasoning: knownRank,
        role,
        appearance: {
          seed:
            knownClass === "principal" || knownClass === "specialist" ? 1 : 2,
          skin: Phaser.Math.Clamp(Math.trunc(skin) || 0, 0, 7),
          hair: Phaser.Math.Clamp(Math.trunc(hair) || 0, 0, 7),
          clothing: 1,
          archetype: role,
          palette: [],
        },
      },
    };
    this.prepareAvatar(worker, true);
    return worker.portraitKey;
  }

  private prepareAvatar(worker: PreviewWorker, catalogue = false) {
    let prefix = `worker-${worker.avatarId}`;
    const record = worker.metadata;
    if (record) {
      const seed =
        record.appearance?.seed ??
        [...record.id].reduce(
          (hash, letter) => (Math.imul(hash, 31) + letter.charCodeAt(0)) >>> 0,
          0,
        );
      const skin = record.appearance?.skin ?? seed % skinColors.length;
      const hair = record.appearance?.hair ?? (seed >>> 4) % hairColors.length;
      const clothing =
        record.appearance?.clothing ?? (seed >>> 8) % wearShades.length;
      const color = record.appearance?.palette?.[0];
      const workerClass = record.workerClass ?? "unknown";
      const base =
        color && /^#[\da-f]{6}$/i.test(color)
          ? Number.parseInt(color.slice(1), 16)
          : classColors[workerClass];
      const clothes = channels(base)
        .map((channel) =>
          Math.min(255, Math.round(channel * wearShades[clothing])),
        )
        .reduce((rgb, channel) => (rgb << 8) | channel, 0);
      worker.avatarId =
        record.provider === "demo" &&
        (record.sessionId === "mara" || record.sessionId === "pip")
          ? record.sessionId
          : seed % 2
            ? "mara"
            : "pip";
      const accessories = [
        classAccessory[workerClass],
        roleAccessory(record.role ?? record.appearance?.archetype ?? ""),
      ].filter((item): item is Accessory => Boolean(item));
      const rank =
        reasoningPips[record.reasoning?.toLowerCase() ?? "none"] || 0;
      prefix = `${catalogue ? "catalogue" : "office-avatar"}-${worker.avatarId}-${skin}-${hair}-${clothes.toString(16)}-${accessories.join("-")}-${rank}`;
      const cache = catalogue ? this.catalogueTextures : this.avatarTextures;
      if (!cache.has(prefix)) {
        this.createAvatarTextures(
          prefix,
          worker.avatarId,
          [skinColors[skin], hairColors[hair], clothes],
          accessories,
          rank,
          catalogue,
        );
      }
      cache.delete(prefix);
      cache.add(prefix);
      if (catalogue && cache.size > 30) {
        const oldest = cache.values().next().value!;
        this.textures.remove(`${oldest}-idle-0`);
        cache.delete(oldest);
      }
    }
    worker.portraitKey = `${prefix}-idle-0`;
    if (!catalogue) this.createAvatarAnimations(prefix);
  }

  private createAvatarAnimations(prefix: string) {
    for (const { pose, texture } of avatarPoses) {
      const key = `${prefix}-${texture}`;
      if (this.anims.exists(key)) continue;
      this.anims.create({
        key,
        frames: Array.from({ length: 4 }, (_, i) => ({ key: `${key}-${i}` })),
        frameRate: pose === "walk" || pose === "carry" ? 7 : pose === "idle" ? 2 : 5,
        repeat: -1,
      });
    }
  }

  private createAvatarTextures(
    prefix: string,
    avatarId: AvatarId,
    targets: number[],
    accessories: Accessory[],
    rank: number,
    catalogue: boolean,
  ) {
    const colors = originalColors[avatarId];
    const shades = new Map<number, number[]>();
    for (const [index, group] of colors.entries()) {
      const source = group[index === 0 ? 1 : 0];
      for (const color of group)
        shades.set(color, paletteShift(color, source, targets[index]));
    }
    for (const { pose, texture, facing } of catalogue ? avatarPoses.slice(0, 1) : avatarPoses)
      for (let frame = 0; frame < (catalogue ? 1 : 4); frame++) {
        const canvas = document.createElement("canvas");
        canvas.width = 48;
        canvas.height = 64;
        const context = canvas.getContext("2d")!;
        const original = this.textures
          .get(`worker-${avatarId}-${texture}-${frame}`)
          .getSourceImage() as HTMLCanvasElement;
        context.drawImage(original, 0, 0);
        const image = context.getImageData(0, 0, canvas.width, canvas.height);
        for (let i = 0; i < image.data.length; i += 4) {
          if (image.data[i + 3] !== 255) continue;
          const shade = shades.get(
            (image.data[i] << 16) |
              (image.data[i + 1] << 8) |
              image.data[i + 2],
          );
          if (shade) image.data.set(shade, i);
        }
        context.putImageData(image, 0, 0);
        if (facing !== "back") drawUniform(context, pose, frame, accessories, rank, facing !== null);
        this.textures.addCanvas(`${prefix}-${texture}-${frame}`, canvas);
      }
  }

  private clearUnusedAvatars() {
    const used = new Set(
      this.workers.map(({ portraitKey }) =>
        portraitKey.slice(0, -"-idle-0".length),
      ),
    );
    for (const prefix of this.avatarTextures) {
      if (used.has(prefix)) continue;
      for (const { texture } of avatarPoses) {
        // Removing one by key would leave it listening to the manager for good.
        this.anims.get(`${prefix}-${texture}`)?.destroy();
        for (let frame = 0; frame < 4; frame++)
          this.textures.remove(`${prefix}-${texture}-${frame}`);
      }
      this.avatarTextures.delete(prefix);
    }
  }

  private addWorker(worker: PreviewWorker) {
    const { x, y } = worker.position;
    const point = project(x + 0.5, y + 0.5);
    const sprite = this.add
      .sprite(point.x, point.y, worker.portraitKey)
      .setOrigin(workerOrigins.x, workerOrigins.y)
      .setInteractive(
        new Phaser.Geom.Rectangle(10, 8, 28, 52),
        Phaser.Geom.Rectangle.Contains,
      );
    sprite.on("pointerover", () => {
      this.input.setDefaultCursor("pointer");
      this.game.events.emit("room-hover", worker.name);
    });
    sprite.on("pointerout", () => this.clearHover());
    sprite.on("pointerup", () => {
      if (this.isClick()) this.focusWorker(worker.id);
    });
    this.sprites.set(worker.id, sprite);
    this.marker.set(worker.id, this.add.graphics());
    const notice = this.add.image(point.x, point.y, "notice-attention")
      .setDepth(500).setVisible(false).setInteractive({ useHandCursor: true });
    notice.on("pointerup", () => {
      if (!this.isClick()) return;
      this.focusWorker(worker.id);
      // With Tower on you walk over and read the card first. Its button opens the request.
      if (!this.visitors.enabled) this.game.events.emit("room-control", `inspect:${worker.id}`);
    });
    this.notices.set(worker.id, notice);
    this.speechBubbles.set(worker.id, this.add.image(point.x, point.y, "notice-conversation")
      .setDepth(499).setVisible(false));
    this.playPose(worker);
  }

  private isClick() {
    const pointer = this.input.activePointer;
    return !this.dragStart || Math.hypot(pointer.x - this.dragStart.x, pointer.y - this.dragStart.y) < 5;
  }

  private playPose(worker: PreviewWorker, facing?: SeatFacing) {
    const sprite = this.sprites.get(worker.id)!;
    const animation = `${worker.portraitKey.slice(0, -"-idle-0".length)}-${facing ? `${facing}-` : ""}${worker.pose}`;
    sprite.setFlipX(facing === "front");
    if (sprite.anims.currentAnim?.key !== animation) sprite.play(animation);
    if (this.paused || (worker.pose === "carry" && !worker.path.length) ||
        (!this.ambient && worker.pose !== "walk" && worker.pose !== "carry"))
      sprite.anims.pause();
    else if (sprite.anims.isPaused) sprite.anims.resume();
  }

  private clearHover() {
    this.input.setDefaultCursor("grab");
    this.game.events.emit("room-hover", "");
  }

  private removeWorker(id: string) {
    this.sprites.get(id)?.destroy();
    this.marker.get(id)?.destroy();
    this.notices.get(id)?.destroy();
    this.speechBubbles.get(id)?.destroy();
    this.sprites.delete(id);
    this.marker.delete(id);
    this.notices.delete(id);
    this.speechBubbles.delete(id);
    this.actors.delete(id);
  }

  private onOfficeState({
    state,
    scopeId,
    projectId = null,
    lobby = false,
    connection = true,
  }: RoomSnapshot) {
    this.connection = connection;
    if (lobby) this.applyOffice(state, null, null, true);
    else this.applyOffice(state, scopeId, projectId);
  }

  private setConnection(connected: boolean) {
    this.connection = connected;
    this.notifyRoom();
  }

  applyOffice(
    state: OfficeState,
    scopeId: string | null,
    projectId: string | null = null,
    lobby = false,
  ) {
    const previous = this.observation;
    this.observation = state;
    const projectChanged = projectId !== this.selectedProjectId;
    this.selectedProjectId = projectId;
    if (projectId)
      state = {
        ...state,
        preferences: { ...state.preferences, soloProjectId: projectId },
      };
    if (lobby) state = { ...state, workers: [] };
    const mode = state.preferences?.mode ?? state.mode ?? "real";
    const sameMode = this.live && mode === this.mode;
    let room = resolveRoom(state, scopeId);
    if (!scopeId && !state.preferences?.soloGroupId && sameMode && !projectChanged && room.id !== this.roomScopeId) {
      const priorRoom = resolveRoom(state, this.roomScopeId);
      if (priorRoom.workers.some((worker) => this.actors.has(worker.id) && shouldExitOffice(worker)))
        room = priorRoom;
    }
    const changedRoom =
      projectChanged ||
      !sameMode ||
      room.id !== this.roomScopeId;
    this.live = true;
    this.mode = mode;
    this.ambient = state.preferences?.ambient !== false && !this.reducedMotion;
    this.roomName = lobby ? "Lobby" : room.name;
    this.theme = room.theme;
    this.roomScopeId = room.id;
    this.records = new Map(room.workers.map((worker) => [worker.id, worker]));
    if (changedRoom) {
      this.clearPage();
      const reservationKey = JSON.stringify([mode, room.id, projectId]);
      this.seats = this.reservations.get(reservationKey) ?? new RoomSeats();
      this.reservations.set(reservationKey, this.seats);
      this.roomPage = 0;
    }
    const present = room.workers.filter((worker) => !shouldExitOffice(worker));
    const retained = new Set(present.map(({ id }) => id));
    for (const id of this.actors.keys()) if (this.records.has(id)) retained.add(id);
    this.seats.reconcile(retained);
    const arrivals = new Set<string>();
    const previousIds = new Set(previous?.workers.map(({ id }) => id));
    for (const worker of present) {
      const { id } = worker;
      if (!wasWorkFinished(worker) && !this.seats.get(id) && sameMode && (!changedRoom || !previousIds.has(id)))
        arrivals.add(id);
      this.seats.reserve(id, worker.teamId);
    }
    this.pageCount = this.seats.pageCount;
    if (this.roomPage >= this.pageCount) this.showPage(this.pageCount - 1);
    else this.syncPage(arrivals, !changedRoom || arrivals.size > 0);
    if (sameMode && !changedRoom) {
      this.atmosphere.greet(previous?.events, state.events, this.records);
      for (const [id, otherId] of observedConversations(previous?.events, state.events, this.records)) {
        const actor = this.actors.get(id);
        const other = this.actors.get(otherId);
        if (!actor || !other) continue;
        actor.talkingFrom = other.talkingFrom = Math.max(this.elapsed, actor.arrivesAt, other.arrivesAt);
        actor.talkingUntil = other.talkingUntil = actor.talkingFrom + conversationTime;
      }
    }
  }

  private clearPage() {
    for (const [id, { worker }] of this.actors) {
      if (worker.metadata && shouldExitOffice(worker.metadata)) this.seats.release(id);
      this.removeWorker(id);
    }
    this.workers = [];
    this.nextArrival = this.elapsed;
    this.clearHover();
  }

  private showPage(index: number) {
    const next = Phaser.Math.Clamp(index, 0, this.pageCount - 1);
    if (next === this.roomPage) return;
    this.clearPage();
    this.pageCount = this.seats.pageCount;
    this.roomPage = Math.min(next, this.pageCount - 1);
    this.syncPage(new Set(), false);
  }

  /** Turns to the worker's page, opens their card and sends the visitors over. A later choice replaces the trip. */
  focusWorker(id: string) {
    const reservation = this.seats.get(id);
    if (reservation) this.showPage(reservation.page);
    this.select(id);
    if (!this.visitors.enabled) return;
    if (reservation) this.reveal(reservation.desk.seat);
    this.visitors.walkToWorker(id);
  }

  /** Moves the camera only as far as needed to bring a seat out from under the card and the controls. */
  private reveal(seat: Point) {
    const camera = this.cameras.main;
    const { width, height } = this.scale;
    const narrow = width < 600;
    const spot = project(seat.x + 0.5, seat.y + 0.5);
    const x = (spot.x - camera.scrollX - width / 2) * camera.zoom + width / 2;
    const y = (spot.y - camera.scrollY - height / 2) * camera.zoom + height / 2;
    const clear = narrow
      ? { left: 60, right: width - 60, top: this.card.bottom + 70, bottom: height - 260 }
      : { left: this.card.right + 70, right: width - 70, top: 200, bottom: height - 210 };
    camera.scrollX += (x - Phaser.Math.Clamp(x, clear.left, Math.max(clear.left, clear.right))) / camera.zoom;
    camera.scrollY += (y - Phaser.Math.Clamp(y, clear.top, Math.max(clear.top, clear.bottom))) / camera.zoom;
  }

  private onNavigation({ towerEnabled, light }: { towerEnabled: boolean; light: Light }) {
    this.atmosphere.setLight(towerEnabled ? light : null);
    this.fixedProps.at(-1)!.image.setTexture(towerEnabled ? "drinks-machine" : "bookcase");
    if (this.visitors.setEnabled(towerEnabled) && !towerEnabled) this.syncPage();
  }

  private get pageKey() {
    return JSON.stringify([this.roomScopeId, this.selectedProjectId, this.roomPage]);
  }

  /** Moves the visitors' walls to match the furniture on this page. */
  private arrangeVisitors() {
    const stations = [...this.desks.values()];
    this.visitors.arrange(
      this.pageKey,
      walkingMap(
        this.extent,
        stations.map(({ origin }) => origin),
        stations.flatMap(({ seats }) => [...seats.values()].map(({ actor }) => actor.reservation.desk.seat)),
      ),
    );
  }

  get lively() {
    return this.ambient;
  }
  get roomExtent() {
    return this.extent;
  }
  dressRoom(texture: string | null) {
    if (texture === this.roomTexture) return;
    this.roomTexture = texture;
    this.roomFloor.setTexture(this.floorTexture());
  }
  occupiedSeats(): Seat[] {
    return [...this.desks.values()].flatMap(({ desk, seats }) => [...seats].flatMap(([id, { actor, equipment }]) => {
      const worker = this.records.get(id);
      const { equipmentAnchor: anchor, facing } = actor.reservation.desk;
      return worker ? [{ id, worker, anchor, far: facing === "front", depth: desk.depth + 0.1, alpha: equipment.alpha }] : [];
    }));
  }
  hands(id: string) {
    const sprite = this.sprites.get(id);
    return sprite?.visible && sprite.alpha === 1 ? { x: sprite.x + (sprite.flipX ? -13 : 13), y: sprite.y - 17 } : null;
  }

  get calm() {
    return this.reducedMotion;
  }
  depthAt(point: Point) {
    return groundDepth(point);
  }
  dress(name: string, avatar: AvatarId, clothes: number) {
    const prefix = `visitor-${name}-${clothes.toString(16)}`;
    if (!this.textures.exists(`${prefix}-idle-0`)) {
      this.createAvatarTextures(prefix, avatar, [skinColors[2], hairColors[1], clothes], [], 0, false);
      this.createAvatarAnimations(prefix);
    }
    return prefix;
  }

  private syncPage(arrivals = new Set<string>(), animateRoom = true) {
    for (const id of this.actors.keys()) {
      if (!this.records.has(id) || this.seats.get(id)?.page !== this.roomPage) {
        this.removeWorker(id);
        this.clearHover();
      }
    }
    for (const [id, record] of this.records) {
      const reservation = this.seats.get(id);
      if (!reservation || reservation.page !== this.roomPage) continue;
      const finished = wasWorkFinished(record);
      let actor = this.actors.get(id);
      if (!actor) {
        if (shouldExitOffice(record)) continue;
        const animate = arrivals.has(id) && !this.reducedMotion;
        const movement = new Movement(
          animate ? roomLayout.entrance : reservation.desk.seat,
          3.4,
        );
        const worker: PreviewWorker = {
          id,
          name: record.name,
          role: "",
          task: "",
          status: record.status,
          metadata: record,
          position: movement.position,
          path: movement.path,
          pose: "idle",
          phase: 0,
          elapsed: 0,
          avatarId: "mara",
          portraitKey: "",
        };
        actor = {
          worker,
          movement,
          reservation,
          atBoard: false,
          talkingFrom: 0,
          talkingUntil: 0,
          arrivesAt: animate ? Math.max(this.elapsed, this.nextArrival) : this.elapsed,
          buildAt: -1,
          departure: finished
            ? { readyAt: this.elapsed, packAt: this.elapsed - packingTime }
            : undefined,
        };
        if (animate) {
          actor.buildAt = actor.arrivesAt + 0.25;
          this.nextArrival = actor.arrivesAt + 0.36;
        }
        this.actors.set(id, actor);
      }
      actor.reservation = reservation;
      const { worker } = actor;
      Object.assign(worker, {
        name: record.name,
        role: record.role ?? "",
        task: record.task ?? record.sessionTitle ?? "",
        status: record.status,
        metadata: record,
      });
      if (finished) {
        actor.departure ??= { readyAt: this.elapsed + (record.status === "completed" ? completionPause : 0) };
        if (!shouldExitOffice(record)) actor.departure.leaveAt = undefined;
      } else if (actor.departure) {
        if (actor.departure.packAt !== undefined) actor.buildAt = this.elapsed;
        actor.departure = undefined;
      }
      this.prepareAvatar(worker);
      if (!this.sprites.has(id)) this.addWorker(worker);
    }
    this.workers = Array.from(this.actors.values(), ({ worker }) => worker);
    this.roomPopulation = this.seats.count;
    this.refreshFloor(animateRoom);
    this.routeActors();
    this.refreshDesks();
    this.arrangeVisitors();
    if (this.selected && !this.sprites.has(this.selected)) this.select(null);
    this.notifyRoom();
    this.clearUnusedAvatars();
  }

  private routeActors() {
    const board = planningTiles.filter(({ x }) => x < this.extent);
    for (const actor of this.actors.values()) {
      const { departure, reservation, movement, worker } = actor;
      const seat = reservation.desk.seat;
      actor.atBoard = false;
      if (!departure && worker.metadata && displayWorkerState(worker.metadata) === "Planning") {
        const spot = board.findIndex((point) => this.route(movement, point));
        if (spot !== -1) {
          board.splice(spot, 1);
          actor.atBoard = true;
          continue;
        }
      }
      this.route(movement, departure?.leaveAt !== undefined ? roomLayout.entrance : seat);
    }
  }

  private route(movement: Movement, target: Point) {
    if (movement.target.x === target.x && movement.target.y === target.y &&
      (movement.path.length || this.at(movement.position, target)) &&
      movement.path.every(({ x }) => x < this.extent)) return true;
    return movement.goTo(target, roomNavigation(this.extent));
  }

  private at({ x, y }: Point, target: Point) {
    return x === target.x && y === target.y;
  }

  private seatedFacing(actor?: Actor): SeatFacing | undefined {
    if (!actor || actor.movement.path.length) return;
    const { seat, facing } = actor.reservation.desk;
    if (this.at(actor.movement.position, seat)) return facing;
  }

  private notifyRoom() {
    const signature = JSON.stringify([
      this.mode,
      this.connection,
      this.roomName,
      this.roomScopeId,
      this.roomPage,
      this.pageCount,
      this.roomPopulation,
      this.workers.map(
        ({ id, name, role, task, status, metadata, portraitKey }) => ({
          id,
          name,
          role,
          task,
          status,
          metadata,
          portraitKey,
        }),
      ),
    ]);
    if (this.roomSignature === signature) return;
    this.roomSignature = signature;
    this.game.events.emit("room-change");
  }
  private roomFitZoom() {
    const { width, height } = this.scale;
    const roomSpan = this.extent + roomHeight;
    return Math.max(0.35, Math.min((width - 35) / (32 + roomSpan * 24), (height - 190) / (101 + roomSpan * 12)));
  }

  fit() {
    this.fitZoom = this.roomFitZoom();
    this.userZoom = 1;
    this.cameras.main.setZoom(this.fitZoom).centerOn(330 + (this.extent - roomHeight) * 12, 78 + (this.extent + roomHeight) * 6);
    this.game.events.emit("room-change");
  }
  zoom(delta: number) {
    this.userZoom = Phaser.Math.Clamp(this.userZoom + delta, 0.65, 2.5);
    this.cameras.main.setZoom(this.fitZoom * this.userZoom);
    this.game.events.emit("room-change");
  }
  select(id: string | null) {
    const worker = this.workers.find((w) => w.id === id) ?? null;
    this.selected = worker?.id ?? null;
    this.game.events.emit("room-select", worker);
  }
  control(command: string) {
    if (command === "pause") {
      this.paused = !this.paused;
      for (const s of this.sprites.values())
        this.paused ? s.anims.pause() : s.anims.resume();
    }
    if (command === "speed")
      this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 4 : 1;
    if (command === "fit") this.fit();
    if (command === "in") this.zoom(0.15);
    if (command === "out") this.zoom(-0.15);
    if (command === "page-next") {
      this.showPage(this.roomPage + 1);
      return;
    }
    if (command === "page-prev") {
      this.showPage(this.roomPage - 1);
      return;
    }
    if (command === "fullscreen") {
      this.scale.isFullscreen
        ? this.scale.stopFullscreen()
        : this.scale.startFullscreen();
    }
    if (command === "mara" || command === "pip") this.select(command);
    this.game.events.emit("room-change");
  }
  update(_time: number, delta: number) {
    const dt = Math.min(delta / 1000, 0.1) * this.speed;
    if (!this.paused) {
      this.elapsed += dt;
      if (!this.live) stepWorkers(this.workers, dt);
    }
    if (this.previousFloor) this.updateFloor();
    this.ring?.clear();
    const exited: string[] = [];
    for (const w of this.workers) {
      const s = this.sprites.get(w.id);
      if (!s) continue;
      const actor = this.actors.get(w.id);
      if (actor) {
        const ready = this.elapsed >= actor.arrivesAt || Boolean(actor.departure);
        s.setVisible(ready);
        if (!ready) continue;
        if (!this.paused) actor.movement.step(dt);
        w.position = actor.movement.position;
        w.path = actor.movement.path;
        if (!this.paused) this.updateDeparture(actor);
        if (actor.departure?.leaveAt !== undefined && this.at(w.position, roomLayout.entrance)) {
          exited.push(w.id);
          continue;
        }
        w.pose = this.actorPose(actor);
        const distanceFromDoor = Math.hypot(
          w.position.x - roomLayout.entrance.x,
          w.position.y - roomLayout.entrance.y,
        );
        s.setAlpha(Math.min(1, distanceFromDoor * 2.2 + 0.12));
      }
      const anchor = { x: w.position.x + 0.5, y: w.position.y + 0.5 };
      if (actor) {
        const { seat, chairAnchor } = actor.reservation.desk;
        const distanceToSeat = Math.hypot(w.position.x - seat.x, w.position.y - seat.y);
        anchor.x += Math.max(0, 1 - distanceToSeat) * (chairAnchor.x - seat.x - 0.5);
      }
      const p = project(anchor.x, anchor.y);
      s.setPosition(Math.round(p.x), Math.round(p.y)).setDepth(groundDepth(anchor) + 2);
      s.anims.timeScale = this.speed;
      this.playPose(w, this.seatedFacing(actor));
      if (this.selected === w.id) {
        this.ring.setDepth(s.depth - 1).lineStyle(1, 0xf1c879, 0.9);
        this.ring.strokePoints(
          [
            new Phaser.Math.Vector2(p.x - 13, p.y),
            new Phaser.Math.Vector2(p.x, p.y - 7),
            new Phaser.Math.Vector2(p.x + 13, p.y),
            new Phaser.Math.Vector2(p.x, p.y + 7),
          ],
          true,
        );
      }
      const m = this.marker.get(w.id)!;
      m.clear()
        .setDepth(s.depth + 1)
        .setVisible(true)
        .setAlpha(s.alpha);
      this.drawMarker(m, p.x, p.y, w);
      const bubble = this.notices.get(w.id)!;
      const notice = w.metadata && workerNotice(w.metadata);
      bubble.setVisible(Boolean(notice));
      if (notice) bubble.setTexture(`notice-${notice}`).setPosition(Math.round(p.x + 23), Math.round(p.y - 65));
      this.speechBubbles.get(w.id)!
        .setVisible(Boolean(actor && this.elapsed >= actor.talkingFrom && this.elapsed < actor.talkingUntil))
        .setPosition(Math.round(p.x - 9), Math.round(p.y - 68));
    }
    this.updateDesks();
    this.visitors.update(Math.min(delta / 1000, 0.1));
    this.atmosphere.update();
    if (this.game.registry.get("office-noise")) {
      const audibleWorkers = this.workers.filter((worker) => this.sprites.get(worker.id)?.visible && !exited.includes(worker.id));
      const talkingIds = new Set(audibleWorkers.filter((worker) => this.speechBubbles.get(worker.id)?.visible).map((worker) => worker.id));
      this.game.events.emit("room-audio-frame", audibleWorkers, this.paused, talkingIds);
    }
    if (!exited.length) return;
    for (const id of exited) {
      this.seats.release(id);
      this.removeWorker(id);
    }
    this.pageCount = this.seats.pageCount;
    if (this.roomPage >= this.pageCount) this.showPage(this.pageCount - 1);
    else this.syncPage();
  }

  private updateDeparture(actor: Actor) {
    const { departure, movement, worker } = actor;
    if (!departure || movement.path.length || departure.leaveAt !== undefined) return;
    if (departure.packAt === undefined && this.elapsed >= departure.readyAt) departure.packAt = this.elapsed;
    if (departure.packAt === undefined || this.elapsed - departure.packAt < packingTime) return;
    if (!worker.metadata || !shouldExitOffice(worker.metadata)) return;
    if (this.route(movement, roomLayout.entrance)) {
      departure.leaveAt = this.elapsed;
      worker.path = movement.path;
    }
  }

  private actorPose({ departure, atBoard, worker }: Actor): PreviewWorker["pose"] {
    if (departure?.packAt !== undefined && this.elapsed >= departure.packAt + packingTime) return "carry";
    if (worker.path.length) return "walk";
    if (departure?.packAt !== undefined) return "pack";
    if (atBoard) return "plan";
    if (worker.metadata && displayWorkerState(worker.metadata) === "Working" &&
      worker.status !== "waiting for another agent") return "type";
    return "idle";
  }

  private drawMarker(
    marker: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    worker: PreviewWorker,
  ) {
    const record = worker.metadata;
    if (!record) {
      const color = worker.id === "mara" ? 0xe8a071 : 0x87b2d2;
      marker
        .fillStyle(0x2c2933)
        .fillRect(x - 5, y - 56, 11, 8)
        .fillStyle(color)
        .fillRect(x - 4, y - 55, 9, 6)
        .fillStyle(0xffedc7)
        .fillRect(x - 2, y - 53, 1, 1)
        .fillRect(x, y - 53, 1, 1)
        .fillRect(x + 2, y - 53, 1, 1);
      return;
    }
    const status = record.status;
    const attention =
      status === "waiting for human input" || status === "blocked";
    const interrupted =
      status === "failed" ||
      status === "disconnected" ||
      status === "interrupted";
    const completed = status === "completed";
    const waiting = status === "waiting for another agent";
    const color = attention
      ? 0xf0b262
      : interrupted
        ? 0xe58b82
        : completed
          ? 0xb6c99a
          : displayWorkerState(record) === "Working" || displayWorkerState(record) === "Planning"
            ? 0xa6d0c7
            : waiting
              ? 0xbfa8d4
              : 0xb1a7a8;
    const dots = reasoningPips[record.reasoning?.toLowerCase() ?? "none"] || 0;
    const yMark = Math.round(y - 66);
    const xMark = Math.round(x - (8 + dots * 2) / 2);
    marker
      .fillStyle(0x2c2933)
      .fillRect(xMark, yMark, 8 + dots * 2, 8)
      .fillStyle(classColors[record.workerClass ?? "unknown"])
      .fillRect(xMark + 1, yMark + 1, 6 + dots * 2, 1)
      .fillStyle(color);
    if (attention || interrupted) {
      marker
        .fillRect(xMark + 3, yMark + 2, 1, 3)
        .fillRect(xMark + 3, yMark + 6, 1, 1);
    } else if (completed) {
      marker
        .fillRect(xMark + 2, yMark + 4, 1, 1)
        .fillRect(xMark + 3, yMark + 5, 1, 1)
        .fillRect(xMark + 4, yMark + 4, 1, 1)
        .fillRect(xMark + 5, yMark + 3, 1, 1);
    } else if (status === "inactive" || status === "idle") {
      marker.fillRect(xMark + 2, yMark + 4, 3, 1);
    } else {
      marker.fillRect(xMark + 3, yMark + 3, 2, 2);
    }
    marker.fillStyle(0xf9d290);
    for (let dot = 0; dot < dots; dot++)
      marker.fillRect(xMark + 7 + dot * 2, yMark + 4, 1, 2);
  }
  snapshot() {
    return {
      workers: this.workers.map((w) => ({
        id: w.id,
        x: w.position.x,
        y: w.position.y,
        pose: w.pose,
        task: w.task,
        status: w.status,
        avatarId: w.avatarId,
        portraitKey: w.portraitKey,
        departing: this.actors.get(w.id)?.departure?.leaveAt !== undefined,
        talking: this.speechBubbles.get(w.id)?.visible ?? false,
        workstation: this.actors.get(w.id)?.reservation.workstation,
        seat: this.actors.get(w.id)?.reservation.seat,
        facing: this.seatedFacing(this.actors.get(w.id)),
        notice: w.metadata ? workerNotice(w.metadata) : null,
        frame: this.sprites.get(w.id)?.texture.key,
      })),
      connection: this.connection,
      mode: this.mode,
      roomName: this.roomName,
      roomScopeId: this.roomScopeId,
      roomPage: this.roomPage,
      pageCount: this.pageCount,
      roomPopulation: this.roomPopulation,
      roomWidth: this.extent,
      workstations: [...this.desks.entries()].map(([index, { desk, origin, seats }]) => ({
        index, desk: desk.alpha, computer: Math.max(0, ...[...seats.values()].map(({ equipment }) => equipment.alpha)),
        shared: true, origin, workers: [...seats.keys()],
      })),
      paused: this.paused,
      speed: this.speed,
      zoom: this.userZoom,
      selected: this.selected,
      elapsed: this.elapsed,
      visitors: this.visitors.snapshot(),
      atmosphere: this.atmosphere.snapshot(),
    };
  }
}
