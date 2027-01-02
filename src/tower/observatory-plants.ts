import * as T from "three";
import { library } from "./observatory-furniture";

// A single batch of curved leaves per plant keeps the silhouettes distinct
// without adding a draw call for every leaf.
function foliage(parent: T.Group, count: number) {
  const blade = new T.SphereGeometry(1, 10, 7);
  const positions = blade.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    positions.setY(i, positions.getY(i) - x * x * .85);
  }
  blade.computeVertexNormals();
  const leaves = new T.InstancedMesh(blade, new T.MeshStandardMaterial({
    roughness: .52, emissive: 0x1b2308,
  }), count);
  leaves.castShadow = leaves.receiveShadow = true;
  parent.add(leaves);
  const pose = new T.Object3D();
  const colors = [0x62742f,0x84903d,0x51622b,0x92a24c,0x6e8233];
  return (index: number, origin: T.Vector3, angle: number, pitch: number, length: number) => {
    pose.rotation.set(0, -angle, pitch, "YXZ");
    pose.scale.set(length, length * .23, length * .54);
    pose.position.set(length * .82,0,0).applyQuaternion(pose.quaternion).add(origin);
    pose.updateMatrix();
    leaves.setMatrixAt(index,pose.matrix);
    leaves.setColorAt(index,new T.Color(colors[index % colors.length]));
  };
}

function planter(parent: T.Group, x: number, y: number, z: number, scale: number) {
  const plant = new T.Group();
  parent.add(plant);
  plant.position.set(x,y,z);
  plant.scale.setScalar(scale);
  const ceramic = new T.MeshStandardMaterial({color: 0xe1c7a0, roughness: .54});
  const pot = new T.Mesh(new T.CylinderGeometry(.26,.2,.45,32),ceramic);
  pot.position.y = .225;
  pot.castShadow = pot.receiveShadow = true;
  plant.add(pot);
  const lip = new T.Mesh(new T.TorusGeometry(.255,.015,8,32),ceramic);
  lip.position.y = .45;
  lip.rotation.x = Math.PI / 2;
  plant.add(lip);
  const soil = new T.Mesh(new T.CircleGeometry(.245,32),new T.MeshStandardMaterial({color:0x35231a}));
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = .446;
  plant.add(soil);
  return plant;
}

function tree(parent: T.Group, x: number, y: number, z: number, scale: number) {
  const plant = planter(parent,x,y,z,scale);
  const leaf = foliage(plant, 48);
  const bark = new T.MeshStandardMaterial({ color: 0x55301a, roughness: .94 });
  const trunk = new T.Mesh(new T.CylinderGeometry(.064,.091,.54,12), bark);
  trunk.position.y = .68;
  trunk.castShadow = true;
  plant.add(trunk);
  const fork = new T.Vector3(0,.89,0);
  for (let i=0; i<6; i++) {
    const a = i * 2.4;
    const tip = new T.Vector3(Math.cos(a)*.38,1.13 + .1 * (i%3),Math.sin(a)*.32);
    const branch = new T.Mesh(new T.CylinderGeometry(.022,.047,tip.distanceTo(fork),8),bark);
    branch.position.lerpVectors(fork,tip,.5);
    branch.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),tip.clone().sub(fork).normalize());
    branch.castShadow = true;
    plant.add(branch);
    for (let j=0; j<8; j++) {
      leaf(i*8+j,tip,a + j*.79,.15 + (j%3)*.38,.17 + (j%2)*.045);
    }
  }
}

function trailingPlant(shelf: T.Group, side: number) {
  const plant = planter(shelf,side*1.85,library.galleryFloor, .99,.84);
  const leaf = foliage(plant, 72);
  const stem = new T.MeshStandardMaterial({color:0x515a27});
  for (let i=0; i<6; i++) {
    const angle = Math.PI * i / 3;
    const path = [new T.Vector3(0,.42,0)];
    for (let j=0; j<12; j++) {
      const reach = .16 + .08 * Math.min(j,3);
      const p = new T.Vector3(Math.cos(angle)*reach, .52 + Math.sin(j*.65)*.22, Math.sin(angle)*reach);
      if (j >= 3) {
        p.x += side*.09;
        p.z = .58 + .11 * Math.sin(angle) + .07 * Math.sin(j);
        p.y = .66 - (j-3)*(.19 + .034*(i%3));
      }
      path.push(p);
      leaf(i*12+j,p,angle + j*1.45,j>2 ? -.66 : .55,.16 + .026*(j%3));
    }
    const vine = new T.CatmullRomCurve3(path);
    plant.add(new T.Mesh(new T.TubeGeometry(vine,32,.012,5,false),stem));
  }
}

export function libraryPlants(shelf: T.Group, cabinets: T.Group[]) {
  tree(shelf, 1.79,1.06,.62,1.06);
  trailingPlant(shelf,-1);
  trailingPlant(shelf,1);
  windowTrees(cabinets);
}

export function windowTrees(cabinets: T.Group[]) {
  cabinets.forEach((cabinet, i) => tree(cabinet, i%2 ? -.55 : .45,.945,.53,i%2 ? .48 : .7));
}
