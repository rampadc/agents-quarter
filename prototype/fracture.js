import * as T from 'three';
import {cloudNoise, V} from './world.js';
import {flight,flightPosition,chunkPosition,streamPath} from './chunk-motion.js';
import {orbitRate} from './orbit.js';

// Clip a convex solid along the bisector between two chunk centers.
// The new face closes the cut, so the broken edges have actual depth.
function cut(faces, normal, limit) {
  const result = [], rim = [];
  for (const face of faces) {
    const vertices = [];
    let a = face.vertices.at(-1);
    let da = normal.dot(a) - limit;
    for (const b of face.vertices) {
      const db = normal.dot(b) - limit;
      if ((da > 0) !== (db > 0)) {
        const point = a.clone().lerp(b, da / (da - db));
        vertices.push(point);
        rim.push(point);
      }
      if (db <= 0) vertices.push(b);
      a = b;
      da = db;
    }
    if (vertices.length >= 3) result.push({...face, vertices});
  }
  if (rim.length >= 3) {
    const center = new V();
    for (const point of rim) center.add(point);
    center.divideScalar(rim.length);
    const x = rim[0].clone().sub(center).normalize();
    const y = new V().crossVectors(normal,x).normalize();
    const angle = point => {
      const offset = point.clone().sub(center);
      return Math.atan2(offset.dot(y), offset.dot(x));
    };
    rim.sort((a,b) => angle(a)-angle(b));
    result.push({vertices:rim, exterior:false, normal:normal.clone().normalize()});
  }
  return result;
}

export function buildChunks() {
  let seed = 417;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const centers = [];
  while (centers.length < 78) {
    const point = new V(random()*2-1,random()*2-1,random()*2-1);
    if (point.lengthSq() > .96 || centers.some(c => c.distanceToSquared(point)<.085)) continue;
    centers.push(point);
  }
  const sphere = new T.IcosahedronGeometry(1,6);
  const positions = sphere.attributes.position;
  const faces = [];
  for (let i=0; i<positions.count; i+=3) {
    faces.push({vertices:[0,1,2].map(j=>new V().fromBufferAttribute(positions,i+j)),exterior:true});
  }
  sphere.dispose();
  return centers.map(center => {
    let solid = faces;
    const neighbors = centers.filter(c=>c!==center).sort((a,b)=>a.distanceToSquared(center)-b.distanceToSquared(center));
    for (const other of neighbors) {
      const normal = other.clone().sub(center);
      const limit = (other.lengthSq()-center.lengthSq())/2;
      if (solid.some(face=>face.vertices.some(v=>normal.dot(v)>limit))) solid=cut(solid,normal,limit);
    }
    const coords=[], normals=[], exterior=[];
    for (const face of solid) {
      const [a]=face.vertices;
      for (let i=1;i<face.vertices.length-1;i++) {
        for (const v of [a,face.vertices[i],face.vertices[i+1]]) {
          coords.push(...v);
          normals.push(...(face.exterior ? v : face.normal));
          exterior.push(+face.exterior);
        }
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(coords,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    geometry.setAttribute('exterior',new T.Float32BufferAttribute(exterior,1));
    return {geometry,center,release:.085+.47*(center.x+1)/2+.038*random(),spin:random()*5+2};
  });
}

export function fracture(scene, curve, uniforms) {
  const material=new T.ShaderMaterial({
    uniforms,
    vertexShader:`
      attribute float exterior;
      varying vec3 local, n, eye;
      varying float shell;
      void main(){
        local=position;
        shell=exterior;
        n=normalMatrix*normal;
        vec4 view=modelViewMatrix*vec4(position,1.);
        eye=-view.xyz;
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      varying vec3 local,n,eye;
      varying float shell;
      uniform vec3 hi,lo;
      uniform float time;
      ${cloudNoise}
      void main(){
        vec3 N=normalize(n);
        float light=max(0.,dot(N,normalize(vec3(-.8,.9,.45))));
        float rim=pow(1.-max(0.,dot(N,normalize(eye))),3.);
        float w;
        float band=cloudBand(local,time,w);
        vec3 color=mix(lo,hi,band)*(.24+.88*light)+rim*hi*.62+pow(light,12.)*.13;
        if(shell<.5){
          float grain=fb(local*7.);
          color=mix(lo*.48,hi*.88,grain)*(.65+.54*light);
          color+=vec3(.95,.61,.19)*smoothstep(.55,.85,grain);
        }
        gl_FragColor=vec4(color,1.);
      }`
  });
  const chunks=buildChunks().map(piece=>{
    const mesh=new T.Mesh(piece.geometry,material);
    mesh.frustumCulled=false;
    scene.add(mesh);
    return {...piece,mesh};
  });
  const axis=new V(0,1,0), offset=new V(), rotation=new T.Quaternion();
  const turn=new T.Quaternion(), spinAxis=new V();
  const launchPath=new T.CubicBezierCurve3();
  let clock, previousPlanet, previousPhase, previousDuration;
  return (t, data, phase, duration)=>{
    const {size,orbit}=data;
    // Use one clock for the whole planet. A late release cannot speed up
    // a chunk to meet an animation deadline.
    if (data!==previousPlanet || data.phase!==previousPhase || duration!==previousDuration) {
      previousPlanet=data;
      previousPhase=data.phase;
      previousDuration=duration;
      clock=0;
      for (const chunk of chunks) {
        const launchPhase=data.phase+orbitRate(orbit)*duration*chunk.release;
        streamPath(launchPath,orbit,launchPhase);
        rotation.setFromAxisAngle(axis,-Math.atan2(launchPath.v0.z,launchPath.v0.x));
        offset.copy(chunk.center).multiplyScalar(size).applyQuaternion(rotation);
        chunk.flight=flight(launchPath,offset);
        clock=Math.max(clock,chunk.flight.duration/(.91-chunk.release));
      }
      for (const chunk of chunks) {
        chunk.arrival=chunk.release+chunk.flight.duration/clock;
      }
    }
    rotation.setFromAxisAngle(axis,-phase);
    let impacts=0;
    for (const {mesh,center,release,spin,flight:trajectory,arrival} of chunks) {
      mesh.visible=t<arrival;
      if(!mesh.visible) {
        impacts++;
        continue;
      }
      const elapsed=Math.max(0,t-release)*clock;
      const travel=flightPosition(trajectory,elapsed);
      const scale=size*(1-.62*T.MathUtils.smoothstep(travel,.18,.76))*(1-T.MathUtils.smoothstep(travel,.8,1));
      offset.copy(center).multiplyScalar(size).applyQuaternion(rotation);
      chunkPosition(curve,offset,travel,mesh.position);
      spinAxis.set(center.y,.45+center.z,center.x).normalize();
      turn.setFromAxisAngle(spinAxis,spin*travel);
      mesh.quaternion.copy(rotation).multiply(turn);
      mesh.scale.setScalar(scale);
      mesh.position.sub(offset.copy(center).multiplyScalar(scale).applyQuaternion(mesh.quaternion));
    }
    return impacts/chunks.length;
  };
}
