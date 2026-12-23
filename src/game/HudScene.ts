import Phaser from "phaser";
import { stoppedReason, hasUnreadCompletion } from "./worker-details";
import { text, uiText } from "./font";
import { OfficeScene } from "./OfficeScene";
import { displayWorkerState, type PreviewWorker } from "./simulation";
type Navigation = {
  offices: Array<{
    id: string | null;
    name: string;
    projects: Array<{ id: string; name: string; groupId: string | null; agentCount: number }>;
  }>;
  currentProjectId: string | null;
  currentOfficeId: string | null;
  privacyMode: boolean;
  towerEnabled: boolean;
  /** Set on the ground floor, with how many people are waiting anywhere in the building. */
  lobby: { waiting: number } | null;
};

const C = {
  outline: 0x171b28,
  dark: 0x343747,
  edge: 0x786851,
  cream: 0xf6dfad,
  muted: 0xe0d3bc,
  gold: 0xe0b774,
  paper: 0xe8d2a4,
  ink: 0x362d2f,
  inkMuted: 0x614a38,
};

const hints: Record<string, string> = {
  audio: "Turn activity-based office noise on or off",
  pause: "Space · Pause or resume",
  fit: "F · Fit the room",
  in: "Zoom in",
  out: "Zoom out",
  hud: "H · Show or hide the HUD",
  fullscreen: "Toggle fullscreen",
  help: "Keyboard and pointer controls",
  manage: "Offices and settings",
  tower: "T · See every floor",
  "tower-on": "Turn on Tower view and see every floor",
  "page-prev": "Previous group of workers",
  "page-next": "Next group of workers",
};

export class HudScene extends Phaser.Scene {
  hiddenHud = false;
  help = false;
  selected: PreviewWorker | null = null;
  private ui!: Phaser.GameObjects.Container;
  private tooltip?: Phaser.GameObjects.Text;
  private currentHint = "";
  private prompt = "";
  private lastSecond = -1;
  private lastTask = "";
  private workerTask?: Phaser.GameObjects.Text;
  private navigation: Navigation = {
    offices: [],
    currentProjectId: null,
    currentOfficeId: null,
    privacyMode: false,
    towerEnabled: false,
    lobby: null,
  };
  private elevatorOpen = false;
  private elevatorOfficeId: string | null = null;
  private elevatorScroll = 0;

  constructor() {
    super("hud");
  }

  get world() {
    return this.scene.get("office") as OfficeScene;
  }

  create() {
    this.rebuild();
    this.game.events.on("room-audio-state", this.onAudioState, this);
    this.game.events.on("office-navigation", this.onNavigation, this);
    this.input.on("wheel", this.onWheel, this);
    this.scale.on("resize", this.rebuild, this);
    this.game.events.on("room-select", this.onSelect, this);
    this.game.events.on("room-hover", this.onHover, this);
    this.game.events.on("room-prompt", this.onPrompt, this);
    this.game.events.on("room-change", this.onChange, this);
    this.game.events.on("room-control", this.onControl, this);
    this.events.once("shutdown", () => {
      this.game.events.off("room-audio-state", this.onAudioState, this);
      this.game.events.off("office-navigation", this.onNavigation, this);
      this.input.off("wheel", this.onWheel, this);
      this.scale.off("resize", this.rebuild, this);
      this.game.events.off("room-select", this.onSelect, this);
      this.game.events.off("room-hover", this.onHover, this);
      this.game.events.off("room-prompt", this.onPrompt, this);
      this.game.events.off("room-change", this.onChange, this);
      this.game.events.off("room-control", this.onControl, this);
    });
  }

  private onAudioState() {
    this.rebuild();
  }

  private onSelect(worker: PreviewWorker | null) {
    this.selected = worker;
    this.help = false;
    this.rebuild();
  }

  private onHover(name: string) {
    this.currentHint = name ? `Select ${name}` : "";
    this.tooltip?.setText(this.currentHint || this.hint());
  }

