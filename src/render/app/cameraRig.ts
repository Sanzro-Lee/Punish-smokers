/**
 * 相机演出层：第一人称 + 处决第三人称镜头（推拉、环绕、多机位、慢镜头收窄、震屏、后坐）。
 *
 * 约定：yaw=0 朝 +Z，yaw 增大朝 +X，pitch 正值抬头；内部用 Euler(pitch, yaw + π, roll, 'YXZ')。
 * 不在运行时分配对象：全部使用模块级临时向量/四元数。
 */
import * as THREE from "three";
import type { CameraApi, ExecutionView, FirstPersonView } from "./cameraContract";

const DEG = Math.PI / 180;
const TWO_PI = Math.PI * 2;

/** 机位锚点：0=两人中点，1=玩家，2=烟人 */
const A_MID = 0;
const A_PLAYER = 1;
const A_SMOKER = 2;

interface Shot {
  /** 相对「玩家→烟人」连线的方位角（弧度，0=沿连线指向烟人一侧，正值=偏向 +X 侧） */
  az: number;
  /** 相机高度（米） */
  h: number;
  /** 与锚点的水平距离（米） */
  dist: number;
  fov: number;
  /** 看向点在连线上的插值（0=玩家，1=烟人） */
  lookT: number;
  lookY: number;
  anchor: number;
  /** 垂直于连线的侧向偏移（米） */
  lateral: number;
  /** 环绕幅度（弧度） */
  orbit: number;
}

// ---- 临时对象（复用，避免每帧分配） ----
const vLook = new THREE.Vector3();
const vFwd = new THREE.Vector3();
const vTmp = new THREE.Vector3();
const qTmp = new THREE.Quaternion();
const eTmp = new THREE.Euler(0, 0, 0, "YXZ");

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t: number): number => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const damp = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** 由 yaw/pitch/roll 构造四元数（yaw=0 → 朝 +Z，pitch>0 抬头） */
function setQuatYPR(out: THREE.Quaternion, yaw: number, pitch: number, roll: number): void {
  eTmp.set(pitch, yaw + Math.PI, roll, "YXZ");
  out.setFromEuler(eTmp);
}

/** 由位置与看向点构造四元数（保持水平不倾斜） */
function lookQuat(out: THREE.Quaternion, from: THREE.Vector3, to: THREE.Vector3): void {
  vTmp.subVectors(to, from);
  if (vTmp.lengthSq() < 1e-8) return;
  vTmp.normalize();
  setQuatYPR(out, Math.atan2(vTmp.x, vTmp.z), Math.asin(THREE.MathUtils.clamp(vTmp.y, -1, 1)), 0);
}

