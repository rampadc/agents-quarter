import * as T from "three";

import { disposeSceneObjects } from "./observatory-furniture";
import { furnishObservatory, sofa } from "./observatory-room";
import { warpLight } from "./observatory-warp";
import { planetLifecycle, type OrbitBody } from "../../prototype/planet.js";

function texture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d")!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

function globe(radius: number, colors: string[], luminous = false) {
  const map = texture(512, 256, ctx => {
    ctx.fillStyle = colors[0];
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 80; i++) {
      ctx.beginPath();
      ctx.strokeStyle = colors[i % colors.length];
      ctx.globalAlpha = .18 + .25 * Math.sin(i * .8) ** 2;
      ctx.lineWidth = 2 + 12 * Math.sin(i * 2) ** 2;
      for (let x = 0; x <= 512; x += 2) {
        const angle = x * Math.PI / 256;
        const y = i * 3.3 + 3 * Math.sin(angle * 3 + i * .1) + 1.5 * Math.sin(angle * 9 + i * .21);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
  const material = luminous ? new T.MeshBasicMaterial({ map }) : new T.MeshStandardMaterial({ map });
  const ball = new T.Mesh(new T.SphereGeometry(radius, 48, 32), material);
  ball.rotation.z = .26;
  return ball;
}

export function observatory(scene: T.Scene) {
  const { room, ready } = furnishObservatory();
  scene.add(room);
  const follow = new T.PerspectiveCamera(43, 1, .08, 100);
  const table = new T.Group();
  scene.add(table);

  // One simulation unit spans 33 tabletop coordinates. All other bodies,
  // including the moon, use the same origin and scale in both views.
  const system = new T.Group();
  system.scale.setScalar(33);
  table.add(system);
  const lifecycle = planetLifecycle(system);
  const [primary, ...extra] = lifecycle.bodies;
  const jade = primary.mesh;
  const horizon = new T.Mesh(new T.SphereGeometry(54, 32, 24), new T.MeshBasicMaterial());
  horizon.visible = false;
  table.add(horizon);
  const pip = globe(6, ["#bab7a2", "#fff3dc"]);
  const sol = globe(15, ["#ffb62a", "#fff2a5", "#ff7826"], true);
  const blue = globe(16, ["#173962", "#55698a", "#cabb94"]);
  const pearl = globe(13, ["#bd8c61", "#f6d6b9"]);
  const bodies = [pip, sol, blue, pearl];
  table.add(...bodies);
  const posts = [jade, blue, pearl].map(body => {
    const stand = new T.Mesh(new T.CylinderGeometry(1.1, 1.1, 1, 8),
      new T.MeshStandardMaterial({color: 0xe6aa61, metalness: .3, transparent: true}));
    table.add(stand);
    return { body, stand };
  });
  const glow = new T.Sprite(new T.SpriteMaterial({
    map: texture(128, 128, ctx => {
      const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 64);
      g.addColorStop(0, "#ffcf58");
      g.addColorStop(.3, "#ff78278a");
      g.addColorStop(1, "#ff7a1800");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }),
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  }));
  glow.scale.setScalar(110);
  sol.add(glow);

  const night = scene.background;
  const stars = texture(1600, 900, ctx => {
    const gradient = ctx.createRadialGradient(760, 490, 50, 760, 490, 880);
    gradient.addColorStop(0, "#15233b");
    gradient.addColorStop(1, "#040c1e");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1600, 900);
    let seed = 613;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 2600; i++) {
      ctx.globalAlpha = random() * .8 + .1;
      ctx.fillStyle = i % 7 ? "#fff9eb" : "#9cbaf1";
      const size = random() * 1.6 + .25;
      ctx.fillRect(random() * 1600, random() * 900, size, size);
    }
  });
  const paths = new T.Group();
  const mapScale = .01;
  const surface = .91;
  const reviewHeight = 6.38;
  const reviewCenter = 1.23;
  const mapGold = new T.MeshBasicMaterial({ color: 0xeab464 });
  function inlay(radius: number) {
    const line = new T.Mesh(new T.RingGeometry(radius - .013, radius + .013, 256), mapGold);
    line.rotation.x = -Math.PI / 2;
    line.position.y = surface;
    return line;
  }
  // Sample the actual inclined orbit in table coordinates. The other planets
  // share Jade's plane so their tracks stay nested as the camera descends.
  function jadeAt(point: T.Vector3, phase: number) {
    return lifecycle.positionAt(point, phase).multiplyScalar(system.scale.x);
  }
  function track(positionAt: typeof jadeAt) {
    const points = Array.from({ length: 384 }, (_, i) =>
      positionAt(new T.Vector3(), i * Math.PI * 2 / 384));
    const path = new T.LineLoop(new T.BufferGeometry().setFromPoints(points),
      new T.LineBasicMaterial({ color: 0xe9ba79, transparent: true, depthWrite: false }));
    paths.add(path);
    return path;
  }
  function orbit(body: T.Mesh, radius: number, phase: number, rate: number) {
    const positionAt = (point: T.Vector3, angle: number) =>
      jadeAt(point, -angle).setLength(radius);
    const path = track(positionAt);
    return { body, positionAt, path, phase, rate };
  }
  const quarter = jadeAt(new T.Vector3(), Math.PI / 2);
  const tilt = Math.atan2(-quarter.y, quarter.z);
  const jadePath = track(jadeAt);
  const planets = [
    orbit(sol, 145, 1.05, .085),
    orbit(blue, 190, -.92, .038),
    orbit(pearl, 302, -.26, .028),
  ];
  const moon = orbit(pip, 46, 0, .29);
  // Permanent gold inlays remain with the cached furniture, even when
  // the preview is closed. New assignments and the moon use the live layer.
  for (const path of [jadePath, ...planets.map(planet => planet.path)]) {
    room.add(inlay(path.geometry.attributes.position.getX(0) * mapScale));
  }
  const moonRing = inlay(moon.path.geometry.attributes.position.getX(0) * mapScale);
  moonRing.layers.set(1);
  scene.add(moonRing);
  const additions = extra.map(body => {
    const radius = body.mesh.userData.orbit * system.scale.x;
    const path = track((point, phase) => jadeAt(point, phase).setLength(radius));
    const ring = inlay(radius * mapScale);
    ring.layers.set(1);
    scene.add(ring);
    return { body, path, ring };
  });
  const warp = warpLight();
  table.add(paths, warp);
  let time = 0;
  function update(dt: number) {
    time += dt;
    lifecycle.advance(dt);

    for (const { body, positionAt, phase, rate } of planets) {
      positionAt(body.position, phase + time * rate);
      body.rotation.y = time * .21;
    }
    for (const { body, path, ring } of additions) {
      path.visible = body.status === "forming" || body.status === "orbit" || body.status === "absorbing";
      ring.visible = body.status !== "empty" && !paths.visible;
    }
    jadePath.visible = primary.status !== "completed";
    moon.path.visible = pip.visible = primary.status === "orbit" && system.visible;
    moon.path.position.copy(jade.position).multiplyScalar(system.scale.x);
    moonRing.visible = pip.visible && !paths.visible;
    if (moonRing.visible) {
      moonRing.position.copy(moon.path.position).applyQuaternion(table.quaternion)
        .multiplyScalar(mapScale).setY(surface);
    }
    moon.positionAt(pip.position, time * moon.rate).add(moon.path.position);
    for (const { body, stand } of posts) {
      stand.visible = stand.material.opacity > 0 && body.visible && system.visible;
      stand.position.copy(body.position);
      if (body === jade) stand.position.multiplyScalar(system.scale.x);
      const length = (table.position.y - surface) / table.scale.y;
      stand.position.y -= length / 2;
      stand.scale.y = length;
    }
  }

  function frame(aspect: number, zoom: number, height: number, preview: boolean, review: number, dive: number, entering: boolean) {
    bodies.forEach(body => { body.visible = preview; });
    const narrow = aspect < 1;
    // Fade ahead of the lens move so the rim clears before it crosses the planets.
    const fade = T.MathUtils.smoothstep(dive, .15, .74);
    const approach = T.MathUtils.smoothstep(dive * dive, 0, 1);
    scene.background = fade === 1 ? stars : night;
    stars.repeat.set(Math.min(1, aspect / (16/9)), Math.min(1, (16/9) / aspect));
    stars.offset.set((1 - stars.repeat.x) / 2, (1 - stars.repeat.y) / 2);
    warp.visible = dive > .06 && dive < .97;
    warp.material.uniforms.direction.value = entering ? 1 : -1;
    warp.material.uniforms.travel.value = dive;
    paths.visible = preview && fade > 0;
    for (const path of paths.children) {
      if (path instanceof T.LineLoop) path.material.opacity = .38 * fade;
    }
    for (const { stand } of posts) stand.material.opacity = (1 - fade) * (1 - review);
    const push = (start: number, end: number) => T.MathUtils.lerp(start, end, approach);
    // Level the inclined simulation onto the map before it lifts into space.
    table.rotation.x = -tilt * (1 - fade);
    const crane = (value: number, target: number) => T.MathUtils.lerp(value, target, review);
    const center = push(crane(1.65, reviewCenter), 2.05);
    // Share the lateral axis with the target. Near vertical, even a tiny
    // sideways offset makes lookAt twist the room around the table.
    const cameraX = push(crane(narrow ? sofa.x : 0, 0), 0);
    const arc = Math.sin(Math.PI * review);
    follow.position.set(
      cameraX,
      push(crane(2.38, reviewHeight) + .22 * arc, center + 1.55),
      push(crane(10.05, .001), 6.93),
    );
    // Interpolate the horizon's projected size. Interpolating lens angles
    // directly lets the camera pass too close and then shrink the disk again.
    const overheadScale = mapScale * (reviewHeight - reviewCenter) / (reviewHeight - surface);
    const markerScale = crane(mapScale, overheadScale);
    const seatedSpan = Math.hypot(10.05, 2.38 - 1.65) * Math.tan(T.MathUtils.degToRad(narrow ? 33 : 26));
    const reviewSpan = (reviewHeight - reviewCenter) * Math.max(Math.tan(T.MathUtils.degToRad(35.5)), .75 / aspect);
    const projectedScale = crane(mapScale / seatedSpan, overheadScale / reviewSpan);
    const rise = follow.position.y - center;
    const distance = Math.hypot(rise, follow.position.z);
    const roomFov = T.MathUtils.radToDeg(2 * Math.atan(markerScale / (distance * projectedScale)));
    const spaceFov = T.MathUtils.radToDeg(2 * Math.atan(Math.max(8, 12.25 / aspect) / 21));
    follow.fov = push(roomFov, spaceFov);
    // Pitch about the horizon itself so it cannot bob around the aim point.
    follow.rotation.x = -Math.atan2(rise, follow.position.z);
    // Ease past the final framing without losing sight of the disk.
    const rush = T.MathUtils.smoothstep(dive, .42, .81) * (1 - T.MathUtils.smoothstep(dive, .81, 1));
    follow.position.lerp(new T.Vector3(0, center, 0), .24 * rush);
    follow.zoom = T.MathUtils.clamp(zoom, .65, 1.65);
    follow.aspect = aspect;
    follow.clearViewOffset();
    if (narrow) follow.setViewOffset(aspect * 1000, 1000, 0, push(130 * (1 - review), 180), aspect * 1000, 1000);
    follow.updateProjectionMatrix();
    // Clear the table with the lower edge of the camera-facing accretion disk.
    table.position.set(0, center, 0);
    // Compensate for perspective: the raised markers are closer to the
    // overhead camera than the inlays. Match their projected radii.
    table.scale.setScalar(push(markerScale, .0095));
    lifecycle.render(follow, height, preview, fade);
    update(0);

    return { camera: follow, fade };
  }
  function dispose() {
    stars.dispose();
    const rings = additions.map(item => item.ring);
    scene.remove(table, room, moonRing, ...rings);
    disposeSceneObjects(table, room, moonRing, ...rings);
  }
  // Only the moving constellation needs to be redrawn over a settled room.
  function markDynamic() {
    table.traverse(object => object.layers.set(1));
  }
  markDynamic();
  function start(kind: "forming" | "absorbing", seconds: number, target: OrbitBody) {
    lifecycle.start(kind, seconds, target);
    // The nursery and fracture meshes are allocated lazily on first use.
    markDynamic();
  }
  follow.layers.enable(1);
  return { stars, lifecycle, start, targets: [horizon, jade, pip, sol, blue, pearl, ...extra.map(body => body.mesh)], ready, frame, update, dispose };
}
