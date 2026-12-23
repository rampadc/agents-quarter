import React, { useLayoutEffect, useRef, useState } from "react";
import { visibleRows, type Bay, type Storey } from "./tower";
import { floorNumber, occupancy, seenAt, Signals } from "./tower-labels";

const storeyHeight = 58;
const rowId = (storey: Storey) => `storey-${storey.level}`;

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

/** The building in section. Only the floors near the viewport are drawn. */
export function TowerFloors({ label, storeys, selected, hereId, filtered, onSelect, onEnter, onKeyDown }: {
  label: string;
  storeys: Storey[];
  selected: Storey;
  hereId: string | null;
  filtered: boolean;
  onSelect: (storey: Storey) => void;
  onEnter: (storey: Storey) => void;
  onKeyDown: React.KeyboardEventHandler;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ top: 0, height: 600 });
  const selectedIndex = storeys.indexOf(selected);
  const carIndex = storeys.findIndex((storey) => storey.id === hereId);
  const rows = visibleRows(storeys.length, viewport.top, viewport.height, storeyHeight);

  function measure() {
    if (list.current) setViewport({ top: list.current.scrollTop, height: list.current.clientHeight });
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(measure);
    if (list.current) observer.observe(list.current);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const top = selectedIndex * storeyHeight;
    if (top < element.scrollTop) element.scrollTop = top;
    else if (top + storeyHeight > element.scrollTop + element.clientHeight)
      element.scrollTop = top + storeyHeight - element.clientHeight;
  }, [selectedIndex]);

  return (
    <div
      className="tower-storeys"
      role="listbox"
      tabIndex={0}
      aria-label={label}
      aria-activedescendant={rowId(selected)}
      ref={list}
      onKeyDown={onKeyDown}
      onScroll={measure}
    >
      <div className="tower-height" role="presentation" style={{ height: storeys.length * storeyHeight }}>
        <div className="tower-shaft" aria-hidden="true">
          {carIndex >= 0 && <i style={{ transform: `translateY(${carIndex * storeyHeight}px)` }} />}
        </div>
        {storeys.map((storey, index) => (index >= rows.start && index < rows.end) || index === selectedIndex ? (
          <div
            key={storey.id}
            id={rowId(storey)}
            role="option"
            aria-selected={index === selectedIndex}
            aria-setsize={storeys.length}
            aria-posinset={index + 1}
            aria-label={describe(storey, filtered) + (index === carIndex ? ". You are here" : "")}
            className="tower-storey"
            style={{ top: index * storeyHeight, height: storeyHeight }}
            onClick={() => onSelect(storey)}
            onDoubleClick={() => onEnter(storey)}
          >
            <span className="tower-level">{floorNumber(storey.level)}</span>
            <span className="tower-name">
              <b>{storey.name}</b>
              <small>{occupancy(storey, filtered)}{index === carIndex && " · You are here"}</small>
            </span>
            <span className="tower-bays">
              {storey.bays.slice(0, 16).map((bay) => <i key={bay.worker.id} className={bayLight(bay)} />)}
              {storey.bays.length > 16 && <small>+{storey.bays.length - 16}</small>}
            </span>
            <Signals awaiting={storey.awaiting} finished={storey.finished} />
          </div>
        ) : null)}
      </div>
    </div>
  );
}
