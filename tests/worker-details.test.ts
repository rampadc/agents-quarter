import test from 'node:test';
import assert from 'node:assert/strict';
import type { EventRecord } from '../server/domain';
import type { OfficeWorker } from '../src/game/client';
import { ageOf, deskFacts, hasUnreadCompletion, isNewSince, markVisit, mergeHistory, sinceLastVisit, staleReason, stoppedReason } from '../src/game/worker-details';

test('stopped explanations distinguish interrupted turns from unavailable source activity', () => {
  assert.equal(stoppedReason('interrupted'), 'The last turn was interrupted.');
  assert.match(stoppedReason('disconnected')!, /current activity is unavailable/);
  assert.equal(stoppedReason('planning'), null);
});

test('an earlier unread completion does not notify while the conversation has newer work', () => {
  assert.equal(hasUnreadCompletion({completion:{unread:true,current:false}}), false);
  assert.equal(hasUnreadCompletion({completion:{unread:true,current:true}}), true);
  assert.equal(hasUnreadCompletion({completion:{unread:true}}), true);
});

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 17, minute)).toISOString();
const events = (...minutes: number[]) => minutes.map((minute) => ({ id: `e${minute}`, receivedAt: at(minute) }));

const seenAt = (minute: number) => markVisit(events(minute), null, Date.parse(at(minute)));

test('a first visit marks nothing, and the mark never moves back', () => {
  assert.equal(sinceLastVisit(events(2, 1), false, 0, null), 'first');
  const mark = seenAt(2);
  assert.equal(sinceLastVisit(events(5, 2, 1), false, 1, mark), 'complete');
  assert.deepEqual(events(5, 2, 1).map((event) => isNewSince(mark, event)), [true, false, false]);
  assert.equal(markVisit(events(1), mark, Date.parse(at(9))).at, mark.at);
});

test('news that is not loaded or no longer kept is admitted', () => {
  assert.equal(sinceLastVisit(events(9, 1), true, 2, seenAt(1)), 'partial', 'a late arrival sits on an older page');
  assert.equal(sinceLastVisit(events(9, 8), false, 2, seenAt(1)), 'gap');
  assert.equal(sinceLastVisit([], false, 0, seenAt(1)), 'gap');
  assert.equal(sinceLastVisit(events(9), false, 1, markVisit([], null, 0)), 'complete', 'nothing had been seen, so nothing was lost');
});

test('zero is reported and null is listed as missing', () => {
  const worker = { provenance: 'reported', task: null, sessionTitle: 'Parser chat', model: 'model-x', reasoning: null, progress: 0 } as unknown as OfficeWorker;
  const { reported, missing } = deskFacts(worker, false);
  assert.ok(reported.some(([label, value]) => label === 'Progress' && value === '0%'));
  assert.ok(reported.some(([label, value]) => label === 'Chat title' && value === 'Parser chat'));
  assert.deepEqual(missing, ['Task', 'Reasoning']);
  assert.ok(!JSON.stringify(deskFacts(worker, true)).includes('Parser chat'));
});

test('a lost connection is explained without claiming the work ended', () => {
  const worker = { status: 'implementing', provider: 'claude-code' } as const;
  assert.equal(staleReason(worker, undefined, true), null);
  assert.match(staleReason(worker, undefined, false)!, /last known/);
  assert.match(staleReason(worker, { status: 'disconnected', lastSeenAt: null }, true)!, /^Claude Code is disconnected/);
  assert.equal(ageOf(at(1), Date.parse(at(1))), 'less than a minute ago');
  assert.equal(ageOf(at(1), Date.parse(at(2))), '1 minute ago');
});

test('a refreshed page keeps older pages only when the two meet', () => {
  const history = (minutes: number[], more: boolean) => ({ events: events(...minutes) as EventRecord[], more });
  const ids = (value: { events: EventRecord[] }) => value.events.map(({ id }) => id);
  const joined = mergeHistory(history([3, 2, 1], false), history([4, 3], true));
  assert.deepEqual([ids(joined), joined.more], [['e4', 'e3', 'e2', 'e1'], false]);
  const dropped = mergeHistory(history([3, 2, 1], false), history([3], false));
  assert.deepEqual(ids(dropped), ['e3'], 'events the service dropped do not come back');
  const apart = mergeHistory(history([2, 1], false), history([9, 8], true));
  assert.deepEqual([ids(apart), apart.more], [['e9', 'e8'], true]);
});
