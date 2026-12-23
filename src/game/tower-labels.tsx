import React from "react";
import type { Storey } from "./tower";

export const floorNumber = (level: number) => String(level).padStart(2, "0");

export function seenAt(instant: string) {
  const date = new Date(instant);
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return date.toDateString() === new Date().toDateString()
    ? time
    : `${date.toLocaleDateString([], { day: "numeric", month: "short" })}, ${time}`;
}

export function occupancy(storey: Storey, filtered: boolean) {
  if (!storey.bays.length) return filtered ? "No workers shown" : "No workers";
  if (storey.stale === storey.bays.length) return "Disconnected";
  return `${storey.active} active`;
}

export function Signals({ awaiting, finished }: { awaiting: number; finished: number }) {
  return (
    <span className="tower-signals">
      {awaiting > 0 && <b className="signal-question">? {awaiting}</b>}
      {finished > 0 && <b className="signal-finished">! {finished}</b>}
    </span>
  );
}
