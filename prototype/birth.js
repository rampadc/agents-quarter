import * as T from 'three';
import {glow, random} from './world.js';

const smooth = (a, b, t) => T.MathUtils.smoothstep(t, a, b);
export const birthSeconds = 8;

// Each grain has a release time, a place on the disk and a landing site.
// Sampling these paths directly keeps the cloud reproducible when seeking.
export function nursery(scene) {
  const geometry = new T.BufferGeometry();
  const count = 12500;
  const seeds = Float32Array.from({length: count * 4}, random);
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('grain', new T.BufferAttribute(seeds, 4));
  const uniforms = {
    time: {value: 0}, phase: {value: 0}, center: {value: new T.Vector3()},
    tint: {value: new T.Vector3()}, screen: {value: 1}, intensity: {value: 1}
  };
  const dust = new T.Points(geometry, new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec4 grain;
      uniform float time, phase, screen, intensity;
      uniform vec3 center, tint;
      varying vec4 color;
      void main(){
        float release = grain.x*.51;
        float age = time-release;
        float travel = smoothstep(0., .31+.13*grain.z, age);
        float angle = phase + .54 + (grain.y-.5)*.84 + .85*release;
        float radius = 2.84+.86*grain.z;
        vec3 source = vec3(cos(angle)*radius, -.16*abs(sin(angle)), sin(angle)*radius);
        vec3 tangent = vec3(-sin(angle),0.,cos(angle));
        float arch = 4.*travel*(1.-travel);
        float lane = floor(grain.y*6.);
        vec3 p = mix(source,center,travel);
        p += arch*(tangent*(1.22+grain.z*.64)+vec3(0.,.23*sin(lane*3.+travel*6.),0.));
        float scatter = (grain.w-.5)*2.;
        p.y += scatter*(.055 + arch*(.14+.18*grain.z));
        // The particles retain tangential motion as they settle around the seed.
        float sweep = grain.y*6.283185 + age*5. + travel*2.;
        vec3 shell = vec3(cos(sweep),scatter,sin(sweep));
        float cooling = smoothstep(.43,.96,time);
        p += travel*travel*shell*(.24+grain.z*1.04)*(1.-.62*cooling);
        vec4 view = modelViewMatrix*vec4(p,1.);
        gl_Position = projectionMatrix*view;
        float bright = pow(grain.w,12.);
        gl_PointSize = clamp((2.+5.*bright+3.*grain.z)*screen/-view.z,1.,14.);
        float alpha = smoothstep(-.035,.05,age)*(1.-smoothstep(.3,.53,age));
        alpha *= 1.-smoothstep(.77,.98,time);
        vec3 hot = mix(vec3(1.,.28,.12),vec3(1.,.73,.34),travel);
        color = vec4(mix(hot,tint,cooling*travel),alpha*(.17+.56*bright)*intensity);
      }`,
    fragmentShader: `
      varying vec4 color;
      void main(){
        vec2 uv=gl_PointCoord-.5;
        gl_FragColor=vec4(color.rgb,color.a*exp(-16.*dot(uv,uv)));
      }`
  }));
  dust.frustumCulled = false;
  dust.renderOrder = 2;
  scene.add(dust);
  const heat = glow(scene,0xffaf60);
  heat.renderOrder = 3;
  return (planet, t, height, scale = 1, intensity = 1) => {
    dust.visible = heat.visible = t < 1;
    if (t >= 1) return;
    const data = planet.userData;
    const remaining = 1-t;
    // Match the destination orbit's speed without shifting the launch point.
    const phase = data.arrival - remaining*.112*birthSeconds - .36*remaining**2
      + (.112 - (data.rate ?? .112))*birthSeconds*remaining*t;
    const radius = 3.25+(data.orbit-3.25)*smooth(0,.92,t);
    const tilt = .18*smooth(.08,.85,t);
    planet.position.set(Math.cos(phase),-tilt*Math.sin(phase),
      Math.sqrt(1-tilt*tilt)*Math.sin(phase)).multiplyScalar(radius);
    const growth = smooth(.28,.93,t);
    planet.scale.setScalar(data.size*Math.cbrt(growth));
    planet.material.uniforms.heat.value = 1-smooth(.42,.92,t);
    planet.material.uniforms.time.value = phase*3;
    uniforms.center.value.copy(planet.position);
    uniforms.phase.value = data.source;
    uniforms.time.value = t;
    uniforms.screen.value = height/36*scale;
    uniforms.intensity.value = intensity;
    uniforms.tint.value.copy(planet.material.uniforms.hi.value);
    heat.position.copy(planet.position);
    heat.scale.setScalar(2.6+growth);
    heat.material.opacity = .86*smooth(.19,.5,t)*(1-smooth(.54,.91,t));
  };
}
