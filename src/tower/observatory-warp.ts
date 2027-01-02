import * as T from "three";

// Project the table origin each frame so the streaks track the horizon even
// with portrait framing and an off-axis camera. Scrubbing time reverses travel.
export function warpLight() {
  const material = new T.ShaderMaterial({
    uniforms: { travel: { value: 0 }, direction: { value: 1 } },
    transparent: true,
    blending: T.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 delta;
      varying float horizon;
      void main() {
        vec4 center = projectionMatrix * modelViewMatrix * vec4(0.,0.,0.,1.);
        horizon = 54. * length(modelViewMatrix[0].xyz) * projectionMatrix[1][1] / center.w;
        delta = position.xy - center.xy / center.w;
        delta.x *= projectionMatrix[1][1] / projectionMatrix[0][0];
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      uniform float travel, direction;
      varying vec2 delta;
      varying float horizon;
      float hash(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
      vec3 streaks(float angle, float radius, float count, float seed) {
        float cell = angle * count;
        float id = floor(cell) + seed;
        float speed = hash(id);
        // Integrate an increasing speed. Each point grows its own luminous trail.
        float run = travel * travel * travel;
        float stretch = smoothstep(.22, .69, travel);
        float phase = fract(hash(id + 12.) + run * (1.7 + speed * 2.2));
        float head = .24 + 5.4 * phase * phase;
        float span = .012 + stretch * (.38 + 1.6 * speed) * min(head, 1.55);
        float behind = direction * (head - radius);
        float offset = abs(fract(cell) - (.18 + .64 * hash(id + 7.)));
        float width = max(min(fwidth(cell), .17), .025 + .065 * speed * stretch);
        float x = offset / width;
        float core = exp(-2.8*x*x);
        float halo = exp(-.18*x*x);
        float tail = smoothstep(-.012, .0, behind) * (1. - smoothstep(.0, span, behind));
        float point = exp(-6500. * behind * behind);
        vec3 tint = mix(vec3(.22,.54,1.), vec3(.94,.97,1.), hash(id + 23.));
        float energy = smoothstep(0., .16, phase) * (.45 + speed) * (1. - smoothstep(.82, 1., phase));
        return energy * (tint * (core + .18 * halo) * tail +
                         (core + .28 * halo) * point * vec3(1.3,1.55,1.8));
      }
      void main() {
        float radius = length(delta);
        float angle = atan(delta.y, delta.x) / 6.2831853 + .5;
        float pulse = smoothstep(.06,.49,travel) * (1. - smoothstep(.72,.97,travel));
        vec3 light = streaks(angle, radius, 157., 13.) +
                     .78 * streaks(fract(angle + .27), radius, 311., 421.);
        float clearDisk = smoothstep(horizon * 1.1, horizon * 1.85, radius);
        gl_FragColor = vec4(light, pulse * clearDisk);
      }`,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  return mesh;
}
