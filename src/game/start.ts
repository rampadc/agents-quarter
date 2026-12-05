import Phaser from "phaser";
import { OfficeScene } from "./OfficeScene";
import { OfficeAudio } from "./office-audio";
import { HudScene } from "./HudScene";

export function startRoomPreview(parent: HTMLElement) {
  const game = new Phaser.Game({
    type: Phaser.CANVAS,
    parent,
    backgroundColor: "#252632",
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: window.innerWidth,
      height: window.innerHeight,
    },
    scene: [OfficeScene, HudScene],
    render: { pixelArt: true, antialias: false, roundPixels: true },
    audio: { noAudio: true },
    input: { activePointers: 3 },
  });
  const officeAudio = new OfficeAudio();
  let noiseEnabled = false;
  let audioRequest = 0;
  let disposed = false;
  const toggleAudio = async (key: string) => {
    if (key !== "audio") return;
    const request = ++audioRequest;
    noiseEnabled = !noiseEnabled;
    const publish = () => {
      game.registry.set("office-noise", noiseEnabled);
      game.events.emit("room-audio-state", noiseEnabled);
    };
    publish();
    if (!noiseEnabled) officeAudio.disable();
    else {
      try {
        const enabled = await officeAudio.enable();
        if (!enabled && request === audioRequest && !disposed) {
          noiseEnabled = false;
          publish();
          audioButton.title = "Audio unavailable. Click to retry.";
        }
      } catch {
        if (request === audioRequest && !disposed) {
          noiseEnabled = false;
          publish();
          audioButton.title = "Audio unavailable. Click to retry.";
        }
      }
    }
  };
  game.events.on("room-control", toggleAudio);
  game.events.on("room-audio-frame", officeAudio.update, officeAudio);
  const access = document.createElement("nav");
  access.className = "game-accessibility";
  access.setAttribute("aria-label", "Office game controls");
  for (const [label, key] of [
    ["Pause / resume", "pause"],
    ["Fit room", "fit"],
    ["Zoom in", "in"],
    ["Zoom out", "out"],
    ["Show / hide controls", "hud"],
    ["Help", "help"],
    ["Office menu", "manage"],
    ["Elevator", "elevator"],
    ["Select first worker", "first-worker"],
    ["Select second worker", "second-worker"],
    ["Fullscreen", "fullscreen"],
  ]) {
    const b = document.createElement("button");
    b.textContent = label;
    b.addEventListener("click", () => {
      if (key === "first-worker" || key === "second-worker") {
        const office = game.scene.getScene("office") as OfficeScene;
        office.select(
          office.workers[key === "first-worker" ? 0 : 1]?.id || null,
        );
      } else game.events.emit("room-control", key);
    });
    access.append(b);
  }
  const audioButton = document.createElement("button");
  audioButton.textContent = "Office noise";
  audioButton.setAttribute("aria-pressed", "false");
  audioButton.addEventListener("click", () => game.events.emit("room-control", "audio"));
  access.append(audioButton);
  game.events.on("room-audio-state", (enabled: boolean) => {
    audioButton.setAttribute("aria-pressed", String(enabled));
    audioButton.title = enabled ? "Turn office noise off" : "Turn office noise on";
  });
  parent.append(access);
  game.events.once("destroy", () => {
    disposed = true;
    ++audioRequest;
    officeAudio.dispose();
    access.remove();
  });
  game.events.once("ready", () => {
    const canvas = game.canvas;
    canvas.setAttribute(
      "aria-label",
      "Agents Quarter. A local office for your AI workforce. Drag to pan, scroll to zoom. Space pauses, H hides controls, F fits the room. Tab reaches accessible game controls.",
    );
    canvas.setAttribute("role", "img");
  });
  (window as any).__quarter = game;
  if (import.meta.hot)
    import.meta.hot.dispose(() => {
      access.remove();
      game.destroy(true);
      delete (window as any).__quarter;
    });
  return game;
}
