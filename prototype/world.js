export const cloudNoise = `
      float hash(vec3 p){
        p=fract(p*.1031);
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float noise(vec3 p){
        vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        vec2 k=vec2(0,1);
        return mix(mix(mix(hash(i),hash(i+k.yxx),f.x),mix(hash(i+k.xyx),hash(i+k.yyx),f.x),f.y),
          mix(mix(hash(i+k.xxy),hash(i+k.yxy),f.x),mix(hash(i+k.xyy),hash(i+1.),f.x),f.y),f.z);
      }
      float fb(vec3 p){
        float a=.5,s=0.;
        for(int i=0;i<6;i++){s+=a*noise(p);p=p*2.07+4.3;a*=.51;}
        return s;
      }
      float cloudBand(vec3 local, float time, out float w){
        vec3 p=local*3.+vec3(time*.1,0.,0.);
        w=fb(p);
        float lat=local.y-.23*local.x+.24*w;
        float m=fb(vec3(p.x,lat*14.,p.z)+w*1.6);
        float band=.46+.26*sin(lat*16.+m*4.)+.12*sin(lat*43.+w*5.)+(m-.5)*.9;
        return band;
      }
`;

import * as T from 'three';

let seed = 321;
export const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
export const V = T.Vector3;

// The same material spans the undisturbed globe and its pulled-out limb.
export function globe(scene, radius, light, dark, sun = false) {
  const uniforms = {
    hi: { value: new T.Vector3(...light) }, lo: { value: new T.Vector3(...dark) },
    star: { value: +sun }, heat: { value: 0 }, time: { value: 0 }
  };
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 n, eye, local;

      void main(){
        local=normal;
        vec3 p=position;
        n=normalMatrix*normal;
        vec4 v=modelViewMatrix*vec4(p,1.);
        eye=-v.xyz;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: `
      varying vec3 n, eye, local;
      uniform float time,heat,star;
      uniform vec3 hi,lo;
      ${cloudNoise}
      void main(){
        float w;
        float band=cloudBand(local,time,w);
        vec3 N=normalize(n);
        float rim=pow(1.-max(0.,dot(N,normalize(eye))),3.);
        float diffuse=max(0.,dot(N,normalize(vec3(-.8,.9,.45))));
        vec3 c=mix(lo,hi,band)*(.24+.88*diffuse)+rim*hi*.62;
        c+=pow(diffuse,12.)*.13;
        c=mix(c,mix(lo,hi,w*1.42)+rim*.4,star);
        gl_FragColor=vec4(mix(c,vec3(1.,.73,.32)+w*.44,heat),1.);
      }`
  });
  const mesh = new T.Mesh(new T.SphereGeometry(radius,radius>.5?96:48,radius>.5?64:32),material);
  scene.add(mesh);
  return mesh;
}

export function glow(scene, color, sharp = false) {
  const c=document.createElement('canvas');
  c.width=c.height=512;
  const ctx=c.getContext('2d');
  ctx.translate(256,256);
  function ray(x,y) {
    ctx.save();
    ctx.scale(x,y);
    const g=ctx.createRadialGradient(0,0,0,0,0,256);
    for(const [pos,a] of [[0,1],[.06,.83],[.18,.38],[.45,.095],[1,0]])
      g.addColorStop(pos,'rgba(255,255,255,'+a+')');
    ctx.fillStyle=g;
    ctx.fillRect(-256,-256,512,512);
    ctx.restore();
  }
  ray(1,1);
  if(sharp) for(let i=0;i<6;i++){ctx.rotate(Math.PI/6);ray(i%2?.8:1,.022);}
  const sprite=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(c), color,
    transparent:true, blending:T.AdditiveBlending,depthWrite:false}));
  scene.add(sprite);
  return sprite;
}

export function sky(scene) {
  const positions=[],colors=[];
  for(let i=0;i<27000;i++){
    const p=new V().setFromSphericalCoords(80,Math.acos(2*random()-1),random()*Math.PI*2);
    positions.push(...p);
    const b=.09+.87*random()**5;
    colors.push(b*.82,b*.89,b);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  scene.add(new T.Points(geo,new T.PointsMaterial({vertexColors:true,size:1.18,sizeAttenuation:false})));
  scene.background=new T.Color(0x050d20);
  const ring = Array.from({length:256}, (_,i) => {
    const a=i*Math.PI/128;
    return new V(Math.cos(a),-.18*Math.sin(a),Math.sqrt(1-.18**2)*Math.sin(a));
  });
  const geometry=new T.BufferGeometry().setFromPoints(ring);
  for(const radius of [5.8,7.5,9]){
    const orbit=new T.LineLoop(geometry,new T.LineBasicMaterial({
      color:0xe2b793,transparent:true,opacity:.2,depthWrite:false
    }));
    orbit.scale.setScalar(radius);
    scene.add(orbit);
  }
}
