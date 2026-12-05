import test from 'node:test';
import assert from 'node:assert/strict';
import { stoppedReason, hasUnreadCompletion } from '../src/game/worker-details';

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
