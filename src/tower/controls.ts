import { pairingButton } from "./pair";
import { icon } from "./icons";
import { spatialMix } from "./spatial";
import * as T from "three";
import { OfficeAudio, type AudibleWorker } from "../game/office-audio";
import { choices, styling, type Look } from "./wardrobe";

// A separate camera keeps the fitting room independent of the live floor.
function portrait(person: T.Group, container: HTMLElement) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(392, 610, false);
  container.append(renderer.domElement);
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-0.8, 0.8, 1.245, -1.245, 0.1, 20);
  camera.position.set(1.6, 1.7, -5);
  camera.lookAt(0, 1, 0);
  const sun = new T.DirectionalLight(0xffebd4, 2.2);
  sun.position.set(-2, 4, -4);
  scene.add(sun, new T.HemisphereLight(0xfff6ea, 0xe6bfad, 1.9));
  person.updateWorldMatrix(true, true);
  const inv = person.matrixWorld.clone().invert();
  const renderers: ((look: Look) => void)[] = [];
  person.traverse((part) => {
    if (!(part instanceof T.Mesh)) return;
    const mesh = new T.Mesh(part.geometry, part.material.clone());
    mesh.matrixAutoUpdate = false;
    const base = inv.clone().multiply(part.matrixWorld),
      style = styling(part);
    scene.add(mesh);
    renderers.push((look) => {
      const c = style(look, 0, mesh.matrix.copy(base));
      mesh.visible = !!c;
      if (c) mesh.material.color.copy(c);
      mesh.matrixWorldNeedsUpdate = true;
    });
  });
  return (look: Look) => {
    for (const update of renderers) update(look);
    renderer.render(scene, camera);
  };
}

