import * as T from 'three';
import {random, V} from './world.js';

// Each band leaves a different latitude and curls around the same stream.
// Its root overlaps the globe and its far end narrows into the disk.
export function peeling(scene, uniforms) {
  const geometry = new T.PlaneGeometry(1,1,128,12);
  const bands = [
    [.35,.10,.19], [.85,.15,.26], [1.3,.22,.17], [1.85,.27,.23],
    [2.42,.32,.17], [3.05,.24,.16], [3.72,.17,.2], [4.42,.12,.15],
    [5.14,.09,.23], [5.78,.06,.15]
  ];
  geometry.setAttribute('band',new T.InstancedBufferAttribute(new Float32Array(bands.flat()),3));
  const material = new T.ShaderMaterial({
    uniforms, side:T.DoubleSide, transparent:true, depthWrite:false, forceSinglePass:true,
    vertexShader:`
      attribute vec3 band;
      uniform vec3 center,first,second,impact;
      uniform float size,stretch,collapse,drain,time;
      varying vec2 flow;
      varying float opacity, light, seed;
      void main(){
        float v=uv.y*2.-1.;
        float lift=smoothstep(band.y*.7,band.y*.7+.21,stretch);
        float s=uv.x;
        // Follow the same longitudinal contraction as the surface. As the
        // bulb drains, the roots move with it instead of hanging in space.
        float travel=mix(s*min(1.,stretch*1.16),1.,drain);
        float q=1.-travel;
        vec3 p=q*q*q*center+3.*q*q*travel*first+3.*q*travel*travel*second+travel*travel*travel*impact;
        vec3 tangent=normalize(q*q*(center-first)+2.*q*travel*(first-second)+travel*travel*(second-impact));
        vec3 side=normalize(cross(tangent,vec3(0.,1.,0.)));
        vec3 up=cross(side,tangent);
        float a=band.x+v*band.z;
        float curl=sin(s*8.-time*2.+band.x*3.);
        float arc=sin(3.14159*s);
        float twist=a+s*(.85+.58*sin(band.x*4.))+.23*curl*arc;
        float root=exp(-s*8.);
        float swell=arc*(.19+.12*sin(band.x*5.+s*7.-time));
        float r=size*(.88*root+.22*(1.-root)+swell)*q;
        r*=1.-.7*collapse*root;
        r+=size*arc*(.09+.08*curl);
        r*=1.+.12*sin(v*3.+s*13.-time*3.+band.x);
        p+=r*(up*cos(twist)+side*sin(twist));
        p-=tangent*size*(.48*root*(1.-collapse)+.11*arc*curl);
        p+=up*size*arc*.18*sin(s*10.-time*2.+band.x);
        flow=vec2(s,v);
        seed=band.x;
        light=travel;
        opacity=lift*smoothstep(0.,.13,s)*(1.-smoothstep(.87,1.,s))*(1.-drain);
        opacity*=1.-collapse*(1.-smoothstep(.05,.35,s));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform vec3 hi,lo;
      uniform float time;
      varying vec2 flow;
      varying float opacity, light, seed;
      float hash(vec2 p){
        vec3 h=fract(vec3(p.xyx)*.1031);
        h+=dot(h,h.yzx+33.33);
        return fract((h.x+h.y)*h.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec2 uv=vec2(flow.x*11.-time*2.,flow.y+seed);
        float wave=noise(uv*1.7);
        uv.y+=.52*wave+.11*sin(uv.x*2.+seed);
        float mist=.6*noise(uv*4.)+.4*noise(uv*11.);
        float streak=.5+.5*sin(uv.y*12.+mist*5.);
        float density=.65*mist+.35*streak;
        float edge=1.-smoothstep(.36,1.,abs(flow.y)+.28*(.5-mist));
        vec3 c=mix(lo,hi,smoothstep(.12,.8,density));
        c+=vec3(.28,.23,.12)*smoothstep(.48,.95,density);
        c=mix(c,vec3(1.,.82,.43),smoothstep(.5,1.,light));
        gl_FragColor=vec4(c,opacity*edge*smoothstep(.14,.66,density));
      }`
  });
  const mesh = new T.InstancedMesh(geometry,material,bands.length);
  mesh.frustumCulled=false;
  mesh.renderOrder=2;
  scene.add(mesh);
  return mesh;
}

export function fragments(scene, curve, uniforms, addLights = true) {
  const count=48;
  const rocks=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
    new T.MeshStandardMaterial({flatShading:true,roughness:.54,emissive:0x352f18}),count);
  const key=new T.DirectionalLight(0xfff4cc,3.6);
  key.position.set(-2,6,3);
  scene.add(rocks);
  if (addLights) scene.add(key,new T.AmbientLight(0xfffcdf,1.2));
  rocks.frustumCulled=false;
  const pieces=Array.from({length:count},()=>({
    offset:random(), angle:random()*Math.PI*2, size:.026+.12*random()**2,
    spin:2+random()*5, spread:.29+.46*random()
  }));
  const rock=new T.Object3D();
  const tangent=new V(), side=new V(), up=new V(0,1,0);
  const tint=new T.Color(), gold=new T.Color(0xffc777);
  return (t,stretch,drain)=>{
    rocks.visible=stretch>0 && drain<1;
    if(!rocks.visible) return;
    for(let i=0;i<count;i++){
      const piece=pieces[i];
      const s=(piece.offset+t*.84)%1;
      const travel=T.MathUtils.lerp(s*stretch,1,drain);
      curve.getPoint(travel,rock.position);
      curve.getTangent(travel,tangent);
      side.crossVectors(tangent,up).normalize();
      const offset=piece.spread*Math.sin(Math.PI*s)*(1-drain);
      rock.position.addScaledVector(side,offset*Math.cos(piece.angle));
      rock.position.y+=offset*Math.sin(piece.angle);
      const size=piece.size*Math.sin(Math.PI*s)**.6*stretch*(1-drain);
      rock.scale.set(size*1.3,size*.72,size);
      rock.rotation.set(piece.angle+t*piece.spin,t*5+piece.offset, t*3+piece.angle);
      rock.updateMatrix();
      rocks.setMatrixAt(i,rock.matrix);
      tint.setRGB(...uniforms.hi.value).lerp(gold,travel**3);
      rocks.setColorAt(i,tint);
    }
    rocks.instanceMatrix.needsUpdate=true;
    rocks.instanceColor.needsUpdate=true;
  };
}
