import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {sky, globe, glow} from './world.js';
import {disk} from './disk.js';
import {tide} from './tide.js';
import {orbitPosition, orbitRate} from './orbit.js';
import {nursery, birthSeconds} from './birth.js';
import {ui} from './ui.js';

const canvas = document.querySelector('#scene');
const renderer = new T.WebGLRenderer({canvas});
const camera = new T.PerspectiveCamera(32, 1, .05, 150);
const scene = new T.Scene();
const controls = new OrbitControls(camera, canvas);
controls.enablePan = false;
controls.minDistance = 6;
controls.maxDistance = 65;
const playback = ui();
sky(scene);
const blackHole = disk(scene);
const effects = new T.Group();
scene.add(effects);
const disruption = tide(effects);
const birth = nursery(scene);
const planets = [];
const colors = [
  [[.97,1,.72],[.04,.34,.31]],
  [[.76,.9,1],[.04,.22,.58]],
  [[1,.86,.45],[.7,.22,.08]],
  [[.94,.77,1],[.28,.16,.59]]
];
function addPlanet(phase, orbit, size) {
  const [light,dark] = colors[planets.length % colors.length];
  const planet = globe(scene,1,light,dark);
  planet.userData = {phase,orbit,size};
  planet.scale.setScalar(size);
  planets.push(planet);
  return planet;
}
let selected = addPlanet(-.48,9,.93);
addPlanet(.96,5.8,.51);
addPlanet(3.63,7.5,.72);
const moon = globe(scene,.14,[1,.89,.73],[.4,.34,.31]);
const sun = globe(scene,.27,[1,1,.52],[1,.25,.01],true);
const halo = glow(scene,0xff9929);
halo.scale.setScalar(1.7);
let lastDisrupted;
let event;
function orbitPlanet(planet, phase) {
  const {orbit} = planet.userData;
  orbitPosition(planet.position, orbit, phase);
  planet.rotation.y = -Math.atan2(planet.position.z,planet.position.x);
}
function start(planet, mode, duration) {
  if (event) {
    selected.visible = event === 'birth';
    selected.scale.setScalar(selected.userData.size);
    selected.material.uniforms.heat.value = 0;
  }
  selected = planet;
  event = mode;
  if (mode === 'disruption') lastDisrupted = planet;
  planet.visible = true;
  playback.begin(mode,duration);
}
window.addEventListener('disrupt', e => start(lastDisrupted ?? selected,'disruption',e.detail));
window.addEventListener('birth', () => {
  const active = planets.filter(p => p.visible);
  let phase = -.5, best = -Infinity;
  for (let i=0; i<36; i++) {
    const a = i*Math.PI/18;
    const gap = Math.min(2,...active.map(p => 1-Math.cos(a-p.userData.phase-birthSeconds*orbitRate(p.userData.orbit))));
    const score = gap + 1.6*Math.abs(Math.cos(a-.32));
    if (score>best) { best=score; phase=a; }
  }
  const planet = addPlanet(phase,7.5,.85);
  orbitPlanet(planet,phase);
  planet.userData.arrival = phase;
  planet.userData.source = Math.cos(phase)>0 ? .03 : Math.PI-1.6;
  start(planet,'birth',birthSeconds);
});
const pointer = new T.Vector2();
const ray = new T.Raycaster();
let down;
function hit(e) {
  const bounds=canvas.getBoundingClientRect();
  pointer.set(2*(e.clientX-bounds.left)/bounds.width-1,1-2*(e.clientY-bounds.top)/bounds.height);
  ray.setFromCamera(pointer,camera);
  return ray.intersectObjects(planets.filter(p=>p.visible),false)[0]?.object;
}
canvas.addEventListener('pointerdown', e => { down = new T.Vector2(e.clientX,e.clientY); });
canvas.addEventListener('pointermove', e => {
  if (e.buttons && down && down.distanceTo(new T.Vector2(e.clientX,e.clientY))>5) {
    down=undefined;
  }
  if (!e.buttons) canvas.style.cursor=hit(e)?'pointer':'grab';
});
canvas.addEventListener('click', e => {
  const planet=down && hit(e);
  if (planet && !(planet===selected && playback.playing)) start(planet,'disruption',4);
  down=undefined;
});
const view = document.querySelector('#view');
let closeSide = 0;
function setView(side) {
  closeSide = side;
  view.setAttribute('aria-pressed',String(side !== 0));
  view.textContent = side ? 'Wide view' : 'Close view';
  frame();
  resize();
}
view.addEventListener('click', () => {
  if (closeSide) return setView(0);
  // Pick a visible planet near the edge of the system. The framing is
  // chosen once, so subsequent clicks and orbital motion cannot steer it.
  const candidate = planets.filter(p => p.visible)
    .sort((a,b) => Math.abs(b.position.x)-Math.abs(a.position.x))[0];
  setView(candidate?.position.x < 0 ? -1 : 1);
});

function frame() {
  controls.target.set(0,0,0);
  camera.position.set(0,3.8,21);
  controls.update();
}
function resize() {
  camera.aspect=innerWidth/innerHeight;
  camera.clearViewOffset();
  if (closeSide) {
    // Shift the projection while keeping the eye and orbit pivot fixed.
    const width = 16.2;
    const height = Math.max(width/camera.aspect, 8.5);
    camera.fov=2*Math.atan(height/(2*camera.position.length()))*180/Math.PI;
    camera.setViewOffset(innerWidth,innerHeight,closeSide*innerWidth*.21,0,innerWidth,innerHeight);
  } else {
    camera.fov=2*Math.atan(Math.max(.31,.54/camera.aspect))*180/Math.PI;
  }
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight,false);
}
resize();
frame();
window.addEventListener('resize',resize);
window.addEventListener('resetview',()=>setView(0));
let previous=performance.now(), slow=0;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
renderer.setAnimationLoop(now=>{
  const dt=Math.max(0,(now-previous)/1000);
  previous=now;
  const t=playback.tick(dt);
  if (dt>.05 && playback.playing) slow++;
  const ratio=playback.playing && slow>=5 ? .72 : Math.min(devicePixelRatio,1.3);
  if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
  const active = event && t<1;
  if (event==='birth' && !active) {
    selected.scale.setScalar(selected.userData.size);
    selected.material.uniforms.heat.value=0;
  }
  for(const p of planets) {
    if (!p.visible || (p===selected && active)) continue;
    const data=p.userData;
    if(!reduced.matches && (!active || playback.playing))
      data.phase+=Math.min(.1,dt)*playback.speed*orbitRate(data.orbit);
    orbitPlanet(p,data.phase);
    p.material.uniforms.time.value=data.phase*3;
  }
  const blue=planets[1];
  moon.visible=blue.visible && !(event==='disruption' && selected===blue);
  moon.position.set(.92*Math.cos(blue.userData.phase*4),.26,.7*Math.sin(blue.userData.phase*4)).add(blue.position);
  sun.position.set(-1.2,2.75,-6);
  halo.position.copy(sun.position);
  effects.visible = event==='disruption';
  let flare;
  if(effects.visible) flare=disruption(selected,t,playback.duration);
  if(event==='birth' && active) {
    selected.userData.phase=selected.userData.arrival;
  }
  birth(selected,event==='birth'?t:1,canvas.height);
  blackHole(camera,event?t*6:planets[0].userData.phase*3,flare);
  renderer.render(scene,camera);
});