  private onPrompt(prompt: string) {
    this.prompt = prompt;
    if (!this.currentHint) this.tooltip?.setText(this.hint());
  }

  private onChange() {
    if (this.selected) {
      this.selected =
        this.world.workers.find((worker) => worker.id === this.selected?.id) ??
        null;
    }
    this.rebuild();
  }

  private onNavigation(navigation: Navigation) {
    this.navigation = navigation;
    if (
      !this.elevatorOpen ||
      !navigation.offices.some((o) => o.id === this.elevatorOfficeId)
    )
      this.elevatorOfficeId = navigation.currentOfficeId;
    this.rebuild();
  }
  private onWheel(
    pointer: Phaser.Input.Pointer,
    _objects: unknown,
    _dx: number,
    dy: number,
  ) {
    if (
      !this.elevatorOpen ||
      pointer.x <
        this.scale.width - Math.min(340, this.scale.width - 24) - 24 ||
      pointer.y < 120
    )
      return;
    const office =
      this.navigation.offices.find((o) => o.id === this.elevatorOfficeId) ||
      this.navigation.offices[0];
    this.elevatorScroll = Phaser.Math.Clamp(
      this.elevatorScroll + Math.sign(dy),
      0,
      Math.max(0, (office?.projects.length || 0) - this.elevatorRows()),
    );
    this.rebuild();
  }
  private onControl(key: string) {
    if (key === "elevator") {
      this.elevatorOpen = !this.elevatorOpen;
      this.elevatorOfficeId = this.navigation.currentOfficeId;
      this.elevatorScroll = 0;
      this.help = false;
      this.rebuild();
    }
    if (key === "project-prev" || key === "project-next") {
      const office =
        this.navigation.offices.find(
          (o) => o.id === this.navigation.currentOfficeId,
        ) || this.navigation.offices[0];
      const floors = office?.projects ?? [];
      const index = this.navigation.lobby
        ? floors.length
        : floors.findIndex((p) => p.id === this.navigation.currentProjectId);
      const next = index + (key === "project-prev" ? -1 : 1);
      const target = floors[next];
      if (!target && next === floors.length && this.navigation.towerEnabled)
        this.game.events.emit("room-control", "lobby");
      if (target) this.game.events.emit("room-control", "project:" + target.id);
    }
    if (key === "manage" || key === "floors") {
      this.elevatorOpen = false;
    }
    if (key === "escape") {
      this.elevatorOpen = false;
      this.rebuild();
    }
    if (key === "hud") {
      this.hiddenHud = !this.hiddenHud;
      this.rebuild();
    }
    if (key === "help") {
      if (this.selected) this.world.select(null);
      this.help = !this.help;
      this.rebuild();
    }
    if (key === "escape" && this.help) {
      this.help = false;
      this.rebuild();
    }
  }

  private hint() {
    return this.prompt || `Drag to pan · Scroll to zoom · ${Math.round(this.world.userZoom * 100)}%`;
  }

  private panel(x: number, y: number, w: number, h: number, light = false) {
    // A click on a panel must not walk the visitor behind it.
    if (this.navigation.towerEnabled)
      this.ui.add(this.add.zone(x, y, w, h).setOrigin(0).setInteractive());
    const g = this.add.graphics();
    g.fillStyle(0x101321, 0.45).fillRect(x + 4, y + 5, w, h);
    g.fillStyle(C.outline)
      .fillRect(x + 2, y, w - 4, h)
      .fillRect(x, y + 2, w, h - 4);
    g.fillStyle(light ? C.paper : C.dark).fillRect(x + 3, y + 3, w - 6, h - 6);
    g.lineStyle(1, light ? 0xffe8b5 : C.edge).strokeRect(
      x + 4,
      y + 4,
      w - 8,
      h - 8,
    );
    g.fillStyle(light ? 0xc1a16f : 0xada080);
    for (const a of [x + 8, x + w - 10]) {
      g.fillRect(a, y + 8, 2, 2);
      g.fillRect(a, y + h - 10, 2, 2);
    }
    this.ui.add(g);
  }

