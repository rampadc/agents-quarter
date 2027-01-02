import assert from 'node:assert/strict';
import test from 'node:test';
import {integrate, simulation} from './debris.js';

test('independent circular orbits retain radius and angular momentum', () => {
  const position = new Float64Array([4,0,0, 8,0,0]);
  const velocity = new Float64Array([0,0,.5, 0,0,Math.sqrt(1/8)]);
  for (let i=0; i<1500; i++) integrate(position,velocity,2,.16);
  for (const [i,radius] of [[0,4],[3,8]]) {
    const r = Math.hypot(position[i],position[i+2]);
    const angularMomentum = position[i]*velocity[i+2]-position[i+2]*velocity[i];
    assert.ok(Math.abs(r-radius)<.002);
    assert.ok(Math.abs(angularMomentum-Math.sqrt(radius))<1e-9);
  }
});

test('stripped layers never regrow and seeking reproduces the same orbits', () => {
  for (const orbit of [5.8,7.5,9]) {
    const model = simulation(orbit,.93,1000);
    let remaining = 1;
    for (let i=0; i<=100; i++) {
      const sample = model.sample(i/100);
      assert.ok(sample.remaining<=remaining);
      remaining=sample.remaining;
    }
    assert.equal(remaining,0);
    const end = model.position.slice();
    const remnant = model.sample(.5).remaining;
    assert.ok(remnant>0 && remnant<1);
    model.sample(1);
    assert.deepEqual(model.position,end);
  }
});

test('debris persists between passes and clears at absorption', () => {
  const diffuse = simulation(9,.93,1000,.012);
  const dense = simulation(9,.93,1000,.09);
  assert.ok(diffuse.sample(.5).remaining < dense.sample(.5).remaining);
  assert.equal(dense.sample(1).remaining,1);
  const after = diffuse.sample(.65);
  assert.ok(after.released>0);
  assert.equal(after.visibleCount,after.released);
  const absorbed = diffuse.sample(.91);
  assert.equal(absorbed.remaining,0);
  assert.equal(absorbed.visibleCount,0);
  assert.equal(diffuse.sample(.65).visibleCount,after.released);
});
