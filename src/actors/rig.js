import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { contract, sanitize } from "../config.js";

const SOCKETS = Object.keys(contract.nodes.character.sockets);

let blobTexture;
export function blob() {
  if (blobTexture) return blobTexture;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(32, 32, 4, 32, 32, 32);
  gradient.addColorStop(0, "rgba(0,0,0,0.78)");
  gradient.addColorStop(0.55, "rgba(0,0,0,0.3)");
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  blobTexture = new THREE.CanvasTexture(canvas);
  return blobTexture;
}

/**
 * Rig: one drawable copy of a character GLB with the contract's bones, sockets
 * and morphs looked up once. Used by guests and the owner alike.
 * { object, model, bones, sockets, setMorph(name, value), dispose() }
 */
export function createRig(model, label) {
  const object = new THREE.Group();
  const copy = cloneSkinned(model.scene);
  object.add(copy);

  const bones = {};
  for (const name of contract.nodes.character.bones) {
    const bone = copy.getObjectByName(sanitize(name));
    if (!bone) throw new Error(`${label}에 뼈대 "${name}"이(가) 없습니다.`);
    bones[name] = bone;
  }
  const sockets = {};
  for (const name of SOCKETS) {
    const socket = copy.getObjectByName(name);
    if (!socket) throw new Error(`${label}에 소켓 "${name}"이(가) 없습니다.`);
    sockets[name] = socket;
  }

  const morphs = [];
  const owned = [];
  copy.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    node.frustumCulled = false;
    if (node.morphTargetDictionary) morphs.push(node);
  });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: blob(),
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
      fog: true,
      toneMapped: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  shadow.scale.set(0.95, 0.8, 1);
  shadow.renderOrder = 1;
  object.add(shadow);
  owned.push(shadow.material, shadow.geometry);

  return {
    object,
    model: copy,
    bones,
    sockets,
    shadow,
    setMorph(name, value) {
      for (const mesh of morphs) {
        const index = mesh.morphTargetDictionary[name];
        if (index !== undefined) mesh.morphTargetInfluences[index] = value;
      }
    },
    setBodyVisible(value) {
      copy.visible = value;
    },
    dispose() {
      object.removeFromParent();
      for (const item of owned) item.dispose();
    },
  };
}

const bodyWorld = new THREE.Quaternion();
const bodyInverse = new THREE.Quaternion();
const parentWorld = new THREE.Quaternion();
const parentInverse = new THREE.Quaternion();
const toTarget = new THREE.Vector3();
const headPosition = new THREE.Vector3();
const turn = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, "YXZ");

const bearing = { yaw: 0, pitch: 0 };

/**
 * Where a world point lies from the head, in the body's frame: yaw 0 straight
 * ahead and up to PI either way round to the back, positive pitch down. Read
 * it after the mixer has posed the rig and before the head is turned.
 */
export function headBearing(rig, target, out = {}) {
  rig.object.getWorldQuaternion(bodyWorld);
  bodyInverse.copy(bodyWorld).invert();
  rig.bones.Head.getWorldPosition(headPosition);
  toTarget.copy(target).sub(headPosition).applyQuaternion(bodyInverse);
  out.yaw = Math.atan2(toTarget.x, toTarget.z);
  out.pitch = -Math.atan2(toTarget.y, Math.hypot(toTarget.x, toTarget.z));
  return out;
}

/**
 * Turns the neck and head toward a world point after the mixer has posed the
 * rig. `look` keeps the smoothed angles { yaw, pitch }.
 */
export function aimHead(rig, look, target, dt, weight = 1) {
  let yaw = 0;
  let pitch = 0;
  if (target) {
    headBearing(rig, target, bearing);
    yaw = THREE.MathUtils.clamp(bearing.yaw, -1.1, 1.1);
    pitch = THREE.MathUtils.clamp(bearing.pitch, -0.45, 0.5);
  }
  const ease = Math.min(1, dt * 5);
  look.yaw += (yaw * weight - look.yaw) * ease;
  look.pitch += (pitch * weight - look.pitch) * ease;
  turnHead(rig, look);
}

/**
 * Adds look.yaw and look.pitch to the neck and head on top of the pose the
 * mixer left. The turn is built in the body's frame (yaw about up, pitch about
 * right) and carried into each bone's parent space, so it does not depend on
 * how the bones were rolled in Blender.
 */
export function turnHead(rig, look) {
  if (Math.abs(look.yaw) < 1e-3 && Math.abs(look.pitch) < 1e-3) return;
  rig.object.getWorldQuaternion(bodyWorld);
  bodyInverse.copy(bodyWorld).invert();
  look.saved ??= [new THREE.Quaternion(), new THREE.Quaternion()];
  look.saved[0].copy(rig.bones.Neck.quaternion);
  look.saved[1].copy(rig.bones.Head.quaternion);
  look.dirty = true;
  for (const [bone, share] of [
    [rig.bones.Neck, 0.4],
    [rig.bones.Head, 0.6],
  ]) {
    euler.set(look.pitch * share, look.yaw * share, 0);
    turn.setFromEuler(euler).premultiply(bodyWorld).multiply(bodyInverse);
    bone.parent.updateWorldMatrix(true, false);
    bone.parent.getWorldQuaternion(parentWorld);
    parentInverse.copy(parentWorld).invert();
    turn.premultiply(parentInverse).multiply(parentWorld);
    bone.quaternion.premultiply(turn);
  }
}

/** Call before the mixer update so a clip without head tracks cannot accumulate the turn. */
export function releaseHead(rig, look) {
  if (!look.dirty) return;
  look.dirty = false;
  rig.bones.Neck.quaternion.copy(look.saved[0]);
  rig.bones.Head.quaternion.copy(look.saved[1]);
}