  private label(
    x: number,
    y: number,
    label: string,
    size = 14,
    color = C.cream,
    bold = false,
  ) {
    const value = uiText(
      this,
      x,
      y,
      label,
      size,
      color,
      bold ? "bold" : "normal",
    );
    this.ui.add(value);
    return value;
  }

  private fitLabel(
    label: Phaser.GameObjects.Text,
    fullText: string,
    width: number,
  ) {
    const value = fullText.replace(/\s+/g, " ").trim();
    if (label.context.measureText(value).width <= width) {
      label.setText(value);
      return;
    }
    const shortened = Array.from(value);
    while (
      shortened.length &&
      label.context.measureText(shortened.join("") + "…").width > width
    ) {
      shortened.pop();
    }
    label.setText(shortened.join("").trimEnd() + "…");
  }

  private icon(x: number, y: number, name: string, color: number) {
    const g = this.add.graphics().fillStyle(color);
    this.ui.add(g);
    const r = (a: number, b: number, w: number, h: number) =>
      g.fillRect(x + a, y + b, w, h);
    if (name === "sound" || name === "muted") {
      r(-8, -3, 5, 6);
      for (let i = 0; i < 5; i++) r(-3 + i, -3 - i, 1, 6 + i * 2);
      if (name === "sound") {
        r(5, -4, 2, 8);
        r(9, -7, 2, 14);
      } else {
        for (let i = 0; i < 7; i++) {
          r(4 + i, -3 + i, 2, 2);
          r(10 - i, -3 + i, 2, 2);
        }
      }
    } else if (name === "pause") {
      r(-6, -7, 4, 14);
      r(2, -7, 4, 14);
    } else if (name === "play") {
      for (let i = 0; i < 7; i++) r(-4 + i, -7 + i, 1, 14 - i * 2);
    } else if (name === "minus") {
      r(-7, -1, 14, 2);
    } else if (name === "plus") {
      r(-7, -1, 14, 2);
      r(-1, -7, 2, 14);
    } else if (name === "fit" || name === "screen") {
      for (const [a, b] of [
        [-8, -8],
        [3, -8],
        [-8, 3],
        [3, 3],
      ]) {
        r(a, b < 0 ? b : b + 3, 5, 2);
        r(a < 0 ? a : a + 3, b, 2, 5);
      }
      if (name === "fit") r(-2, -2, 4, 4);
    } else if (name === "eye") {
      r(-9, -2, 18, 4);
      r(-6, -5, 12, 10);
      r(-3, -7, 6, 14);
      g.fillStyle(C.dark);
      r(-3, -3, 6, 6);
      g.fillStyle(color);
      r(-1, -1, 2, 2);
    } else if (name === "help") {
      this.label(x, y - 10, "?", 16, color, true).setOrigin(0.5, 0);
    } else if (name === "elevator") {
      r(-9, -9, 18, 18);
      g.fillStyle(C.dark);
      r(-7, -7, 14, 14);
      g.fillStyle(color);
      r(-1, -7, 2, 14);
      r(-6, 8, 12, 2);
    } else if (name === "up" || name === "down") {
      const direction = name === "up" ? -1 : 1;
      for (let i = 0; i < 6; i++) r(-i, direction * (5 - i), i * 2 + 1, 2);
    } else if (name === "menu") {
      r(-7, -6, 14, 2);
      r(-7, -1, 14, 2);
      r(-7, 4, 14, 2);
    } else if (name === "left" || name === "right") {
      const direction = name === "left" ? -1 : 1;
      r(-7, -1, 14, 2);
      for (let i = 0; i < 6; i++) {
        r(direction * (6 - i), -i, 2, 2);
        r(direction * (6 - i), i, 2, 2);
      }
    } else if (name === "close") {
      for (let i = 0; i < 10; i++) {
        r(-5 + i, -5 + i, 2, 2);
        r(4 - i, -5 + i, 2, 2);
      }
    }
  }

