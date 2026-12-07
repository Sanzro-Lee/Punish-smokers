import * as THREE from "three";
import { createPose, type JointName, type Pose } from "./human";

/**
 * 动作库：全部为程序化姿态函数或关键帧序列。
 * 约定：欧拉角顺序 XYZ。x 正值 = 关节向前屈（抬腿、抬手肘），对四肢而言绕 X 轴旋转正值使肢体向 -Z（后方）摆，
 * 因此本库中「向前抬」用负的 x。为避免混淆，这里统一用语义化的辅助函数来写姿态。
 */

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export type EaseName = "linear" | "in" | "out" | "inOut" | "back" | "elastic" | "bounce" | "step";

export function ease(name: EaseName, t: number): number {
  const x = Math.max(0, Math.min(1, t));
  switch (name) {
    case "linear":
      return x;
    case "in":
      return x * x * x;
    case "out":
      return 1 - Math.pow(1 - x, 3);
    case "inOut":
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case "back": {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    }
    case "elastic": {
      if (x === 0 || x === 1) return x;
      return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
    }
    case "bounce": {
      let y = x;
      const n1 = 7.5625;
      const d1 = 2.75;
      if (y < 1 / d1) return n1 * y * y;
      if (y < 2 / d1) {
        y -= 1.5 / d1;
        return n1 * y * y + 0.75;
      }
      if (y < 2.5 / d1) {
        y -= 2.25 / d1;
        return n1 * y * y + 0.9375;
      }
      y -= 2.625 / d1;
      return n1 * y * y + 0.984375;
    }
    case "step":
      return x < 1 ? 0 : 1;
    default:
      return x;
  }
}

/** 一帧关键帧：只写与上一帧不同的关节（相对于基准姿态的绝对值） */
export interface Keyframe {
  /** 归一化时间 0..1 */
  t: number;
  /** 关节欧拉角（弧度）。rootPos / rootRot 是根位移与根旋转的简写，优先级高于 p / r */
  j?: Partial<Record<JointName | "rootPos" | "rootRot", [number, number, number]>>;
  /** 根位移 */
  p?: [number, number, number];
  /** 根旋转 */
  r?: [number, number, number];
  /** 本帧缓动（从上一帧到本帧） */
  e?: EaseName;
}

export interface Clip {
  name: string;
  /** 时长（秒） */
  duration: number;
  loop: boolean;
  keys: Keyframe[];
  /** 标签时间点（归一化），用于事件触发（脚步、打击命中） */
  events?: { name: string; t: number }[];
}

const _e = new THREE.Euler();

