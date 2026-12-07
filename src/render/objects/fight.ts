import type { Clip, Keyframe } from "./animation";
import { registerClips } from "./animation";
import type { JointName } from "./human";

/**
 * 处决连招动作库：每个招式都是「玩家出招 clip + 烟人受击 clip」成对定义。
 * hitAt 为归一化命中时间：命中瞬间触发冲击波、顿帧、震屏与音效。
 * 坐标约定：玩家与烟人面对面，玩家出招动作朝 +Z（角色局部前方），烟人受击朝 -Z（向后飞）。
 */

export interface MoveDef {
  id: string;
  /** 招式名（UI 显示） */
  name: string;
  /** 漫画拟声词 */
  sfx: string;
  /** 玩家出招 */
  attack: Clip;
  /** 烟人受击 */
  victim: Clip;
  /** 命中时间（归一化） */
  hitAt: number;
  /** 命中后烟人被击退的距离（米） */
  knockback: number;
  /** 威力：影响嘴硬/斗志削减与震屏 */
  power: number;
  /** 命中后烟人躺在地上的姿态 clip（若该招式是击倒类） */
  down?: Clip;
  /** 玩家出招期间 root 的前冲位移（米） */
  lunge: number;
}

const P = (
  j: Partial<Record<JointName | "rootPos" | "rootRot", [number, number, number]>>,
  p?: [number, number, number],
  r?: [number, number, number],
  e: Keyframe["e"] = "inOut"
): Keyframe => ({ t: 0, j, p, r, e });

function clip(name: string, duration: number, keys: Keyframe[], events?: { name: string; t: number }[]): Clip {
  const n = keys.length;
  return { name, duration, loop: false, keys: keys.map((k, i) => ({ ...k, t: i / (n - 1) })), events };
}

/** 烟人倒地姿态（循环，躺在地上） */
const DOWN: Clip = {
  name: "down",
  duration: 2.0,
  loop: true,
  keys: [
    P({
      hips: [0, 0, 0],
      chest: [0.1, 0, 0],
      spine: [0.05, 0, 0],
      neck: [0.1, 0, 0],
      head: [0.1, 0.3, 0],
      upperArmL: [-0.4, 0, 1.2],
      foreArmL: [-0.6, 0, 0],
      upperArmR: [-0.2, 0, -1.3],
      foreArmR: [-0.9, 0, 0],
      thighL: [-0.3, 0, 0.25],
      shinL: [0.6, 0, 0],
      thighR: [-0.15, 0, -0.2],
      shinR: [0.3, 0, 0],
      footL: [0.4, 0.2, 0],
      footR: [0.4, -0.2, 0],
      rootPos: [0, -0.82, 0],
      rootRot: [-1.5, 0, 0],
    }),
    P({
      hips: [0, 0, 0],
      chest: [0.14, 0, 0],
      spine: [0.07, 0, 0],
      neck: [0.12, 0, 0],
      head: [0.12, 0.34, 0],
      upperArmL: [-0.42, 0, 1.22],
      foreArmL: [-0.62, 0, 0],
      upperArmR: [-0.22, 0, -1.32],
      foreArmR: [-0.92, 0, 0],
      thighL: [-0.32, 0, 0.25],
      shinL: [0.62, 0, 0],
      thighR: [-0.17, 0, -0.2],
      shinR: [0.32, 0, 0],
      footL: [0.4, 0.2, 0],
      footR: [0.4, -0.2, 0],
      rootPos: [0, -0.82, 0],
      rootRot: [-1.5, 0, 0],
    }),
    P({
      hips: [0, 0, 0],
      chest: [0.1, 0, 0],
      spine: [0.05, 0, 0],
      neck: [0.1, 0, 0],
      head: [0.1, 0.3, 0],
      upperArmL: [-0.4, 0, 1.2],
      foreArmL: [-0.6, 0, 0],
      upperArmR: [-0.2, 0, -1.3],
      foreArmR: [-0.9, 0, 0],
      thighL: [-0.3, 0, 0.25],
      shinL: [0.6, 0, 0],
      thighR: [-0.15, 0, -0.2],
      shinR: [0.3, 0, 0],
      footL: [0.4, 0.2, 0],
      footR: [0.4, -0.2, 0],
      rootPos: [0, -0.82, 0],
      rootRot: [-1.5, 0, 0],
    }),
  ],
};

