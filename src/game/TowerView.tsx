import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type Phaser from "phaser";
import type { OfficeClient, OfficeWorker } from "./client";
import { setRoomInput } from "./scene-input";
import { buildTower, findStoreys, whoNeedsMe, type Bay, type Storey } from "./tower";
import { floorNumber, seenAt, Signals } from "./tower-labels";
import { TowerFloors } from "./TowerFloors";
import "./tower.css";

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
  const frame = useRef<HTMLDialogElement>(null);
  const visible = open && live.towerEnabled;

  useEffect(() => {
    const onControl = (key: string) => {
      if (key === "tower-on") client.setTowerEnabled(true);
      const { selectedProjectId, state, towerEnabled } = client.getSnapshot();
      if ((key !== "tower" && key !== "tower-on") || !towerEnabled) return;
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
    const dialog = frame.current;
    if (!visible || !dialog) return;
    setRoomInput(game, false);
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[role=listbox]")?.focus();
    return () => {
      dialog.close();
      setRoomInput(game, true);
    };
  }, [visible, game]);

  const buildings = visible && live.state ? buildTower(live.state) : [];
  const building = buildings.find((entry) => entry.id === buildingId) ?? buildings[0];
  const storeys = findStoreys(building, query);
  const selected = storeys.find((storey) => storey.id === storeyId) ?? storeys[0];
  const selectedIndex = selected ? storeys.indexOf(selected) : -1;
  const waiting = visible && live.state ? whoNeedsMe(buildings, live.state.workers) : [];
  const preferences = live.state?.preferences;
  const filtered = Boolean(preferences && (preferences.soloGroupId || preferences.soloProjectId ||
    preferences.hideCompleted || preferences.hideInactive || preferences.attentionOnly));

  if (!visible) return null;

  async function travel(action: () => Promise<boolean>) {
    setError("");
    try {
      if (await action()) setOpen(false);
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
      ...(event.target instanceof HTMLInputElement ? {} : { Home: 0, End: storeys.length - 1 }),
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
    if (event.key.toLowerCase() === "t" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      setOpen(false);
    }
  }

  return (
    <dialog className="tower" aria-label="Tower" ref={frame} onCancel={() => setOpen(false)} onKeyDown={onKeyDown}>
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
            {selected ? (
              <TowerFloors
                label={`Floors in ${building.name}`}
                storeys={storeys}
                selected={selected}
                hereId={live.inLobby ? null : live.selectedProjectId}
                filtered={filtered}
                onSelect={(storey) => setStoreyId(storey.id)}
                onEnter={(storey) => void enter(storey)}
                onKeyDown={browse}
              />
            ) : (
              <p className="tower-none" role="status">No floor or worker matches “{query}”.</p>
            )}
            <button
              className="tower-lobby"
              onClick={() => {
                client.enterLobby();
                setOpen(false);
              }}
            >
              <span className="tower-level">G</span> Lobby
              {live.inLobby && <small>You are here</small>}
            </button>
          </section>
          <aside>
            {waiting.length > 0 && (
              <section aria-label="Who needs me">
                <h2>Who needs me</h2>
                <ul className="tower-waiting">
                  {waiting.map(({ worker, place }) => (
                    <li key={worker.id}>
                      <button onClick={() => void visit(worker)}>
                        <b className="signal-question">?</b>
                        <span>
                          {worker.name}
                          <small>
                            {place && place.building !== building && `${place.building.name}, `}
                            {place?.storey.name ?? "No project"} · since {seenAt(worker.since)}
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
    </dialog>
  );
}
