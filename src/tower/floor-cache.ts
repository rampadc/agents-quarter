import * as T from "three";

// Reuse both colour and depth between stop-motion poses. A foreground shelf
// must still occlude a walking agent when the furniture isn't drawn again.
export function floorCache(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.OrthographicCamera,
) {
  const target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
    colorSpace: T.SRGBColorSpace,
    samples: Math.min(4, renderer.capabilities.maxSamples),
  });
  const plane = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: {
        floorMap: { value: target.texture },
        depthMap: { value: target.depthTexture },
      },
      vertexShader: `varying vec2 coord;
      void main(){ coord=uv;gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: `uniform sampler2D floorMap,depthMap;
      varying vec2 coord;
      void main(){
        gl_FragDepth=texture2D(depthMap,coord).x;
        gl_FragColor=texture2D(floorMap,coord);
        #include <colorspace_fragment>
      }`,
    }),
  );
  plane.frustumCulled = false;
  for (const child of scene.children)
    if (child instanceof T.Light) child.layers.enable(1);
  return (refresh: boolean) => {
    if (refresh) {
      target.setSize(renderer.domElement.width, renderer.domElement.height);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
    }
    renderer.render(plane, camera);
    renderer.shadowMap.needsUpdate = false;
    camera.layers.set(1);
    renderer.autoClear = false;
    renderer.render(scene, camera);
    renderer.autoClear = true;
    camera.layers.set(0);
  };
}
