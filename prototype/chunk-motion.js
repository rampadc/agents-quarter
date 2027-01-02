import * as T from 'three';
import {orbitPosition} from './orbit.js';

export function streamPath(curve, orbit, phase) {
  const contact = phase-.18;
  orbitPosition(curve.v0,orbit,phase);
  orbitPosition(curve.v1,orbit*.73,phase-.12);
  curve.v1.y+=.62;
  curve.v2.set(4.25*Math.cos(phase),.65,4.25*Math.sin(phase));
  curve.v3.set(2.95*Math.cos(contact),0,2.95*Math.sin(contact));
  return contact;
}


// Integrate the pull along each curved path, in common simulation units.
// The path supplies the direction. Gravity supplies the change in speed.
export function flight(curve, offset) {
  const path = new T.CubicBezierCurve3(
    curve.v0.clone().add(offset),
    curve.v1.clone().addScaledVector(offset,.65),
    curve.v2.clone().addScaledVector(offset,.16),
    curve.v3.clone()
  );
  const steps = 64;
  const times = new Float64Array(steps+1);
  const point = new T.Vector3();
  const previous = path.v0.clone();
  let speed = 0;
  for (let i=1;i<=steps;i++) {
    path.getPoint(i/steps,point);
    const distance = previous.distanceTo(point);
    const acceleration = 2/(previous.lengthSq()+point.lengthSq());
    const nextSpeed = Math.sqrt(speed*speed+2*acceleration*distance);
    times[i] = times[i-1]+2*distance/(speed+nextSpeed);
    previous.copy(point);
    speed = nextSpeed;
  }
  return {times,duration:times[steps]};
}

export function flightPosition(flight, elapsed) {
  if (elapsed<=0) return 0;
  if (elapsed>=flight.duration) return 1;
  const {times}=flight;
  let low=0, high=times.length-1;
  while (high-low>1) {
    const mid=(low+high)>>1;
    if (times[mid]<elapsed) low=mid;
    else high=mid;
  }
  const fraction=(elapsed-times[low])/(times[high]-times[low]);
  // Constant acceleration from rest during the first integration step.
  return (low+(low ? fraction : fraction*fraction))/(times.length-1);
}

export function chunkPosition(curve, offset, parameter, position) {
  const q=1-parameter;
  curve.getPoint(parameter,position);
  return position.addScaledVector(offset,q*q*q+1.95*q*q*parameter+.48*q*parameter*parameter);
}
