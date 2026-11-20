import {
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  PerspectiveCamera,
  Plane,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from "three";

/**
 * Mirror pass for the wet ground: renders the scene from below the ground
 * plane into a small mip-mapped HDR target that wet stone and puddles sample.
 */
export function createGroundReflection({ renderer, scale, level = 0 }) {
  const size = new Vector2();
  const target = new WebGLRenderTarget(4, 4, {
    type: HalfFloatType,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: true,
    depthBuffer: true,
    samples: 0,
  });
  const camera = new PerspectiveCamera();
  const matrix = new Matrix4();
  const plane = new Plane();
  const normal = new Vector3(0, 1, 0);
  const origin = new Vector3();
  const eye = new Vector3();
  const view = new Vector3();
  const look = new Vector3();
  const aim = new Vector3();
  const rotation = new Matrix4();
  const clip = new Vector4();
  const q = new Vector4();

  function fit() {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(2, Math.round(size.x * scale));
    const h = Math.max(2, Math.round(size.y * scale));
    if (target.width !== w || target.height !== h) target.setSize(w, h);
  }

  return {
    texture: target.texture,
    matrix,
    level,
    scale,
    render(scene, source, hidden) {
      scale = this.scale;
      fit();
      origin.set(0, this.level, 0);
      eye.setFromMatrixPosition(source.matrixWorld);
      view.subVectors(origin, eye);
      if (view.dot(normal) > 0) return false;
      view.reflect(normal).negate().add(origin);
      rotation.extractRotation(source.matrixWorld);
      look.set(0, 0, -1).applyMatrix4(rotation).add(eye);
      aim.subVectors(origin, look).reflect(normal).negate().add(origin);
      camera.position.copy(view);
      camera.up.set(0, 1, 0).applyMatrix4(rotation).reflect(normal);
      camera.lookAt(aim);
      camera.near = source.near;
      camera.far = source.far;
      camera.updateMatrixWorld();
      camera.projectionMatrix.copy(source.projectionMatrix);
      camera.projectionMatrixInverse.copy(source.projectionMatrixInverse);

      matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
      matrix.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);

      plane.setFromNormalAndCoplanarPoint(normal, origin);
      plane.applyMatrix4(camera.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const p = camera.projectionMatrix.elements;
      q.x = (Math.sign(clip.x) + p[8]) / p[0];
      q.y = (Math.sign(clip.y) + p[9]) / p[5];
      q.z = -1;
      q.w = (1 + p[10]) / p[14];
      clip.multiplyScalar(2 / clip.dot(q));
      p[2] = clip.x;
      p[6] = clip.y;
      p[10] = clip.z + 1 - 0.003;
      p[14] = clip.w;

      for (let i = 0; i < hidden.length; i++) {
        hidden[i].userData.bmWasVisible = hidden[i].visible;
        hidden[i].visible = false;
      }
      const previous = renderer.getRenderTarget();
      const xr = renderer.xr.enabled;
      const shadows = renderer.shadowMap.autoUpdate;
      const autoClear = renderer.autoClear;
      renderer.xr.enabled = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.autoClear = true;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(previous);
      renderer.xr.enabled = xr;
      renderer.shadowMap.autoUpdate = shadows;
      renderer.autoClear = autoClear;
      for (let i = 0; i < hidden.length; i++)
        hidden[i].visible = hidden[i].userData.bmWasVisible;
      return true;
    },
    dispose() {
      target.dispose();
    },
  };
}
