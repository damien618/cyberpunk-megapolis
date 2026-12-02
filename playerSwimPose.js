import * as THREE from 'three';

const { lerp, smoothstep } = THREE.MathUtils;
const TAU = Math.PI * 2;
const LOCAL_Z = new THREE.Vector3(0, 0, 1);

// Wrist positions are in the upright rig's coordinates. The outward sweep,
// pull and recovery stay low enough for a head-up breaststroke.
const BREASTSTROKE = [
  { phase: 0, wrist: [.12, 1.95, .09], fingers: [.04, 1, .02] },
  { phase: .18, wrist: [.35, 1.86, .13], fingers: [.62, .78, .12] },
  { phase: .34, wrist: [.54, 1.60, .18], fingers: [.65, -.45, .22] },
  { phase: .51, wrist: [.24, 1.41, .32], fingers: [-.64, .40, .1] },
  { phase: .64, wrist: [.11, 1.58, .25], fingers: [-.1, 1, -.06] },
  { phase: .81, wrist: [.12, 1.95, .09], fingers: [.04, 1, .02] },
];
const SCULL = [
  { phase: 0, wrist: [.24, 1.14, .36], fingers: [.64, .01, .76] },
  { phase: .32, wrist: [.48, 1.11, .26], fingers: [.99, .01, .12] },
  { phase: .60, wrist: [.43, 1.09, .28], fingers: [-.16, -.06, 1] },
];

function armCycle(player, poses, elbows, palm) {
  return poses.map(({ phase, wrist, fingers }) => {
    for (const name of player.armJoints) {
      player.bones[name].quaternion.copy(player.restRotation.get(name));
    }
    for (const [side, sign] of [['l', 1], ['r', -1]]) {
      player.solveRestingArm(
        side,
        new THREE.Vector3(sign * wrist[0], wrist[1], wrist[2]),
        new THREE.Vector3(sign * elbows[0], elbows[1], elbows[2]),
      );
      player.aimRestingHand(
        side,
        new THREE.Vector3(sign * fingers[0], fingers[1], fingers[2]),
        palm,
        .10,
      );
    }
    return {
      phase,
      arms: player.armJoints.map(name => player.bones[name].quaternion.clone()),
    };
  });
}

// The prepared arm poses avoid running the IK solver over the skinned mesh
// on every rendered frame. Each cycle includes a wrapped interval.
function sampleCycle(cycle, phase) {
  const end = cycle.findIndex(frame => frame.phase > phase);
  const a = cycle[end === -1 ? cycle.length - 1 : end - 1];
  const b = cycle[end === -1 ? 0 : end];
  return { a: a.arms, b: b.arms, blend: smoothstep(phase, a.phase, end === -1 ? 1 : b.phase) };
}

export function createSwimPose(player) {
  const { bones, poseRoot, restRotation, restHipY, restPelvis } = player;
  const neutral = [
    'pelvis', 'spine_01', 'spine_02', 'spine_03',
    ...['l', 'r'].flatMap(side => ['thigh_twist_01', 'calf_twist_01', 'ball'].map(joint => `${joint}_${side}`)),
  ];
  const posed = ['neck_01', 'head',
    ...['l', 'r'].flatMap(side => ['thigh', 'calf', 'foot'].map(joint => `${joint}_${side}`)),
  ];
  const original = [...neutral, ...posed, ...player.armJoints].filter(name => bones[name])
    .map(name => [bones[name], bones[name].quaternion.clone()]);
  const pelvis = bones.pelvis?.position.clone();
  player.resetHeldPose();
  const breaststroke = armCycle(player, BREASTSTROKE, [.75, -.53, .42], new THREE.Vector3(0, .05, 1));
  const scull = armCycle(player, SCULL, [.95, -.22, .30], new THREE.Vector3(0, -1, 0));
  for (const [bone, rotation] of original) bone.quaternion.copy(rotation);
  if (pelvis) bones.pelvis.position.copy(pelvis);

  const rotation = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const reach = new THREE.Quaternion();
  let weight = 0, moving = 0, stroke = .08, tread = 0, lastSurface = 0;
  let waterPush = false;

  function reset() {
    weight = 0;
    moving = 0;
    stroke = .08;
    tread = 0;
  }

  function blendJoint(name, angle = 0) {
    const bone = bones[name];
    if (!bone) return;
    rotation.copy(restRotation.get(name)).multiply(turn.setFromAxisAngle(LOCAL_Z, angle));
    bone.quaternion.slerp(rotation, weight);
  }

  function update({ mode, dt, pos, waterSurface, posture }, speed) {
    const swimming = mode === 'swim';
    waterPush = false;
    if (posture || (!swimming && (mode !== 'ground' || pos.y > lastSurface + .15))) {
      reset();
      return;
    }
    if (!swimming && weight < .005) {
      reset();
      return;
    }
    if (swimming) lastSurface = Number.isFinite(waterSurface) ? waterSurface : pos.y + 1.1;
    weight = lerp(weight, Number(swimming), 1 - Math.exp(-(swimming ? 7 : 12) * dt));
    moving = lerp(moving, swimming ? smoothstep(speed, .22, 1.85) : 0, 1 - Math.exp(-5.4 * dt));
    tread = (tread + dt * .79) % 1;
    const previousStroke = stroke;
    stroke = (stroke + dt * lerp(.62, .94, moving)) % 1;
    waterPush = swimming && moving > .65 && previousStroke < .34 && stroke >= .34;

    const angle = lerp(.09, 1.14 + .085 * Math.cos(TAU * stroke), moving);
    const hipHeight = lerp(-.51 + .025 * Math.sin(TAU * tread),
      -.18 + .027 * Math.sin(TAU * (stroke - .27)), moving);
    const submergedHip = lastSurface - pos.y + hipHeight;
    const hip = lerp(restHipY, submergedHip, weight);
    const pitch = angle * weight;
    poseRoot.rotation.x = pitch;
    poseRoot.position.y = hip - restHipY * Math.cos(pitch);
    poseRoot.position.z = -restHipY * Math.sin(pitch);

    if (restPelvis) bones.pelvis.position.lerp(restPelvis, weight);
    for (const name of neutral) blendJoint(name);
    blendJoint('neck_01', angle * .42);
    blendJoint('head', angle * .38);

    const fold = smoothstep(stroke, .36, .62) * (1 - smoothstep(stroke, .66, .84));
    for (const [side, offset] of [['l', 0], ['r', Math.PI]]) {
      const kick = Math.sin(TAU * tread + offset);
      blendJoint(`thigh_${side}`, lerp(.12 + .25 * kick, .075 + .50 * fold, moving));
      blendJoint(`calf_${side}`, lerp(-.67 - .22 * kick, -.11 - 1.13 * fold, moving));
      blendJoint(`foot_${side}`, lerp(-.11 + .16 * kick, .24 - .43 * fold, moving));
    }

    const slow = sampleCycle(scull, tread);
    const fast = sampleCycle(breaststroke, stroke);
    for (const [i, name] of player.armJoints.entries()) {
      rotation.copy(slow.a[i]).slerp(slow.b[i], slow.blend);
      reach.copy(fast.a[i]).slerp(fast.b[i], fast.blend);
      bones[name].quaternion.slerp(rotation.slerp(reach, moving), weight);
    }
  }

  return { update, get waterPush() { return waterPush; } };
}