  private button(
    x: number,
    y: number,
    w: number,
    key: string,
    label: string,
    icon: string,
  ) {
    const box = this.add
      .rectangle(x, y, w, 48, C.dark)
      .setOrigin(0)
      .setStrokeStyle(1, 0x998361)
      .setInteractive({ useHandCursor: true });
    this.ui.add(box);
    this.icon(x + w / 2, y + 15, icon, C.cream);
    this.label(x + w / 2, y + 28, label, 12, C.cream, true).setOrigin(0.5, 0);
    box.on("pointerover", () => {
      box.setFillStyle(0x494858);
      const hint =
        key === "pause" && this.world.mode === "real"
          ? "Pause or resume visual motion (agents keep working)"
          : hints[key] || label;
      this.tooltip?.setText(hint);
    });
    box.on("pointerout", () => {
      box.setFillStyle(C.dark);
      this.tooltip?.setText(this.currentHint || this.hint());
    });
    box.on("pointerdown", () => box.setFillStyle(0x6b5b49));
    box.on("pointerup", () => this.game.events.emit("room-control", key));
  }

  rebuild() {
    this.ui?.destroy(true);
    this.ui = this.add.container(0, 0).setDepth(10000);
    this.tooltip = undefined;
    this.workerTask = undefined;
    this.lastSecond = -1;
    this.lastTask = "";

    const { width: w, height: h } = this.scale;
    const mobile = w < 600;
    const margin = mobile ? 12 : 24;
    const real = true;
    const elevatorWidth = mobile ? 96 : 106;
    const elevatorX = w - margin - elevatorWidth;
    const menuWidth = mobile ? 96 : 106;
    const menuX = mobile ? elevatorX : elevatorX - menuWidth - 8;
    const menuY = mobile ? margin + 54 : margin;

    if (this.hiddenHud) {
      this.button(w - margin - 60, margin, 60, "hud", "HUD", "eye");
      return;
    }

    const plaqueWidth = mobile ? Math.min(260, menuX - margin - 8) : 290;
    this.panel(margin, margin, plaqueWidth, 80, true);
    this.ui.add(
      text(this, margin + 16, margin + 12, "AGENTS QUARTER", 12, C.ink),
    );
    this.fitLabel(
      this.label(margin + 16, margin + 29, "", 17, C.ink, true),
      this.navigation.offices.find(
        (o) => o.id === this.navigation.currentOfficeId,
      )?.name || "Local observations",
      plaqueWidth - 32,
    );
    const floorSelector = this.add
      .rectangle(margin + 3, margin + 3, plaqueWidth - 6, 74, 0xffffff, 0)
      .setOrigin(0)
      .setInteractive({ useHandCursor: true });
    this.ui.add(floorSelector);
    floorSelector.on("pointerup", () =>
      this.game.events.emit("room-control", "floors"),
    );
    const pageCount = this.world.pageCount;
    const project = this.navigation.offices
      .flatMap((o) => o.projects)
      .find((p) => p.id === this.navigation.currentProjectId);
    this.fitLabel(
      this.label(margin + 16, margin + 55, "", 12, C.inkMuted, true),
      this.navigation.lobby
        ? `Lobby · ${this.navigation.lobby.waiting || "nobody"} waiting for you`
        : project
          ? `Project · ${project.name}`
          : "Choose a project in the elevator",
      plaqueWidth - 32,
    );
    this.button(menuX, menuY, menuWidth, "manage", "Office menu", "menu");
    this.button(
      elevatorX,
      margin,
      elevatorWidth,
      "elevator",
      "Elevator",
      "elevator",
    );
    if (!mobile) {
      this.button(elevatorX, margin + 54, 49, "project-prev", "Up", "up");
      this.button(
        elevatorX + 57,
        margin + 54,
        49,
        "project-next",
        "Down",
        "down",
      );
    }

    this.button(
      menuX,
      margin + (mobile ? 108 : 54),
      menuWidth,
      this.navigation.towerEnabled ? "tower" : "tower-on",
      "Tower",
      "elevator",
    );

    const unread = this.world.observation?.workers.filter(hasUnreadCompletion) ?? [];
    if (unread.length) {
      const nx = mobile ? elevatorX : menuX;
      const ny = margin + (mobile ? 164 : 110);
      const nw = mobile ? elevatorWidth : menuWidth + elevatorWidth + 8;
      const notice = this.add.rectangle(nx, ny, nw, 34, 0x345b96).setOrigin(0).setStrokeStyle(1, 0x8bbcf4).setInteractive({useHandCursor:true});
      this.ui.add(notice);
      this.fitLabel(this.label(nx + nw / 2, ny + 8, "", 13, 0xe9f3ff, true).setOrigin(0.5, 0), `! ${unread.length} unread`, nw - 16);
      notice.on("pointerup", () => this.game.events.emit("room-control", "notifications"));
    }

    const { connection, paused } = this.world;
    const count = this.world.roomPopulation ?? this.world.workers.length;
    const countLabel = `${count} ${count === 1 ? "worker" : "workers"}`;
    const connectionLabel = connection ? "Local online" : "Local offline";
    if (!mobile) {
      const statusX = menuX - 148;
      this.panel(statusX, margin, 140, 65);
      this.label(statusX + 15, margin + 10, countLabel, 13, C.muted);
      this.label(statusX + 15, margin + 33, connectionLabel, 13, C.gold, true);
    }

    const playback = [["pause", "Motion", paused ? "play" : "pause"]];
    const camera = [
      ["out", "Zoom −", "minus"],
      ["fit", "Fit", "fit"],
      ["in", "Zoom +", "plus"],
    ];
    const hud = ["hud", "HUD", "eye"];
    const full = ["fullscreen", "Full", "screen"];
    const help = ["help", "Help", "help"];
    const paging =
      pageCount > 1
        ? [
            ["page-prev", "Seats −", "left"],
            ["page-next", "Seats +", "right"],
          ]
        : [];
    const audio = ["audio", this.game.registry.get("office-noise") ? "Noise on" : "Noise off", this.game.registry.get("office-noise") ? "sound" : "muted"];
    const controls = mobile
      ? [...camera, full, ...playback, audio, hud, help, ...paging]
      : [...playback, audio, ...camera, hud, full, help, ...paging];

    const columns = mobile ? 4 : controls.length;
    const buttonWidth = mobile
      ? Math.min(72, Math.floor((w - 54) / columns))
      : 64;
    const gap = mobile ? 4 : 6;
    const panelWidth = columns * (buttonWidth + gap) - gap + 16;
    const rows = Math.ceil(controls.length / columns);
    const panelHeight = rows * (48 + gap) - gap + 16;
    const toolbarX = Math.round((w - panelWidth) / 2);
    const toolbarY = h - panelHeight - 32;

    this.panel(toolbarX, toolbarY, panelWidth, panelHeight);
    controls.forEach(([key, label, icon], i) => {
      const row = Math.floor(i / columns);
      const inRow = Math.min(columns, controls.length - row * columns);
      this.button(
        toolbarX +
          8 +
          ((columns - inRow) / 2 + (i % columns)) * (buttonWidth + gap),
        toolbarY + 8 + row * (48 + gap),
        buttonWidth,
        key,
        label,
        icon,
      );
    });

    if (mobile)
      this.label(
        w / 2,
        h - 22,
        `${countLabel} · ${connectionLabel}`,
        12,
        C.muted,
      ).setOrigin(0.5, 0);
    if (!mobile) {
      this.tooltip = this.label(
        w / 2,
        toolbarY - 24,
        this.currentHint || this.hint(),
        13,
        C.muted,
      ).setOrigin(0.5, 0);
      this.roster(margin, toolbarX, toolbarY);
    }

    if (this.selected) this.details(this.selected, margin, mobile, real);
    if (this.help) this.helpPanel(real);
    if (this.elevatorOpen) this.elevator();
  }

