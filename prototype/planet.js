import * as T from 'three';
import { globe } from './world.js';
import { disk } from './disk.js';
import { orbitPosition, orbitRate } from './orbit.js';
import { nursery, birthSeconds } from './birth.js';
import { tide } from './tide.js';

// The two cameras share a single simulation. Changing the scale of its parent
// never changes the orbit, the release times or the accumulated impacts.
export function planetLifecycle(parent) {
  const system = new T.Group();
  parent.add(system);
  const blackHole = disk(system, true);
  // Keep one disk and one set of transient effects. Each occupied orbit
  // owns its own globe, phase and lifecycle, even while another is forming.
  function body(name, orbit, size, light, dark, status = 'empty') {
    const mesh = globe(system, 1, light, dark);
    mesh.visible = status === 'orbit';
    mesh.userData = { phase: Math.PI + .1, orbit, size, rate: orbitRate(orbit) };
    return { name, mesh, status };
  }
  const bodies = [
    body('Jade', 7.5, .85, [.97, 1, .72], [.04, .34, .31], 'orbit'),
    body('Iris', 332/33, .44, [.96, .82, 1], [.32, .16, .63]),
    body('Ember', 168/33, .31, [1, .85, .54], [.61, .13, .06]),
    body('Frost', 115/33, .38, [.78, .98, 1], [.07, .41, .7]),
  ];
  let active = bodies[0];
  const formation = new T.Group();
  const debris = new T.Group();
  system.add(formation, debris);
  formation.visible = debris.visible = false;
  let form, absorb, event, flare;
  let clock = 0, progress = 0;

  function positionAt(point, phase) {
    return orbitPosition(point, bodies[0].mesh.userData.orbit, phase);
  }

  function settle(planet) {
    const data = planet.userData;
    orbitPosition(planet.position, data.orbit, data.phase);
    planet.rotation.y = -Math.atan2(planet.position.z, planet.position.x);
    planet.scale.setScalar(data.size);
    planet.material.uniforms.time.value = data.phase * 3;
    planet.material.uniforms.heat.value = 0;
  }
  settle(active.mesh);

  function start(kind, seconds, target) {
    if (event || !bodies.includes(target)) return;
    const forming = kind === 'forming';
    if (target.status !== 'completed' && target.status !== (forming ? 'empty' : 'orbit')) return;
    active = target;
    const planet = active.mesh;
    const data = planet.userData;
    if (forming) {
      form ??= nursery(formation);
      // Reserve the exposed side opposite Jade at the end of the birth.
      const jadePhase = bodies[0].mesh.userData.phase + birthSeconds * bodies[0].mesh.userData.rate;
      data.arrival = Math.cos(jadePhase) < 0 ? .45 : Math.PI + .45;
      data.source = Math.cos(data.arrival) > 0 ? .03 : Math.PI - 1.6;
    } else {
      absorb ??= tide(debris, false);
    }
    event = { seconds: forming ? birthSeconds : seconds, elapsed: 0 };
    active.status = kind;
    progress = 0;
    formation.visible = forming;
    debris.visible = !forming;
    planet.visible = forming;
    if (forming) form(planet, 0, 1);
    else flare = absorb(planet, 0, seconds);
  }

  function advance(dt) {
    clock += dt;
    for (const body of bodies) {
      if (body.status !== 'orbit' || dt <= 0) continue;
      body.mesh.userData.phase += body.mesh.userData.rate * dt;
      settle(body.mesh);
    }
    if (!event) return;
    const planet = active.mesh;
    const data = planet.userData;
    event.elapsed = Math.min(event.seconds, event.elapsed + dt);
    progress = event.elapsed / event.seconds;
    if (progress === 1) {
      if (active.status === 'forming') {
        data.phase = data.arrival;
        active.status = 'orbit';
        settle(active.mesh);
      } else {
        active.status = 'completed';
      }
      event = flare = undefined;
      formation.visible = debris.visible = false;
      planet.visible = active.status === 'orbit';
    } else if (active.status === 'absorbing' && dt > 0) {
      flare = absorb(planet, progress, event.seconds);
    }
  }

  return {
    bodies,
    positionAt,
    get progress() { return progress; },
    get playing() { return !!event; },
    start,
    advance,
    render(camera, height, visible, immersion = 0) {
      system.visible = visible;
      if (!visible) return;
      camera.updateMatrixWorld();
      if (active.status === 'forming') {
        const scale = system.getWorldScale(new T.Vector3()).x;
        // Point sizes already include inverse eye distance in the birth shader.
        const screen = T.MathUtils.lerp(.35 / scale, scale, immersion);
        form(active.mesh, progress, height, screen, .09 ** (1 - immersion));
      }
      blackHole(camera, clock, flare);
    },
  };
}
