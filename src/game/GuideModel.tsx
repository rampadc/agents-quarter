import React, { useEffect, useRef, useState } from "react";
import type { Guide, GuideAnswer, Plan } from "../../server/guide";
import type { PresetName } from "../../server/guide-provider";
import type { OfficeClient, OfficeWorker } from "./client";
import { presetLabels } from "./guide";

type Preview = ReturnType<Guide["preview"]>;
type Status = ReturnType<Guide["status"]>;
type Props = {
  client: OfficeClient; projectId: string | null; place: string; worker: OfficeWorker | null;
  preset: PresetName; reason: string; privacy: boolean; onInspect: (id: string) => void;
};
const describe = ({ model, effort }: Plan["requested"]) => `${model}, ${effort ? `${effort} effort` : "no effort setting"}`;
const failureText = (failure: unknown) => (failure instanceof Error ? failure.message : "Please try again.");

/** Free questions for a model you set up yourself. Nothing is sent until you press the button. */
export function GuideModel({ client, projectId, place, worker, preset, reason, privacy, onInspect }: Props) {
  const [status, setStatus] = useState<Status | null>(null);
  const [question, setQuestion] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [answer, setAnswer] = useState<GuideAnswer | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [changingGrant, setChangingGrant] = useState(false);
  const scope = { projectId, workerId: worker?.id ?? null };
  const grant = projectId ?? "lobby";
  // Leaving, or anything that remounts this, cancels the question and makes its answer unwelcome.
  const visit = useRef<AbortController | null>(null);

  useEffect(() => {
    const here = new AbortController();
    visit.current = here;
    client.request<Status>("guide").then(
      (latest) => { if (!here.signal.aborted) setStatus(latest); },
      (failure) => { if (!here.signal.aborted) setError(failureText(failure)); },
    );
    return () => visit.current?.abort();
  }, [client]);

  async function attempt<T>(action: (signal: AbortSignal) => Promise<T>, done: (result: T) => void) {
    const { signal } = visit.current!;
    try {
      const result = await action(signal);
      if (!signal.aborted) done(result);
    } catch (failure) {
      if (!signal.aborted) setError(failureText(failure));
    }
  }

  const provider = status?.provider;
  const plan = provider?.presets[preset];
  const allowed = Boolean(status?.grants.includes(grant));
  const subject = worker ? `${worker.name}'s desk` : place;
  const readRecords = () => attempt((signal) => client.request<Preview>("guide/preview", { ...scope, preset }, "POST", signal), setPreview);
  /** Taking access away also cancels a waiting question and clears everything written with it. */
  function withdraw() {
    visit.current!.abort();
    visit.current = new AbortController();
    setBusy(false);
    setAnswer(null);
    setPreview(null);
    setQuestion("");
  }
  async function setGrant(on: boolean) {
    setError("");
    if (!on) withdraw();
    const { signal } = visit.current!;
    setChangingGrant(true);
    await attempt(
      () => client.request<Pick<Status, "grants">>("guide/grants", { scope: grant, allowed: on }, "PATCH", signal),
      ({ grants }) => setStatus((current) => current && { ...current, grants }),
    );
    if (!signal.aborted) setChangingGrant(false);
  }
  async function ask() {
    if (!provider || !plan?.effective || busy) return;
    setBusy(true);
    setAnswer(null);
    setError("");
    const { signal: asking } = visit.current!;
    const limit = AbortSignal.timeout((provider.timeoutSeconds + 10) * 1000);
    await attempt(
      (signal) => client.request<GuideAnswer>("guide/ask", { ...scope, question, preset, expected: plan.effective, seen: preview?.seen ?? null }, "POST", AbortSignal.any([signal, limit])),
      (reply) => {
        setAnswer(reply);
        if (!reply.answered && reply.reason === "changed" && preview) void readRecords();
      },
    );
    if (asking.aborted) return;
    await attempt((signal) => client.request<Status>("guide", undefined, "GET", signal), setStatus);
    if (!asking.aborted) setBusy(false);
  }

  return (
    <section className="guide-model">
      <h2>Ask a model</h2>
      {privacy ? <p>Privacy mode is on, so nothing is sent to a model.</p>
        : status?.problem ? <p role="alert">{status.problem}</p>
        : !status ? <p role="status">{error || "Checking…"}</p>
        : !provider ? <p>No model is set up, so nothing leaves this app. The questions above work without one.</p>
        : (
          <>
            <dl>
              <dt>Preset</dt><dd>{presetLabels[preset]}. {reason}</dd>
              <dt>Asked for</dt><dd>{describe(plan!.requested)}</dd>
              <dt>Will use</dt><dd>{plan!.effective ? `${describe(plan!.effective)}, up to ${plan!.effective.maxOutputTokens} tokens` : "Nothing"}{plan!.note && `. ${plan!.note}`}</dd>
              <dt>Today</dt><dd>{provider.budget.spent} of {provider.budget.limit} tokens used</dd>
              <dt>Sent to</dt><dd>{provider.host}, on this computer</dd>
            </dl>
            <label className="guide-grant">
              <input type="checkbox" checked={allowed} disabled={changingGrant} onChange={(event) => void setGrant(event.target.checked)} />
              Let the model read {projectId ? place : "the totals for each floor"}
            </label>
            {allowed && plan!.effective && (
              <form onSubmit={(event) => { event.preventDefault(); void ask(); }}>
                <label>Your question about {subject}
                  <textarea value={question} maxLength={500} rows={2} onChange={(event) => setQuestion(event.target.value)} />
                </label>
                <button type="submit" disabled={busy || !question.trim()}>{busy ? "Waiting for the model…" : `Ask with ${presetLabels[preset]}`}</button>
                <details onToggle={(event) => {
                  setError("");
                  if (event.currentTarget.open) void readRecords();
                  else setPreview(null);
                }}>
                  <summary>See what is sent with it</summary>
                  <ol>{preview?.records.map((record, index) => <li key={index}>{record}</li>)}</ol>
                  {preview?.records.length === 0 && <p>No records.</p>}
                </details>
              </form>
            )}
            <div aria-live="polite">
              {error && <p role="alert">{error}</p>}
              {answer && !answer.answered && <p className="guide-refused">{answer.message}</p>}
              {answer?.answered && (
                <div className="guide-reply">
                  <p>{answer.text}</p>
                  {answer.truncated && <p>The answer hit its length limit.</p>}
                  <small>Written by {describe(answer.used)}. Check it against the records.</small>
                  {answer.citations.length === 0 ? <p>It cites no records, so treat it as opinion.</p> : (
                    <ol>
                      {answer.citations.map(({ number, text, workerId }) => (
                        <li key={number} value={number}>{text}{workerId && <button onClick={() => onInspect(workerId)}>Evidence</button>}</li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </div>
          </>
        )}
    </section>
  );
}
