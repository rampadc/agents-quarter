import React from "react";
import type { Exchange, SharedHistory as Pair } from "../../server/shared-history";

const acts: Record<Exchange["kind"], string> = { delegated: "delegated work to", started: "started", messaged: "sent a message to" };
const times = (count: number) => (count === 1 ? "once" : `${count} times`);
/** Enough exchanges for the two to share a coffee. It is decoration and proves nothing. */
const coffeeAfter = 3;

type Props = { worker: { id: string; name: string }; pairs: Pair[]; privacy: boolean; onInspect: (id: string) => void };

/** Who this worker has demonstrably worked with, and the event behind every count. */
export function SharedHistory({ worker, pairs, privacy, onInspect }: Props) {
  if (!pairs.length)
    return <p className="menu-note">No exchanges recorded with a visible worker in the same project. Being in the same project does not count by itself.</p>;
  return pairs.map(({ key, worker: other, count, exchanges }) => {
    const name = (id: string) => (id === worker.id ? worker.name : other.name);
    return (
      <details key={key} className="desk-pair">
        <summary>
          Worked together {times(count)} · {other.name}
          {count >= coffeeAfter && <span className="desk-coffee" aria-hidden="true" title="They have earned a coffee. Just for show."> ☕</span>}
        </summary>
        <ol className="event-journal">
          {exchanges.map((exchange) => (
            <li key={exchange.id}>
              <time>{new Date(exchange.occurredAt).toLocaleString()}</time>
              <b>{name(exchange.from)} {acts[exchange.kind]} {name(exchange.to)}</b>
              <small>{exchange.provenance === "observed" ? "Observed" : "Reported by the source"}{!privacy && ` · event ${exchange.id}`}</small>
            </li>
          ))}
        </ol>
        {count > exchanges.length && <p className="menu-note">The latest {exchanges.length} are listed.</p>}
        <button onClick={() => onInspect(other.id)}>Open {other.name}</button>
      </details>
    );
  });
}