/** 各招式的镜头语言参数 */
function shotFor(t: ExecutionView, out: Shot): void {
  const p = clamp01(t.progress);
  out.lateral = 0;
  out.orbit = 0;
  out.anchor = A_MID;
  switch (t.moveId) {
    case "punch":
      // 侧面 50°、低机位 1.1m、距离 3.6m
      out.az = 50 * DEG; out.h = 1.1; out.dist = 3.6; out.fov = 58;
      out.lookT = 0.72; out.lookY = 1.25;
      break;
    case "chop":
      // 侧后 20°（玩家肩后）、高度 1.7m、距离 3.0m，看向烟人后颈
      out.az = 160 * DEG; out.h = 1.7; out.dist = 3.0; out.fov = 56;
      out.lookT = 0.88; out.lookY = 1.45;
      break;
    case "combo":
      // 侧面 70°、高度 1.3m、距离 4.0m，轻微环绕 ±12°
      out.az = 70 * DEG; out.h = 1.3; out.dist = 4.0; out.fov = 58;
      out.lookT = 0.65; out.lookY = 1.2; out.orbit = 12 * DEG;
      break;
    case "throw":
      // 高机位 2.6m、侧前 40°、距离 4.6m，俯视摔落
      out.az = 40 * DEG; out.h = 2.6; out.dist = 4.6; out.fov = 56;
      out.lookT = 0.6; out.lookY = 0.75;
      break;
    case "finisher": {
      if (p < 0.22) {
        // 低角度仰拍玩家蓄力：烟人身后、距玩家 3.5m，缓慢推近
        out.anchor = A_PLAYER; out.az = 0; out.h = 1.2; out.dist = 3.5; out.fov = 52;
        out.lookT = 0; out.lookY = 1.25; out.lateral = 0.55;
      } else if (p < 0.5) {
        // 侧面跟拍跃起：高度 1.0→3.2m，距离 5m
        const u = smooth((p - 0.22) / 0.28);
        out.az = 75 * DEG; out.h = lerp(1.0, 3.2, u); out.dist = 5; out.fov = 60;
        out.lookT = 0.5; out.lookY = 1.6;
      } else if (p < 0.72) {
        // 俯冲：烟人正上方偏后 4.5m → 1.6m，look at 烟人地面
        const u = smooth((p - 0.5) / 0.22);
        out.anchor = A_SMOKER; out.az = 0; out.h = lerp(4.5, 1.6, u); out.dist = 1.3; out.fov = 62;
        out.lookT = 1; out.lookY = 0; out.lateral = 0.35;
      } else {
        // 命中后低角度广角：从烟人倒地方向回看玩家，缓慢拉远
        const u = smooth((p - 0.72) / 0.28);
        out.anchor = A_SMOKER; out.az = 0; out.h = 0.7; out.dist = lerp(2.5, 3.3, u); out.fov = 75;
        out.lookT = 0.25; out.lookY = 1.0; out.lateral = 0.5;
      }
      break;
    }
    default:
      out.az = 48 * DEG; out.h = 1.5; out.dist = 3.8; out.fov = 58;
      out.lookT = 0.65; out.lookY = 1.25;
  }
}