  private portrait(worker: PreviewWorker, x: number, y: number, scale = 1) {
    const key = worker.portraitKey || `worker-${worker.avatarId}-idle-0`;
    if (this.textures.exists(key)) {
      this.ui.add(
        this.add.image(x, y, key).setOrigin(0.5, 0.875).setScale(scale),
      );
    }
  }

  private roster(margin: number, toolbarX: number, toolbarY: number) {
    const width = 68;
    const gap = 7;
    const capacity = Math.floor(
      (this.scale.width - margin * 2 + gap) / (width + gap),
    );
    const workers = this.world.workers.slice(0, Math.min(8, capacity));
    const available = toolbarX - margin - 8;
    const y =
      workers.length * (width + gap) - gap > available
        ? toolbarY - 99
        : toolbarY;
    for (const [i, worker] of workers.entries()) {
      const x = margin + i * (width + gap);
      this.panel(x, y, width, 64);
      const button = this.add
        .rectangle(x + 2, y + 2, width - 4, 60, 0xffffff, 0)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true });
      this.ui.add(button);
      button.on("pointerover", () => this.onHover(worker.name));
      button.on("pointerout", () => this.onHover(""));
      button.on("pointerup", () => this.world.focusWorker(worker.id));
      this.portrait(worker, x + width / 2, y + 41, 0.75);
      const name = worker.name.split(/\s/, 1)[0];
      this.fitLabel(
        this.label(x + width / 2, y + 43, "", 12, C.cream, true).setOrigin(
          0.5,
          0,
        ),
        name,
        width - 12,
      );
    }
  }

  private details(
    worker: PreviewWorker,
    x: number,
    mobile: boolean,
    real: boolean,
  ) {
    const width = mobile ? Math.min(this.scale.width - x * 2, 380) : 360;
    const y = mobile ? (this.world.pageCount > 1 ? 122 : 103) : 116;
    const source = worker.metadata;
    const parent = this.world.observation?.workers.find(
      (candidate) => candidate.id === source?.parentId,
    );
    const observedAt =
      source?.lastObservedAt && new Date(source.lastObservedAt);
    const observed =
      observedAt && !Number.isNaN(observedAt.valueOf())
        ? `Seen ${observedAt.toLocaleTimeString()}`
        : "";
    const metadata = [
      source?.projectName ? `Project · ${source.projectName}` : "Project · Unassigned",
      stoppedReason(source?.status),
      source?.model ? `Model · ${source.model}` : "Model not reported",
      source?.reasoning
        ? `Reasoning · ${source.reasoning}`
        : "Reasoning not reported",
      source?.parentId
        ? `Parent · ${parent?.name || "Session outside this visible project"}`
        : "",
      [source?.provenance, observed].filter(Boolean).join(" · "),
    ].filter((line): line is string => Boolean(line));

    const panelHeight = 182 + metadata.length * 19;
    this.world.card = { right: x + width, bottom: y + panelHeight };
    this.panel(x, y, width, panelHeight, true);
    this.portrait(worker, x + 39, y + 61);
    this.fitLabel(
      this.label(x + 70, y + 16, "", 17, C.ink, true),
      worker.name,
      width - 114,
    );
    this.fitLabel(
      this.label(x + 70, y + 41, "", 13, C.inkMuted),
      [
        worker.role && worker.role !== "general-purpose" ? worker.role : null,
        displayWorkerState(source ?? {status: worker.status ?? "unknown"}),
      ]
        .filter(Boolean)
        .join(" · "),
      width - 90,
    );
    this.closeButton(x + width - 22, y + 20, () => this.world.select(null));

    this.workerTask = this.label(x + 17, y + 73, "", 14, C.ink, true);
    this.workerTask.setWordWrapWidth(width - 34, true);
    this.setTask(this.context(worker));
    this.button(
      x + 16,
      y + panelHeight - 56,
      148,
      `inspect:${worker.id}`,
      source?.attention ? "View request" : source?.completion && source.completion.current !== false ? "Read update" : "History",
      "menu",
    );
    if (this.navigation.towerEnabled)
      this.button(x + 172, y + panelHeight - 56, 148, `walk:${worker.id}`, "Walk here", "eye");
    metadata.forEach((line, i) => {
      this.fitLabel(
        this.label(x + 17, y + 121 + i * 19, "", 13, C.inkMuted),
        line,
        width - 34,
      );
    });
  }

  private setTask(task: string) {
    const label = this.workerTask;
    if (!label) return;
    const content = task || "No task or chat title reported";
    if (this.lastTask === content) return;
    this.lastTask = content;
    const lines = label.getWrappedText(content);
    if (lines.length <= 2) {
      label.setText(content);
      return;
    }
    const secondLine = Array.from(lines[1]);
    while (
      secondLine.length &&
      label.getWrappedText(secondLine.join("") + "…").length > 1
    ) {
      secondLine.pop();
    }
    label.setText(lines[0] + "\n" + secondLine.join("").trimEnd() + "…");
  }

  private context(worker: PreviewWorker) {
    if (this.world.observation?.preferences?.privacyMode)
      return "Task and chat titles hidden by privacy mode";
    const source = worker.metadata;
    if (source?.attention) return `? ${source.attention.message || "Human action requested. Open the request for details."}`;
    if (source?.completion && hasUnreadCompletion(source)) return `! ${source.completion.message || "Work completed. Open to read the update."}`;
    if (source?.task) return `Task · ${source.task}`;
    if (source?.sessionTitle) return source.sessionTitle;
    const parent = this.world.observation?.workers.find(
      (w) => w.id === source?.parentId,
    );
    if (parent?.sessionTitle) return `Parent chat · ${parent.sessionTitle}`;
    return source?.projectName
      ? `Project · ${source.projectName} — current task title not exposed by Codex`
      : "Current task title not exposed by Codex";
  }
  private elevatorRows() {
    return Math.max(2, Math.min(8, Math.floor((this.scale.height - 350) / 40)));
  }
  private elevator() {
    const margin = this.scale.width < 600 ? 12 : 24,
      width = Math.min(340, this.scale.width - margin * 2),
      x = this.scale.width - margin - width,
      y = margin + 112;
    const office =
      this.navigation.offices.find((o) => o.id === this.elevatorOfficeId) ||
      this.navigation.offices[0];
    const projects = office?.projects || [],
      rows = this.elevatorRows(),
      shown = projects.slice(this.elevatorScroll, this.elevatorScroll + rows),
      height = 132 + Math.max(1, shown.length) * 40;
    const block = this.add
      .rectangle(x, y, width, height, 0xffffff, 0)
      .setOrigin(0)
      .setInteractive();
    this.ui.add(block);
    this.panel(x, y, width, height, true);
    this.label(x + 16, y + 14, "Elevator · Projects", 17, C.ink, true);
    this.closeButton(x + width - 22, y + 21, () => {
      this.elevatorOpen = false;
      this.rebuild();
    });
    const cycle = (direction: number) => {
      const list = this.navigation.offices;
      if (!list.length) return;
      const at = list.findIndex((o) => o.id === office?.id);
      this.elevatorOfficeId =
        list[(at + direction + list.length) % list.length].id;
      this.elevatorScroll = 0;
      this.rebuild();
    };
    const hit = (
      hx: number,
      hy: number,
      hw: number,
      hh: number,
      callback: () => void,
    ) => {
      const box = this.add
        .rectangle(hx, hy, hw, hh, 0xffffff, 0)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true });
      this.ui.add(box);
      box.on("pointerup", callback);
      return box;
    };
    this.fitLabel(
      this.label(x + width / 2, y + 52, "", 14, C.ink, true).setOrigin(0.5, 0),
      office?.name || "No visible projects",
      width - 96,
    );
    this.label(x + 23, y + 49, "‹", 23, C.ink, true).setOrigin(0.5, 0);
    hit(x + 6, y + 42, 40, 40, () => cycle(-1));
    this.label(x + width - 23, y + 49, "›", 23, C.ink, true).setOrigin(0.5, 0);
    hit(x + width - 46, y + 42, 40, 40, () => cycle(1));
    if (!projects.length)
      this.label(
        x + 17,
        y + 99,
        "Show projects in the office tree\nto use the elevator.",
        14,
        C.ink,
      ).setLineSpacing(5);
    shown.forEach((project, index) => {
      const ry = y + 88 + index * 40,
        selected = project.id === this.navigation.currentProjectId;
      const row = this.add
        .rectangle(x + 10, ry, width - 20, 36, selected ? 0x485976 : 0xf3e2bd)
        .setOrigin(0)
        .setStrokeStyle(1, 0xb69b70)
        .setInteractive({ useHandCursor: true });
      this.ui.add(row);
      this.label(
        x + 21,
        ry + 9,
        String(this.elevatorScroll + index + 1).padStart(2, "0"),
        13,
        selected ? C.cream : C.inkMuted,
        true,
      );
      this.fitLabel(
        this.label(x + 53, ry + 9, "", 14, selected ? C.cream : C.ink, true),
        project.name,
        width - 119,
      );
      this.label(x + width - 22, ry + 9, String(project.agentCount ?? 0), 14, selected ? C.cream : C.ink, true).setOrigin(1, 0);
      row.on("pointerup", () => {
        this.elevatorOpen = false;
        this.game.events.emit("room-control", "project:" + project.id);
        this.rebuild();
      });
    });
    const fy = y + height - 36;
    if (projects.length > rows) {
      this.label(x + 22, fy + 1, "↑", 18, C.ink, true);
      hit(x + 9, fy - 9, 42, 34, () => {
        this.elevatorScroll = Math.max(0, this.elevatorScroll - rows);
        this.rebuild();
      });
      this.label(x + width - 31, fy + 1, "↓", 18, C.ink, true);
      hit(x + width - 51, fy - 9, 42, 34, () => {
        this.elevatorScroll = Math.min(
          Math.max(0, projects.length - rows),
          this.elevatorScroll + rows,
        );
        this.rebuild();
      });
    }
    const tree = this.label(
      x + width / 2,
      fy + 5,
      "Office tree · show / hide",
      12,
      C.inkMuted,
      true,
    ).setOrigin(0.5, 0);
    hit(x + 56, fy - 6, width - 112, 30, () => {
      this.elevatorOpen = false;
      this.game.events.emit("room-control", "floors");
    });
  }

  private closeButton(x: number, y: number, onClose: () => void) {
    const close = this.add
      .rectangle(x, y, 38, 38, 0xffffff, 0)
      .setInteractive({ useHandCursor: true });
    this.ui.add(close);
    this.icon(x, y, "close", C.inkMuted);
    close.on("pointerup", onClose);
  }

  private helpPanel(real: boolean) {
    const width = Math.min(390, this.scale.width - 24);
    const height = this.navigation.towerEnabled ? 356 : 278;
    const x = Math.round((this.scale.width - width) / 2);
    const y = Math.round((this.scale.height - height) / 2);
    this.panel(x, y, width, height, true);
    this.label(x + 20, y + 16, "Office controls", 18, C.ink, true);
    this.label(
      x + 20,
      y + 51,
      [
        "Drag to pan the room",
        "Scroll or + / − to zoom",
        "F to fit the room",
        "Click or tap a worker to inspect",
        "H to show or hide the HUD",
        "Space pauses motion, not agents",
        "E opens the elevator · PgUp / PgDn changes project",
        ...(this.navigation.towerEnabled ? ["T opens the tower · G asks your companion", "W A S D or a click walks, even while paused", "Enter looks · C sends or calls your companion"] : []),
      ].join("\n"),
      14,
      C.ink,
    )
      .setLineSpacing(7)
      .setWordWrapWidth(width - 40);
    this.closeButton(x + width - 22, y + 20, () => {
      this.help = false;
      this.rebuild();
    });
  }

  update() {
    const second = Math.floor(this.world.elapsed);
    if (second === this.lastSecond) return;
    this.lastSecond = second;
    if (this.selected) this.setTask(this.context(this.selected));
  }
}
