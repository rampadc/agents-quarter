import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CubicBezierCurve3, Vector3} from 'three';
import {flight, flightPosition, chunkPosition} from './chunk-motion.js';

const curve = new CubicBezierCurve3(
  new Vector3(9,0,0), new Vector3(6.5,.6,-.8),
  new Vector3(4.25,.65,0), new Vector3(2.9,0,-.5)
);
const offset = new Vector3(-.5,.32,.22);

test('a chunk starts attached, accelerates along the bend and reaches the disk', () => {
  const trajectory=flight(curve,offset);
  const position = elapsed => chunkPosition(curve,offset,flightPosition(trajectory,elapsed),new Vector3());
  const start = position(0);
  assert.deepEqual(start,curve.v0.clone().add(offset));
  assert.ok(position(.001).distanceTo(start)<.00001);
  assert.ok(position(trajectory.duration).distanceTo(curve.v3)<1e-8);
  let last = start;
  let previousDistance = 0;
  for (let i=1; i<=20; i++) {
    const next = position(i*trajectory.duration/20);
    const distance = next.distanceTo(last);
    assert.ok(distance>previousDistance);
    previousDistance=distance;
    last=next;
  }
  const midpoint = position(trajectory.duration/2);
  position(trajectory.duration*.85);
  assert.deepEqual(position(trajectory.duration/2),midpoint);
});

test('pieces released farther out take longer to arrive', () => {
  const near=flight(curve,new Vector3(-.8,0,0));
  const far=flight(curve,new Vector3(.8,0,0));
  assert.ok(far.duration>near.duration);
  assert.ok(flightPosition(near,5)>flightPosition(far,5));
});
