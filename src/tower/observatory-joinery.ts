import * as T from "three";
import { library } from "./observatory-furniture";
import { softLight } from "./observatory-lighting";

type Finish = number | T.Material;
type Joinery = {
  box: (parent: T.Group, x: number, y: number, z: number, w: number, h: number, d: number, finish: Finish, bevel?: number) => T.Mesh;
  mesh: (parent: T.Group, geometry: T.BufferGeometry, finish: Finish, x: number, y: number, z: number) => T.Mesh;
  walnut: number;
  wood: number;
  gold: number;
  dark: number;
  lamp: T.Material;
};

export function ceiling(room: T.Group, kit: Joinery, timber: T.Texture) {
  const { mesh, lamp } = kit;
  const y = 6.77;
  const walnut = new T.MeshStandardMaterial({
    color: 0xb0734e, map: timber, roughness: .55, side: T.DoubleSide, emissive: 0x361407,
  });
  const brass = new T.MeshStandardMaterial({
    color: 0xe7a25d, metalness: .6, roughness: .3, side: T.DoubleSide, emissive: 0x6c310d,
  });
  function panel(inner: number, outer: number, height: number) {
    const geometry = new T.RingGeometry(inner, outer, 160);
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 3);
    const surface = mesh(room, geometry, walnut, 0, height, 0);
    surface.rotation.x = Math.PI / 2;
    surface.castShadow = false;
  }
  panel(5.25, 11.35, y);
  panel(0, 5.26, y + .42);
  mesh(room, new T.CylinderGeometry(5.25,5.25,.42,160,1,true), brass, 0,y+.21,0);
  for (const [radius, offset, width, finish] of [
    [5.3,0,.045,brass], [5.18,.006,.063,lamp], [5.07,.065,.05,brass], [10.55,-.02,.045,brass],
  ] as const) {
    mesh(room, new T.TorusGeometry(radius,width,10,160), finish, 0,y+offset,0).rotation.x = Math.PI / 2;
  }
  const wire = new T.CylinderGeometry(.02,.02,.39,8);
  const socket = new T.CylinderGeometry(.146,.146,.026,24);
  const bulb = new T.CylinderGeometry(.104,.104,.012,24);
  for (let i = 0; i < 20; i++) {
    const angle = i * Math.PI / 10;
    const x = Math.cos(angle), z = Math.sin(angle);
    mesh(room,wire,brass,x*5.07,y+.225,z*5.07);
    mesh(room,socket,brass,x*8.25,y-.012,z*8.25);
    mesh(room,bulb,lamp,x*8.25,y-.03,z*8.25);
  }
  return walnut;
}

function starChart(shelf: T.Group, kit: Joinery) {
  const { mesh, gold } = kit;
  const chart = new T.Group();
  chart.position.set(.55, 2.5, -.065);
  shelf.add(chart);
  for (const radius of [.36, .27, .18]) {
    mesh(chart, new T.TorusGeometry(radius,.006,6,56), gold, 0,0,0);
  }
  const line = new T.BoxGeometry(.72,.008,.008);
  const star = new T.SphereGeometry(.015,8,6);
  for (let i=0; i<6; i++) {
    const a = Math.PI * i / 6;
    mesh(chart,line,gold,0,0,0).rotation.z = a;
    mesh(chart,star,gold,Math.cos(a)*.27,Math.sin(a)*.27,0);
  }
}

