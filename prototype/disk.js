import * as THREE from 'three'

export function disk(scene, opaqueHorizon = false) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    uniforms: {
      elapsed: { value: 0 },
      flare: { value: 0 },
      contact: { value: 0 },
      spread: { value: 0 },
      elevation: { value: 0 },
      distanceToEye: { value: 0 },
    },
    vertexShader: `
      varying vec2 p;
      void main() {
        p = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec2 p;
      uniform float elapsed, flare, elevation, distanceToEye, contact, spread;

      float hash(vec2 p) {
        vec3 h = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
        h += dot(h, h.yzx + 33.33);
        return fract((h.x + h.y) * h.z);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f*f*(3. - 2.*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x),
                   mix(hash(i+vec2(0,1)), hash(i+1.), f.x), f.y);
      }

      float bell(float d, float width) {
        return exp(-d*d/(width*width));
      }

      // Resolve thin lines by spreading sub-pixel energy over the pixel footprint.
      float filament(float phase, float width) {
        float aa = min(.45, .5 * fwidth(phase));
        float w = width + aa;
        return bell(fract(phase + .5) - .5, w) * width / w;
      }

      float dust(vec2 uv) {
        vec2 cell = floor(uv);
        vec2 offset = vec2(hash(cell), hash(cell + 49.)) * .7 + .15;
        vec2 delta = (fract(uv) - offset) / max(fwidth(uv), vec2(.025));
        return smoothstep(.89, 1., hash(cell + 5.)) * exp(-dot(delta, delta)*1.4);
      }

      // The same orbiting gas supplies the direct image and both lensed images.
      vec3 gas(float radius, float angle, float heat) {
        if(radius < 1.42 || radius > 4.16) return vec3(0.);
        float turn = angle - elapsed * .12;
        vec2 flow = vec2(radius * 4., turn * 3.);
        float wave = noise(flow) + .42 * noise(flow * 3.4);
        float r = radius + .085 * wave + .025 * sin(turn*7. + radius*5.);
        float bands = filament(r*5. + turn*.64, .055)
                    + .65 * filament(r*11. - turn*.32, .04)
                    + .4 * filament(r*23. + turn*.16, .06);
        float density = .25 + .8 * noise(vec2(9.*r, turn*4.));
        float glow = bell(r - 2.91, .48) + .48 * bell(r - 3.14, .15);
        float edge = smoothstep(1.43, 1.92, r) * (1. - smoothstep(3.74, 4.15, r));
        vec3 light = mix(vec3(1., .37, .26), vec3(1., .72, .38), heat);
        vec3 haze = vec3(.28, .105, .09) * (.2 + glow);
        vec3 threads = light * density * ((.18 + glow) * bands + .45 * glow);
        float grains = dust(vec2(r*14., turn*32.)) + .6*dust(vec2(r*29., turn*60.));
        grains *= smoothstep(1.9, 2.65, r);
        return edge * (haze + threads + grains*vec3(1., .8, .62));
      }

      void main() {
        float radius = length(p);
        if(radius>4.6) discard;
        float d = radius - 1.65;
        float pixel = max(fwidth(radius), .001);
        float inside = 1. - smoothstep(-pixel*.5, pixel*.5, d);
        float side = exp(-.105 * p.x*p.x - .019 * p.x*p.x*p.x*p.x);
        float arch = side * (2.88 - abs(elevation)*1.6);
        float upper = p.y - arch;
        float lower = -p.y - arch;
        float lensAngle = atan(p.x, max(.01, arch));
        vec3 lens = gas(2.96 + upper*1.46, lensAngle, .04) * .31;
        lens += vec3(1., .47, .28) * .24 * filament(upper*7., .06) * bell(upper,.36);
        lens += gas(2.96 + lower*1.46, -lensAngle, .08) * .19;
        lens *= smoothstep(.12, .85, arch) * (1. - inside);

        // Project the foreground sheet with perspective and a slight downward bend.
        float slope = max(.11, abs(elevation)) + .078 * side;
        float z = -p.y / (slope - p.y / distanceToEye);
        float x = p.x * (1. - z / distanceToEye);
        float r = length(vec2(x,z));
        float angle = atan(x, max(.001, z));
        float heat = bell(angle - .55, .65) * .65;
        vec3 direct = gas(r, angle, heat);
        direct *= smoothstep(-.05, .16, z) * smoothstep(-.25, .45, -p.y);
        direct *= 1.05 + .42 * heat;
        // The disk is projected onto a camera-facing plane. Measure the
        // angular distance from the impact in that same frame.
        float arc = mod(1.5707963 - angle - contact, 6.2831853);
        float front = spread * 6.28;
        float pulse = bell(arc-front,.32+.62*spread);
        float wake = smoothstep(0.,.35,arc)*(1.-smoothstep(front-.3,front+.1,arc));
        float glow = bell(r-2.93,.32) + .36*bell(r-3.24,.13);
        float hot = flare*(pulse*1.65+wake*.7);
        direct += vec3(1.,.62,.19)*glow*hot*smoothstep(0.,.35,z);

        // Continue the back of the disk into the bright shoulders of the lens.
        float back = max(0., p.y) / (slope + max(p.y,0.) / distanceToEye);
        float backRadius = length(vec2(p.x * (1. + back/distanceToEye), back));
        vec3 rear = gas(backRadius, atan(p.x, back+.001), .12) * .52;
        float backArc = mod(1.5707963 - atan(p.x,-back) - contact, 6.2831853);
        float backPulse = bell(backArc-front,.32+.62*spread);
        float backWake = smoothstep(0.,.35,backArc)*(1.-smoothstep(front-.3,front+.1,backArc));
        rear += vec3(1.,.62,.19)*bell(backRadius-2.93,.4)*flare*(backPulse*1.65+backWake*.7);
        rear *= smoothstep(-.21, .02, p.y) * (1. - inside) * (1. - smoothstep(.3, 1.45, arch));

        // Near the pole the front and rear projections collapse into one
        // face-on annulus. Crossfade two angle charts to hide the atan seam.
        float overhead = smoothstep(.72, .98, abs(elevation));
        if (overhead > 0. && radius > 1.42 && radius < 4.16) {
          float theta = atan(-p.y, p.x);
          float wrapped = theta < 0. ? theta + 6.2831853 : theta;
          float warmth = .35 + .2 * cos(theta + .7);
          vec3 annulus = mix(gas(radius, theta, warmth), gas(radius, wrapped, warmth),
                             smoothstep(1., 2.5, abs(theta)));
          float impactArc = mod(theta - contact, 6.2831853);
          float impactPulse = bell(impactArc - front, .32 + .62 * spread);
          float impactWake = smoothstep(0., .35, impactArc)
                           * (1. - smoothstep(front - .3, front + .1, impactArc));
          annulus += vec3(1., .62, .19) * flare * bell(radius - 2.93, .4)
                   * (1.65 * impactPulse + .7 * impactWake);
          direct = mix(direct, annulus, overhead);
        }
        rear *= 1. - overhead;
        lens *= 1. - overhead;
        float visibleRim = mix(smoothstep(-1.12, -.62, p.y), 1., overhead);
        float rim = visibleRim * bell(d, .009 + pixel*.55);
        vec3 corona = vec3(1., .27, .13) * (.55*bell(d,.035) + .26*bell(d,.14) + .09*bell(d,.31));
        corona *= visibleRim;
        vec3 horizon = vec3(.012, .018, .038) * inside;
        vec3 color = horizon + lens + rear + corona + vec3(1., .84, .59)*rim;
        color += direct;
        float shadow = inside * mix(smoothstep(-1.58, -1.12, p.y), 1., overhead);
        float opacity = max(shadow, clamp(max(color.r, color.b) * .85, 0., 1.));
        gl_FragColor = vec4(color, opacity);
      }
    `,
  })
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(11, 9), material)
  sheet.renderOrder = 1
  scene.add(sheet)
  // Mask far-side transparent debris before drawing the luminous disk.
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.64, 128),
    new THREE.MeshBasicMaterial({color: 0x06070e, colorWrite: opaqueHorizon, depthWrite: true}))
  shadow.renderOrder = -1
  scene.add(shadow)

  const eye = new THREE.Vector3()
  const parentRotation = new THREE.Quaternion()
  return (camera, timeSeconds, event) => {
    // The tabletop is a scaled group. The shader works in simulation units,
    // while Object3D.lookAt expects a world-space target.
    camera.getWorldPosition(eye)
    // The observatory camera also travels directly overhead. Inherit its
    // screen axes there instead of resolving a second, ambiguous lookAt.
    if (opaqueHorizon) {
      scene.getWorldQuaternion(parentRotation)
      camera.getWorldQuaternion(sheet.quaternion)
      sheet.quaternion.premultiply(parentRotation.invert())
    } else {
      sheet.lookAt(eye)
    }
    scene.worldToLocal(eye)
    shadow.quaternion.copy(sheet.quaternion)
    // Keep the depth mask just behind the disk as the camera tilts.
    if (opaqueHorizon) shadow.position.set(0, 0, -.001).applyQuaternion(sheet.quaternion)
    material.uniforms.elapsed.value = timeSeconds
    material.uniforms.flare.value = event?.flare ?? 0
    material.uniforms.contact.value = (event?.contact ?? 0) + Math.atan2(eye.x, eye.z)
    material.uniforms.spread.value = event?.progress ?? 0
    material.uniforms.distanceToEye.value = eye.length()
    material.uniforms.elevation.value = eye.y / eye.length()
  }
}
