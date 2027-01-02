import * as T from "three";
import { tableLighting } from "./observatory-lighting";
import { painted, roomMaterials } from "./observatory-materials";
import { bookcases, coffeeTable, foreground, furnitureLoader, wrapGallery, library, sofaPillows } from "./observatory-furniture";
import { scope, stool, telescopeHead, telescopeRug } from "./observatory-telescope";
import { libraryPlants, windowTrees } from "./observatory-plants";
import { ceiling, gallery, windowCabinet } from "./observatory-joinery";

export const tableRadius = 3.65;
export const sofa = { x: -2.05, z: 5.95, width: 3.92, depth: 1.2, cushion: .5, seatX: .7, seatZ: -.03 };
export const windowSeats = {
  chairs: [-3.95, 2.65],
  tableX: -1.45,
  z: -6.65,
};
export const sideTables = [[-5.6,-6.4],[-7,2.1]];

export function furnishObservatory() {
  // Include GLTF textures and any secondary models requested by fallbacks.
  const manager = new T.LoadingManager();
  const ready = new Promise<void>(resolve => { manager.onLoad = resolve; });
  const room = new T.Group();
  const couch = new T.Group();
  room.add(couch);
  const { walnut, wood, gold, sage, dark, lamp, timber, random, mesh, box, cylinder, ring } = roomMaterials();
  const illuminate = tableLighting();
  function group(x: number, z: number) {
    const g = new T.Group();
    g.position.set(x, 0, z);
    room.add(g);
    return g;
  }

  const vista = new T.TextureLoader(manager).load(new URL("./observatory.webp", import.meta.url).href);
  vista.colorSpace = T.SRGBColorSpace;
  vista.wrapS = T.MirroredRepeatWrapping;
  vista.wrapT = T.MirroredRepeatWrapping;
  vista.repeat.x = -1.65;
  vista.offset.x = 1.325;
  // Reflect the river below the sill to cover steep views without stretching the skyline.
  vista.repeat.y = 1.5;
  vista.offset.y = -.5;
  const panorama = new T.CylinderGeometry(38, 38, 45, 96, 1, true, Math.PI / 2, Math.PI);
  const sky = mesh(room, panorama, new T.MeshBasicMaterial({map: vista, side: T.BackSide}), 0, -.1, 0);
  sky.scale.y = .77;
  sky.renderOrder = -2;

  const floor = painted(2048, ctx => {
    ctx.fillStyle = "#60301d";
    ctx.fillRect(0, 0, 2048, 2048);
    for (let y = 0; y < 2048; y += 29) {
      for (let x = -random() * 300; x < 2048;) {
        const length = 180 + random() * 250;
        const shade = 39 + random() * 9;
        ctx.fillStyle = "hsl(" + (21 + random() * 6) + ",48%," + shade + "%)";
        ctx.fillRect(x, y, length - 1.5, 28);
        ctx.fillStyle = "#ffe6c72e";
        ctx.fillRect(x, y, length - 1.5, 1);
        const grain = random() * 4;
        for (let i = 0; i < 34; i++) {
          const offset = y + 3 + random() * 21;
          ctx.beginPath();
          ctx.moveTo(x, offset);
          ctx.bezierCurveTo(x + length * .3, offset + grain, x + length * .67, offset - grain, x + length - 2, offset);
          ctx.strokeStyle = i % 3 ? "#50261128" : "#ffe1c72b";
          ctx.lineWidth = .45 + random() * .75;
          ctx.stroke();
        }
        x += length;
      }
    }
    ctx.translate(1024, 1024);
    ctx.scale(2048 / 21.68, 2048 / 21.68);
    const shadows = [
      [sofa.x,sofa.z,3,1], [scope.x,scope.z,1.7,1.5], [library.x,library.z,2,2], [foreground.x,foreground.z,1.6,1.1],
      ...windowSeats.chairs.map(x => [x,windowSeats.z,1,1]),
      [windowSeats.tableX,windowSeats.z,.85,.85],
    ];
    for (const [x,z,w,d] of shadows) {
      ctx.save();
      ctx.translate(x,z);
      ctx.scale(w,d);
      const shade = ctx.createRadialGradient(0,0,.35,0,0,1.2);
      shade.addColorStop(0,"#250f0bd9");
      shade.addColorStop(1,"#32120600");
      ctx.fillStyle = shade;
      ctx.fillRect(-1.2,-1.2,2.4,2.4);
      ctx.restore();
    }
    const edge = ctx.createRadialGradient(0,0,3,0,0,10.8);
    edge.addColorStop(0, "#30170a00");
    edge.addColorStop(1, "#351b16ad");
    ctx.fillStyle = edge;
    ctx.fillRect(-11,-11,22,22);
    const glow = ctx.createRadialGradient(0,0,3.45,0,0,4.6);
    glow.addColorStop(0,"#ffc650");
    glow.addColorStop(.25,"#ffb839c9");
    glow.addColorStop(1,"#ffbf4a00");
    ctx.fillStyle = glow;
    ctx.fillRect(-5,-5,10,10);
  });
  floor.anisotropy = 4;
  const boards = mesh(room, new T.CircleGeometry(10.84,96), new T.MeshStandardMaterial({
    color: 0xdfb090, map: floor, bumpMap: floor, bumpScale: .009, roughness: .42, metalness: .04,
  }), 0,0,0);
  boards.rotation.x = -Math.PI / 2;
  boards.castShadow = false;


  // The city sits beyond a curved row of glass bays. The mullions travel
  // across the skyline as the camera moves laterally.
  const bays = 10, radius = 10.8;
  const joinery = { box, mesh, walnut, wood, gold, dark, lamp };
  const canopy = ceiling(room, joinery, timber);
  const planters: T.Group[] = [];
  for (let i = -7; i < 7; i++) {
    const step = Math.PI / bays, a = (i + .5) * step;
    const bay = group(radius * Math.sin(a), -radius * Math.cos(a));
    bay.rotation.y = -a;
    const span = 2 * radius * Math.tan(step / 2);
    box(bay,0,.35,0,span,.7,.24,walnut);
    box(bay,0,.71,0,span,.055,.32,gold);
    box(bay,0,8.72,0,span,.32,.32,wood);
    box(bay,0,8.53,0,span,.045,.32,lamp);
    box(bay,span/2,4.5,0,.105,8.4,.16,dark);
    box(bay,span/2,4.5,.085,.035,8.4,.02,gold);
    if (i >= -3 && i <= 2) windowCabinet(bay, span, joinery);
    if (i === -2 || i === -1 || i === 2) planters.push(bay);
    bay.traverse(part => { part.castShadow = false; });
  }

  const orrery = group(0,0);
  cylinder(orrery,.075,tableRadius-.14,.15,dark);
  ring(orrery,.13,tableRadius-.1,.055,lamp);
  const drum = cylinder(orrery,.47,tableRadius-.06,.66,walnut);
  // The recessed light at the base shines into the table's own shadow.
  drum.castShadow = false;
  const underlight = painted(512, ctx => {
    const light = ctx.createRadialGradient(256, 256, 193, 256, 256, 256);
    light.addColorStop(0, "#ffb143bd");
    light.addColorStop(.38, "#ff9d3357");
    light.addColorStop(1, "#ff892200");
    ctx.fillStyle = light;
    ctx.fillRect(0,0,512,512);
  });
  const footlight = mesh(orrery, new T.PlaneGeometry(9.6,9.6),
    new T.MeshBasicMaterial({map: underlight, opacity: .46, transparent: true, depthWrite: false, blending: T.AdditiveBlending}),
    0, .006, 0);
  footlight.rotation.x = -Math.PI / 2;
  for (let i = 0; i < 48; i++) {
    const a = i * Math.PI / 24;
    box(orrery, (tableRadius-.06)*Math.cos(a),.47,(tableRadius-.06)*Math.sin(a),.025,.66,.018,dark).rotation.y = -a;
  }
  cylinder(orrery,.84,tableRadius,.11,gold);
  ring(orrery,.902,tableRadius-.06,.025,lamp);
  const stars = painted(1024, ctx => {
    ctx.fillStyle = "#141e33";
    ctx.fillRect(0,0,1024,1024);
    for (let i=0;i<1100;i++) {
      ctx.fillStyle = i%6 ? "#c0d4ff88" : "#ffe2b2";
      ctx.fillRect(random()*1024,random()*1024,random()*2+.6,1.6);
    }
  });
  cylinder(orrery,.895,tableRadius-.15,.012,new T.MeshBasicMaterial({map:stars}));

  const furnish = furnitureLoader(room, manager);
  couch.position.set(sofa.x,0,sofa.z);
  sofaPillows(couch, furnish);
  furnish("curved-velvet-sofa", model => {
    // The original faces +Z and its 2.767 m frame is offset from the origin.
    model.rotation.y = Math.PI;
    model.scale.x = sofa.width / 2.767;
    model.position.z = .15;
    model.traverse(part => {
      if (part instanceof T.Mesh && part.material.name === "Velvet_Green") part.material.color.set(0x83ae9f);
    });
    couch.add(model);
  }, () => {
    box(couch,0,sofa.cushion/2,0,sofa.width,sofa.cushion,sofa.depth,sage,.12);
    box(couch,0,.57,.48,sofa.width,.73,.32,sage,.14);
  });

  furnish("walnut-gallery", model => {
    model.position.y = .02;
    model.traverse(part => {
      if (!(part instanceof T.Mesh)) return;
      wrapGallery(part.geometry);
      const finish = part.material;
      if (finish.name === "Baked_walnut" || finish.name === "Baked walnut") {
        canopy.map = finish.map;
        const boardsMaterial = boards.material as T.MeshStandardMaterial;
        boardsMaterial.onBeforeCompile = shader => {
          shader.uniforms.veneer = { value: finish.map };
          shader.fragmentShader = "uniform sampler2D veneer;\n" + shader.fragmentShader.replace(
            "#include <map_fragment>",
            `#include <map_fragment>
            vec3 grainColor = texture2D(veneer, vMapUv.yx * vec2(4., 2.)).rgb;
            diffuseColor.rgb *= mix(vec3(1.), grainColor * 1.5, .44);`
          );
        };
        boardsMaterial.needsUpdate = true;
        // Recover the Cycles irradiance atlas from the portable glTF texture slot.
        finish.onBeforeCompile = (shader: T.WebGLProgramParametersWithUniforms) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <map_fragment>",
            "diffuseColor.rgb *= mix(vec3(.55,.40,.30), texture2D(map,vMapUv).rgb,.32);"
          );
        };
        finish.lightMap = finish.emissiveMap;
        finish.lightMapIntensity = 2.3;
        finish.emissiveMap = null;
        finish.emissive.set(0);
      }
      part.castShadow = !finish.transparent;
    });
    room.add(model);
    windowTrees(planters);
  }, () => {
    const shelf = group(library.x,library.z);
    shelf.rotation.y = library.angle;
    const width = library.width;
    const top = library.galleryFloor + 3.2;
    box(shelf,0,top/2,-.28,width,top,.12,walnut);
    for (const x of [-width/2,width/2]) box(shelf,x,top/2,0,.14,top,.68,walnut,.035);
    gallery(shelf, joinery);
    box(shelf,0,.5,.55,width,1,.63,walnut,.035);
    box(shelf,0,1.01,.55,width+.15,.1,.81,0xc9996a,.035);
    box(shelf,0,.93,.87,width,.025,.015,gold);
    for (const x of [-1.1,0,1.1]) box(shelf,x,.48,.87,.035,.91,.025,dark);
    furnish("tall-bookcase", model => bookcases(shelf, model), () => {
      for (let y = library.galleryFloor + .5; y < top; y += .55) box(shelf,0,y,0,width,.07,.5,wood);
    });
    box(shelf,.55,2.02,-.15,1.1,1.92,.15,0x172436);
    const display = new T.Group();
    display.position.set(.55,1.14,.83);
    shelf.add(display);
    cylinder(display,-.57,.53,1.14,walnut);
    cylinder(display,-.04,.56,.08,wood);
    ring(display,-.09,.54,.015,gold);
    furnish("armillary-sphere", model => {
      model.scale.setScalar(2.7);
      model.rotation.y = -.54;
      display.add(model);
    }, () => {
      cylinder(display,.08,.29,.16,walnut);
      cylinder(display,.38,.05,.54,gold);
      ring(display,.83,.45,.025,gold).rotation.x = 0;
      ring(display,.83,.45,.025,gold);
    });
    libraryPlants(shelf, planters);
  });
  const chairs = windowSeats.chairs.map(x => {
    const chair = group(x, windowSeats.z);
    chair.rotation.y = Math.atan2(x, windowSeats.z);
    return chair;
  });
  furnish("lounge-chair", model => {
    model.scale.setScalar(1.2);
    model.traverse(part => {
      if (!(part instanceof T.Mesh)) return;
      if (part.material.name === "Linen_Sage") part.material.color.set(0x779787);
      if (part.material.name === "Oak") part.material.color.set(0x985b38);
    });
    chairs[0].add(model);
    chairs[1].add(model.clone());
  }, () => {
    for (const chair of chairs) {
      box(chair, 0, .46, 0, 1.06, .21, .92, sage, .085);
      box(chair, 0, .79, -.4, 1.06, .84, .22, sage, .095);
      for (const side of [-1, 1]) {
        for (const z of [-.34, .34]) box(chair, side * .42, .21, z, .09, .42, .09, walnut);
        box(chair, side * .49, .68, 0, .08, .09, .87, wood, .03);
      }
    }
  });
  const rug = group(scope.x+.15,scope.z+.1);
  furnish("round-shag-rug", model => rug.add(telescopeRug(model)),
    () => cylinder(rug,.025,1.8,.05,0x807a69));

  const telescope = group(scope.x,scope.z);
  telescope.position.y = .05;
  // The refractor points along local -Z. Aim through the right-hand glass bay.
  telescope.rotation.y = -.55;
  for (let i=0;i<3;i++) {
    const leg = new T.Group();
    telescope.add(leg);
    leg.rotation.y = i * Math.PI * 2/3 - .26;
    leg.position.y = 1.85;
    leg.rotation.order = "YXZ";
    leg.rotation.x = -.43;
    box(leg,0,-1.02,.08,.135,2.04,.16,walnut,.018);
    for (const y of [-1.97,-1.49,-.16]) box(leg,0,y,.08,.15,.12,.175,gold,.014);
  }
  cylinder(telescope,1.9,.31,.16,gold);
  furnish("refractor-head", model => telescope.add(telescopeHead(model)), () => {
    const tube = new T.Group();
    telescope.add(tube);
    tube.position.y = 2.22;
    tube.rotation.x = -1.2;
    cylinder(tube,0,.2,2.1,0xffe5ae);
    for (const y of [-.95,-.3,.3,.95]) ring(tube,y,.2,.035,gold);
  });

  const seat = group(stool.x,stool.z);
  seat.position.y = .05;
  seat.rotation.y = -.22;
  box(seat,0,.64,0,.66,.09,.51,wood,.035);
  for (const x of [-1,1]) {
    for (const z of [-1,1]) {
      const foot = box(seat,x*.245,.3,z*.18,.085,.62,.085,walnut,.014);
      foot.rotation.z = x*.13;
      foot.rotation.x = -z*.09;
    }
    box(seat,0,.23,x*.187,.52,.065,.06,wood,.01);
    box(seat,x*.255,.23,0,.06,.065,.39,wood,.01);
  }

  function dome(parent: T.Group, x: number, y: number, z: number) {
    const light = new T.Group();
    parent.add(light);
    light.position.set(x,y,z);
    cylinder(light,.035,.2,.07,gold);
    cylinder(light,.27,.055,.48,gold);
    mesh(light,new T.SphereGeometry(.36,32,16,0,Math.PI*2,0,Math.PI/2),lamp,0,.5,0);
    illuminate(light, 2.35, y);
  }
  for (const [x,z] of sideTables) {
    const side = group(x,z);
    cylinder(side,.34,.12,.68,walnut);
    cylinder(side,.7,.67,.095,wood);
    dome(side,0,.75,0);
  }

  const readingTable = group(foreground.x,foreground.z);
  readingTable.rotation.y = foreground.angle;
  furnish("modern-coffee-table", model => readingTable.add(coffeeTable(model)), () => {
    box(readingTable,0,.38,0,foreground.width,.76,foreground.depth,walnut,.08);
  });
  dome(readingTable,.65,.765,-.3);

  const windowTable = group(windowSeats.tableX, windowSeats.z);
  const height = .72;
  furnish("round-walnut-table", model => {
    model.scale.set(1.45, height / .45, 1.45);
    windowTable.add(model);
  }, () => {
    cylinder(windowTable,.34,.12,.68,walnut);
    cylinder(windowTable,height-.04,.55,.08,wood);
  });
  furnish("modern-table-lamp", model => {
    model.position.y = height;
    model.scale.setScalar(1.35);
    model.traverse(part => {
      if (part instanceof T.Mesh && part.material.name === "Linen") part.material.emissive.set(0xffbf74);
    });
    windowTable.add(model);
  }, () => {
    cylinder(windowTable,.99,.055,.5,gold);
    mesh(windowTable,new T.SphereGeometry(.31,24,12,0,Math.PI*2,0,Math.PI/2),lamp,0,1.23,0);
  });
  illuminate(windowTable, 2.15);

  return { room, ready };
}
