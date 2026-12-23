import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type Phaser from "phaser";
import type { OfficeClient, OfficeWorker } from "./client";
import { GuideAnswers } from "./GuideAnswers";
import { GuideModel } from "./GuideModel";
import { looks, presetLabels, readGuide, resolveProfile, saveGuide, workModes, defaultGuide, type GuidePreferences, type WorkMode } from "./guide";
import { setRoomInput } from "./scene-input";
import { buildTower } from "./tower";
import "./guide.css";

/** Your companion's desk: who they are here, what they can tell you, and an optional model. */
export function GuideDock({ game, client }: { game: Phaser.Game; client: OfficeClient }) {
  const live = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const [open, setOpen] = useState(false);
  const [preferences, setPreferences] = useState(readGuide);
  const [selected, setSelected] = useState<string | null>(null);
  const frame = useRef<HTMLDialogElement>(null);
  const visible = open && live.towerEnabled;

  useEffect(() => {
    const onControl = (key: string) => {
      if (key === "guide" && client.getSnapshot().towerEnabled) setOpen(true);
    };
    const onSelect = (worker: { id: string } | null | undefined) => setSelected(worker?.id ?? null);
    game.events.on("room-control", onControl);
    game.events.on("room-select", onSelect);
    return () => {
      game.events.off("room-control", onControl);
      game.events.off("room-select", onSelect);
    };
  }, [game, client]);

  /** Set when the chip was pressed by keyboard. Otherwise focus stays with the room, so the walking keys work. */
  const returnTo = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const dialog = frame.current;
    if (!visible || !dialog) return;
    setRoomInput(game, false);
    dialog.showModal();
    return () => {
      dialog.close();
      setRoomInput(game, true);
      returnTo.current?.focus();
      returnTo.current = null;
    };
  }, [visible, game]);

  const { state, inLobby } = live;
  if (!live.towerEnabled || !state) return null;
  const buildings = buildTower(state);
  const storey = inLobby ? undefined : buildings.flatMap(({ storeys }) => storeys).find(({ id }) => id === live.selectedProjectId);
  const projectId = storey?.id ?? null;
  const worker = state.workers.find(({ id, projectId: floor }) => id === selected && floor === projectId) ?? null;
  const profile = resolveProfile({ inLobby: !projectId, projectId }, preferences);
  const place = storey?.name ?? "Lobby";

  function change(next: Partial<GuidePreferences>) {
    const saved = { ...preferences, ...next };
    setPreferences(saved);
    saveGuide(saved);
    game.events.emit("guide-look", saved.clothes);
  }
  function setMode(mode: WorkMode) {
    if (projectId) change({ floors: { ...preferences.floors, [projectId]: mode } });
  }
  function inspect(id: string) {
    setOpen(false);
    game.events.emit("room-control", `inspect:${id}`);
  }
  async function visit(target: OfficeWorker) {
    if (await client.focus(target)) setOpen(false);
  }

  return (
    <>
      <button className="guide-chip" onClick={(event) => { returnTo.current = event.detail ? null : event.currentTarget; setOpen(true); }}>
        <span><b>{preferences.name}</b>, your companion</span>
        <span>{profile.role} · {presetLabels[profile.preset]}</span>
      </button>
      {visible && (
        <dialog className="guide" aria-label={preferences.name} ref={frame} onCancel={() => setOpen(false)}>
          <header>
            <h1>{preferences.name}</h1>
            <p>{profile.role} · {place}</p>
            <button onClick={() => setOpen(false)}>Close</button>
          </header>
          {/* A new place, desk or privacy setting is a new conversation. Nothing carries over. */}
          <GuideAnswers
            key={`answers:${projectId}:${state.preferences.privacyMode}`}
            client={client} state={state} buildings={buildings} projectId={projectId} place={place}
            onInspect={inspect} onVisit={(target) => void visit(target)}
          />
          <GuideModel
            key={`model:${projectId}:${worker?.id}:${state.preferences.privacyMode}:${profile.preset}`}
            client={client} projectId={projectId} place={place} worker={worker} preset={profile.preset} reason={profile.reason}
            privacy={state.preferences.privacyMode} onInspect={inspect}
          />
          <details className="guide-settings">
            <summary>Settings for {preferences.name}</summary>
            <label>Name <input value={preferences.name} maxLength={24} onChange={(event) => change({ name: event.target.value })} onBlur={() => setPreferences(readGuide())} /></label>
            <label>Clothes <select value={preferences.clothes} onChange={(event) => change({ clothes: Number(event.target.value) })}>
              {Object.entries(looks).map(([label, value]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            {projectId && <label>This floor does <select value={preferences.floors[projectId] ?? "engineering"} onChange={(event) => setMode(event.target.value as WorkMode)}>
              {Object.entries(workModes).map(([mode, { label, preset }]) => <option key={mode} value={mode}>{label} ({presetLabels[preset]})</option>)}
            </select></label>}
            <label>Preset <select value={preferences.override ?? ""} onChange={(event) => change({ override: (event.target.value || null) as GuidePreferences["override"] })}>
              <option value="">Choose by floor</option>
              {Object.entries(presetLabels).map(([preset, label]) => <option key={preset} value={preset}>{label} everywhere</option>)}
            </select></label>
            <button onClick={() => change(defaultGuide)}>Reset</button>
          </details>
        </dialog>
      )}
    </>
  );
}
