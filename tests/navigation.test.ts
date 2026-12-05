import test from 'node:test';
import assert from 'node:assert/strict';
import { findPath, key, Movement, OfficeLayout, Reservations } from '../src/navigation.ts';

test('pathfinding takes the shortest cardinal route around furniture', () => {
  const start = { x: 0, y: 0 };
  const end = { x: 2, y: 0 };
  assert.deepEqual(findPath(start, end, 3, 2, new Set(['1,0'])), [
    { x: 0, y: 1 },
    { x: 1, y: 1 },
    { x: 2, y: 1 },
    end,
  ]);
  assert.deepEqual(findPath(start, end, 3, 2, new Set(['1,0', '1,1'])), []);
  assert.deepEqual(findPath(start, end, 3, 2, new Set([key(end)])), []);
  assert.deepEqual(findPath(start, { x: 3, y: 0 }, 3, 2, new Set()), []);
});

test('office growth preserves coordinates and every workstation remains reachable', () => {
  const original = new OfficeLayout(7);
  const expanded = new OfficeLayout(100);
  assert.equal(expanded.width, original.width);
  assert.ok(expanded.height > original.height);
  assert.deepEqual(expanded.desks.slice(0, original.desks.length), original.desks);
  assert.equal(new Set(expanded.desks.map(desk => key(desk.seat))).size, 100);

  for (const desk of expanded.desks) {
    const movement = new Movement(expanded.entrance);
    assert.ok(movement.goTo(desk.seat, expanded));
    assert.deepEqual(movement.path.at(-1), desk.seat);
    assert.ok(movement.path.every(tile => !expanded.blocked.has(key(tile))));
  }
});

test('reservations are unique, persistent on growth, and reusable on release', () => {
  const small = new OfficeLayout(1);
  const expanded = new OfficeLayout(100);
  const reservations = new Reservations();
  assert.deepEqual(reservations.reserve('worker-0', small), small.desks[0]);
  assert.equal(reservations.reserve('worker-1', small), undefined);

  const workers = expanded.desks.map((_, index) => `worker-${index}`);
  const seats = workers.map(worker => reservations.reserve(worker, expanded)?.seat);
  assert.ok(seats.every(Boolean));
  assert.deepEqual(seats[0], small.desks[0].seat);
  assert.equal(new Set(seats.map(seat => seat && key(seat))).size, 100);
  assert.equal(reservations.reserve('overflow', expanded), undefined);

  reservations.release('worker-0');
  assert.deepEqual(reservations.reserve('overflow', expanded), expanded.desks[0]);
  reservations.reconcile(workers.slice(2));
  assert.deepEqual(reservations.reserve('replacement', expanded), expanded.desks[0]);
  assert.deepEqual(reservations.reserve('worker-2', expanded), expanded.desks[2]);
});

test('movement advances by elapsed time and finishes its current segment when retargeted', () => {
  const layout = new OfficeLayout(1);
  const movement = new Movement(layout.entrance, 2);
  assert.ok(movement.goTo({ x: 9, y: 1 }, layout));
  movement.step(0.25);
  assert.deepEqual(movement.position, { x: 7.5, y: 1 });

  assert.equal(movement.goTo(layout.desks[0], layout), false);
  assert.deepEqual(movement.target, { x: 9, y: 1 });
  assert.ok(movement.goTo({ x: 8, y: 2 }, layout));
  assert.deepEqual(movement.position, { x: 7.5, y: 1 });
  movement.step(0.5);
  assert.deepEqual(movement.position, { x: 8, y: 1.5 });
  movement.step(2);
  assert.deepEqual(movement.position, movement.target);
  assert.deepEqual(movement.path, []);
});

test('movement keeps chairs clear while routing to another tile', () => {
  const layout = new OfficeLayout(1);
  const chair = layout.desks[0].seat;
  const movement = new Movement({ x: 1, y: 4 });
  const exit = { x: 3, y: 4 };
  assert.ok(movement.goTo(exit, layout));
  assert.ok(movement.path.every(tile => key(tile) !== key(chair)));
  assert.ok(movement.goTo(chair, layout));
  movement.step(1);
  assert.deepEqual(movement.position, chair);
  assert.ok(movement.goTo(exit, layout));
  movement.step(1);
  assert.deepEqual(movement.position, exit);
});