/** 把关键帧序列采样成 Pose（输出到 out，不分配）。norm 为归一化时间 0..1 */
export function sampleClip(clip: Clip, time: number, out: Pose): Pose {
  const keys = clip.keys;
  let t = clip.duration > 0 ? time / clip.duration : 0;
  if (clip.loop) t = ((t % 1) + 1) % 1;
  else t = Math.max(0, Math.min(1, t));

  // 找到所在区间
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1].t <= t) i++;
  const a = keys[i];
  const b = keys[Math.min(i + 1, keys.length - 1)];
  const span = b.t - a.t;
  let k = span > 0 ? (t - a.t) / span : 1;
  k = ease(b.e ?? "inOut", k);

  // 从零姿态开始，先铺 a 的值
  for (const j of Object.keys(a.j ?? {}) as (JointName | "rootPos" | "rootRot")[]) {
    const v = a.j![j]!;
    if (j === "rootPos") out.rootPos.set(v[0], v[1], v[2]);
    else if (j === "rootRot") out.rootRot.set(v[0], v[1], v[2]);
    else out[j].set(v[0], v[1], v[2]);
  }
  for (const j of Object.keys(b.j ?? {}) as (JointName | "rootPos" | "rootRot")[]) {
    const va = a.j?.[j] ?? [0, 0, 0];
    const vb = b.j![j]!;
    if (j === "rootPos") {
      out.rootPos.set(va[0] + (vb[0] - va[0]) * k, va[1] + (vb[1] - va[1]) * k, va[2] + (vb[2] - va[2]) * k);
    } else if (j === "rootRot") {
      out.rootRot.set(va[0] + (vb[0] - va[0]) * k, va[1] + (vb[1] - va[1]) * k, va[2] + (vb[2] - va[2]) * k);
    } else {
      _e.set(va[0] + (vb[0] - va[0]) * k, va[1] + (vb[1] - va[1]) * k, va[2] + (vb[2] - va[2]) * k);
      out[j].copy(_e);
    }
  }
  if (!b.j?.rootPos) {
    const pa = a.p ?? [0, 0, 0];
    const pb = b.p ?? pa;
    out.rootPos.set(pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k, pa[2] + (pb[2] - pa[2]) * k);
  }
  if (!b.j?.rootRot) {
    const ra = a.r ?? [0, 0, 0];
    const rb = b.r ?? ra;
    out.rootRot.set(ra[0] + (rb[0] - ra[0]) * k, ra[1] + (rb[1] - ra[1]) * k, ra[2] + (rb[2] - ra[2]) * k);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 基础姿态（程序化，随相位变化）
// ---------------------------------------------------------------------------

const S = Math.sin;
const C = Math.cos;

/** 待机呼吸。phase 0..1 循环；variant 产生不同的小动作（看手机、双手插兜、东张西望） */
export function poseIdle(out: Pose, phase: number, variant: number, t: number): Pose {
  const b = S(phase * Math.PI * 2);
  out.hips.set(0, 0, S(phase * Math.PI * 2) * 0.015);
  out.spine.set(0.02 + b * 0.012, 0, 0);
  out.chest.set(0.02 + b * 0.02, 0, 0);
  out.neck.set(-0.02, 0, 0);
  out.head.set(-b * 0.01, 0, 0);
  out.shoulderL.set(0, 0, 0);
  out.shoulderR.set(0, 0, 0);
  // 手臂自然下垂，略外展
  out.upperArmL.set(0.05, 0, 0.1 + b * 0.01);
  out.upperArmR.set(0.05, 0, -0.1 - b * 0.01);
  out.foreArmL.set(-0.18, 0, 0);
  out.foreArmR.set(-0.18, 0, 0);
  out.handL.set(0, 0, 0);
  out.handR.set(0, 0, 0);
  out.thighL.set(0, 0, 0.03);
  out.thighR.set(0, 0, -0.03);
  out.shinL.set(0, 0, 0);
  out.shinR.set(0, 0, 0);
  out.footL.set(0, 0.1, 0);
  out.footR.set(0, -0.1, 0);
  out.rootPos.set(0, b * 0.004, 0);
  out.rootRot.set(0, 0, 0);

  switch (variant % 6) {
    case 1: {
      // 看手机：右手举到胸前，左手自然
      out.upperArmR.set(-0.5, 0, -0.12);
      out.foreArmR.set(-1.75, 0, 0.35);
      out.handR.set(0, 0, 0.2);
      out.neck.set(0.28, 0, 0);
      out.head.set(0.25 + S(t * 0.7) * 0.02, S(t * 0.4) * 0.05, 0);
      break;
    }
    case 2: {
      // 双手插兜
      out.upperArmL.set(0.18, 0, 0.22);
      out.upperArmR.set(0.18, 0, -0.22);
      out.foreArmL.set(-0.55, 0, -0.35);
      out.foreArmR.set(-0.55, 0, 0.35);
      out.spine.set(0.05, 0, 0);
      out.head.set(0.02, S(t * 0.5) * 0.12, 0);
      break;
    }
    case 3: {
      // 抱臂
      out.upperArmL.set(-0.55, 0, 0.12);
      out.upperArmR.set(-0.55, 0, -0.12);
      out.foreArmL.set(-1.7, 0, -1.15);
      out.foreArmR.set(-1.7, 0, 1.15);
      out.handL.set(0, 0, 0);
      out.handR.set(0, 0, 0);
      out.head.set(-0.03, S(t * 0.35) * 0.1, 0);
      break;
    }
    case 4: {
      // 东张西望
      out.head.set(-0.02, S(t * 0.9) * 0.5, 0);
      out.neck.set(0, S(t * 0.9) * 0.25, 0);
      out.chest.set(0.02, S(t * 0.9) * 0.08, 0);
      break;
    }
    case 5: {
      // 挠头
      const k = Math.max(0, S(t * 1.3));
      out.upperArmR.set(-2.2 * k - 0.05, 0, -0.35 * k - 0.1);
      out.foreArmR.set(-2.0 * k - 0.18, 0, 0.4 * k);
      out.head.set(0.05 * k, 0, 0.1 * k);
      break;
    }
    default:
      break;
  }
  return out;
}

/** 行走。phase 每步一个周期（0..1 循环两次为左右各一步） */
export function poseWalk(out: Pose, phase: number, speedK = 1): Pose {
  const a = phase * Math.PI * 2;
  const sw = S(a);
  const cw = C(a);
  const stride = 0.42 * speedK;
  out.hips.set(0.03, sw * 0.06, cw * 0.03);
  out.spine.set(0.04, -sw * 0.05, -cw * 0.02);
  out.chest.set(0.03, -sw * 0.07, 0);
  out.neck.set(-0.03, sw * 0.03, 0);
  out.head.set(-0.02, sw * 0.02, 0);
  out.shoulderL.set(0, 0, 0);
  out.shoulderR.set(0, 0, 0);
  out.upperArmL.set(sw * 0.38, 0, 0.08);
  out.upperArmR.set(-sw * 0.38, 0, -0.08);
  out.foreArmL.set(-0.25 - Math.max(0, -sw) * 0.3, 0, 0);
  out.foreArmR.set(-0.25 - Math.max(0, sw) * 0.3, 0, 0);
  out.handL.set(0, 0, 0);
  out.handR.set(0, 0, 0);
  out.thighL.set(-sw * stride, 0, 0.02);
  out.thighR.set(sw * stride, 0, -0.02);
  out.shinL.set(Math.max(0, cw) * 0.75 + 0.06, 0, 0);
  out.shinR.set(Math.max(0, -cw) * 0.75 + 0.06, 0, 0);
  out.footL.set(-Math.max(0, -sw) * 0.25 + Math.max(0, sw) * 0.15, 0, 0);
  out.footR.set(-Math.max(0, sw) * 0.25 + Math.max(0, -sw) * 0.15, 0, 0);
  out.rootPos.set(0, -0.012 + Math.abs(cw) * 0.018, 0);
  out.rootRot.set(0, 0, 0);
  return out;
}

/** 奔跑 */
export function poseRun(out: Pose, phase: number): Pose {
  const a = phase * Math.PI * 2;
  const sw = S(a);
  const cw = C(a);
  out.hips.set(0.14, sw * 0.1, cw * 0.04);
  out.spine.set(0.1, -sw * 0.09, -cw * 0.03);
  out.chest.set(0.08, -sw * 0.12, 0);
  out.neck.set(-0.12, sw * 0.04, 0);
  out.head.set(-0.1, 0, 0);
  out.shoulderL.set(0, 0, 0);
  out.shoulderR.set(0, 0, 0);
  out.upperArmL.set(sw * 0.85, 0, 0.1);
  out.upperArmR.set(-sw * 0.85, 0, -0.1);
  out.foreArmL.set(-1.35 - Math.max(0, -sw) * 0.25, 0, 0);
  out.foreArmR.set(-1.35 - Math.max(0, sw) * 0.25, 0, 0);
  out.handL.set(0, 0, 0);
  out.handR.set(0, 0, 0);
  out.thighL.set(-sw * 0.95 - 0.15, 0, 0.02);
  out.thighR.set(sw * 0.95 - 0.15, 0, -0.02);
  out.shinL.set(Math.max(0, cw) * 1.5 + 0.15, 0, 0);
  out.shinR.set(Math.max(0, -cw) * 1.5 + 0.15, 0, 0);
  out.footL.set(-0.2 + sw * 0.2, 0, 0);
  out.footR.set(-0.2 - sw * 0.2, 0, 0);
  out.rootPos.set(0, -0.03 + Math.abs(sw) * 0.05, 0);
  out.rootRot.set(0, 0, 0);
  return out;
}

/** 蹲伏潜行（半蹲，可叠加行走相位） */
export function poseCrouch(out: Pose, phase: number, moving: number): Pose {
  const a = phase * Math.PI * 2;
  const sw = S(a) * moving;
  const cw = C(a) * moving;
  out.hips.set(0.5, sw * 0.05, 0);
  out.spine.set(0.3, -sw * 0.04, 0);
  out.chest.set(0.22, -sw * 0.05, 0);
  out.neck.set(-0.45, 0, 0);
  out.head.set(-0.4, 0, 0);
  out.shoulderL.set(0, 0, 0);
  out.shoulderR.set(0, 0, 0);
  out.upperArmL.set(-0.25 + sw * 0.25, 0, 0.12);
  out.upperArmR.set(-0.25 - sw * 0.25, 0, -0.12);
  out.foreArmL.set(-0.9, 0, 0);
  out.foreArmR.set(-0.9, 0, 0);
  out.handL.set(0, 0, 0);
  out.handR.set(0, 0, 0);
  out.thighL.set(-1.15 - sw * 0.3, 0, 0.06);
  out.thighR.set(-1.15 + sw * 0.3, 0, -0.06);
  out.shinL.set(1.9 + Math.max(0, cw) * 0.3, 0, 0);
  out.shinR.set(1.9 + Math.max(0, -cw) * 0.3, 0, 0);
  out.footL.set(-0.7, 0.12, 0);
  out.footR.set(-0.7, -0.12, 0);
  out.rootPos.set(0, -0.34 + Math.abs(cw) * 0.01, 0);
  out.rootRot.set(0, 0, 0);
  return out;
}

/** 坐姿（长椅/椅子）。坐高约 0.45m */
export function poseSit(out: Pose, phase: number, variant: number, t: number): Pose {
  const b = S(phase * Math.PI * 2);
  out.hips.set(-0.12, 0, 0);
  out.spine.set(0.12 + b * 0.01, 0, 0);
  out.chest.set(0.1 + b * 0.015, 0, 0);
  out.neck.set(-0.1, 0, 0);
  out.head.set(-0.08, 0, 0);
  out.shoulderL.set(0, 0, 0);
  out.shoulderR.set(0, 0, 0);
  out.upperArmL.set(-0.45, 0, 0.12);
  out.upperArmR.set(-0.45, 0, -0.12);
  out.foreArmL.set(-1.0, 0, -0.3);
  out.foreArmR.set(-1.0, 0, 0.3);
  out.handL.set(0, 0, 0);
  out.handR.set(0, 0, 0);
  out.thighL.set(-1.5, 0, 0.05);
  out.thighR.set(-1.5, 0, -0.05);
  out.shinL.set(1.45, 0, 0);
  out.shinR.set(1.45, 0, 0);
  out.footL.set(0.05, 0.1, 0);
  out.footR.set(0.05, -0.1, 0);
  out.rootPos.set(0, -0.5, 0);
  out.rootRot.set(0, 0, 0);
  if (variant % 3 === 1) {
    // 低头看手机
    out.upperArmR.set(-0.6, 0, -0.1);
    out.foreArmR.set(-1.8, 0, 0.3);
    out.neck.set(0.3, 0, 0);
    out.head.set(0.3, S(t * 0.4) * 0.05, 0);
  } else if (variant % 3 === 2) {
    // 翘二郎腿
    out.thighR.set(-1.65, 0, 0.25);
    out.shinR.set(1.9, 0, -0.35);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 烟人专用姿态（关键帧）
// ---------------------------------------------------------------------------

type KeyJoints = Partial<Record<JointName | "rootPos" | "rootRot", [number, number, number]>>;
const P = (j: KeyJoints, p?: [number, number, number], r?: [number, number, number], e: EaseName = "inOut"): Keyframe => ({ t: 0, j, p, r, e });

function clip(name: string, duration: number, loop: boolean, keys: Keyframe[], events?: { name: string; t: number }[]): Clip {
  return { name, duration, loop, keys: keys.map((k, i) => ({ ...k, t: k.t ?? i / (keys.length - 1) })), events };
}

/**
 * 鬼鬼祟祟点烟：低头、用手掌挡风、凑近打火机。
 * 事件 lighter(0.42) = 打火机响。
 */
export const CLIP_LIGHT_UP: Clip = clip("light_up", 2.2, false, [
  P({ head: [0.05, 0.25, 0], neck: [0.1, 0.15, 0], chest: [0.08, 0.1, 0], upperArmR: [-0.3, 0, -0.1], foreArmR: [-0.6, 0, 0.1] }),
  P({ head: [0.12, 0.3, 0], neck: [0.16, 0.2, 0], chest: [0.12, 0.12, 0], upperArmR: [-0.75, 0, -0.12], foreArmR: [-1.95, 0, 0.45], upperArmL: [-0.85, 0, 0.15], foreArmL: [-1.85, 0, -0.55] }),
  P({ head: [0.16, 0.3, 0], neck: [0.18, 0.2, 0], chest: [0.14, 0.12, 0], upperArmR: [-0.78, 0, -0.12], foreArmR: [-2.0, 0, 0.48], upperArmL: [-0.88, 0, 0.15], foreArmL: [-1.9, 0, -0.58] }),
  P({ head: [0.02, 0.0, 0], neck: [0.0, 0, 0], chest: [0.02, 0, 0], upperArmR: [-0.3, 0, -0.1], foreArmR: [-0.5, 0, 0.1], upperArmL: [0.05, 0, 0.1], foreArmL: [-0.2, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
], [{ name: "lighter", t: 0.42 }]);

/**
 * 偷偷吸一口：右手把烟送到嘴边，头微微侧向遮挡物方向，含胸驼背。
 * 事件 puff(0.5) = 吐烟。
 */
export const CLIP_PUFF: Clip = clip("puff", 2.6, false, [
  P({ chest: [0.16, 0.12, 0], spine: [0.1, 0.05, 0], neck: [0.12, 0.15, 0], head: [0.08, 0.2, 0.05], upperArmR: [-0.55, 0, -0.14], foreArmR: [-1.5, 0, 0.35], upperArmL: [0.1, 0, 0.12], foreArmL: [-0.35, 0, -0.2] }),
  P({ chest: [0.2, 0.14, 0], spine: [0.12, 0.06, 0], neck: [0.16, 0.18, 0], head: [0.14, 0.22, 0.06], upperArmR: [-0.72, 0, -0.12], foreArmR: [-2.25, 0, 0.5], upperArmL: [0.12, 0, 0.14], foreArmL: [-0.4, 0, -0.25] }, [0, 0.01, 0]),
  P({ chest: [0.12, 0.05, 0], spine: [0.06, 0.0, 0], neck: [-0.06, -0.1, 0], head: [-0.16, -0.25, -0.04], upperArmR: [-0.45, 0, -0.2], foreArmR: [-1.2, 0, 0.25], upperArmL: [0.08, 0, 0.12], foreArmL: [-0.3, 0, -0.2] }, [0, 0.015, 0]),
  P({ chest: [0.1, 0.02, 0], spine: [0.05, 0.0, 0], neck: [-0.02, -0.05, 0], head: [-0.06, -0.1, 0], upperArmR: [-0.4, 0, -0.16], foreArmR: [-1.0, 0, 0.2], upperArmL: [0.06, 0, 0.12], foreArmL: [-0.3, 0, -0.2] }, [0, 0, 0], [0, 0, 0], "out"),
], [{ name: "puff", t: 0.5 }]);

/** 把烟藏到背后/身侧，假装看手机 */
export const CLIP_HIDE_CIG: Clip = clip("hide_cig", 0.8, false, [
  P({ chest: [0.05, 0, 0], upperArmR: [-0.5, 0, -0.15], foreArmR: [-1.6, 0, 0.4], neck: [0.1, 0, 0] }),
  P({ chest: [0.08, 0.25, 0], upperArmR: [0.45, 0, -0.25], foreArmR: [-0.9, 0, 0.3], handR: [0, 0, 0], upperArmL: [-0.5, 0, 0.12], foreArmL: [-1.75, 0, -0.3], neck: [0.22, 0, 0], head: [0.2, 0, 0] }, [0, -0.01, 0], [0, 0, 0], "out"),
]);

/** 踩灭烟头 */
export const CLIP_STOMP: Clip = clip("stomp", 1.5, false, [
  P({ spine: [0.1, 0, 0], head: [0.3, 0.2, 0], upperArmR: [0.2, 0, -0.2], foreArmR: [-0.4, 0, 0] }),
  P({ spine: [0.3, 0, 0], chest: [0.2, 0, 0], head: [0.35, 0.25, 0], thighR: [-0.75, 0, -0.1], shinR: [1.1, 0, 0], footR: [0.2, 0, 0], upperArmR: [0.3, 0, -0.3], foreArmR: [-0.6, 0, 0], rootPos: [0, -0.06, 0] }),
  P({ spine: [0.34, 0, 0], chest: [0.24, 0, 0], head: [0.38, 0.25, 0], thighR: [-0.95, 0, -0.1], shinR: [0.9, 0, 0], footR: [-0.35, 0, 0], upperArmR: [0.3, 0, -0.3], foreArmR: [-0.6, 0, 0], rootPos: [0, -0.1, 0] }, [0, 0, 0], [0, 0, 0], "in"),
  P({ spine: [0.32, 0, 0], chest: [0.22, 0, 0], head: [0.36, 0.25, 0], thighR: [-0.9, 0, -0.1], shinR: [0.95, 0, 0], footR: [-0.3, 0, 0], upperArmR: [0.3, 0, -0.3], foreArmR: [-0.6, 0, 0], rootPos: [0, -0.09, 0] }),
  P({ spine: [0.06, 0, 0], head: [0, 0.1, 0], thighR: [0, 0, -0.03], shinR: [0, 0, 0], footR: [0, -0.1, 0], upperArmR: [0.05, 0, -0.1], foreArmR: [-0.18, 0, 0], rootPos: [0, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
], [{ name: "stomp", t: 0.52 }]);

/** 被发现后假装没事：看手机、吹口哨、挠头 */
export const CLIP_PRETEND: Clip = clip("pretend", 2.4, false, [
  P({ head: [0.0, 0.35, 0], neck: [0, 0.2, 0], chest: [0.02, 0.1, 0] }),
  P({ head: [0.3, 0.1, 0], neck: [0.25, 0.05, 0], upperArmR: [-0.5, 0, -0.12], foreArmR: [-1.75, 0, 0.35], chest: [0.06, 0, 0] }, [0, 0.01, 0]),
  P({ head: [0.3, 0.1, 0], neck: [0.25, 0.05, 0], upperArmR: [-0.5, 0, -0.12], foreArmR: [-1.75, 0, 0.35], chest: [0.06, 0, 0] }, [0, 0.01, 0]),
  P({ head: [-0.1, -0.2, 0], neck: [-0.05, -0.1, 0], upperArmR: [0.05, 0, -0.1], foreArmR: [-0.18, 0, 0], chest: [0.0, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
], [{ name: "whistle", t: 0.35 }]);

/** 对质时嘴硬：双手一摊 / 指指点点 / 抱臂扭头（循环） */
export const CLIP_DENY: Clip = clip("deny", 2.2, true, [
  P({ chest: [-0.06, 0.1, 0], spine: [-0.04, 0, 0], head: [-0.12, 0.1, 0], neck: [-0.05, 0, 0], upperArmL: [-0.75, 0, 0.5], foreArmL: [-1.1, 0, -0.5], upperArmR: [-0.75, 0, -0.5], foreArmR: [-1.1, 0, 0.5] }),
  P({ chest: [-0.04, -0.12, 0], spine: [-0.02, 0, 0], head: [-0.05, -0.2, 0.08], neck: [0, -0.1, 0], upperArmL: [-0.4, 0, 0.35], foreArmL: [-0.8, 0, -0.2], upperArmR: [-1.35, 0, -0.25], foreArmR: [-0.55, 0, 0.1], handR: [0, 0, 0] }),
  P({ chest: [0.02, 0.15, 0], spine: [0.02, 0, 0], head: [0.05, 0.25, -0.05], neck: [0, 0.1, 0], upperArmL: [-1.3, 0, 0.25], foreArmL: [-0.6, 0, -0.1], upperArmR: [-0.4, 0, -0.35], foreArmR: [-0.8, 0, 0.2] }),
  P({ chest: [-0.06, 0.1, 0], spine: [-0.04, 0, 0], head: [-0.12, 0.1, 0], neck: [-0.05, 0, 0], upperArmL: [-0.75, 0, 0.5], foreArmL: [-1.1, 0, -0.5], upperArmR: [-0.75, 0, -0.5], foreArmR: [-1.1, 0, 0.5] }),
]);

/** 被证据打脸：后仰、捂脸、抱头（循环） */
export const CLIP_SHOCK: Clip = clip("shock", 1.8, true, [
  P({ chest: [-0.25, 0, 0], spine: [-0.15, 0, 0], head: [-0.3, 0, 0], neck: [-0.15, 0, 0], upperArmL: [-2.4, 0, 0.35], foreArmL: [-1.5, 0, -0.6], upperArmR: [-2.4, 0, -0.35], foreArmR: [-1.5, 0, 0.6], rootPos: [0, -0.03, -0.05] }),
  P({ chest: [-0.15, 0.1, 0], spine: [-0.08, 0, 0], head: [-0.2, 0.2, 0], neck: [-0.1, 0, 0], upperArmL: [-2.5, 0, 0.3], foreArmL: [-1.7, 0, -0.7], upperArmR: [-2.5, 0, -0.3], foreArmR: [-1.7, 0, 0.7], rootPos: [0, -0.02, -0.04] }),
  P({ chest: [-0.25, 0, 0], spine: [-0.15, 0, 0], head: [-0.3, 0, 0], neck: [-0.15, 0, 0], upperArmL: [-2.4, 0, 0.35], foreArmL: [-1.5, 0, -0.6], upperArmR: [-2.4, 0, -0.35], foreArmR: [-1.5, 0, 0.6], rootPos: [0, -0.03, -0.05] }),
]);

/** 破防：跪地抱头（循环） */
export const CLIP_BROKEN: Clip = clip("broken", 2.0, true, [
  P({ chest: [0.55, 0, 0], spine: [0.4, 0, 0], neck: [0.4, 0, 0], head: [0.45, 0, 0], upperArmL: [-2.3, 0, 0.3], foreArmL: [-2.2, 0, -0.5], upperArmR: [-2.3, 0, -0.3], foreArmR: [-2.2, 0, 0.5], thighL: [-1.45, 0, 0.12], shinL: [2.3, 0, 0], footL: [-0.6, 0.1, 0], thighR: [-1.45, 0, -0.12], shinR: [2.3, 0, 0], footR: [-0.6, -0.1, 0], rootPos: [0, -0.5, 0] }),
  P({ chest: [0.62, 0, 0], spine: [0.44, 0, 0], neck: [0.44, 0, 0], head: [0.5, 0, 0], upperArmL: [-2.35, 0, 0.3], foreArmL: [-2.25, 0, -0.5], upperArmR: [-2.35, 0, -0.3], foreArmR: [-2.25, 0, 0.5], thighL: [-1.45, 0, 0.12], shinL: [2.3, 0, 0], footL: [-0.6, 0.1, 0], thighR: [-1.45, 0, -0.12], shinR: [2.3, 0, 0], footR: [-0.6, -0.1, 0], rootPos: [0, -0.505, 0] }),
  P({ chest: [0.55, 0, 0], spine: [0.4, 0, 0], neck: [0.4, 0, 0], head: [0.45, 0, 0], upperArmL: [-2.3, 0, 0.3], foreArmL: [-2.2, 0, -0.5], upperArmR: [-2.3, 0, -0.3], foreArmR: [-2.2, 0, 0.5], thighL: [-1.45, 0, 0.12], shinL: [2.3, 0, 0], footL: [-0.6, 0.1, 0], thighR: [-1.45, 0, -0.12], shinR: [2.3, 0, 0], footR: [-0.6, -0.1, 0], rootPos: [0, -0.5, 0] }),
]);

/** 认错求饶：鞠躬 / 双手合十（循环） */
export const CLIP_REPENT: Clip = clip("repent", 2.4, true, [
  P({ chest: [0.6, 0, 0], spine: [0.35, 0, 0], neck: [0.3, 0, 0], head: [0.3, 0, 0], upperArmL: [-1.2, 0, -0.35], foreArmL: [-1.6, 0, -0.5], upperArmR: [-1.2, 0, 0.35], foreArmR: [-1.6, 0, 0.5], thighL: [-0.1, 0, 0.04], shinL: [0.15, 0, 0], thighR: [-0.1, 0, -0.04], shinR: [0.15, 0, 0], rootPos: [0, -0.03, 0] }),
  P({ chest: [0.3, 0, 0], spine: [0.15, 0, 0], neck: [0.1, 0, 0], head: [0.1, 0, 0], upperArmL: [-1.6, 0, -0.3], foreArmL: [-1.9, 0, -0.5], upperArmR: [-1.6, 0, 0.3], foreArmR: [-1.9, 0, 0.5], thighL: [-0.1, 0, 0.04], shinL: [0.15, 0, 0], thighR: [-0.1, 0, -0.04], shinR: [0.15, 0, 0], rootPos: [0, -0.02, 0] }),
  P({ chest: [0.6, 0, 0], spine: [0.35, 0, 0], neck: [0.3, 0, 0], head: [0.3, 0, 0], upperArmL: [-1.2, 0, -0.35], foreArmL: [-1.6, 0, -0.5], upperArmR: [-1.2, 0, 0.35], foreArmR: [-1.6, 0, 0.5], thighL: [-0.1, 0, 0.04], shinL: [0.15, 0, 0], thighR: [-0.1, 0, -0.04], shinR: [0.15, 0, 0], rootPos: [0, -0.03, 0] }),
]);

// ---------------------------------------------------------------------------
// NPC 专用
// ---------------------------------------------------------------------------

/** 咳嗽：捂嘴、弯腰（循环两声） */
export const CLIP_COUGH: Clip = clip("cough", 1.3, false, [
  P({ chest: [0.1, 0, 0], upperArmR: [-0.9, 0, -0.1], foreArmR: [-2.2, 0, 0.4], neck: [0.1, 0, 0] }),
  P({ chest: [0.42, 0, 0], spine: [0.25, 0, 0], neck: [0.3, 0, 0], head: [0.25, 0, 0], upperArmR: [-1.0, 0, -0.1], foreArmR: [-2.35, 0, 0.45], upperArmL: [-0.3, 0, 0.15], foreArmL: [-0.9, 0, 0], rootPos: [0, -0.05, 0] }, [0, 0, 0], [0, 0, 0], "in"),
  P({ chest: [0.18, 0, 0], spine: [0.1, 0, 0], neck: [0.12, 0, 0], head: [0.1, 0, 0], upperArmR: [-0.95, 0, -0.1], foreArmR: [-2.25, 0, 0.42], upperArmL: [-0.25, 0, 0.15], foreArmL: [-0.8, 0, 0], rootPos: [0, -0.02, 0] }),
  P({ chest: [0.45, 0, 0], spine: [0.27, 0, 0], neck: [0.32, 0, 0], head: [0.28, 0, 0], upperArmR: [-1.0, 0, -0.1], foreArmR: [-2.35, 0, 0.45], upperArmL: [-0.3, 0, 0.15], foreArmL: [-0.9, 0, 0], rootPos: [0, -0.06, 0] }, [0, 0, 0], [0, 0, 0], "in"),
  P({ chest: [0.05, 0, 0], spine: [0.03, 0, 0], neck: [0, 0, 0], head: [0, 0, 0], upperArmR: [-0.2, 0, -0.1], foreArmR: [-0.5, 0, 0], upperArmL: [0.05, 0, 0.1], foreArmL: [-0.2, 0, 0], rootPos: [0, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
], [{ name: "cough", t: 0.2 }, { name: "cough", t: 0.62 }]);

/** 扇烟：右手在脸前扇动（循环） */
export const CLIP_WAVE_SMOKE: Clip = clip("wave_smoke", 1.4, true, [
  P({ head: [-0.08, 0.3, 0], neck: [0, 0.15, 0], upperArmR: [-1.35, 0, -0.3], foreArmR: [-1.2, 0, 0.9] }),
  P({ head: [-0.08, -0.2, 0], neck: [0, -0.1, 0], upperArmR: [-1.35, 0, -0.1], foreArmR: [-1.2, 0, -0.5] }),
  P({ head: [-0.08, 0.3, 0], neck: [0, 0.15, 0], upperArmR: [-1.35, 0, -0.3], foreArmR: [-1.2, 0, 0.9] }),
]);

/** 举手机拍照（保持） */
export const CLIP_TAKE_PHOTO: Clip = clip("take_photo", 1.2, false, [
  P({ upperArmR: [-1.5, 0, -0.25], foreArmR: [-0.5, 0, 0.35], upperArmL: [-1.4, 0, 0.3], foreArmL: [-0.9, 0, -0.6], head: [-0.05, 0, 0] }),
  P({ upperArmR: [-1.55, 0, -0.25], foreArmR: [-0.5, 0, 0.35], upperArmL: [-1.45, 0, 0.3], foreArmL: [-0.9, 0, -0.6], head: [-0.08, 0, 0] }, [0, 0.01, 0]),
  P({ upperArmR: [-1.5, 0, -0.25], foreArmR: [-0.5, 0, 0.35], upperArmL: [-1.4, 0, 0.3], foreArmL: [-0.9, 0, -0.6], head: [-0.05, 0, 0] }),
], [{ name: "shutter", t: 0.5 }]);

/** 指证：伸手指向目标（保持 1.6 秒） */
export const CLIP_POINT: Clip = clip("point", 1.8, false, [
  P({ chest: [0.02, 0.1, 0], upperArmR: [-1.2, 0, -0.2], foreArmR: [-0.5, 0, 0.1] }),
  P({ chest: [0.05, 0.2, 0], spine: [0.03, 0.1, 0], neck: [-0.05, 0, 0], head: [-0.08, 0, 0], upperArmR: [-1.5, 0, -0.05], foreArmR: [-0.08, 0, 0], handR: [0, 0, 0], upperArmL: [0.1, 0, 0.15], foreArmL: [-0.5, 0, 0] }, [0, 0, 0.04], [0, 0, 0], "back"),
  P({ chest: [0.05, 0.2, 0], spine: [0.03, 0.1, 0], neck: [-0.05, 0, 0], head: [-0.08, 0, 0], upperArmR: [-1.48, 0, -0.05], foreArmR: [-0.1, 0, 0], handR: [0, 0, 0], upperArmL: [0.1, 0, 0.15], foreArmL: [-0.5, 0, 0] }, [0, 0, 0.04]),
  P({ chest: [0.0, 0, 0], upperArmR: [0.05, 0, -0.1], foreArmR: [-0.2, 0, 0], upperArmL: [0.05, 0, 0.1], foreArmL: [-0.2, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
]);

/** 围观鼓掌/叫好（循环） */
export const CLIP_CHEER: Clip = clip("cheer", 0.9, true, [
  P({ chest: [-0.06, 0, 0], head: [-0.1, 0, 0], upperArmL: [-1.5, 0, -0.25], foreArmL: [-1.0, 0, -0.3], upperArmR: [-1.5, 0, 0.25], foreArmR: [-1.0, 0, 0.3], rootPos: [0, 0.02, 0] }),
  P({ chest: [-0.04, 0, 0], head: [-0.12, 0, 0], upperArmL: [-1.5, 0, -0.35], foreArmL: [-1.25, 0, -0.45], upperArmR: [-1.5, 0, 0.35], foreArmR: [-1.25, 0, 0.45], rootPos: [0, 0, 0] }),
  P({ chest: [-0.06, 0, 0], head: [-0.1, 0, 0], upperArmL: [-1.5, 0, -0.25], foreArmL: [-1.0, 0, -0.3], upperArmR: [-1.5, 0, 0.25], foreArmR: [-1.0, 0, 0.3], rootPos: [0, 0.02, 0] }),
], [{ name: "clap", t: 0.0 }]);

/** 举手欢呼（循环） */
export const CLIP_CHEER_UP: Clip = clip("cheer_up", 0.8, true, [
  P({ chest: [-0.1, 0, 0], head: [-0.2, 0, 0], upperArmL: [-2.7, 0, 0.3], foreArmL: [-0.3, 0, 0], upperArmR: [-2.7, 0, -0.3], foreArmR: [-0.3, 0, 0], rootPos: [0, 0.05, 0] }),
  P({ chest: [-0.06, 0, 0], head: [-0.15, 0, 0], upperArmL: [-2.4, 0, 0.4], foreArmL: [-0.8, 0, 0], upperArmR: [-2.4, 0, -0.4], foreArmR: [-0.8, 0, 0], rootPos: [0, -0.01, 0] }),
  P({ chest: [-0.1, 0, 0], head: [-0.2, 0, 0], upperArmL: [-2.7, 0, 0.3], foreArmL: [-0.3, 0, 0], upperArmR: [-2.7, 0, -0.3], foreArmR: [-0.3, 0, 0], rootPos: [0, 0.05, 0] }),
]);

/** 惊讶后仰（单次） */
export const CLIP_GASP: Clip = clip("gasp", 0.9, false, [
  P({ chest: [0.02, 0, 0] }),
  P({ chest: [-0.22, 0, 0], spine: [-0.12, 0, 0], head: [-0.2, 0, 0], upperArmL: [-0.9, 0, 0.4], foreArmL: [-1.6, 0, -0.6], upperArmR: [-0.9, 0, -0.4], foreArmR: [-1.6, 0, 0.6], rootPos: [0, 0.02, -0.04] }, [0, 0, 0], [0, 0, 0], "back"),
  P({ chest: [-0.12, 0, 0], spine: [-0.06, 0, 0], head: [-0.12, 0, 0], upperArmL: [-1.3, 0, 0.3], foreArmL: [-2.0, 0, -0.7], upperArmR: [-1.3, 0, -0.3], foreArmR: [-2.0, 0, 0.7], rootPos: [0, 0, -0.02] }),
  P({ chest: [0.02, 0, 0], head: [0, 0, 0], upperArmL: [0.05, 0, 0.1], foreArmL: [-0.2, 0, 0], upperArmR: [0.05, 0, -0.1], foreArmR: [-0.2, 0, 0], rootPos: [0, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
]);

/** 被冤枉：摊手委屈（单次） */
export const CLIP_WRONGED: Clip = clip("wronged", 1.6, false, [
  P({ chest: [0.02, 0, 0] }),
  P({ chest: [-0.08, 0, 0], head: [-0.1, 0.2, 0.1], upperArmL: [-0.8, 0, 0.6], foreArmL: [-1.0, 0, -0.5], upperArmR: [-0.8, 0, -0.6], foreArmR: [-1.0, 0, 0.5] }, [0, 0, 0], [0, 0, 0], "back"),
  P({ chest: [0.1, 0, 0], head: [0.1, -0.1, 0], upperArmL: [-0.4, 0, 0.3], foreArmL: [-0.6, 0, -0.2], upperArmR: [-0.4, 0, -0.3], foreArmR: [-0.6, 0, 0.2] }),
  P({ chest: [0.02, 0, 0], head: [0, 0, 0], upperArmL: [0.05, 0, 0.1], foreArmL: [-0.2, 0, 0], upperArmR: [0.05, 0, -0.1], foreArmR: [-0.2, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
]);

/** 玩家怒斥：前倾、挥拳（单次） */
export const CLIP_PRESSURE: Clip = clip("pressure", 0.9, false, [
  P({ chest: [0.05, 0, 0], upperArmR: [-0.3, 0, -0.15], foreArmR: [-1.2, 0, 0.2] }),
  P({ chest: [0.18, 0.15, 0], spine: [0.1, 0.1, 0], head: [-0.1, 0, 0], upperArmR: [-1.5, 0, -0.1], foreArmR: [-0.35, 0, 0], upperArmL: [0.2, 0, 0.2], foreArmL: [-0.9, 0, 0], rootPos: [0, 0, 0.06] }, [0, 0, 0], [0, 0, 0], "back"),
  P({ chest: [0.16, 0.12, 0], spine: [0.08, 0.08, 0], head: [-0.08, 0, 0], upperArmR: [-1.45, 0, -0.1], foreArmR: [-0.4, 0, 0], upperArmL: [0.2, 0, 0.2], foreArmL: [-0.9, 0, 0], rootPos: [0, 0, 0.05] }),
  P({ chest: [0.02, 0, 0], upperArmR: [0.05, 0, -0.1], foreArmR: [-0.2, 0, 0], upperArmL: [0.05, 0, 0.1], foreArmL: [-0.2, 0, 0], rootPos: [0, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
]);

/** 玩家出示证据：举起右手（单次） */
export const CLIP_PRESENT: Clip = clip("present", 1.0, false, [
  P({ chest: [0.02, 0, 0] }),
  P({ chest: [-0.04, 0.1, 0], upperArmR: [-1.6, 0, -0.15], foreArmR: [-0.4, 0, 0.1], head: [-0.05, 0, 0] }, [0, 0, 0.03], [0, 0, 0], "back"),
  P({ chest: [-0.04, 0.1, 0], upperArmR: [-1.58, 0, -0.15], foreArmR: [-0.42, 0, 0.1], head: [-0.05, 0, 0] }, [0, 0, 0.03]),
  P({ chest: [0.02, 0, 0], upperArmR: [0.05, 0, -0.1], foreArmR: [-0.2, 0, 0], head: [0, 0, 0], rootPos: [0, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
]);

/** 玩家蹲下捡烟头（单次） */
export const CLIP_PICKUP: Clip = clip("pickup", 1.1, false, [
  P({ spine: [0.05, 0, 0] }),
  P({ spine: [0.5, 0, 0], chest: [0.35, 0, 0], neck: [0.2, 0, 0], head: [0.2, 0, 0], thighL: [-1.3, 0, 0.1], shinL: [2.0, 0, 0], footL: [-0.6, 0.1, 0], thighR: [-0.4, 0, -0.1], shinR: [1.5, 0, 0], footR: [-0.9, -0.1, 0], upperArmR: [-0.9, 0, -0.1], foreArmR: [-0.5, 0, 0], rootPos: [0, -0.45, 0] }),
  P({ spine: [0.52, 0, 0], chest: [0.36, 0, 0], neck: [0.2, 0, 0], head: [0.2, 0, 0], thighL: [-1.3, 0, 0.1], shinL: [2.0, 0, 0], footL: [-0.6, 0.1, 0], thighR: [-0.4, 0, -0.1], shinR: [1.5, 0, 0], footR: [-0.9, -0.1, 0], upperArmR: [-1.0, 0, -0.1], foreArmR: [-0.35, 0, 0], rootPos: [0, -0.46, 0] }),
  P({ spine: [0.03, 0, 0], chest: [0.02, 0, 0], neck: [0, 0, 0], head: [0, 0, 0], thighL: [0, 0, 0.03], shinL: [0, 0, 0], footL: [0, 0.1, 0], thighR: [0, 0, -0.03], shinR: [0, 0, 0], footR: [0, -0.1, 0], upperArmR: [-0.6, 0, -0.1], foreArmR: [-1.5, 0, 0.2], rootPos: [0, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
]);

/** 所有动作片段表 */
export const CLIPS: Record<string, Clip> = {
  light_up: CLIP_LIGHT_UP,
  puff: CLIP_PUFF,
  hide_cig: CLIP_HIDE_CIG,
  stomp: CLIP_STOMP,
  pretend: CLIP_PRETEND,
  deny: CLIP_DENY,
  shock: CLIP_SHOCK,
  broken: CLIP_BROKEN,
  repent: CLIP_REPENT,
  cough: CLIP_COUGH,
  wave_smoke: CLIP_WAVE_SMOKE,
  take_photo: CLIP_TAKE_PHOTO,
  point: CLIP_POINT,
  cheer: CLIP_CHEER,
  cheer_up: CLIP_CHEER_UP,
  gasp: CLIP_GASP,
  wronged: CLIP_WRONGED,
  pressure: CLIP_PRESSURE,
  present: CLIP_PRESENT,
  pickup: CLIP_PICKUP,
};

/**
 * 注册处决招式动作（fight.ts 的出招/受击片段）。
 * 在 fight.ts 模块加载时调用，避免两个模块互相 import。
 */
export function registerClips(clips: Record<string, Clip>): void {
  Object.assign(CLIPS, clips);
}

export function newPose(): Pose {
  return createPose();
}

export { V };
