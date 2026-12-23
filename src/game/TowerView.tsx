import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type Phaser from "phaser";
import type { OfficeClient, OfficeWorker } from "./client";
import { setRoomInput } from "./scene-input";
import {
  buildTower,
  findStoreys,
  visibleRows,
  whoNeedsMe,
  type Bay,
  type Storey,
} from "./tower";
import "./tower.css";

const storeyHeight = 58;
const focusable = "button:not(:disabled),input,select,[tabindex='0']";
const floorNumber = (level: number) => String(level).padStart(2, "0");

function seenAt(instant: string) {
  const date = new Date(instant);
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return date.toDateString() === new Date().toDateString()
    ? time
    : `${date.toLocaleDateString([], { day: "numeric", month: "short" })}, ${time}`;
}

function occupancy(storey: Storey, filtered: boolean) {
  if (!storey.bays.length) return filtered ? "No workers shown" : "No workers";
  if (storey.stale === storey.bays.length) return "Disconnected";
  return `${storey.active} active`;
}

function describe(storey: Storey, filtered: boolean) {
  return [
    `Floor ${storey.level}, ${storey.name}`,
    occupancy(storey, filtered),
    storey.awaiting && `${storey.awaiting} waiting for you`,
    storey.finished && `${storey.finished} finished, unread`,
    storey.stale && `${storey.stale} disconnected`,
    storey.lastObservedAt && `last seen ${seenAt(storey.lastObservedAt)}`,
  ].filter(Boolean).join(". ");
}

function bayLight(bay: Bay) {
  if (bay.stale) return "stale";
  if (bay.notice === "attention") return "awaiting";
  return bay.state === "Working" || bay.state === "Planning" ? "lit" : "dim";
}

function Signals({ awaiting, finished }: { awaiting: number; finished: number }) {
  return (
    <span className="tower-signals">
      {awaiting > 0 && <b className="signal-question">? {awaiting}</b>}
      {finished > 0 && <b className="signal-finished">! {finished}</b>}
    </span>
  );
}

function Desk({ bay, parent, visit }: { bay: Bay; parent?: string; visit: () => void }) {
  const { worker } = bay;
  const message = bay.notice === "attention"
    ? worker.attention?.message
    : bay.notice === "completed" ? worker.completion?.message : worker.task;
  return (
    <li>
      <span className="tower-desk-name">
        <b>{worker.name}</b>
        <Signals
          awaiting={Number(bay.notice === "attention")}
          finished={Number(bay.notice === "completed")}
        />
      </span>
      <small>
        {bay.stale ? "Disconnected" : bay.state}
        {" · "}last seen {seenAt(worker.lastObservedAt)}
        {parent && ` · with ${parent}`}
      </small>
      {message && <p>{message}</p>}
      <button onClick={visit}>Go to desk</button>
    </li>
  );
}