export function createCameraRig(aspect: number): CameraApi {
  const camera = new THREE.PerspectiveCamera(70, aspect, 0.08, 400);
  camera.rotation.order = "YXZ";

  const curPos = new THREE.Vector3(0, 1.6, 0);
  const curQuat = new THREE.Quaternion();
  const tgtPos = new THREE.Vector3(0, 1.6, 0);
  const tgtQuat = new THREE.Quaternion();
  let curFov = 70;
  let tgtFov = 70;

  const fp: FirstPersonView = { x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, fov: 70, bob: 0, roll: 0 };
  let bobPhase = 0;

  const ex: ExecutionView = {
    progress: 0, moveId: "punch", hitPhase: 0,
    px: 0, pz: 0, sx: 0, sz: 1, finisher: false, slowmo: 0, rage: 0,
  };
  const shot: Shot = {
    az: 0, h: 1.5, dist: 3.8, fov: 58, lookT: 0.65, lookY: 1.25,
    anchor: A_MID, lateral: 0, orbit: 0,
  };
  let mode: "fp" | "exec" = "fp";
  let hitDone = false;
  let fovKick = 0;
  let recoil = 0;
  let recoilT = 0;

  let blending = false;
  let blendT = 0;
  let blendDur = 0.5;
  const blendPos = new THREE.Vector3();
  const blendQuat = new THREE.Quaternion();
  let blendFov = 70;

  let shakeAmt = 0;
  let shakeScale = 1;
  let reduceMotion = false;

  /** 视线遮挡检测（由游戏层注入）：返回从相机看向目标是否被场景挡住 */
  let occlusionTest: ((ax: number, az: number, eyeH: number, bx: number, bz: number, targetH: number) => boolean) | null = null;
  /** 当前招式下，候选机位的方位角是否被挡（按招式缓存，避免逐帧重新搜索） */
  let occlMoveKey = "";
  let occlShift = 0;
  let occlScale = 1;
  let occlLift = 0;

  /** 判断从相机位置看向目标点是否被挡住 */
  function blocked(fromX: number, fromZ: number, eyeH: number, toX: number, toZ: number, targetH: number): boolean {
    if (!occlusionTest) return false;
    try {
      return occlusionTest(fromX, fromZ, eyeH, toX, toZ, targetH);
    } catch {
      return false;
    }
  }

  /**
   * 选一个无遮挡的机位：依次尝试 原始方位 → 镜像到另一侧 → 换角度 → 拉近 → 抬高，
   * 选代价最小且不挡的方案。角度/距离/高度三个维度都参与搜索。
   * 结果按招式缓存（同一招内不反复横跳）。
   */
  function resolveOcclusion(base: number, dist: number, ax: number, az0: number, lookX: number, lookZ: number, lookY: number): void {
    if (!occlusionTest) {
      occlShift = 0;
      occlScale = 1;
      occlLift = 0;
      return;
    }
    const key = `${ex.moveId}|${Math.round(ex.px * 2)}|${Math.round(ex.pz * 2)}|${Math.round(ex.sx * 2)}|${Math.round(ex.sz * 2)}`;
    if (key === occlMoveKey) return;
    occlMoveKey = key;

    const midX = (ex.px + ex.sx) * 0.5;
    const midZ = (ex.pz + ex.sz) * 0.5;
    // 候选：[方位偏移, 距离倍率, 抬高量]
    const cands: [number, number, number][] = [];
    const shifts = [0, Math.PI, Math.PI / 2, -Math.PI / 2, Math.PI * 0.75, -Math.PI * 0.75, Math.PI * 0.25, -Math.PI * 0.25];
    const scales = [1, 0.8, 0.62, 0.48];
    const lifts = [0, 0.6, 1.2];
    for (const sh of shifts) for (const sc of scales) for (const lf of lifts) cands.push([sh, sc, lf]);

    let bestShift = 0;
    let bestScale = 1;
    let bestLift = 0;
    let bestScore = Infinity;
    for (const [shift, scale, lift] of cands) {
      const a = base + shift;
      const d = dist * scale;
      const cx = ax + Math.sin(a) * d;
      const cz = az0 + Math.cos(a) * d;
      const eyeH = shot.h + lift;
      // 看向点与两人中点都要看得见
      const bad = blocked(cx, cz, eyeH, lookX, lookZ, lookY) ? 1 : 0;
      const bad2 = blocked(cx, cz, eyeH, midX, midZ, 1.2) ? 1 : 0;
      // 偏好保持原机位（惩罚换侧/拉近/抬高），保证镜头语言不被破坏太多
      const score = (bad + bad2) * 100 + Math.abs(Math.sin(shift / 2)) * 6 + (1 - scale) * 10 + lift * 4;
      if (score < bestScore) {
        bestScore = score;
        bestShift = shift;
        bestScale = scale;
        bestLift = lift;
        if (bad + bad2 === 0 && shift === 0 && scale === 1 && lift === 0) break;
      }
    }
    occlShift = bestShift;
    occlScale = bestScale;
    occlLift = bestLift;
  }

  function computeExecTarget(): void {
    const dx = ex.sx - ex.px;
    const dz = ex.sz - ex.pz;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len;
    const uz = dz / len;

    shotFor(ex, shot);

    const hp = clamp01(ex.hitPhase);
    let dist = shot.dist;
    let fov = shot.fov;

    if (ex.moveId === "finisher") {
      // finisher 的推拉写在各段参数里，命中后只做轻微后拉
      if (hp >= 1) dist *= 1.05;
    } else if (hp < 1) {
      dist *= lerp(1, 0.9, smooth(hp)); // 出招前摇缓慢推近
    } else {
      dist *= lerp(0.9, 1.0, smooth(clamp01((hp - 1) * 4))); // 命中后轻微后拉
    }

    let ax: number;
    let az0: number;
    if (shot.anchor === A_PLAYER) { ax = ex.px; az0 = ex.pz; }
    else if (shot.anchor === A_SMOKER) { ax = ex.sx; az0 = ex.sz; }
    else { ax = ex.px + dx * 0.5; az0 = ex.pz + dz * 0.5; }

    const lookX = lerp(ex.px, ex.sx, shot.lookT);
    const lookZ = lerp(ex.pz, ex.sz, shot.lookT);

    const base = Math.atan2(ux, uz);
    // 先解决遮挡：被墙/道具/玻璃挡住时换到无遮挡的一侧、拉近或抬高
    resolveOcclusion(base + shot.az, dist, ax, az0, lookX, lookZ, shot.lookY);
    const az = shot.az + occlShift + shot.orbit * Math.sin(clamp01(ex.progress) * TWO_PI);
    dist *= occlScale;
    const camH = shot.h + occlLift;

    fov -= 4 * clamp01(ex.slowmo);
    fov -= 3 * clamp01(ex.rage);
    fov = THREE.MathUtils.clamp(fov, 30, 100);

    const a = base + az;
    let px = ax + Math.sin(a) * dist - uz * shot.lateral;
    let pz = az0 + Math.cos(a) * dist + ux * shot.lateral;
    px = THREE.MathUtils.clamp(px, ex.px - 9, ex.px + 9);
    pz = THREE.MathUtils.clamp(pz, ex.pz - 9, ex.pz + 9);

    tgtPos.set(px, Math.max(0.35, camH), pz);
    vLook.set(lookX, shot.lookY, lookZ);
    lookQuat(tgtQuat, tgtPos, vLook);
    tgtFov = fov;
  }

  function computeFpTarget(): void {
    const bobY = Math.sin(bobPhase) * 0.035 * fp.bob;
    const bobX = Math.cos(bobPhase * 0.5) * 0.02 * fp.bob;
    tgtPos.set(fp.x + bobX * Math.cos(fp.yaw), fp.y + bobY, fp.z - bobX * Math.sin(fp.yaw));
    setQuatYPR(tgtQuat, fp.yaw, fp.pitch, fp.roll);
    tgtFov = fp.fov;
  }

  function applyShake(dt: number): void {
    const ext = (camera.userData.shake as number | undefined) ?? 0;
    const amt = Math.min(1, Math.max(shakeAmt, ext)) * shakeScale * (reduceMotion ? 0.25 : 1);
    shakeAmt *= Math.exp(-12 * Math.max(0, dt));
    if (shakeAmt < 0.001) shakeAmt = 0;
    if (amt <= 0) return;
    const p = 0.06 * amt;
    vTmp.set((Math.random() * 2 - 1) * p, (Math.random() * 2 - 1) * p, (Math.random() * 2 - 1) * p);
    camera.position.add(vTmp);
    const r = 0.02 * amt;
    eTmp.set((Math.random() * 2 - 1) * r, (Math.random() * 2 - 1) * r, (Math.random() * 2 - 1) * r, "YXZ");
    qTmp.setFromEuler(eTmp);
    camera.quaternion.multiply(qTmp);
  }

  function applyToCamera(back: number, fov: number): void {
    camera.position.copy(curPos);
    camera.quaternion.copy(curQuat);
    if (back > 0) {
      vFwd.set(0, 0, -1).applyQuaternion(curQuat);
      camera.position.addScaledVector(vFwd, -back);
    }
    if (camera.position.y < 0.2) camera.position.y = 0.2;
    if (fov !== camera.fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld(true);
  }

  function doShake(amount: number): void {
    shakeAmt = Math.min(1, shakeAmt + Math.max(0, amount));
  }

  function snapNow(): void {
    if (mode === "fp") computeFpTarget();
    else computeExecTarget();
    blending = false;
    curPos.copy(tgtPos);
    curQuat.copy(tgtQuat);
    curFov = tgtFov;
    applyToCamera(0, curFov);
  }

  return {
    camera,

    setFirstPerson(view) {
      fp.x = view.x; fp.y = view.y; fp.z = view.z;
      fp.yaw = view.yaw; fp.pitch = view.pitch;
      fp.fov = view.fov; fp.bob = view.bob; fp.roll = view.roll;
    },

    setOcclusionTest(fn) {
      occlusionTest = fn;
      occlMoveKey = "";
    },

    startExecution(target) {
      ex.progress = target.progress; ex.moveId = target.moveId; ex.hitPhase = target.hitPhase;
      ex.px = target.px; ex.pz = target.pz; ex.sx = target.sx; ex.sz = target.sz;
      ex.finisher = target.finisher; ex.slowmo = target.slowmo; ex.rage = target.rage;
      mode = "exec";
      hitDone = false;
      fovKick = 0;
      recoil = 0;
      recoilT = 0;
      occlMoveKey = "";
      snapNow(); // 立即切到第三人称
    },

    updateExecution(target) {
      ex.progress = target.progress; ex.moveId = target.moveId; ex.hitPhase = target.hitPhase;
      ex.px = target.px; ex.pz = target.pz; ex.sx = target.sx; ex.sz = target.sz;
      ex.finisher = target.finisher; ex.slowmo = target.slowmo; ex.rage = target.rage;
      if (mode !== "exec") return;
      computeExecTarget();

      if (clamp01(ex.hitPhase) >= 1 && !hitDone) {
        hitDone = true;
        const power = ex.moveId === "finisher" || ex.finisher ? 3 : 1.2;
        doShake(0.35 * power);
        if (!reduceMotion) {
          fovKick = 1;
          recoil = 0.15;
          recoilT = 0;
        }
      }
    },

    endExecution(blend = 0.5) {
      if (mode !== "exec") return;
      mode = "fp";
      blending = true;
      blendT = 0;
      blendDur = Math.max(0.01, blend);
      blendPos.copy(curPos);
      blendQuat.copy(curQuat);
      blendFov = curFov;
      fovKick = 0;
      recoil = 0;
      computeFpTarget();
    },

    update(dt, rawDt) {
      const rd = Math.max(0, rawDt);
      bobPhase += dt * 9;

      if (mode === "exec") {
        // slowmo 越大越「粘」
        const rate = lerp(9, 4.5, clamp01(ex.slowmo));
        const k = damp(rate, rd);
        curPos.lerp(tgtPos, k);
        curQuat.slerp(tgtQuat, k);
        curFov = lerp(curFov, tgtFov, damp(rate * 0.8, rd));
      } else if (blending) {
        blendT += rd;
        const t = smooth(clamp01(blendT / blendDur));
        computeFpTarget();
        curPos.lerpVectors(blendPos, tgtPos, t);
        curQuat.slerpQuaternions(blendQuat, tgtQuat, t);
        curFov = lerp(blendFov, tgtFov, t);
        if (blendT >= blendDur) blending = false;
      } else {
        computeFpTarget();
        // 第一人称：位置 25/s、FOV 10/s；朝向不做平滑（避免迟滞）
        curPos.lerp(tgtPos, damp(25, rd));
        curQuat.copy(tgtQuat);
        curFov = lerp(curFov, tgtFov, damp(10, rd));
      }

      if (fovKick > 0) {
        fovKick = reduceMotion ? 0 : Math.max(0, fovKick - rd / 0.25);
      }

      let back = 0;
      if (recoil > 0) {
        recoilT += rd;
        const u = clamp01(recoilT / 0.25);
        back = recoil * (1 - smooth(u));
        if (u >= 1) recoil = 0;
      }

      const fov = curFov + (mode === "exec" ? 8 * fovKick : 0);
      applyToCamera(back, fov);
      applyShake(rd);
      camera.updateMatrixWorld(true);
    },

    snap() {
      snapNow();
    },

    shake(amount) {
      doShake(amount);
    },

    setOptions(o) {
      shakeScale = Math.max(0, o.shake);
      reduceMotion = o.reduceMotion;
    },

    getYaw() {
      vFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
      return Math.atan2(vFwd.x, vFwd.z);
    },

    resize(a) {
      camera.aspect = a;
      camera.updateProjectionMatrix();
    },
  };
}
