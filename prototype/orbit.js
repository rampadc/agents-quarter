// Both free orbit and disruption use the same angular velocity.
export const orbitRate = radius => .112 * (7.5 / radius) ** 1.5;

export function orbitPosition(point, radius, phase) {
  const sin = Math.sin(phase);
  return point.set(Math.cos(phase), -.18 * sin, Math.sqrt(1 - .18**2) * sin)
    .multiplyScalar(radius);
}

// Dimensionless units with GM = 1. Each passage starts at apocentre.
// The second passage models an additional tangential impulse there.
export function period(apoapsis, periapsis) {
  return 2 * Math.PI * ((apoapsis + periapsis) / 2) ** 1.5;
}

export function encounter(apoapsis, firstPeriod, time) {
  const first = time < firstPeriod;
  const periapsis = first ? 4.45 : 2.95;
  const axis = (apoapsis + periapsis) / 2;
  const eccentricity = apoapsis / axis - 1;
  const mean = (first ? time : time - firstPeriod) / axis ** 1.5;
  let anomaly = mean;
  for (let i = 0; i < 5; i++) {
    anomaly -= (anomaly + eccentricity * Math.sin(anomaly) - mean) /
      (1 + eccentricity * Math.cos(anomaly));
  }
  const minor = Math.sqrt(apoapsis * periapsis);
  const rate = 1 / (axis ** 1.5 * (1 + eccentricity * Math.cos(anomaly)));
  const x = axis * (Math.cos(anomaly) + eccentricity);
  const z = minor * Math.sin(anomaly);
  return {x, z, vx: -axis*Math.sin(anomaly)*rate, vz: minor*Math.cos(anomaly)*rate,
    distance: Math.hypot(x,z)};
}
