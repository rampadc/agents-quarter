import {encounter, period} from './orbit.js';

const captureRadius = 1.65;
const step = .16;

// Kick-drift-kick leapfrog. Released parcels are collisionless test masses.
// No force from the parent or prescribed stream curve after release.
export function integrate(position, velocity, count, dt) {
  for (let i=0; i<count*3; i+=3) {
    let x=position[i], y=position[i+1], z=position[i+2];
    const r2=x*x+y*y+z*z;
    if (!r2) continue;
    const kick=.5*dt/(r2*Math.sqrt(r2));
    const vx=velocity[i]-x*kick, vy=velocity[i+1]-y*kick, vz=velocity[i+2]-z*kick;
    x+=vx*dt;
    y+=vy*dt;
    z+=vz*dt;
    const next=x*x+y*y+z*z;
    if (next<=captureRadius*captureRadius) {
      position.fill(0,i,i+3);
      continue;
    }
    const finish=.5*dt/(next*Math.sqrt(next));
    position[i]=x;
    position[i+1]=y;
    position[i+2]=z;
    velocity[i]=vx-x*finish;
    velocity[i+1]=vy-y*finish;
    velocity[i+2]=vz-z*finish;
  }
}

export function simulation(orbit, size, count, density = .016) {
  const position=new Float32Array(count*3);
  const velocity=new Float64Array(count*3);
  const firstPeriod=period(orbit,4.45);
  const duration=firstPeriod+.79*period(orbit,2.95);
  let frame=0, released=0, seed=937;
  function random() {
    seed=seed*16807%2147483647;
    return seed/2147483647;
  }

  // Equal-mass shells, ordered from the atmosphere inward. A centrally
  // concentrated sphere has higher mean density inside smaller shells.
  const shells = 96;
  const displacement = new Float64Array(shells);
  const speed = new Float64Array(shells);
  const binding = Float64Array.from({length:shells}, (_,i) =>
    density * (1 + 1.35 * (i/shells)**2));
  let exposed=0;

  function strip(body) {
    // Linearized radial tide and self-gravity per unit shell radius.
    // Track outward motion until the shell clears its local tidal radius.
    const tide = 2/body.distance**3;
    for (let i=exposed; i<shells; i++) {
      const stretch = 1+displacement[i];
      const acceleration = tide*stretch - binding[i]/(stretch*stretch);
      speed[i] += acceleration*step;
      displacement[i] += speed[i]*step;
      if (displacement[i]<=0) {
        displacement[i]=0;
        speed[i]=0;
      }
      if (i===exposed && displacement[i]>.15 && speed[i]>0 &&
          tide*stretch**3 > binding[i]) exposed++;
    }
    const target=Math.floor(count*exposed/shells);
    const radialX=body.x/body.distance, radialZ=body.z/body.distance;
    while (released<target) {
      const shell=Math.floor(released*shells/count);
      const radius=size*Math.cbrt((1-released/count)*density/binding[shell]);
      const sign=released%2 ? 1 : -1;
      const latitude=(random()-.5)*.9;
      const along=(random()-.5)*.48;
      const radial=sign*radius*Math.sqrt(1-latitude**2-along**2);
      const i=released++*3;
      position[i]=body.x+radial*radialX-along*radius*radialZ;
      position[i+1]=radius*latitude;
      position[i+2]=body.z+radial*radialZ+along*radius*radialX;
      const spin=(.012+.026*random())*radial;
      const out=sign*radius*speed[shell];
      velocity[i]=body.vx+out*radialX-spin*radialZ;
      velocity[i+1]=.012*latitude;
      velocity[i+2]=body.vz+out*radialZ+spin*radialX;
    }
  }

  return {position, duration, sample(progress) {
    const goal=Math.round(Math.min(1,progress)*duration/step);
    if (goal<frame) {
      frame=0;
      exposed=0;
      speed.fill(0);
      displacement.fill(0);
      released=0;
      seed=937;
    }
    while (frame<goal) {
      if (released<count) integrate(position,velocity,released,step);
      strip(encounter(orbit,firstPeriod,++frame*step));
    }
    const body=encounter(orbit,firstPeriod,frame*step);
    const remaining=1-released/count;
    const gravity=binding[Math.min(exposed,shells-1)];
    // Keep both passes visible until the remnant itself disappears.
    const visibleCount = remaining > 0 && progress < 1 ? released : 0;
    return {body, released, visibleCount, remaining, time:frame*step,
      radius:size*Math.cbrt(remaining*density/gravity),
      stress:2/(body.distance**3*gravity)};

  }};
}
