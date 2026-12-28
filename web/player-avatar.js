import * as T from './vendor/three.module.js';
import { MIRROR_ONLY_LAYER } from './mirror.js';

export function createPlayerAvatar(scene) {
  const root = new T.Group();
  root.name = 'player-avatar';
  root.userData.dynamic = true;
  scene.add(root);

  const skinMat = new T.MeshStandardMaterial({ color: '#e5bea0', roughness: 0.62, metalness: 0.02 });
  const hairMat = new T.MeshStandardMaterial({ color: '#2b2420', roughness: 0.78, metalness: 0.04 });
  const eyeMat = new T.MeshStandardMaterial({ color: '#221f1c', roughness: 0.25, metalness: 0.1 });
  const jacketMat = new T.MeshStandardMaterial({ color: '#394b59', roughness: 0.86, metalness: 0.02 });
  const teeMat = new T.MeshStandardMaterial({ color: '#efeae0', roughness: 0.90, metalness: 0.0 });
  const pantMat = new T.MeshStandardMaterial({ color: '#2d3138', roughness: 0.88, metalness: 0.02 });
  const shoeMat = new T.MeshStandardMaterial({ color: '#ede7da', roughness: 0.55, metalness: 0.04 });
  const soleMat = new T.MeshStandardMaterial({ color: '#35312c', roughness: 0.82, metalness: 0.02 });

  const mirrorOnly = obj => {
    obj.traverse(child => {
      child.layers.set(MIRROR_ONLY_LAYER);
      child.castShadow = false;
    });
    return obj;
  };

  // --- Torso & hips (visible in mirrors AND when glancing down) ---
  const pelvis = new T.Mesh(new T.BoxGeometry(0.30, 0.14, 0.18), pantMat);
  pelvis.position.set(0, 0.90, 0);
  root.add(pelvis);

  const torsoGroup = new T.Group();
  torsoGroup.position.set(0, 0.97, 0);
  root.add(torsoGroup);

  const chest = new T.Mesh(new T.CylinderGeometry(0.165, 0.145, 0.44, 18), jacketMat);
  chest.scale.set(1.06, 1, 0.68);
  chest.position.set(0, 0.22, 0);
  torsoGroup.add(chest);

  // Cream crew-neck inner tee visible at front V-opening
  const tee = new T.Mesh(new T.BoxGeometry(0.11, 0.34, 0.04), teeMat);
  tee.position.set(0, 0.25, -0.098);
  torsoGroup.add(tee);

  // Soft shoulder pads bridging torso & arms
  for (const s of [-1, 1]) {
    const sh = new T.Mesh(new T.SphereGeometry(0.072, 14, 10), jacketMat);
    sh.scale.set(0.95, 0.92, 0.95);
    sh.position.set(s * 0.18, 0.40, 0);
    torsoGroup.add(sh);
  }

  // Collar rim
  const collar = new T.Mesh(new T.TorusGeometry(0.075, 0.016, 10, 18), jacketMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.44, 0);
  torsoGroup.add(collar);

  // --- Head & neck (MIRROR_ONLY_LAYER so invisible to main 1P camera, visible in ALL mirrors!) ---
  const headPivot = new T.Group();
  headPivot.position.set(0, 0.43, 0);
  torsoGroup.add(headPivot);

  const neck = new T.Mesh(new T.CylinderGeometry(0.052, 0.058, 0.11, 14), skinMat);
  neck.position.set(0, 0.055, 0);
  headPivot.add(neck);

  const head = new T.Mesh(new T.SphereGeometry(0.118, 22, 18), skinMat);
  head.scale.set(0.88, 1.06, 0.94);
  head.position.set(0, 0.19, 0);
  headPivot.add(head);

  // Sculpted dark hair cap
  const hairTop = new T.Mesh(new T.SphereGeometry(0.123, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hairTop.scale.set(0.92, 1.04, 0.98);
  hairTop.position.set(0, 0.205, 0.012);
  headPivot.add(hairTop);

  const hairBack = new T.Mesh(new T.SphereGeometry(0.116, 18, 14), hairMat);
  hairBack.scale.set(0.90, 0.88, 0.62);
  hairBack.position.set(0, 0.19, 0.052);
  headPivot.add(hairBack);

  // Ears, nose, eyes, brows facing -Z (matches Three.js camera forward direction!)
  for (const s of [-1, 1]) {
    const ear = new T.Mesh(new T.SphereGeometry(0.022, 10, 8), skinMat);
    ear.scale.set(0.55, 1.15, 0.78);
    ear.position.set(s * 0.104, 0.185, 0.004);
    headPivot.add(ear);

    const eye = new T.Mesh(new T.SphereGeometry(0.012, 10, 8), eyeMat);
    eye.position.set(s * 0.038, 0.195, -0.098);
    headPivot.add(eye);

    const brow = new T.Mesh(new T.BoxGeometry(0.032, 0.008, 0.01), hairMat);
    brow.position.set(s * 0.038, 0.220, -0.102);
    headPivot.add(brow);
  }
  const nose = new T.Mesh(new T.ConeGeometry(0.014, 0.038, 8), skinMat);
  nose.rotation.x = -Math.PI / 2.2;
  nose.position.set(0, 0.172, -0.114);
  headPivot.add(nose);

  mirrorOnly(headPivot);

  // --- Articulated Arms ---
  function makeArm(side) {
    const pivot = new T.Group();
    pivot.position.set(side * 0.205, 0.40, 0);
    torsoGroup.add(pivot);
    const upper = new T.Mesh(new T.CylinderGeometry(0.048, 0.042, 0.27, 12), jacketMat);
    upper.position.y = -0.135;
    pivot.add(upper);

    const elbow = new T.Group();
    elbow.position.y = -0.27;
    pivot.add(elbow);
    const forearm = new T.Mesh(new T.CylinderGeometry(0.040, 0.032, 0.25, 12), jacketMat);
    forearm.position.y = -0.125;
    elbow.add(forearm);
    const hand = new T.Mesh(new T.SphereGeometry(0.034, 12, 10), skinMat);
    hand.scale.set(0.76, 1.08, 0.92);
    hand.position.y = -0.27;
    elbow.add(hand);
    return { pivot, elbow };
  }
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // --- Articulated Legs ---
  function makeLeg(side) {
    const pivot = new T.Group();
    pivot.position.set(side * 0.095, 0.85, 0);
    root.add(pivot);
    const thigh = new T.Mesh(new T.CylinderGeometry(0.068, 0.056, 0.42, 14), pantMat);
    thigh.position.y = -0.21;
    pivot.add(thigh);

    const knee = new T.Group();
    knee.position.y = -0.42;
    pivot.add(knee);
    const shin = new T.Mesh(new T.CylinderGeometry(0.052, 0.042, 0.39, 14), pantMat);
    shin.position.y = -0.195;
    knee.add(shin);

    // Articulated ankle & casual sneakers pointing -Z
    const foot = new T.Group();
    foot.position.set(0, -0.39, 0);
    knee.add(foot);
    const shoe = new T.Mesh(new T.BoxGeometry(0.095, 0.065, 0.22), shoeMat);
    shoe.position.set(0, -0.005, -0.045);
    foot.add(shoe);
    const sole = new T.Mesh(new T.BoxGeometry(0.100, 0.020, 0.23), soleMat);
    sole.position.set(0, -0.035, -0.045);
    foot.add(sole);
    return { pivot, knee, foot };
  }
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  let stridePhase = 0;
  let breathPhase = 0;
  let smoothSpeed = 0;

  function update(dt, footPos, yaw, speed, grounded = true, pitch = 0, crouch = 0) {
    const c = T.MathUtils.clamp(crouch, 0, 1);
    breathPhase += dt * 1.8;
    smoothSpeed = T.MathUtils.lerp(smoothSpeed, speed, Math.min(1, dt * 10));
    const walkWeight = Math.min(1, smoothSpeed / 2.2);
    if (grounded && walkWeight > 0.03) {
      stridePhase += dt * (4.8 + smoothSpeed * 2.1);
    }

    // Slight backward offset (-0.09m along local +Z since camera looks down -Z)
    // so looking down shows torso & legs naturally without near-plane clipping
    const offX = Math.sin(yaw) * 0.09;
    const offZ = Math.cos(yaw) * 0.09;
    root.position.set(footPos.x + offX, footPos.y, footPos.z + offZ);
    root.rotation.y = yaw;

    // Grounded crouch kinematics: bend hips forward, fold knees back, keep soles flush on y=0
    const hipFlex = c * 1.12;
    const kneeFlex = -c * 1.92;
    const hipY = 0.85 * (1 - c) + (0.42 * Math.cos(hipFlex) + 0.435 * Math.cos(hipFlex + kneeFlex) + 0.012) * c;
    pelvis.position.set(0, hipY + 0.03, 0);
    leftLeg.pivot.position.y = hipY;
    rightLeg.pivot.position.y = hipY;

    // Gentle idle breathing + forward athletic crouch lean (attached flush to pelvis)
    torsoGroup.position.set(0, hipY + 0.08 + Math.sin(breathPhase) * 0.004, 0);
    torsoGroup.rotation.x = -c * 0.22;
    headPivot.rotation.x = T.MathUtils.clamp(pitch, -0.7, 0.7) + c * 0.22;

    const swingScale = 1 - c * 0.45;
    const swing = Math.sin(stridePhase) * 0.52 * walkWeight;
    const airTuck = grounded ? 0 : 0.35;

    leftLeg.pivot.rotation.x = hipFlex + swing * swingScale + airTuck;
    rightLeg.pivot.rotation.x = hipFlex - swing * swingScale - airTuck * 0.3;
    leftLeg.knee.rotation.x = kneeFlex + Math.max(0, -Math.cos(stridePhase) * 0.45 * walkWeight) * swingScale + (grounded ? 0 : 0.42);
    rightLeg.knee.rotation.x = kneeFlex + Math.max(0, Math.cos(stridePhase) * 0.45 * walkWeight) * swingScale + (grounded ? 0 : 0.25);

    // Keep sneakers flat on floor during crouch
    leftLeg.foot.rotation.x = -(leftLeg.pivot.rotation.x + leftLeg.knee.rotation.x) * c;
    rightLeg.foot.rotation.x = -(rightLeg.pivot.rotation.x + rightLeg.knee.rotation.x) * c;

    leftArm.pivot.rotation.x = -swing * 0.72 * swingScale + c * 0.22;
    rightArm.pivot.rotation.x = swing * 0.72 * swingScale + c * 0.22;
    leftArm.elbow.rotation.x = -0.14 - c * 0.55 - Math.max(0, swing * 0.35);
    rightArm.elbow.rotation.x = -0.14 - c * 0.55 - Math.max(0, -swing * 0.35);
    leftArm.pivot.rotation.z = -0.05;
    rightArm.pivot.rotation.z = 0.05;
  }

  return { root, update };
}