/** 跪地姿态（被打趴后撑起来） */
const KNEEL: Clip = {
  name: "kneel",
  duration: 1.6,
  loop: true,
  keys: [
    P({
      chest: [0.4, 0, 0],
      spine: [0.25, 0, 0],
      neck: [0.3, 0, 0],
      head: [0.3, 0, 0],
      upperArmL: [-0.5, 0, 0.2],
      foreArmL: [-0.7, 0, 0],
      upperArmR: [-0.5, 0, -0.2],
      foreArmR: [-0.7, 0, 0],
      thighL: [-1.4, 0, 0.1],
      shinL: [2.2, 0, 0],
      footL: [-0.5, 0.1, 0],
      thighR: [-0.2, 0, -0.1],
      shinR: [1.7, 0, 0],
      footR: [-0.7, -0.1, 0],
      rootPos: [0, -0.45, 0],
    }),
    P({
      chest: [0.45, 0, 0],
      spine: [0.28, 0, 0],
      neck: [0.32, 0, 0],
      head: [0.33, 0, 0],
      upperArmL: [-0.52, 0, 0.2],
      foreArmL: [-0.72, 0, 0],
      upperArmR: [-0.52, 0, -0.2],
      foreArmR: [-0.72, 0, 0],
      thighL: [-1.4, 0, 0.1],
      shinL: [2.2, 0, 0],
      footL: [-0.5, 0.1, 0],
      thighR: [-0.2, 0, -0.1],
      shinR: [1.7, 0, 0],
      footR: [-0.7, -0.1, 0],
      rootPos: [0, -0.455, 0],
    }),
    P({
      chest: [0.4, 0, 0],
      spine: [0.25, 0, 0],
      neck: [0.3, 0, 0],
      head: [0.3, 0, 0],
      upperArmL: [-0.5, 0, 0.2],
      foreArmL: [-0.7, 0, 0],
      upperArmR: [-0.5, 0, -0.2],
      foreArmR: [-0.7, 0, 0],
      thighL: [-1.4, 0, 0.1],
      shinL: [2.2, 0, 0],
      footL: [-0.5, 0.1, 0],
      thighR: [-0.2, 0, -0.1],
      shinR: [1.7, 0, 0],
      footR: [-0.7, -0.1, 0],
      rootPos: [0, -0.45, 0],
    }),
  ],
};

// ---------------------------------------------------------------------------
// 招式 1：正义铁拳（右直拳）
// ---------------------------------------------------------------------------
const punchAttack = clip("exec_punch", 0.62, [
  P({ chest: [0.05, -0.35, 0], spine: [0.03, -0.2, 0], upperArmR: [0.4, 0, -0.3], foreArmR: [-1.9, 0, 0.2], upperArmL: [-0.9, 0, 0.2], foreArmL: [-1.7, 0, -0.3], thighL: [-0.35, 0, 0.05], shinL: [0.4, 0, 0], thighR: [0.25, 0, -0.05], shinR: [0.3, 0, 0], rootPos: [0, -0.04, -0.05] }),
  P({ chest: [0.2, 0.45, 0], spine: [0.12, 0.3, 0], neck: [-0.1, -0.2, 0], head: [-0.1, -0.15, 0], upperArmR: [-1.55, 0, -0.05], foreArmR: [-0.05, 0, 0], handR: [0, 0, 0], upperArmL: [0.3, 0, 0.3], foreArmL: [-1.5, 0, 0], thighL: [-0.6, 0, 0.05], shinL: [0.7, 0, 0], thighR: [0.45, 0, -0.05], shinR: [0.2, 0, 0], rootPos: [0, -0.08, 0.35] }, [0, 0, 0], [0, 0, 0], "in"),
  P({ chest: [0.22, 0.5, 0], spine: [0.13, 0.32, 0], neck: [-0.1, -0.2, 0], head: [-0.1, -0.15, 0], upperArmR: [-1.58, 0, -0.05], foreArmR: [-0.08, 0, 0], upperArmL: [0.3, 0, 0.3], foreArmL: [-1.5, 0, 0], thighL: [-0.62, 0, 0.05], shinL: [0.72, 0, 0], thighR: [0.46, 0, -0.05], shinR: [0.22, 0, 0], rootPos: [0, -0.08, 0.36] }),
  P({ chest: [0.06, 0.0, 0], spine: [0.03, 0, 0], upperArmR: [-0.2, 0, -0.15], foreArmR: [-0.9, 0, 0], upperArmL: [-0.2, 0, 0.15], foreArmL: [-1.2, 0, 0], thighL: [-0.1, 0, 0.03], shinL: [0.15, 0, 0], thighR: [0.05, 0, -0.03], shinR: [0.1, 0, 0], rootPos: [0, 0, 0.1] }, [0, 0, 0], [0, 0, 0], "out"),
], [{ name: "whoosh", t: 0.2 }, { name: "hit", t: 0.36 }]);

