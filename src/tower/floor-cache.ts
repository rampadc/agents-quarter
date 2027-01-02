import * as T from "three";

// Reuse both colour and depth between stop-motion poses. A foreground shelf
// must still occlude a walking agent when the furniture isn't drawn again.
export function floorCache(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.Camera,
  samples = 4,
  backdrop?: T.Texture,
) {
  const target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
    colorSpace: T.SRGBColorSpace,
    samples: Math.min(samples, renderer.capabilities.maxSamples),
  });
  const plane = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: {
        backdrop: { value: backdrop ?? null },
        crop: { value: backdrop?.repeat ?? new T.Vector2(1, 1) },
        fade: { value: 0 },
        floorMap: { value: target.texture },
        depthMap: { value: target.depthTexture },
      },
      vertexShader: `varying vec2 coord;
      void main(){ coord=uv;gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: `uniform sampler2D floorMap,depthMap,backdrop;
      uniform vec2 crop;
      uniform float fade;
      varying vec2 coord;
      void main(){
        gl_FragDepth=texture2D(depthMap,coord).x;
        gl_FragColor=texture2D(floorMap,coord);
        if (fade > 0.) {
          vec4 sky = texture2D(backdrop, (coord - .5) * crop + .5);
          gl_FragColor = mix(sky, gl_FragColor, (1. - fade) * (1. - fade));
        }
        #include <colorspace_fragment>
      }`,
    }),
  );
  plane.frustumCulled = false;
  for (const child of scene.children)
    if (child instanceof T.Light) child.layers.enable(1);
  function draw(refresh: boolean, scale = 1, fade = 0) {
    plane.material.uniforms.fade.value = fade;
    const mask = camera.layers.mask;
    const background = scene.background;
    const autoClear = renderer.autoClear;
    if (refresh) {
      camera.layers.set(0);
      target.setSize(Math.round(renderer.domElement.width * scale), Math.round(renderer.domElement.height * scale));
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
    }
    scene.background = null;
    renderer.render(plane, camera);
    renderer.shadowMap.needsUpdate = false;
    camera.layers.set(1);
    renderer.autoClear = false;
    renderer.render(scene, camera);
    renderer.autoClear = autoClear;
    camera.layers.mask = mask;
    scene.background = background;
  }
  draw.dispose = () => {
    target.dispose();
    plane.geometry.dispose();
    plane.material.dispose();
  };
  return draw;
}