export function controls(
  person: T.Group,
  visitors: Look[],
  stand: () => void,
  zoom: (factor: number) => void,
  showPair: () => void,
  setDay: (day: boolean) => void,
  assistant: { visible: boolean; set: (visible: boolean) => void },
) {
  const bar = document.createElement("aside");
  bar.className = "tower-tools";
  bar.innerHTML =
    '<button aria-label="Zoom out" title="Zoom out (−)">−</button><button aria-label="Zoom in" title="Zoom in (+)">+</button><button>Avatars</button><button class="locate">Find us</button><button>Sound off</button><button class="hud-toggle" title="Toggle HUD (H)">Hide HUD</button>';
  document.body.append(bar);
  const [minus, plus, edit, find, sound, hud] = bar.querySelectorAll("button");
  const more = document.createElement("button");
  more.className = "more-tools";
  more.append(icon("more"), "More");
  more.title = "More";
  more.setAttribute("aria-expanded", "false");
  more.onclick = () => {
    const open = bar.classList.toggle("expanded");
    more.setAttribute("aria-expanded", String(open));
    more.title = open ? "Less" : "More";
    more.replaceChildren(icon("more"), more.title);
  };
  plus.after(more);
  edit.prepend(icon("avatars"));
  sound.prepend(icon("muted"));
  hud.prepend(icon("hud"));
  minus.onclick = () => zoom(1 / 1.25);
  plus.onclick = () => zoom(1.25);
  find.onclick = showPair;
  const companion = document.createElement("button");
  find.after(companion);
  companion.className = "assistant-toggle";
  sound.className = "sound-toggle";
  sound.title = "Sound off";
  function label() {
    companion.textContent = assistant.visible
      ? "Hide assistant"
      : "Show assistant";
    companion.prepend(icon(assistant.visible ? "assistant" : "assistantOff"));
    companion.setAttribute("aria-pressed", String(assistant.visible));
    find.textContent = assistant.visible ? "Find us" : "Find me";
    find.prepend(icon("locate"));
    find.title = find.textContent;
    companion.title = companion.textContent;
  }
  companion.onclick = () => {
    assistant.set(!assistant.visible);
    label();
  };
  label();
  const mode = document.createElement("select");
  mode.setAttribute("aria-label", "Time of day");
  mode.title = "Auto follows local time from 7 am to 7 pm";
  for (const label of ["Auto", "Day", "Night"])
    mode.add(new Option("Lighting · " + label, label));
  mode.value = localStorage.getItem("tower.time") ?? "Auto";
  const extras = document.createElement("div");
  extras.className = "tower-extras";
  extras.id = "tower-extras";
  more.setAttribute("aria-controls", extras.id);
  extras.append(edit, mode);
  bar.append(extras);
  document.addEventListener("pointerdown", (event) => {
    if (bar.classList.contains("expanded") && !event.composedPath().includes(extras) &&
        !event.composedPath().includes(more)) more.click();
  });
  extras.addEventListener("click", (event) => {
    if (bar.classList.contains("expanded") && (event.target as Element).closest("button,a"))
      more.click();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && bar.classList.contains("expanded")) {
      event.stopImmediatePropagation();
      more.click();
      more.focus();
    }
  }, true);
  function applyTime() {
    const hour = new Date().getHours();
    const day =
      mode.value === "Auto" ? hour >= 7 && hour < 19 : mode.value === "Day";
    if (document.body.classList.contains("day") !== day) {
      document.body.classList.toggle("day", day);
      setDay(day);
    }
  }
  mode.onchange = () => {
    localStorage.setItem("tower.time", mode.value);
    applyTime();
  };
  applyTime();
  const timer = window.setInterval(() => {
    if (!document.querySelector("#maru.moving")) applyTime();
  }, 60000);
  const audio = new OfficeAudio("/office-ac.wav", "/city-air.wav");

  const mobile = matchMedia("(pointer: coarse)").matches;
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  let previousType: string | undefined;
  let enabled = false;
  let displayed = false;
  function stopSound() {
    audio.disable();
    if (session && previousType !== undefined) {
      try { session.type = previousType; } catch { /* optional platform API */ }
      previousType = undefined;
    }
  }
  function showSound(on: boolean) {
    displayed = on;
    const label = on ? "Sound on" : "Sound off";
    sound.title = label;
    sound.setAttribute("aria-label", label);
    sound.setAttribute("aria-pressed", String(on));
    sound.replaceChildren(icon(on ? "sound" : "muted"), label);
  }
  showSound(false);
  sound.onclick = async () => {
    if (enabled) {
      const wasPlaying = audio.running;
      enabled = false;
      stopSound();
      showSound(false);
      if (wasPlaying) return;
    }
    // Only a speaker tap can start a new session. Ignore repeat taps while
    // the browser unlocks playback and decodes the first ambience loop.
    sound.disabled = true;
    if (mobile && session) {
      try {
        previousType = session.type;
        session.type = "playback";
      } catch { /* Web Audio still works without Audio Session support. */ }
    }
    let timer = 0;
    const timeout = new Promise<boolean>(resolve => {
      timer = window.setTimeout(() => resolve(false), 10000);
    });
    try {
      enabled = await Promise.race([audio.enable(mobile), timeout]) && audio.running;
    } finally {
      clearTimeout(timer);
      if (!enabled) stopSound();
      showSound(enabled);
      sound.disabled = false;
    }
  };
  document.addEventListener("click", (event) => {
    if (enabled && !event.composedPath().includes(sound)) audio.resumeIfInterrupted();
  }, true);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && enabled) audio.resumeIfInterrupted();
  });
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) {
      clearInterval(timer);
      stopSound();
      audio.dispose();
    }
  });
  function updateHUD(hidden: boolean) {
    document.body.classList.toggle("clear-view", hidden);
    hud.textContent = hidden ? "Show HUD" : "Hide HUD";
    hud.setAttribute("aria-label", hud.textContent);
    hud.title = hud.textContent + " (H)";
    hud.prepend(icon("hud"));
  }
  function toggleHUD() {
    const hidden = !document.body.classList.contains("clear-view");
    if (bar.classList.contains("expanded")) more.click();
    updateHUD(hidden);
    try { localStorage.setItem("tower.hideHUD", String(hidden)); } catch { /* session only */ }
  }
  try { updateHUD(localStorage.getItem("tower.hideHUD") === "true"); }
  catch { updateHUD(false); }
  if (document.querySelector('meta[name="tower-desktop"]')) {
    const pair = pairingButton();
    pair.classList.add("local-pair");
    bar.prepend(pair);
  } else if (location.protocol === "https:" || document.querySelector('meta[name="tower-lan"]')) {
    const lock = document.createElement("button");
    lock.textContent = "Sign out";
    lock.onclick = async () => {
      try {
        const response = await fetch("/logout", {method: "POST"});
        if (response.ok || response.status === 401) {
          location.replace("/");
          return;
        }
      } catch { /* Show failure without claiming the session ended. */ }
      lock.textContent = "Retry sign out";
    };
    const passkey = document.createElement("a");
    passkey.href = "/passkey";
    passkey.textContent = "Add passkey";
    extras.append(pairingButton());
    if (location.protocol === "https:" && !/^\d+\.\d+\.\d+\.\d+$/.test(location.hostname)) extras.append(passkey);
    extras.append(lock);
  }
  hud.onclick = toggleHUD;
  const panel = document.createElement("dialog");
  panel.className = "fitting";
  panel.setAttribute("aria-label", "Choose avatars");
  panel.innerHTML =
    '<header><b>Avatars</b><button aria-label="Close">×</button></header><section><button>You</button><button>Assistant</button></section><article><div class="portrait"></div><form></form></article><footer><button>Cancel</button><button class="on">Save avatars</button></footer>';
  document.body.append(panel);
  const form = panel.querySelector("form")!;
  const tabs = panel.querySelectorAll<HTMLButtonElement>("section button");
  const [cancel, save] = panel.querySelectorAll("footer button");
  tabs[0].prepend(icon("person"));
  tabs[1].prepend(icon("assistant"));
  save.prepend(icon("check"));
  const symbols = {
    gender: "person",
    hair: "hair",
    outfit: "shirt",
    shade: "palette",
    fabric: "palette",
    skin: "palette",
  } as const;
  let index = 0,
    draft: Look[] = [];
  let preview: ReturnType<typeof portrait> | undefined;
  function choose(i: number) {
    index = i;
    tabs.forEach((b, j) => b.classList.toggle("on", j === i));
    form.replaceChildren();
    const labels = {
      gender: "Gender",
      hair: "Hair",
      outfit: "Outfit",
      shade: "Hair colour",
      fabric: "Clothing colour",
      skin: "Skin tone",
    };
    for (const k of Object.keys(labels) as (keyof Look)[]) {
      const label = document.createElement("label");
      label.append(icon(symbols[k]), labels[k]);
      const select = document.createElement("select");
      select.setAttribute("aria-label", labels[k]);
      for (const name of choices[k]) select.add(new Option(name));
      select.selectedIndex = draft[i][k];
      select.onchange = () => {
        draft[i][k] = select.selectedIndex;
        preview!(draft[i]);
      };
      label.append(select);
      form.append(label);
    }
    preview!(draft[i]);
  }
  tabs.forEach((b, i) => (b.onclick = () => choose(i)));
  edit.onclick = () => {
    draft = visitors.map((v) => ({ ...v }));
    panel.showModal();
    if (!preview) stand();
    preview ??= portrait(person, panel.querySelector(".portrait")!);
    choose(index);
  };
  panel
    .querySelector("header button")!
    .addEventListener("click", () => panel.close());
  cancel.addEventListener("click", () => panel.close());
  save.addEventListener("click", () => {
    localStorage.setItem("tower.visitors", JSON.stringify(draft));
    visitors.splice(0, 2, ...draft);
    panel.close();
    showPair();
  });
  window.addEventListener("keydown", (e) => {
    if (
      document.querySelector("#tower-menu") ||
      document.querySelector("dialog[open]") ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.target instanceof HTMLInputElement
    )
      return;
    if (e.key.toLowerCase() === "h" && !e.repeat) toggleHUD();
    if (e.key === "+" || e.key === "=") plus.click();
    if (e.key === "-") minus.click();
  });
  return (
    workers: AudibleWorker[],
    paused: boolean,
    x: number,
    z: number,
    extent: number,
    halfWidth: number,
    outside: boolean,
    speakers?: ReadonlySet<string>,
  ) => {
    audio.setOutside(outside);
    if (!enabled) return;
    if (displayed !== audio.running) showSound(audio.running);
    audio.update(
      paused ? [] : spatialMix(workers, x, z, extent, halfWidth, speakers),
      document.hidden,
    );
  };
}