const punchVictim = clip("exec_punch_v", 0.9, [
  P({ chest: [0.02, 0, 0], head: [0, 0, 0] }),
  P({ chest: [-0.5, 0.3, 0], spine: [-0.3, 0.1, 0], neck: [-0.4, 0.3, 0], head: [-0.5, 0.5, 0.2], upperArmL: [-0.6, 0, 0.9], foreArmL: [-0.5, 0, 0], upperArmR: [-0.9, 0, -0.7], foreArmR: [-0.6, 0, 0], thighL: [-0.3, 0, 0.1], shinL: [0.4, 0, 0], thighR: [0.35, 0, -0.1], shinR: [0.5, 0, 0], rootPos: [0, -0.04, -0.4], rootRot: [-0.2, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
  P({ chest: [-0.35, 0.2, 0], spine: [-0.2, 0.05, 0], neck: [-0.3, 0.2, 0], head: [-0.35, 0.4, 0.15], upperArmL: [-0.4, 0, 0.7], foreArmL: [-0.6, 0, 0], upperArmR: [-0.6, 0, -0.6], foreArmR: [-0.7, 0, 0], thighL: [-0.2, 0, 0.1], shinL: [0.3, 0, 0], thighR: [0.2, 0, -0.1], shinR: [0.4, 0, 0], rootPos: [0, -0.08, -0.75], rootRot: [-0.15, 0, 0] }),
  P({ chest: [0.15, 0, 0], spine: [0.1, 0, 0], neck: [0.2, 0, 0], head: [0.2, 0, 0], upperArmL: [0.1, 0, 0.2], foreArmL: [-0.5, 0, 0], upperArmR: [0.1, 0, -0.2], foreArmR: [-0.5, 0, 0], thighL: [-0.15, 0, 0.05], shinL: [0.25, 0, 0], thighR: [0.1, 0, -0.05], shinR: [0.2, 0, 0], rootPos: [0, -0.03, -0.8], rootRot: [0, 0, 0] }, [0, 0, 0], [0, 0, 0], "inOut"),
]);

// ---------------------------------------------------------------------------
// 招式 2：灭烟手刀（劈砍后颈/肩）
// ---------------------------------------------------------------------------
const chopAttack = clip("exec_chop", 0.7, [
  P({ chest: [-0.1, 0.2, 0], spine: [-0.05, 0.1, 0], upperArmR: [-2.6, 0, -0.3], foreArmR: [-0.5, 0, 0.2], upperArmL: [-0.5, 0, 0.25], foreArmL: [-1.4, 0, -0.2], thighL: [-0.2, 0, 0.05], shinL: [0.25, 0, 0], thighR: [0.15, 0, -0.05], shinR: [0.2, 0, 0], rootPos: [0, 0.04, 0] }),
  P({ chest: [0.35, -0.25, 0], spine: [0.2, -0.15, 0], neck: [-0.15, 0.1, 0], upperArmR: [-0.9, 0, -0.1], foreArmR: [-0.2, 0, 0], upperArmL: [0.3, 0, 0.3], foreArmL: [-1.0, 0, 0], thighL: [-0.55, 0, 0.05], shinL: [0.7, 0, 0], thighR: [0.4, 0, -0.05], shinR: [0.3, 0, 0], rootPos: [0, -0.12, 0.32] }, [0, 0, 0], [0, 0, 0], "in"),
  P({ chest: [0.38, -0.28, 0], spine: [0.22, -0.16, 0], neck: [-0.15, 0.1, 0], upperArmR: [-0.85, 0, -0.1], foreArmR: [-0.22, 0, 0], upperArmL: [0.3, 0, 0.3], foreArmL: [-1.0, 0, 0], thighL: [-0.57, 0, 0.05], shinL: [0.72, 0, 0], thighR: [0.41, 0, -0.05], shinR: [0.31, 0, 0], rootPos: [0, -0.13, 0.33] }),
  P({ chest: [0.05, 0, 0], spine: [0.03, 0, 0], upperArmR: [-0.2, 0, -0.15], foreArmR: [-0.6, 0, 0], upperArmL: [0.05, 0, 0.1], foreArmL: [-0.3, 0, 0], thighL: [-0.1, 0, 0.03], shinL: [0.15, 0, 0], thighR: [0.05, 0, -0.03], shinR: [0.1, 0, 0], rootPos: [0, 0, 0.08] }, [0, 0, 0], [0, 0, 0], "out"),
], [{ name: "whoosh", t: 0.2 }, { name: "hit", t: 0.4 }]);

const chopVictim = clip("exec_chop_v", 0.95, [
  P({ chest: [0.02, 0, 0] }),
  P({ chest: [0.55, 0, 0], spine: [0.4, 0, 0], neck: [0.5, 0, 0], head: [0.5, 0, 0], upperArmL: [-0.3, 0, 0.6], foreArmL: [-0.4, 0, 0], upperArmR: [-0.3, 0, -0.6], foreArmR: [-0.4, 0, 0], thighL: [-0.9, 0, 0.1], shinL: [1.5, 0, 0], thighR: [-0.7, 0, -0.1], shinR: [1.3, 0, 0], rootPos: [0, -0.38, -0.25], rootRot: [0.15, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
  P({ chest: [0.6, 0, 0], spine: [0.45, 0, 0], neck: [0.5, 0, 0], head: [0.55, 0, 0], upperArmL: [-0.35, 0, 0.6], foreArmL: [-0.45, 0, 0], upperArmR: [-0.35, 0, -0.6], foreArmR: [-0.45, 0, 0], thighL: [-1.1, 0, 0.1], shinL: [1.8, 0, 0], thighR: [-0.9, 0, -0.1], shinR: [1.6, 0, 0], rootPos: [0, -0.45, -0.3], rootRot: [0.2, 0, 0] }),
  P({ chest: [0.4, 0, 0], spine: [0.25, 0, 0], neck: [0.3, 0, 0], head: [0.3, 0, 0], upperArmL: [-0.5, 0, 0.2], foreArmL: [-0.7, 0, 0], upperArmR: [-0.5, 0, -0.2], foreArmR: [-0.7, 0, 0], thighL: [-1.4, 0, 0.1], shinL: [2.2, 0, 0], footL: [-0.5, 0.1, 0], thighR: [-0.2, 0, -0.1], shinR: [1.7, 0, 0], footR: [-0.7, -0.1, 0], rootPos: [0, -0.45, -0.3] }, [0, 0, 0], [0, 0, 0], "inOut"),
]);

// ---------------------------------------------------------------------------
// 招式 3：连环夺命掌（左右两连击）
// ---------------------------------------------------------------------------
const comboAttack = clip("exec_combo", 0.95, [
  P({ chest: [0.05, -0.3, 0], spine: [0.03, -0.15, 0], upperArmL: [0.4, 0, 0.3], foreArmL: [-1.8, 0, -0.2], upperArmR: [-0.8, 0, -0.2], foreArmR: [-1.6, 0, 0.3], thighL: [-0.3, 0, 0.05], shinL: [0.4, 0, 0], thighR: [0.2, 0, -0.05], shinR: [0.25, 0, 0], rootPos: [0, -0.04, -0.04] }),
  P({ chest: [0.18, -0.45, 0], spine: [0.1, -0.28, 0], neck: [-0.1, 0.2, 0], upperArmL: [-1.5, 0, 0.05], foreArmL: [-0.05, 0, 0], upperArmR: [0.2, 0, -0.3], foreArmR: [-1.6, 0, 0], thighL: [-0.55, 0, 0.05], shinL: [0.65, 0, 0], thighR: [0.4, 0, -0.05], shinR: [0.2, 0, 0], rootPos: [0, -0.07, 0.25] }, [0, 0, 0], [0, 0, 0], "in"),
  P({ chest: [0.1, 0.0, 0], spine: [0.05, 0, 0], upperArmL: [-0.6, 0, 0.2], foreArmL: [-1.5, 0, 0], upperArmR: [0.4, 0, -0.3], foreArmR: [-1.9, 0, 0.2], thighL: [-0.4, 0, 0.05], shinL: [0.5, 0, 0], thighR: [0.3, 0, -0.05], shinR: [0.25, 0, 0], rootPos: [0, -0.05, 0.28] }),
  P({ chest: [0.2, 0.5, 0], spine: [0.12, 0.3, 0], neck: [-0.1, -0.2, 0], upperArmR: [-1.55, 0, -0.05], foreArmR: [-0.05, 0, 0], upperArmL: [0.3, 0, 0.3], foreArmL: [-1.5, 0, 0], thighL: [-0.62, 0, 0.05], shinL: [0.72, 0, 0], thighR: [0.46, 0, -0.05], shinR: [0.22, 0, 0], rootPos: [0, -0.08, 0.42] }, [0, 0, 0], [0, 0, 0], "in"),
  P({ chest: [0.22, 0.52, 0], spine: [0.13, 0.32, 0], neck: [-0.1, -0.2, 0], upperArmR: [-1.58, 0, -0.05], foreArmR: [-0.08, 0, 0], upperArmL: [0.3, 0, 0.3], foreArmL: [-1.5, 0, 0], thighL: [-0.64, 0, 0.05], shinL: [0.74, 0, 0], thighR: [0.47, 0, -0.05], shinR: [0.23, 0, 0], rootPos: [0, -0.08, 0.43] }),
  P({ chest: [0.05, 0, 0], spine: [0.03, 0, 0], upperArmR: [-0.2, 0, -0.15], foreArmR: [-0.8, 0, 0], upperArmL: [-0.2, 0, 0.15], foreArmL: [-1.1, 0, 0], thighL: [-0.1, 0, 0.03], shinL: [0.15, 0, 0], thighR: [0.05, 0, -0.03], shinR: [0.1, 0, 0], rootPos: [0, 0, 0.15] }, [0, 0, 0], [0, 0, 0], "out"),
], [{ name: "whoosh", t: 0.15 }, { name: "hit", t: 0.28 }, { name: "whoosh", t: 0.48 }, { name: "hit", t: 0.62 }]);

const comboVictim = clip("exec_combo_v", 1.0, [
  P({ chest: [0.02, 0, 0] }),
  P({ chest: [-0.4, -0.35, 0], spine: [-0.25, -0.1, 0], neck: [-0.3, -0.35, 0], head: [-0.4, -0.5, -0.15], upperArmL: [-0.8, 0, 0.8], foreArmL: [-0.6, 0, 0], upperArmR: [-0.5, 0, -0.8], foreArmR: [-0.5, 0, 0], thighL: [0.25, 0, 0.1], shinL: [0.4, 0, 0], thighR: [-0.3, 0, -0.1], shinR: [0.45, 0, 0], rootPos: [0, -0.03, -0.25], rootRot: [-0.15, 0, 0.1] }, [0, 0, 0], [0, 0, 0], "out"),
  P({ chest: [-0.2, -0.1, 0], spine: [-0.1, 0, 0], neck: [-0.15, 0, 0], head: [-0.2, -0.2, 0], upperArmL: [-0.6, 0, 0.6], foreArmL: [-0.7, 0, 0], upperArmR: [-0.5, 0, -0.6], foreArmR: [-0.6, 0, 0], thighL: [0.1, 0, 0.1], shinL: [0.3, 0, 0], thighR: [-0.2, 0, -0.1], shinR: [0.35, 0, 0], rootPos: [0, -0.05, -0.35], rootRot: [-0.1, 0, 0] }),
  P({ chest: [-0.5, 0.35, 0], spine: [-0.3, 0.12, 0], neck: [-0.4, 0.35, 0], head: [-0.5, 0.55, 0.2], upperArmL: [-0.5, 0, 0.9], foreArmL: [-0.5, 0, 0], upperArmR: [-0.9, 0, -0.7], foreArmR: [-0.6, 0, 0], thighL: [-0.3, 0, 0.1], shinL: [0.4, 0, 0], thighR: [0.35, 0, -0.1], shinR: [0.5, 0, 0], rootPos: [0, -0.04, -0.7], rootRot: [-0.22, 0, -0.1] }, [0, 0, 0], [0, 0, 0], "out"),
  P({ chest: [-0.3, 0.2, 0], spine: [-0.18, 0.05, 0], neck: [-0.25, 0.2, 0], head: [-0.3, 0.4, 0.1], upperArmL: [-0.4, 0, 0.7], foreArmL: [-0.6, 0, 0], upperArmR: [-0.6, 0, -0.6], foreArmR: [-0.7, 0, 0], thighL: [-0.2, 0, 0.1], shinL: [0.3, 0, 0], thighR: [0.2, 0, -0.1], shinR: [0.4, 0, 0], rootPos: [0, -0.08, -0.95], rootRot: [-0.15, 0, 0] }),
  P({ chest: [0.2, 0, 0], spine: [0.12, 0, 0], neck: [0.25, 0, 0], head: [0.25, 0, 0], upperArmL: [0.1, 0, 0.2], foreArmL: [-0.5, 0, 0], upperArmR: [0.1, 0, -0.2], foreArmR: [-0.5, 0, 0], thighL: [-0.15, 0, 0.05], shinL: [0.25, 0, 0], thighR: [0.1, 0, -0.05], shinR: [0.2, 0, 0], rootPos: [0, -0.03, -1.0], rootRot: [0, 0, 0] }, [0, 0, 0], [0, 0, 0], "inOut"),
]);

// ---------------------------------------------------------------------------
// 招式 4：过肩摔（把烟人抡起来砸地）
// ---------------------------------------------------------------------------
const throwAttack = clip("exec_throw", 1.25, [
  P({ chest: [0.3, 0, 0], spine: [0.2, 0, 0], upperArmL: [-1.2, 0, -0.2], foreArmL: [-0.6, 0, -0.2], upperArmR: [-1.2, 0, 0.2], foreArmR: [-0.6, 0, 0.2], thighL: [-0.6, 0, 0.1], shinL: [0.9, 0, 0], thighR: [-0.5, 0, -0.1], shinR: [0.8, 0, 0], rootPos: [0, -0.2, 0.1] }),
  P({ chest: [-0.2, 0.3, 0], spine: [-0.12, 0.2, 0], neck: [-0.2, 0, 0], upperArmL: [-2.6, 0, -0.3], foreArmL: [-0.5, 0, 0], upperArmR: [-2.4, 0, 0.3], foreArmR: [-0.6, 0, 0], thighL: [-0.2, 0, 0.1], shinL: [0.3, 0, 0], thighR: [-0.1, 0, -0.1], shinR: [0.25, 0, 0], rootPos: [0, 0.02, 0.2] }, [0, 0, 0], [0, 0, 0], "back"),
  P({ chest: [0.5, 0.1, 0], spine: [0.35, 0.05, 0], neck: [0.1, 0, 0], upperArmL: [-0.9, 0, 0.1], foreArmL: [-0.4, 0, 0], upperArmR: [-0.9, 0, -0.1], foreArmR: [-0.4, 0, 0], thighL: [-0.9, 0, 0.1], shinL: [1.3, 0, 0], thighR: [-0.8, 0, -0.1], shinR: [1.2, 0, 0], rootPos: [0, -0.25, 0.35] }, [0, 0, 0], [0, 0, 0], "in"),
  P({ chest: [0.55, 0.1, 0], spine: [0.38, 0.05, 0], neck: [0.1, 0, 0], upperArmL: [-0.8, 0, 0.1], foreArmL: [-0.45, 0, 0], upperArmR: [-0.8, 0, -0.1], foreArmR: [-0.45, 0, 0], thighL: [-0.92, 0, 0.1], shinL: [1.32, 0, 0], thighR: [-0.82, 0, -0.1], shinR: [1.22, 0, 0], rootPos: [0, -0.26, 0.36] }),
  P({ chest: [0.05, 0, 0], spine: [0.03, 0, 0], neck: [0, 0, 0], upperArmL: [0.05, 0, 0.1], foreArmL: [-0.3, 0, 0], upperArmR: [0.05, 0, -0.1], foreArmR: [-0.3, 0, 0], thighL: [-0.1, 0, 0.03], shinL: [0.15, 0, 0], thighR: [0.05, 0, -0.03], shinR: [0.1, 0, 0], rootPos: [0, 0, 0.2] }, [0, 0, 0], [0, 0, 0], "out"),
], [{ name: "whoosh", t: 0.3 }, { name: "hit", t: 0.62 }]);

const throwVictim = clip("exec_throw_v", 1.2, [
  P({ chest: [0.1, 0, 0] }),
  // 被举起（倒立）
  P({ chest: [-0.3, 0, 0], spine: [-0.2, 0, 0], neck: [-0.3, 0, 0], head: [-0.3, 0, 0], upperArmL: [-0.5, 0, 1.0], foreArmL: [-0.4, 0, 0], upperArmR: [-0.5, 0, -1.0], foreArmR: [-0.4, 0, 0], thighL: [-0.8, 0, 0.2], shinL: [0.9, 0, 0], thighR: [-1.0, 0, -0.2], shinR: [1.2, 0, 0], rootPos: [0, 0.75, 0.2], rootRot: [-2.6, 0, 0] }, [0, 0, 0], [0, 0, 0], "in"),
  // 砸向地面
  P({ chest: [0.2, 0, 0], spine: [0.1, 0, 0], neck: [0.2, 0, 0], head: [0.2, 0.3, 0], upperArmL: [-0.4, 0, 1.3], foreArmL: [-0.5, 0, 0], upperArmR: [-0.3, 0, -1.3], foreArmR: [-0.7, 0, 0], thighL: [-0.5, 0, 0.3], shinL: [0.8, 0, 0], thighR: [-0.3, 0, -0.3], shinR: [0.6, 0, 0], rootPos: [0, -0.8, 0.9], rootRot: [-1.5, 0, 0] }, [0, 0, 0], [0, 0, 0], "in"),
  // 弹起
  P({ chest: [-0.1, 0, 0], spine: [-0.05, 0, 0], neck: [-0.2, 0, 0], head: [-0.2, 0.3, 0], upperArmL: [-0.9, 0, 1.2], foreArmL: [-0.5, 0, 0], upperArmR: [-0.8, 0, -1.2], foreArmR: [-0.6, 0, 0], thighL: [-0.7, 0, 0.3], shinL: [1.0, 0, 0], thighR: [-0.5, 0, -0.3], shinR: [0.8, 0, 0], rootPos: [0, -0.62, 1.0], rootRot: [-1.5, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
  P({ chest: [0.1, 0, 0], spine: [0.05, 0, 0], neck: [0.1, 0, 0], head: [0.1, 0.3, 0], upperArmL: [-0.4, 0, 1.2], foreArmL: [-0.6, 0, 0], upperArmR: [-0.2, 0, -1.3], foreArmR: [-0.9, 0, 0], thighL: [-0.3, 0, 0.25], shinL: [0.6, 0, 0], thighR: [-0.15, 0, -0.2], shinR: [0.3, 0, 0], footL: [0.4, 0.2, 0], footR: [0.4, -0.2, 0], rootPos: [0, -0.82, 1.05], rootRot: [-1.5, 0, 0] }, [0, 0, 0], [0, 0, 0], "bounce"),
]);

// ---------------------------------------------------------------------------
// 招式 5：终结技——天降正义（跃起、下砸）
// ---------------------------------------------------------------------------
const finisherAttack = clip("exec_finisher", 1.9, [
  // 蓄力下蹲
  P({ chest: [0.35, 0, 0], spine: [0.25, 0, 0], neck: [-0.3, 0, 0], head: [-0.25, 0, 0], upperArmL: [0.5, 0, 0.4], foreArmL: [-1.6, 0, 0], upperArmR: [0.5, 0, -0.4], foreArmR: [-1.6, 0, 0], thighL: [-1.0, 0, 0.12], shinL: [1.7, 0, 0], footL: [-0.6, 0.1, 0], thighR: [-1.0, 0, -0.12], shinR: [1.7, 0, 0], footR: [-0.6, -0.1, 0], rootPos: [0, -0.36, -0.1] }),
  // 起跳，空中后仰，双拳举过头顶
  P({ chest: [-0.35, 0, 0], spine: [-0.25, 0, 0], neck: [-0.2, 0, 0], head: [-0.3, 0, 0], upperArmL: [-2.9, 0, 0.2], foreArmL: [-0.9, 0, -0.3], upperArmR: [-2.9, 0, -0.2], foreArmR: [-0.9, 0, 0.3], thighL: [-0.5, 0, 0.1], shinL: [1.4, 0, 0], footL: [0.5, 0, 0], thighR: [0.2, 0, -0.1], shinR: [1.2, 0, 0], footR: [0.5, 0, 0], rootPos: [0, 1.25, 0.2] }, [0, 0, 0], [0, -0.35, 0], "out"),
  // 空中最高点，团身
  P({ chest: [0.1, 0, 0], spine: [0.05, 0, 0], neck: [0.1, 0, 0], head: [0.1, 0, 0], upperArmL: [-2.95, 0, 0.15], foreArmL: [-1.1, 0, -0.35], upperArmR: [-2.95, 0, -0.15], foreArmR: [-1.1, 0, 0.35], thighL: [-1.0, 0, 0.12], shinL: [1.7, 0, 0], footL: [0.5, 0, 0], thighR: [-0.9, 0, -0.12], shinR: [1.6, 0, 0], footR: [0.5, 0, 0], rootPos: [0, 1.5, 0.5] }, [0, 0, 0], [0, -0.5, 0]),
  // 下砸（命中）
  P({ chest: [0.6, 0, 0], spine: [0.4, 0, 0], neck: [-0.3, 0, 0], head: [-0.3, 0, 0], upperArmL: [-1.2, 0, -0.15], foreArmL: [-0.2, 0, 0], upperArmR: [-1.2, 0, 0.15], foreArmR: [-0.2, 0, 0], thighL: [-1.3, 0, 0.15], shinL: [1.9, 0, 0], footL: [-0.5, 0.1, 0], thighR: [-1.3, 0, -0.15], shinR: [1.9, 0, 0], footR: [-0.5, -0.1, 0], rootPos: [0, -0.4, 1.0] }, [0, 0, 0], [0, 0, 0], "in"),
  // 落地缓冲
  P({ chest: [0.7, 0, 0], spine: [0.45, 0, 0], neck: [-0.3, 0, 0], head: [-0.3, 0, 0], upperArmL: [-1.0, 0, -0.1], foreArmL: [-0.3, 0, 0], upperArmR: [-1.0, 0, 0.1], foreArmR: [-0.3, 0, 0], thighL: [-1.5, 0, 0.15], shinL: [2.1, 0, 0], footL: [-0.5, 0.1, 0], thighR: [-1.5, 0, -0.15], shinR: [2.1, 0, 0], footR: [-0.5, -0.1, 0], rootPos: [0, -0.5, 1.0] }, [0, 0, 0], [0, 0, 0], "bounce"),
  // 起身
  P({ chest: [0.02, 0, 0], spine: [0.0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0], upperArmL: [0.05, 0, 0.1], foreArmL: [-0.2, 0, 0], upperArmR: [0.05, 0, -0.1], foreArmR: [-0.2, 0, 0], thighL: [0, 0, 0.03], shinL: [0, 0, 0], footL: [0, 0.1, 0], thighR: [0, 0, -0.03], shinR: [0, 0, 0], footR: [0, -0.1, 0], rootPos: [0, 0, 1.0] }, [0, 0, 0], [0, 0, 0], "out"),
], [{ name: "rage", t: 0.05 }, { name: "whoosh", t: 0.55 }, { name: "hit", t: 0.68 }]);

/**
 * 终结技受击：像流星一样被击飞——斜向上冲向远处天空，翻滚着远去，
 * 然后砸回玩家面前。位移用 rootPos（相对自身朝向，-Z 为被打飞的方向）。
 */
const finisherVictim = clip("exec_finisher_v", 2.4, [
  P({ chest: [0.05, 0, 0] }),
  // 被冲击波掀翻
  P({ chest: [-0.5, 0, 0], spine: [-0.3, 0, 0], neck: [-0.4, 0, 0], head: [-0.5, 0.4, 0.2], upperArmL: [-1.2, 0, 1.1], foreArmL: [-0.5, 0, 0], upperArmR: [-1.0, 0, -1.2], foreArmR: [-0.6, 0, 0], thighL: [-0.9, 0, 0.3], shinL: [1.1, 0, 0], thighR: [-0.6, 0, -0.3], shinR: [0.9, 0, 0], rootPos: [0, 0.35, -0.5], rootRot: [-0.9, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
  // 冲天而起（流星升空）：高速翻滚，飞向远处
  P({ chest: [-0.2, 0, 0], spine: [-0.1, 0, 0], neck: [-0.3, 0, 0], head: [-0.3, 0.3, 0], upperArmL: [-2.6, 0, 0.6], foreArmL: [-0.3, 0, 0], upperArmR: [-2.4, 0, -0.7], foreArmR: [-0.4, 0, 0], thighL: [-0.5, 0, 0.35], shinL: [0.8, 0, 0], thighR: [-0.2, 0, -0.35], shinR: [0.6, 0, 0], rootPos: [0, 9.5, -9], rootRot: [-9.0, 0, 0] }, [0, 0, 0], [0, 0, 0], "linear"),
  // 抛物线顶点：已飞到远处高空
  P({ chest: [-0.1, 0, 0], spine: [-0.05, 0, 0], neck: [-0.2, 0, 0], head: [-0.2, 0.3, 0], upperArmL: [-2.4, 0, 0.8], foreArmL: [-0.4, 0, 0], upperArmR: [-2.2, 0, -0.9], foreArmR: [-0.5, 0, 0], thighL: [-0.6, 0, 0.35], shinL: [0.9, 0, 0], thighR: [-0.3, 0, -0.35], shinR: [0.7, 0, 0], rootPos: [0, 15.5, -19], rootRot: [-18.0, 0, 0] }, [0, 0, 0], [0, 0, 0], "linear"),
  // 掉头下坠（流星坠回）
  P({ chest: [0.1, 0, 0], spine: [0.05, 0, 0], neck: [0.1, 0, 0], head: [0.1, 0.3, 0], upperArmL: [-2.8, 0, 0.5], foreArmL: [-0.3, 0, 0], upperArmR: [-2.8, 0, -0.5], foreArmR: [-0.3, 0, 0], thighL: [-0.3, 0, 0.3], shinL: [0.5, 0, 0], thighR: [-0.2, 0, -0.3], shinR: [0.4, 0, 0], rootPos: [0, 7.0, -8], rootRot: [-24.0, 0, 0] }, [0, 0, 0], [0, 0, 0], "in"),
  // 砸回玩家面前
  P({ chest: [0.1, 0, 0], spine: [0.05, 0, 0], neck: [0.1, 0, 0], head: [0.1, 0.3, 0], upperArmL: [-0.4, 0, 1.2], foreArmL: [-0.6, 0, 0], upperArmR: [-0.2, 0, -1.3], foreArmR: [-0.9, 0, 0], thighL: [-0.3, 0, 0.25], shinL: [0.6, 0, 0], thighR: [-0.15, 0, -0.2], shinR: [0.3, 0, 0], footL: [0.4, 0.2, 0], footR: [0.4, -0.2, 0], rootPos: [0, -0.82, -2.8], rootRot: [-25.1, 0, 0] }, [0, 0, 0], [0, 0, 0], "in"),
  // 弹起
  P({ chest: [-0.15, 0, 0], spine: [-0.08, 0, 0], neck: [-0.25, 0, 0], head: [-0.25, 0.3, 0], upperArmL: [-1.0, 0, 1.2], foreArmL: [-0.5, 0, 0], upperArmR: [-0.9, 0, -1.2], foreArmR: [-0.6, 0, 0], thighL: [-0.8, 0, 0.3], shinL: [1.1, 0, 0], thighR: [-0.6, 0, -0.3], shinR: [0.9, 0, 0], rootPos: [0, -0.5, -2.9], rootRot: [-25.1, 0, 0] }, [0, 0, 0], [0, 0, 0], "out"),
  P({ chest: [0.1, 0, 0], spine: [0.05, 0, 0], neck: [0.1, 0, 0], head: [0.1, 0.3, 0], upperArmL: [-0.4, 0, 1.2], foreArmL: [-0.6, 0, 0], upperArmR: [-0.2, 0, -1.3], foreArmR: [-0.9, 0, 0], thighL: [-0.3, 0, 0.25], shinL: [0.6, 0, 0], thighR: [-0.15, 0, -0.2], shinR: [0.3, 0, 0], footL: [0.4, 0.2, 0], footR: [0.4, -0.2, 0], rootPos: [0, -0.82, -3.0], rootRot: [-25.1, 0, 0] }, [0, 0, 0], [0, 0, 0], "bounce"),
], [{ name: "meteor_up", t: 0.1 }, { name: "meteor_crash", t: 0.72 }]);

/** 终结技名称池（随机选一个） */
export const FINISHER_NAMES = [
  "正义铁拳",
  "无烟风暴",
  "禁烟天降",
  "清新空气斩",
  "公共场合终结技",
  "还我蓝天",
  "二手烟终结者",
  "全民监督",
];

/** 招式表（顺序即连招顺序；最后一项是终结技） */
export const MOVES: MoveDef[] = [
  {
    id: "punch",
    name: "正义铁拳",
    sfx: "砰!",
    attack: punchAttack,
    victim: punchVictim,
    hitAt: 0.36,
    knockback: 0.85,
    power: 1,
    lunge: 0.35,
  },
  {
    id: "chop",
    name: "灭烟手刀",
    sfx: "啪!",
    attack: chopAttack,
    victim: chopVictim,
    hitAt: 0.4,
    knockback: 0.35,
    power: 1.2,
    down: KNEEL,
    lunge: 0.32,
  },
  {
    id: "combo",
    name: "连环夺命掌",
    sfx: "啪啪!",
    attack: comboAttack,
    victim: comboVictim,
    hitAt: 0.28,
    knockback: 1.0,
    power: 1.4,
    lunge: 0.42,
  },
  {
    id: "throw",
    name: "过肩摔",
    sfx: "咚!!",
    attack: throwAttack,
    victim: throwVictim,
    hitAt: 0.62,
    knockback: 1.0,
    power: 1.6,
    down: DOWN,
    lunge: 0.35,
  },
  {
    id: "finisher",
    name: "天降正义",
    sfx: "轰!!!",
    attack: finisherAttack,
    victim: finisherVictim,
    hitAt: 0.68,
    knockback: 2.9,
    power: 3,
    down: DOWN,
    lunge: 1.0,
  },
];

export const DOWN_CLIP = DOWN;
export const KNEEL_CLIP = KNEEL;

// 把出招/受击/倒地动作注册到动作表：exec_<id>（玩家）与 exec_<id>_v（烟人）
registerClips({
  exec_punch: punchAttack,
  exec_punch_v: punchVictim,
  exec_chop: chopAttack,
  exec_chop_v: chopVictim,
  exec_combo: comboAttack,
  exec_combo_v: comboVictim,
  exec_throw: throwAttack,
  exec_throw_v: throwVictim,
  exec_finisher: finisherAttack,
  exec_finisher_v: finisherVictim,
  down: DOWN,
  kneel: KNEEL,
});
