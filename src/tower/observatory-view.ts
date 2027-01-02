import * as T from "three";
import { floorCache } from "./floor-cache";
import { tableRadius } from "./observatory-room";
import { observatory } from "./observatory";
import { observatoryLighting } from "./observatory-lighting";
import { observatoryVisitors, type VisitorRig } from "./observatory-visitors";
import "./observatory.css";

// This study has its own data and never enters the project feed or inbox.
const initialSample = [
  { name: "Atlas", kind: "ChatGPT Dot", task: "Coordinate the release review", status: "Delegating" },
  { name: "Jade", kind: "Cloud Codex · Atlas", task: "Check the release notes", status: "Working" },
  { name: "Pip", kind: "Cloud Codex · Jade", task: "Verify the links", status: "Working" },
  { name: "Sol", kind: "Cloud Codex · Atlas", task: "Review the test results", status: "Working" },
  { name: "Blue", kind: "Cloud Codex · Atlas", task: "Check the deployment plan", status: "Working" },
  { name: "Pearl", kind: "Cloud Codex · Atlas", task: "Review the changelog", status: "Working" },
];

export function createObservatory(paint: () => void, rig: VisitorRig) {
  const scene = new T.Scene();
  scene.background = new T.Color(0x101c2a);
  const lighting = observatoryLighting(scene);
  let dirty = true;
  let moving = false;
  let cache: ReturnType<typeof floorCache> | undefined;
  const room = observatory(scene);
  const lifecycle = room.lifecycle;
  const sample = [...initialSample, ...lifecycle.bodies.slice(1).map(body => ({
    name: body.name, kind: "Cloud Codex · Atlas", task: "Review the release", status: "Working",
  }))];
  function agentIndex(body: typeof lifecycle.bodies[number]) {
    return room.targets.indexOf(body.mesh);
  }
  const visitors = observatoryVisitors(scene, rig);
  const panel = document.createElement("section");
  panel.className = "observatory-panel";
  panel.setAttribute("aria-label", "Observatory");
  document.body.append(panel);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const ray = new T.Raycaster();
  ray.layers.enable(1);
  const tabletop = new T.Plane(new T.Vector3(0, 1, 0), -.895);
  // Show the sample orbits immediately, with details collapsed until selection.
  let sampleMode: "idle" | "open" | "off" = "idle";
  let selected = 0, previous = 0;
  let reviewing = false;
  let constellation = false;
  let dive = 0;
  function setConstellation(active: boolean) {
    constellation = active;
    lastCameraTime = performance.now();
    dirty = true;
    renderPanel();
    paint();
  }
  let review = 0;
  let lastCameraTime = 0;
  let camera: T.Camera;
  const cachedView = new T.Matrix4();
  const view = new T.Matrix4();
  let cachedWidth = 0, cachedHeight = 0;
  function setReview(active: boolean) {
    reviewing = active;
    lastCameraTime = performance.now();
    if (active) sampleMode = "open";
    renderPanel();
    paint();
  }
  function overTable() {
    const hit = ray.ray.intersectPlane(tabletop, new T.Vector3());
    return hit && Math.hypot(hit.x, hit.z) <= tableRadius;
  }
  function button(label: string, action: () => void) {
    const element = document.createElement("button");
    element.textContent = label;
    element.onclick = action;
    return element;
  }
  function start(kind: "forming" | "absorbing", seconds: number, target: typeof lifecycle.bodies[number]) {
    if (lifecycle.playing) return;
    room.start(kind, seconds, target);
    previous = performance.now();
    select(agentIndex(target));
  }
  const progress = document.createElement("progress");
  progress.max = 1;
  progress.setAttribute("aria-label", "Planet animation progress");
  function select(index: number) {
    selected = index;
    renderPanel();
    paint();
  }
  function renderPanel() {
    const focused = document.activeElement;
    const focusIndex = Array.from(panel.querySelectorAll("button")).findIndex(b => b === focused);
    panel.replaceChildren();
    const label = document.createElement("small");
    label.textContent = sampleMode === "off" ? "Remote agents" : "Sample system";
    panel.append(label);
    const switchView = constellation
      ? button("Back to tabletop", () => setConstellation(false))
      : button(reviewing ? "Back to sofa" : "Review tabletop", () => setReview(!reviewing));
    panel.append(switchView);
    if (reviewing && !constellation)
      panel.append(button("View constellation", () => setConstellation(true)));
    const text = document.createElement("p");
    if (sampleMode !== "open") {
      text.textContent = "No remote agents connected.";
      panel.append(text, button("Explore sample system", () => {
        sampleMode = "open";
        select(0);
      }));
      return;
    }
    const body = sample[selected];
    const title = document.createElement("strong");
    title.textContent = body.name + " · " + body.kind;
    const current = lifecycle.bodies.find(item => agentIndex(item) === selected);
    const primary = lifecycle.bodies[0];
    const status = current?.status;
    const taskStatus = status === "forming" ? "Forming" : status === "absorbing" ? "Completing"
      : status === "completed" ? "Completed"
      : selected === 2 && primary.status !== "orbit" ? (primary.status === "forming" ? "Waiting for Jade" : "Completed")
      : body.status;
    text.textContent = taskStatus + " · " + body.task;
    const choices = document.createElement("div");
    for (const [index, agent] of sample.entries()) {
      if (lifecycle.bodies.some(item => agentIndex(item) === index && item.status === "empty")) continue;
      const option = button(agent.name, () => select(index));
      option.setAttribute("aria-pressed", String(selected === index));
      choices.append(option);
    }
    const actions = document.createElement("div");
    if (lifecycle.playing) {
      progress.value = lifecycle.progress;
      actions.append(progress);
    } else {
      const free = lifecycle.bodies.find(item => item.status === "completed" || item.status === "empty");
      const target = current ?? primary;
      const form = button(free ? "Form planet" : "Orbits full", () => {
        if (free) start("forming", 8, free);
      });
      form.disabled = !free;
      actions.append(form,
        button(target.status === "completed" ? "Replay" : "Absorb", () => start("absorbing", 4, target)),
        button("Watch 18s", () => start("absorbing", 18, target)),
      );
    }
    panel.append(title,text,choices,actions,button("End preview", () => {
      constellation = false;
      dirty = true;
      reviewing = false;
      sampleMode = "off";
      select(0);
    }));
    if (focusIndex >= 0) (panel.querySelectorAll("button")[focusIndex] ?? switchView).focus();
  }
  renderPanel();
  function aim(event: PointerEvent) {
    const rect = (event.target as Element).getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(
      (event.clientX - rect.left) / rect.width * 2 - 1,
      1 - (event.clientY - rect.top) / rect.height * 2,
    ), camera);
  }
  function hit() {
    if (sampleMode === "off") return -1;
    const hit = ray.intersectObjects(room.targets.filter((target, index) => !index || target.visible), false)[0];
    return hit ? room.targets.findIndex(body => body === hit.object) : -1;
  }
  return {
    ready: room.ready,
    draw(renderer: T.WebGLRenderer, zoom: number) {
      const { width, height } = renderer.domElement;
      const frame = room.frame(width / height, zoom, height, sampleMode !== "off",
        T.MathUtils.smoothstep(review, 0, 1), dive, constellation);
      camera = frame.camera;
      camera.updateMatrixWorld();
      cache ??= floorCache(renderer, scene, camera, 0, room.stars);
      if (frame.fade === 1) {
        camera.layers.set(1);
        renderer.render(scene, camera);
        camera.layers.enable(0);
        dirty = false;
        return;
      }
      view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const refresh = dirty || cachedWidth !== width || cachedHeight !== height || !cachedView.equals(view);
      if (refresh) {
        cachedWidth = width;
        cachedHeight = height;
        cachedView.copy(view);
        dirty = false;
      }
      // Keep the planets sharp while the background moves. Restore the full
      // room resolution as soon as the follow camera settles.
      cache(refresh, moving ? Math.min(.8, 720 / height) : 1, frame.fade);
    },
    update(now: number) {
      const elapsed = Math.max(0, (now - lastCameraTime) / 1000);
      lastCameraTime = now;
      const target = Number(reviewing || dive > 0);
      const step = elapsed / 2.4;
      const wasMoving = moving;
      const destination = Number(constellation && review === 1);
      const travel = elapsed / 2.15;
      moving = review !== target || dive !== destination;
      dive = reduced.matches ? Number(constellation)
        : dive + T.MathUtils.clamp(destination - dive, -travel, travel);
      review = reduced.matches ? target : review + T.MathUtils.clamp(target - review, -step, step);
      if (moving || wasMoving) dirty = true;
      if (sampleMode === "off" || (reduced.matches && !lifecycle.playing)) {
        previous = now;
        return dirty;
      }
      const dt = Math.max(0, (now - previous) / 1000);
      previous = now;
      const playing = lifecycle.playing;
      room.update(playing ? dt : Math.min(.1, dt));
      if (playing) {
        progress.value = lifecycle.progress;
        if (!lifecycle.playing) renderPanel();
      }
      return true;
    },
    appearanceChanged() {
      visitors.update();
      dirty = true;
      lighting.updateShadows();
    },
    pick(event: PointerEvent) {
      aim(event);
      const index = hit();
      if (!constellation && (overTable() || index >= 0)) {
        if (index >= 0) selected = index;
        if (reviewing) setConstellation(true);
        else setReview(true);
      } else if (index >= 0) {
        select(index);
      }
    },
    hover(event: PointerEvent) {
      aim(event);
      return hit() >= 0 || (!constellation && !!overTable());
    },
    dispose() {
      cache?.dispose();
      panel.remove();
      visitors.dispose();
      room.dispose();
      lighting.dispose();
    },
  };
}
