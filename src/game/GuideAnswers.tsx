import React, { useEffect, useRef, useState } from "react";
import type { Store } from "../../server/store";
import type { OfficeClient, OfficeState, OfficeWorker } from "./client";
import { whoNeedsMe, type Building } from "./tower";
import { floorNumber } from "./tower-labels";
import { readVisit, saveVisit } from "./visits";

type Answer = { changed?: ReturnType<Store["changedSince"]>; together?: ReturnType<Store["workedTogether"]> };
/** The office can change many times a second. Reading history that often would slow the service down. */
const readGap = 2000;
type Props = {
  client: OfficeClient; state: OfficeState; buildings: Building[]; projectId: string | null; place: string;
  onInspect: (id: string) => void; onVisit: (worker: OfficeWorker) => void;
};
const questions = { needs: "Who needs me?", changed: "What changed?", together: "Who worked together?" } as const;
const when = (instant: string) => new Date(instant).toLocaleString();
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** Answers from the records alone. No model is involved. */
export function GuideAnswers({ client, state, buildings, projectId, place, onInspect, onVisit }: Props) {
  const [asked, setAsked] = useState<keyof typeof questions | null>(null);
  /** Counts presses, so asking the same question again reads it again. */
  const [round, setRound] = useState(0);
  const [answer, setAnswer] = useState<Answer>({});
  const [error, setError] = useState("");
  const visitKey = `guide:${projectId ?? "building"}`;
  const [mark] = useState(() => readVisit(visitKey));
  const [firstSince] = useState(() => new Date(Date.now() - 86_400_000).toISOString());
  /** Changes with the question, so a reply to the last one is dropped. */
  const sequence = useRef(0);
  const nextRead = useRef(0);

  // Asked again whenever the office changes, so an answer never outlives what it was based on.
  useEffect(() => {
    if (!asked || asked === "needs") return;
    const timer = setTimeout(async () => {
      nextRead.current = performance.now() + readGap;
      const request = sequence.current;
      const query = new URLSearchParams({ ...(asked === "changed" ? { since: mark?.at ?? firstSince } : {}), ...(projectId ? { projectId } : {}) });
      try {
        const latest: Answer = { [asked]: await client.request(`guide/${asked}?${query}`) };
        if (request !== sequence.current) return;
        setAnswer(latest);
        setError("");
        if (latest.changed?.seenTo) saveVisit(visitKey, { visitedAt: new Date().toISOString(), at: latest.changed.seenTo });
      } catch (failure) {
        if (request !== sequence.current) return;
        setAnswer({});
        setError(failure instanceof Error ? failure.message : "Please try again.");
      }
    }, Math.max(0, nextRead.current - performance.now()));
    return () => clearTimeout(timer);
  }, [asked, round, client, firstSince, mark, projectId, state, visitKey]);
  useEffect(() => () => { sequence.current = -1; }, []);
  const choose = (key: keyof typeof questions) => {
    sequence.current++;
    nextRead.current = 0;
    // The same question keeps its answer on screen until the new one arrives.
    if (key !== asked) setAnswer({});
    setError("");
    setAsked(key);
    setRound((count) => count + 1);
  };
  const { changed, together } = answer;
  const solo = Boolean(state.preferences.soloGroupId || state.preferences.soloProjectId);

  const everyone = asked === "needs" ? whoNeedsMe(buildings, state.workers) : [];
  const waiting = everyone.filter(({ worker }) => !projectId || worker.projectId === projectId);
  const elsewhere = everyone.length - waiting.length;
  return (
    <section>
      <div className="guide-questions">
        {Object.entries(questions).map(([key, label]) => (
          <button key={key} aria-pressed={asked === key} onClick={() => choose(key as keyof typeof questions)}>{label}</button>
        ))}
      </div>
      <div aria-live="polite" className="guide-answer">
        {error && <p role="alert">{error}</p>}
        {asked && asked !== "needs" && !error && !changed && !together && <p role="status">Reading the records…</p>}
        {asked === "needs" && (
          <>
            <p><b>{waiting.length ? `${plural(waiting.length, "worker")} waiting for you` : "Nobody is waiting for you"}</b>{projectId ? ` on ${place}` : solo ? " in your solo view, which leaves out other offices" : " in the building"}.
              {elsewhere > 0 && ` ${elsewhere} more on other floors.`}</p>
            <ul>
              {waiting.map(({ worker, place: spot }) => (
                <li key={worker.id}>
                  <span><b>? {worker.name}</b>{spot && ` · ${floorNumber(spot.storey.level)} ${spot.storey.name}`} · since {when(worker.since)}</span>
                  {worker.attention?.message && <p>{worker.attention.message}</p>}
                  <button onClick={() => onVisit(worker)}>Go to {worker.name}</button>
                  <button onClick={() => onInspect(worker.id)}>Evidence</button>
                </li>
              ))}
            </ul>
          </>
        )}
        {changed && (
          <>
            <p><b>{changed.total ? plural(changed.total, "change") : "No recorded changes"}</b>{" "}
              {mark ? `since you last asked here, ${when(mark.visitedAt)}` : "in the last 24 hours. Next time I will count from now"}.</p>
            <ul>
              {changed.items.map(({ id, type, occurredAt, message, worker }) => (
                <li key={`${worker.id}:${id}`}>
                  <span>{when(occurredAt)} · <b>{worker.name}</b> · {type.replaceAll(".", " ")}</span>
                  {message && <p>{message}</p>}
                  <button onClick={() => onInspect(worker.id)}>Evidence</button>
                </li>
              ))}
            </ul>
            {changed.total > changed.items.length && <p>The latest {changed.items.length} are listed.</p>}
          </>
        )}
        {together && (
          <>
            {!together.length && <p><b>No exchanges are recorded{projectId ? ` on ${place}` : ""}.</b> Being in the same project does not count by itself.</p>}
            <ul>
              {together.map(({ key, workers: [first, second], count, exchanges: [latest] }) => (
                <li key={key}>
                  <span><b>{first.name} and {second.name}</b> · {count === 1 ? "once" : `${count} times`} · last {when(latest.occurredAt)}</span>
                  <button onClick={() => onInspect(first.id)}>Evidence</button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
