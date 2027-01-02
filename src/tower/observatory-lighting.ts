import * as T from "three";

export function observatoryLighting(scene: T.Scene) {
  // One shadow map covers the entire walkable floor. The four lamps supply
  // local light without requiring a six-face shadow pass for each bulb.
  const key = new T.DirectionalLight(0xffd2a2, 2.35);
  key.position.set(-5, 10, -4.8);
  key.castShadow = true;
  Object.assign(key.shadow.camera, {
    left: -11, right: 11, bottom: -11, top: 11, near: .1, far: 26,
  });
  const size = 1024;
  key.shadow.mapSize.set(size, size);
  key.shadow.autoUpdate = false;
  key.shadow.needsUpdate = true;
  key.shadow.normalBias = .018;
  key.shadow.bias = -.00022;
  key.shadow.radius = 2.5;
  const windowLight = new T.DirectionalLight(0xa3c4ff, .32);
  windowLight.position.set(2, 2, -10);
  const ambient = new T.HemisphereLight(0xffe8c9, 0xb77760, 1.09);
  scene.add(key, windowLight, ambient);

  // A small environment gives the brass and polished wood a reflected strip
  // of window light and a warm reflection from the ceiling.
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, 0, 128);
  gradient.addColorStop(0, "#9d6342");
  gradient.addColorStop(.29, "#f7bc7d");
  gradient.addColorStop(.32, "#fff1ce");
  gradient.addColorStop(.36, "#5e3424");
  gradient.addColorStop(.52, "#213357");
  gradient.addColorStop(1, "#5f3829");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = "#eccca5";
  ctx.fillRect(32, 60, 80, 6);
  ctx.fillRect(170, 51, 38, 8);
  const environment = new T.CanvasTexture(canvas);
  environment.mapping = T.EquirectangularReflectionMapping;
  environment.colorSpace = T.SRGBColorSpace;
  scene.environment = environment;
  scene.environmentIntensity = .65;

  return {
    updateShadows() {
      key.shadow.needsUpdate = true;
    },
    dispose() {
      environment.dispose();
      key.shadow.dispose();
    },
  };
}

export function softLight() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, alpha] of [[0, 1], [.18, .8], [.34, .38], [.62, .1], [1, 0]]) {
    gradient.addColorStop(at, "rgba(255,255,255," + alpha + ")");
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(canvas);
}

export function tableLighting() {
  const halo = softLight();
  return (side: T.Group, bloomSize: number, base = 0) => {
    const glow = new T.PointLight(0xffae58, 7.5, 5.1);
    glow.position.set(0, 1.2 - base, 0);
    const bloom = new T.Sprite(new T.SpriteMaterial({
      map: halo, color: 0xffad43, opacity: .92, transparent: true,
      blending: T.AdditiveBlending, depthWrite: false,
    }));
    bloom.position.set(0, 1.3 - base, 0);
    bloom.scale.setScalar(bloomSize);
    const pool = new T.Mesh(new T.PlaneGeometry(4.2, 4.2), new T.MeshBasicMaterial({
      map: halo, color: 0xffa33c, opacity: .61, blending: T.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    pool.position.y = .009 - base;
    pool.rotation.x = -Math.PI / 2;
    side.add(glow, bloom, pool);
  };
}