function moonLamp(shelf: T.Group, kit: Joinery) {
  const { mesh, gold } = kit;
  const lamp = new T.Group();
  lamp.position.set(-1.38,1.06,.62);
  shelf.add(lamp);
  mesh(lamp,new T.CylinderGeometry(.29,.31,.07,32), gold, 0,.035,0);
  mesh(lamp,new T.CylinderGeometry(.15,.17,.15,32), gold, 0,.145,0);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff4c7";
  ctx.fillRect(0,0,256,256);
  for (let i=0; i<95; i++) {
    const x = (i*139.4) % 256, y = (i*i*5.79) % 256;
    const r = 4 + (i*7.13) % 27;
    const spot = ctx.createRadialGradient(x,y,0,x,y,r);
    spot.addColorStop(0,"#e9ad5c60");
    spot.addColorStop(.7,"#f7c46840");
    spot.addColorStop(1,"#f7c46800");
    ctx.fillStyle = spot;
    ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  mesh(lamp,new T.SphereGeometry(.36,40,24),new T.MeshBasicMaterial({map}),0,.56,0);
  const glow = new T.Sprite(new T.SpriteMaterial({
    map: softLight(), color: 0xffbc62, transparent: true, opacity: .55, depthWrite: false,
    blending: T.AdditiveBlending,
  }));
  glow.position.y = .56;
  glow.scale.setScalar(2);
  lamp.add(glow);
  const light = new T.PointLight(0xffbe74, 3, 2.3);
  light.position.set(0,.54,.3);
  lamp.add(light);
}

export function gallery(shelf: T.Group, kit: Joinery) {
  const { box, mesh, walnut, wood, gold, dark, lamp } = kit;
  const radius = 3.1;
  const halfWidth = library.width / 2;
  const angle = Math.asin(halfWidth / radius);
  const center = 1.08 - Math.sqrt(radius ** 2 - halfWidth ** 2);
  const edge = (x: number) => center + Math.sqrt(radius ** 2 - x ** 2);
  const floor = library.galleryFloor;
  const readingLight = new T.PointLight(0xffb461, 8, 4.8);
  readingLight.position.set(.5, floor - .97, 1.25);
  shelf.add(readingLight);

  // Extrude the deck and rail from the same arc so the posts meet the edge.
  function arc(y: number, height: number, thickness: number, finish: Finish) {
    const shape = new T.Shape();
    const start = -Math.PI / 2 - angle, end = -Math.PI / 2 + angle;
    shape.absarc(0, -center, radius, start, end, false);
    if (thickness) shape.absarc(0, -center, radius - thickness, end, start, true);
    else {
      shape.lineTo(halfWidth, .35);
      shape.lineTo(-halfWidth, .35);
    }
    shape.closePath();
    const geometry = new T.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 40 });
    geometry.rotateX(-Math.PI / 2);
    mesh(shelf, geometry, finish, 0, y, 0);
  }
  arc(floor - .45, .45, 0, walnut);
  arc(floor - .45, .055, .08, walnut);
  arc(floor - .055, .055, .08, walnut);
  arc(floor + 3.2, .18, 0, wood);
  arc(floor + 3.17, .025, .16, lamp);
  arc(floor + .03, .035, .07, gold);
  arc(floor + .91, .06, .08, gold);
  const glass = new T.MeshStandardMaterial({
    color: 0xb8d6ec, transparent: true, opacity: .21, roughness: .22, depthWrite: false,
  });
  arc(floor + .065, .845, .018, glass);
  for (let i = -3; i <= 3; i++) {
    const x = halfWidth * i / 3;
    box(shelf, x, floor + .48, edge(x) - .05, .045, .91, .06, gold);
  }
  for (const x of [-halfWidth, halfWidth]) {
    box(shelf, x, 4.42, edge(x) - .14, .24, 8.84, .26, walnut, .025);
    box(shelf, x, floor + .94, .36, .06, .06, edge(x) - .72, dark);
  }
  box(shelf,1.1,4.42,.36,.21,8.84,.26,walnut,.025);
  const trim = new T.CylinderGeometry(.14,.14,.035,24);
  const bulb = new T.CylinderGeometry(.11,.11,.02,24);
  for (const x of [-1.55, 0, 1.55]) {
    const z = edge(x) - .34;
    mesh(shelf, trim, gold, x, floor - .45, z);
    mesh(shelf, bulb, lamp, x, floor - .47, z);
    mesh(shelf, trim, gold, x, floor + 3.18, z);
    mesh(shelf, bulb, lamp, x, floor + 3.16, z);
  }
  for (const y of [.49,.85,1.21,1.57,1.98]) {
    for (const x of [-1.65,-.55,.55,1.65]) {
      if (x !== .55) box(shelf,x,.12+y*1.4-.035,.194,1.01,.023,.035,lamp);
      box(shelf,x,floor+y*1.55-.035,.194,1.01,.023,.035,lamp);
    }
  }
  starChart(shelf,kit);
  moonLamp(shelf,kit);
}

export function windowCabinet(bay: T.Group, span: number, kit: Joinery) {
  const { box, walnut, wood, dark, gold } = kit;
  const width = span - .12;
  box(bay, 0, .1, .48, width, .2, .65, dark);
  box(bay, 0, .5, .49, width, .72, .74, walnut);
  box(bay, 0, .9, .51, width + .06, .09, .86, wood, .025);
  box(bay, 0, .84, .88, width, .025, .05, gold);
  for (const x of [-width / 4, width / 4]) {
    box(bay, x, .51, .877, width / 2 - .03, .6, .035, walnut, .012);
    box(bay, x, .73, .913, .17, .027, .043, gold, .01);
  }
}
