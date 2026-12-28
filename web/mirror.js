import * as T from './vendor/three.module.js';

export const MIRROR_ONLY_LAYER = 1;

export function createMirrorManager() {
  const mirrors = [];
  const _camPos = new T.Vector3();
  const _mirrorPos = new T.Vector3();
  const _normal = new T.Vector3();
  const _view = new T.Vector3();
  const _frustum = new T.Frustum();
  const _projScreen = new T.Matrix4();

  function add(mirror) {
    if (mirror) mirrors.push(mirror);
    return mirror;
  }

  function update(renderer, scene, camera, frameCount = 0) {
    if (!mirrors.length) return;
    camera.getWorldPosition(_camPos);
    _projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreen);

    const prevTarget = renderer.getRenderTarget();
    const prevXr = renderer.xr.enabled;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;

    for (const m of mirrors) {
      if (!m.mesh.visible || !m.mesh.parent) continue;
      m.mesh.updateWorldMatrix(true, false);
      _mirrorPos.setFromMatrixPosition(m.mesh.matrixWorld);
      const dist = _camPos.distanceTo(_mirrorPos);
      if (dist > 10.0) continue;
      // Backface check
      _normal.set(0, 0, 1).transformDirection(m.mesh.matrixWorld).normalize();
      _view.subVectors(_camPos, _mirrorPos);
      if (_view.dot(_normal) <= 0.0) continue;
      // Frustum check (expanded bounding sphere)
      m.boundSphere.center.copy(_mirrorPos);
      if (!_frustum.intersectsSphere(m.boundSphere)) continue;
      // Throttle planar reflection renders (<=5m: 30Hz, 5-10m: 15Hz)
      if (dist > 5.0 ? (frameCount & 3) !== 0 : (frameCount & 1) !== 0) continue;
      m.render(renderer, scene, camera);
    }

    renderer.xr.enabled = prevXr;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.setRenderTarget(prevTarget);
  }

  return { add, update, list: mirrors };
}

export function createPlanarMirror({
  width = 1.0,
  height = 1.0,
  textureWidth = 512,
  textureHeight = 512,
  color = 0xe8f0f2,
  clipBias = 0.004,
} = {}) {
  const renderTarget = new T.WebGLRenderTarget(textureWidth, textureHeight, {
    type: T.UnsignedByteType,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
  });

  const textureMatrix = new T.Matrix4();
  const reflectorUniforms = {
    tDiffuse: { value: renderTarget.texture },
    textureMatrix: { value: textureMatrix },
    color: { value: new T.Color(color) },
  };

  const material = new T.ShaderMaterial({
    name: 'PlanarMirrorShader',
    uniforms: reflectorUniforms,
    vertexShader: `
      uniform mat4 textureMatrix;
      varying vec4 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vUv = textureMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      uniform sampler2D tDiffuse;
      varying vec4 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 base = texture2DProj(tDiffuse, vUv);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = clamp(dot(normalize(vWorldNormal), viewDir), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 3.0);
        vec3 tinted = base.rgb * mix(color, vec3(1.0), 0.25 + fresnel * 0.45);
        gl_FragColor = vec4(tinted, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const geometry = new T.PlaneGeometry(width, height);
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'planar-mirror';

  const virtualCamera = new T.PerspectiveCamera();
  virtualCamera.layers.enable(0);
  virtualCamera.layers.enable(MIRROR_ONLY_LAYER);

  const boundSphere = new T.Sphere(new T.Vector3(), Math.hypot(width, height) * 0.65);

  const reflectorPlane = new T.Plane();
  const normal = new T.Vector3();
  const reflectorWorldPosition = new T.Vector3();
  const cameraWorldPosition = new T.Vector3();
  const rotationMatrix = new T.Matrix4();
  const lookAtPosition = new T.Vector3(0, 0, -1);
  const clipPlane = new T.Vector4();
  const view = new T.Vector3();
  const target = new T.Vector3();
  const q = new T.Vector4();

  function render(renderer, scene, camera) {
    reflectorWorldPosition.setFromMatrixPosition(mesh.matrixWorld);
    cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);
    rotationMatrix.extractRotation(mesh.matrixWorld);

    normal.set(0, 0, 1).applyMatrix4(rotationMatrix);
    view.subVectors(reflectorWorldPosition, cameraWorldPosition);
    if (view.dot(normal) > 0) return;

    view.reflect(normal).negate().add(reflectorWorldPosition);

    rotationMatrix.extractRotation(camera.matrixWorld);
    lookAtPosition.set(0, 0, -1).applyMatrix4(rotationMatrix).add(cameraWorldPosition);

    target.subVectors(reflectorWorldPosition, lookAtPosition);
    target.reflect(normal).negate().add(reflectorWorldPosition);

    virtualCamera.position.copy(view);
    virtualCamera.up.set(0, 1, 0).applyMatrix4(rotationMatrix).reflect(normal);
    virtualCamera.lookAt(target);
    virtualCamera.far = camera.far;
    virtualCamera.updateMatrixWorld();
    virtualCamera.projectionMatrix.copy(camera.projectionMatrix);

    // Update texture matrix
    textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0,
    );
    textureMatrix.multiply(virtualCamera.projectionMatrix);
    textureMatrix.multiply(virtualCamera.matrixWorldInverse);
    textureMatrix.multiply(mesh.matrixWorld);

    // Oblique near-plane clipping (Lengyel formula)
    reflectorPlane.setFromNormalAndCoplanarPoint(normal, reflectorWorldPosition);
    reflectorPlane.applyMatrix4(virtualCamera.matrixWorldInverse);
    clipPlane.set(reflectorPlane.normal.x, reflectorPlane.normal.y, reflectorPlane.normal.z, reflectorPlane.constant);

    const projectionMatrix = virtualCamera.projectionMatrix;
    q.x = (Math.sign(clipPlane.x) + projectionMatrix.elements[8]) / projectionMatrix.elements[0];
    q.y = (Math.sign(clipPlane.y) + projectionMatrix.elements[9]) / projectionMatrix.elements[5];
    q.z = -1.0;
    q.w = (1.0 + projectionMatrix.elements[10]) / projectionMatrix.elements[14];

    clipPlane.multiplyScalar(2.0 / clipPlane.dot(q));
    projectionMatrix.elements[2] = clipPlane.x;
    projectionMatrix.elements[6] = clipPlane.y;
    projectionMatrix.elements[10] = clipPlane.z + 1.0 - clipBias;
    projectionMatrix.elements[14] = clipPlane.w;

    // Hide mirror mesh itself to avoid recursion / feedback loop
    mesh.visible = false;
    const prevState = renderer.state;
    void prevState;
    renderer.setRenderTarget(renderTarget);
    renderer.state.buffers.depth.setMask(true);
    renderer.clear();
    renderer.render(scene, virtualCamera);
    mesh.visible = true;
  }

  return { mesh, render, boundSphere, renderTarget };
}
