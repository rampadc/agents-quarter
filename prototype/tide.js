import * as T from 'three';
import {glow,random,V} from './world.js';
import {peeling, fragments} from './peeling.js';
import {fracture} from './fracture.js';
import {orbitRate} from './orbit.js';
import {streamPath} from './chunk-motion.js';

const ease = (a,b,x) => T.MathUtils.smoothstep(x,a,b);
export function tide(scene, addLights = true) {
  const impact = new V();
  const u = {
    center:{value:new V()}, first:{value:new V()}, second:{value:new V()},
    impact:{value:impact}, size:{value:1}, stretch:{value:0}, collapse:{value:0},
    drain:{value:0}, time:{value:0}, hi:{value:new V()}, lo:{value:new V()}
  };
  const burst=glow(scene,0xffb658,true);
  burst.position.copy(impact);
  burst.renderOrder=3;
  const start=u.center.value;
  const count=1150;
  const particles=new T.BufferGeometry();
  const points=new Float32Array(count*3);
  const grains=Float32Array.from({length:count*3},random);
  particles.setAttribute('position',new T.BufferAttribute(points,3));
  const dust=new T.Points(particles,new T.PointsMaterial({
    size:.045,transparent:true,blending:T.AdditiveBlending,depthWrite:false,color:0xffe0a2
  }));
  dust.frustumCulled=false;
  scene.add(dust);
  const curve=new T.CubicBezierCurve3(u.center.value,u.first.value,u.second.value,impact);
  const point=new V();
  const breakApart=fracture(scene,curve,u);
  const bands=peeling(scene,u);
  const tumble=fragments(scene,curve,u,addLights);
  return (planet,t,duration)=>{
    const data=planet.userData;

    const stretch=ease(.06,.52,t);
    const collapse=ease(.64,.87,t);
    const drain=ease(.7,.92,t);
    const phase=data.phase+orbitRate(data.orbit)*t*duration;
    const contact=streamPath(curve,data.orbit,phase);

    u.size.value=data.size*(1-.65*collapse)*(1-drain);
    u.stretch.value=stretch;
    u.collapse.value=collapse;
    u.drain.value=drain;
    u.time.value=phase*3+t*2;
    const angle=Math.atan2(start.z,start.x);
    u.hi.value.copy(planet.material.uniforms.hi.value);
    u.lo.value.copy(planet.material.uniforms.lo.value);
    planet.visible=false;
    planet.material.uniforms.time.value=u.time.value;
    planet.position.copy(start);
    planet.rotation.y=-angle;
    const absorbed=breakApart(t,data,angle,duration);
    bands.visible=t<.92 && stretch>0;
    tumble(t,stretch,drain);
    // The stream lights the disk first. The main flash builds with
    // arrivals and fades only after the last piece has landed.
    const flare=(.38*ease(.36,.52,t)+.62*ease(0,1,absorbed))*(1-ease(.91,1,t));
    burst.position.copy(impact);
    burst.scale.setScalar(2.1+flare*2.6);
    burst.material.opacity=flare*2.2;
    dust.visible=stretch>0 && t<.92;
    dust.material.opacity=stretch*(1-drain)*.95;
    if(dust.visible){
      for(let i=0;i<count*3;i+=3){
        const s=(grains[i]+t*.8)%1;
        curve.getPoint(T.MathUtils.lerp(s*stretch,1,drain),point);
        const a=grains[i+1]*Math.PI*2;
        const radius=(.22+grains[i+2]*.45)*Math.sin(s*Math.PI)*(1-drain);
        point.y+=Math.sin(a)*radius;
        point.z+=Math.cos(a)*radius;
        point.toArray(points,i);
      }
      particles.attributes.position.needsUpdate=true;
    }
    return {flare,contact,progress:ease(.34,1,t)};
  };
}