export function TowerView({ game, client }: { game: Phaser.Game; client: OfficeClient }) {
  const live = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const [open, setOpen] = useState(false);
  const [buildingId, setBuildingId] = useState<string | null>(null);
  const [storeyId, setStoreyId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [viewport, setViewport] = useState({ top: 0, height: 600 });
  const frame = useRef<HTMLDivElement>(null);
  const shaft = useRef<HTMLDivElement>(null);
  const visible = open && live.towerEnabled;

  useEffect(() => {
    const onControl = (key: string) => {
      const { selectedProjectId, state, towerEnabled } = client.getSnapshot();
      if (key !== "tower" || !towerEnabled) return;
      const here = state && buildTower(state).find((building) =>
        building.storeys.some((storey) => storey.id === selectedProjectId));
      setBuildingId(here?.id ?? null);
      setStoreyId(selectedProjectId);
      setQuery("");
      setError("");
      setOpen(true);
    };
    game.events.on("room-control", onControl);
    return () => {
      game.events.off("room-control", onControl);
    };
  }, [game, client]);

  useLayoutEffect(() => {
    if (!visible) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    setRoomInput(game, false);
    shaft.current?.focus();
    return () => {
      setRoomInput(game, true);
      previousFocus?.focus();
    };
  }, [visible, game]);

  const buildings = visible && live.state ? buildTower(live.state) : [];
  const building = buildings.find((entry) => entry.id === buildingId) ?? buildings[0];
  const storeys = findStoreys(building, query);
  const selected = storeys.find((storey) => storey.id === storeyId) ?? storeys[0];
  const selectedIndex = selected ? storeys.indexOf(selected) : -1;
  const carIndex = storeys.findIndex((storey) => storey.id === live.selectedProjectId);
  const hasRows = storeys.length > 0;
  const waiting = whoNeedsMe(buildings);
  const preferences = live.state?.preferences;
  const filtered = Boolean(preferences && (preferences.soloGroupId || preferences.soloProjectId ||
    preferences.hideCompleted || preferences.hideInactive || preferences.attentionOnly));
  const rows = visibleRows(storeys.length, viewport.top, viewport.height, storeyHeight);

  useLayoutEffect(() => {
    const element = shaft.current;
    if (!visible || !element) return;
    const measure = () => setViewport({ top: element.scrollTop, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible, hasRows]);

  useLayoutEffect(() => {
    const element = shaft.current;
    if (!visible || !element || selectedIndex < 0) return;
    const top = selectedIndex * storeyHeight;
    if (top < element.scrollTop) element.scrollTop = top;
    else if (top + storeyHeight > element.scrollTop + element.clientHeight)
      element.scrollTop = top + storeyHeight - element.clientHeight;
  }, [visible, selectedIndex]);

  if (!visible) return null;

  async function travel(action: () => Promise<unknown>) {
    setError("");
    try {
      await action();
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reach that floor.");
    }
  }
  const enter = (storey: Storey) => travel(() => client.enterProject(storey.id));
  const visit = (worker: OfficeWorker) => travel(() => client.focus(worker));

  function browse(event: React.KeyboardEvent) {
    const steps: Record<string, number> = {
      ArrowUp: selectedIndex - 1,
      ArrowDown: selectedIndex + 1,
      PageUp: selectedIndex - 5,
      PageDown: selectedIndex + 5,
      ...(event.target === shaft.current ? { Home: 0, End: storeys.length - 1 } : {}),
    };
    if (event.key === "Enter" && selected) {
      event.preventDefault();
      void enter(selected);
    } else if (event.key in steps && storeys.length) {
      event.preventDefault();
      const index = Math.min(storeys.length - 1, Math.max(0, steps[event.key]));
      setStoreyId(storeys[index].id);
    }
  }
  function onKeyDown(event: React.KeyboardEvent) {
    const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement;
    if (event.key === "Escape" || (event.key.toLowerCase() === "t" && !typing &&
        !event.metaKey && !event.ctrlKey && !event.altKey)) {
      event.preventDefault();
      setOpen(false);
    }
    if (event.key !== "Tab") return;
    const nodes = [...(frame.current?.querySelectorAll<HTMLElement>(focusable) ?? [])];
    const edge = event.shiftKey ? nodes[0] : nodes.at(-1);
    if (document.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? nodes.at(-1) : nodes[0])?.focus();
  }

  const shown = storeys
    .map((storey, index) => ({ storey, index }))
    .filter(({ index }) => (index >= rows.start && index < rows.end) || index === selectedIndex);

  return (
    <div className="tower" role="dialog" aria-modal="true" aria-label="Tower" ref={frame} onKeyDown={onKeyDown}>
      <header>
        <h1>{building?.name ?? "Tower"}</h1>
        {buildings.length > 1 && (
          <select
            aria-label="Building"
            value={building?.id ?? ""}
            onChange={(event) => {
              setBuildingId(event.target.value || null);
              setStoreyId(null);
            }}
          >
            {buildings.map((entry) => (
              <option key={entry.id} value={entry.id ?? ""}>{entry.name}</option>
            ))}
          </select>
        )}
        {building && (
          <input
            type="search"
            aria-label="Find a floor or worker"
            placeholder="Find a floor or worker"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={browse}
          />
        )}
        <button onClick={() => setOpen(false)}>Back to floor</button>
      </header>
      {!live.connected && (
        <p className="tower-banner" role="status">Local service offline. This is the last state received.</p>
      )}
      {filtered && (
        <p className="tower-banner">Some workers are filtered out in Settings, so counts may be low.</p>
      )}
      {error && <p className="tower-banner" role="alert">{error}</p>}
      {!building ? (
        <section className="tower-empty">
          <h2>{live.state ? "No floors yet" : "Waiting for the local service"}</h2>
          {live.state && (
            <>
              <p>Floors appear when a project is connected and assigned to an office.</p>
              <button onClick={() => {
                setOpen(false);
                game.events.emit("room-control", "connections");
              }}>Set up a connection</button>
            </>
          )}
        </section>
      ) : (
        <main>
          <section className="tower-section">
            <div className="tower-roof" aria-hidden="true" />
            {hasRows ? (
              <div
                className="tower-storeys"
                role="listbox"
                tabIndex={0}
                aria-label={`Floors in ${building.name}`}
                aria-activedescendant={selected && `storey-${selected.id}`}
                ref={shaft}
                onKeyDown={browse}
                onScroll={(event) => {
                  const { scrollTop: top, clientHeight: height } = event.currentTarget;
                  setViewport({ top, height });
                }}
              >
                <div className="tower-height" role="presentation" style={{ height: storeys.length * storeyHeight }}>
                  <div className="tower-shaft" aria-hidden="true">
                    {carIndex >= 0 && (
                      <i style={{ transform: `translateY(${carIndex * storeyHeight}px)` }} />
                    )}
                  </div>
                  {shown.map(({ storey, index }) => (
                    <div
                      key={storey.id}
                      id={`storey-${storey.id}`}
                      role="option"
                      aria-selected={storey === selected}
                      aria-setsize={storeys.length}
                      aria-posinset={index + 1}
                      aria-label={describe(storey, filtered) + (index === carIndex ? ". You are here" : "")}
                      className="tower-storey"
                      style={{ top: index * storeyHeight, height: storeyHeight }}
                      onClick={() => setStoreyId(storey.id)}
                      onDoubleClick={() => void enter(storey)}
                    >
                      <span className="tower-level">{floorNumber(storey.level)}</span>
                      <span className="tower-name">
                        <b>{storey.name}</b>
                        <small>{occupancy(storey, filtered)}{index === carIndex && " · You are here"}</small>
                      </span>
                      <span className="tower-bays">
                        {storey.bays.slice(0, 16).map((bay) => (
                          <i key={bay.worker.id} className={bayLight(bay)} />
                        ))}
                        {storey.bays.length > 16 && <small>+{storey.bays.length - 16}</small>}
                      </span>
                      <Signals awaiting={storey.awaiting} finished={storey.finished} />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="tower-none" role="status">No floor or worker matches “{query}”.</p>
            )}
          </section>
          <aside>
            {waiting.length > 0 && (
              <section aria-label="Who needs me">
                <h2>Who needs me</h2>
                <ul className="tower-waiting">
                  {waiting.map(({ building: home, storey, bay }) => (
                    <li key={bay.worker.id}>
                      <button onClick={() => void visit(bay.worker)}>
                        <b className="signal-question">?</b>
                        <span>
                          {bay.worker.name}
                          <small>
                            {home !== building && `${home.name}, `}{storey.name} · since {seenAt(bay.worker.since)}
                          </small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {selected && (
              <section aria-label="Selected floor">
                <h2>{floorNumber(selected.level)} {selected.name}</h2>
                <p>
                  {selected.lastObservedAt
                    ? `Last seen ${seenAt(selected.lastObservedAt)}`
                    : filtered ? "No workers shown on this floor." : "Nobody is on this floor."}
                </p>
                <button className="tower-enter" onClick={() => void enter(selected)}>Enter floor</button>
                <ul className="tower-desks">
                  {selected.bays.map((bay) => (
                    <Desk
                      key={bay.worker.id}
                      bay={bay}
                      parent={selected.bays.find(({ worker }) => worker.id === bay.worker.parentId)?.worker.name}
                      visit={() => void visit(bay.worker)}
                    />
                  ))}
                </ul>
              </section>
            )}
          </aside>
        </main>
      )}
      <footer>Arrows choose a floor · Enter goes there · Esc returns</footer>
    </div>
  );
}
