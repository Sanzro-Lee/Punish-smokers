import * as THREE from "three";
import { boxGeo, cylGeo, sphereGeo } from "../materials/materials";

/**
 * 程序化人形角色（无外部模型）。
 * 骨骼层级（全部为 THREE.Object3D，关节在正确位置，零姿态下为标准站姿 A-pose 收拢）：
 *   root(脚底地面)
 *    └ hips(骨盆中心, y=0.95)
 *       ├ spine(腰) → chest(胸) → neck → head
 *       │                     ├ shoulderL → upperArmL → foreArmL → handL
 *       │                     └ shoulderR → upperArmR → foreArmR → handR
 *       ├ thighL → shinL → footL
 *       └ thighR → shinR → footR
 *
 * 动作系统：Pose = 各关节的欧拉角（弧度）+ 根节点位移/旋转；动作是带时长与缓动的关键帧序列，
 * 运行时用权重混合（locomotion 下半身 + 上半身覆盖）。第一/第三人称共用同一套骨架。
 */

export type JointName =
  | "hips"
  | "spine"
  | "chest"
  | "neck"
  | "head"
  | "shoulderL"
  | "upperArmL"
  | "foreArmL"
  | "handL"
  | "shoulderR"
  | "upperArmR"
  | "foreArmR"
  | "handR"
  | "thighL"
  | "shinL"
  | "footL"
  | "thighR"
  | "shinR"
  | "footR";

export const JOINTS: JointName[] = [
  "hips",
  "spine",
  "chest",
  "neck",
  "head",
  "shoulderL",
  "upperArmL",
  "foreArmL",
  "handL",
  "shoulderR",
  "upperArmR",
  "foreArmR",
  "handR",
  "thighL",
  "shinL",
  "footL",
  "thighR",
  "shinR",
  "footR",
];

export type Pose = Record<JointName, THREE.Euler> & {
  /** 根节点在角色局部空间的额外位移（米） */
  rootPos: THREE.Vector3;
  /** 根节点额外旋转 */
  rootRot: THREE.Euler;
};

/** 上半身关节（用于上半身动作覆盖） */
export const UPPER_JOINTS: JointName[] = [
  "spine",
  "chest",
  "neck",
  "head",
  "shoulderL",
  "upperArmL",
  "foreArmL",
  "handL",
  "shoulderR",
  "upperArmR",
  "foreArmR",
  "handR",
];

export interface Appearance {
  /** 是否男性（决定体型与可选配件） */
  male: boolean;
  /** 身高倍率 0.92~1.08 */
  height: number;
  /** 体型胖瘦 0.85~1.25 */
  build: number;
  skin: string;
  hair: string;
  hairStyle: number; // 0 短发 1 寸头 2 偏分 3 秃顶 4 长发(女)
  shirt: string;
  /** 外套/西装（可选） */
  jacket: string | null;
  /** 背心/马甲（可选） */
  vest: string | null;
  pants: string;
  shoes: string;
  /** 领带颜色（可选） */
  tie: string | null;
  glasses: boolean;
  hat: string | null; // 帽子颜色；null 不戴
  hatStyle: number; // 0 鸭舌帽 1 礼帽 2 毛线帽
  beard: boolean;
  /** 是否烟人（会创建香烟挂点） */
  smoker: boolean;
  /** 玩家角色（默认外观） */
  isPlayer?: boolean;
}

export function makeAppearance(): Appearance {
  return {
    male: true,
    height: 1,
    build: 1,
    skin: "#e8b996",
    hair: "#2a211c",
    hairStyle: 0,
    shirt: "#3f6fb5",
    jacket: null,
    vest: null,
    pants: "#2b2f3a",
    shoes: "#1d1d20",
    tie: null,
    glasses: false,
    hat: null,
    hatStyle: 0,
    beard: false,
    smoker: false,
  };
}

/** 关节静止位置（相对父关节，米）。身高 1.75m 基准。 */
const REST: Record<JointName, [number, number, number]> = {
  hips: [0, 0.95, 0],
  spine: [0, 0.1, 0],
  chest: [0, 0.17, 0],
  neck: [0, 0.27, 0],
  head: [0, 0.09, 0],
  shoulderL: [0.19, 0.2, 0],
  upperArmL: [0.03, 0, 0],
  foreArmL: [0, -0.29, 0],
  handL: [0, -0.26, 0],
  shoulderR: [-0.19, 0.2, 0],
  upperArmR: [-0.03, 0, 0],
  foreArmR: [0, -0.29, 0],
  handR: [0, -0.26, 0],
  thighL: [0.095, -0.04, 0],
  shinL: [0, -0.44, 0],
  footL: [0, -0.43, 0],
  thighR: [-0.095, -0.04, 0],
  shinR: [0, -0.44, 0],
  footR: [0, -0.43, 0],
};

const PARENT: Record<JointName, JointName | null> = {
  hips: null,
  spine: "hips",
  chest: "spine",
  neck: "chest",
  head: "neck",
  shoulderL: "chest",
  upperArmL: "shoulderL",
  foreArmL: "upperArmL",
  handL: "foreArmL",
  shoulderR: "chest",
  upperArmR: "shoulderR",
  foreArmR: "upperArmR",
  handR: "foreArmR",
  thighL: "hips",
  shinL: "thighL",
  footL: "shinL",
  thighR: "hips",
  shinR: "thighR",
  footR: "shinR",
};

/** 骨架尺寸（基于身高与体型） */
export interface RigDims {
  height: number;
  build: number;
  male: boolean;
}

export function createPose(): Pose {
  const p = {} as Pose;
  for (const j of JOINTS) p[j] = new THREE.Euler(0, 0, 0);
  p.rootPos = new THREE.Vector3();
  p.rootRot = new THREE.Euler();
  return p;
}

export function copyPose(dst: Pose, src: Pose): Pose {
  for (const j of JOINTS) dst[j].copy(src[j]);
  dst.rootPos.copy(src.rootPos);
  dst.rootRot.copy(src.rootRot);
  return dst;
}

/** 按权重把 src 混到 dst 上（逐关节四元数 slerp，避免欧拉角混合产生奇异） */
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();

export function blendPose(dst: Pose, src: Pose, w: number): void {
  if (w <= 0) return;
  if (w >= 1) {
    copyPose(dst, src);
    return;
  }
  for (const j of JOINTS) {
    _qa.setFromEuler(dst[j]);
    _qb.setFromEuler(src[j]);
    _qa.slerp(_qb, w);
    dst[j].setFromQuaternion(_qa);
  }
  dst.rootPos.lerp(src.rootPos, w);
  dst.rootRot.set(
    dst.rootRot.x + (src.rootRot.x - dst.rootRot.x) * w,
    dst.rootRot.y + (src.rootRot.y - dst.rootRot.y) * w,
    dst.rootRot.z + (src.rootRot.z - dst.rootRot.z) * w
  );
}

/** 只混合上半身 */
export function blendUpper(dst: Pose, src: Pose, w: number): void {
  if (w <= 0) return;
  for (const j of UPPER_JOINTS) {
    _qa.setFromEuler(dst[j]);
    _qb.setFromEuler(src[j]);
    _qa.slerp(_qb, w);
    dst[j].setFromQuaternion(_qa);
  }
}

/** 只混合下半身（含 hips / root） */
export function blendLower(dst: Pose, src: Pose, w: number): void {
  if (w <= 0) return;
  const lower: JointName[] = ["hips", "thighL", "shinL", "footL", "thighR", "shinR", "footR"];
  for (const j of lower) {
    _qa.setFromEuler(dst[j]);
    _qb.setFromEuler(src[j]);
    _qa.slerp(_qb, w);
    dst[j].setFromQuaternion(_qa);
  }
  dst.rootPos.lerp(src.rootPos, w);
}

/** 把 pose 写入骨架 */
export function applyPose(rig: HumanRig, pose: Pose): void {
  const j = rig.joints;
  for (const name of JOINTS) j[name].rotation.copy(pose[name]);
  rig.body.position.copy(pose.rootPos);
  rig.body.rotation.copy(pose.rootRot);
}

// ---------------------------------------------------------------------------
// 人形网格构建
// ---------------------------------------------------------------------------

export interface HumanRig {
  /** 根节点：位置=脚底，rotation.y=朝向 */
  root: THREE.Group;
  /** body 节点承载 rootPos/rootRot（根部位移动画） */
  body: THREE.Group;
  joints: Record<JointName, THREE.Object3D>;
  appearance: Appearance;
  dims: RigDims;
  /** 右手香烟（烟人才有） */
  cigarette: THREE.Group | null;
  /** 香烟燃烧端的火光 */
  ember: THREE.Mesh | null;
  /** 香烟挂点（嘴部） */
  mouthAnchor: THREE.Object3D;
  /** 眼睛高度（世界）用于视线判定 */
  eyeHeight: number;
  /** 所有网格（用于设置阴影/可见性） */
  meshes: THREE.Mesh[];
  /** 嘴部世界坐标（调用 updateWorld 后有效） */
  getMouthWorld(target: THREE.Vector3): THREE.Vector3;
  /** 右手世界坐标 */
  getHandWorld(side: "L" | "R", target: THREE.Vector3): THREE.Vector3;
  /** 头部世界坐标 */
  getHeadWorld(target: THREE.Vector3): THREE.Vector3;
  /** 胸口世界坐标 */
  getChestWorld(target: THREE.Vector3): THREE.Vector3;
  /** 释放非共享几何体（外观相关的独立几何体） */
  dispose(): void;
}

const SKIN_TONES = ["#f1c9a5", "#e8b996", "#d9a47c", "#c68e68", "#a9744f", "#8a5a3c"];
const HAIR_TONES = ["#1c1714", "#2a211c", "#3b2a1e", "#4a3526", "#6b6b6b", "#8c8c8c"];
const SHIRT_TONES = ["#3f6fb5", "#4a7c59", "#b5533c", "#7a5aa6", "#c9a23f", "#3a3f4b", "#d9d4c7", "#2f8f9d", "#b5466e", "#5c6b73"];
const JACKET_TONES = ["#2b3440", "#3a2f2a", "#4b5d3b", "#6d5a3a", "#1f2937", "#7b2d26"];
const PANTS_TONES = ["#2b2f3a", "#3b3b3b", "#4a4034", "#1f2a44", "#5a5f66", "#2e3b2e"];
const SHOE_TONES = ["#1d1d20", "#3a2a1e", "#5c5c5c", "#f0f0f0"];

function pick<T>(arr: T[], r: () => number): T {
  return arr[Math.floor(r() * arr.length) % arr.length];
}

function rand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s = s >>> 0;
    return s / 4294967296;
  };
}

/** 随机生成一个路人外观 */
export function randomAppearance(seed: number, male: boolean): Appearance {
  const r = rand(seed);
  const a = makeAppearance();
  a.male = male;
  a.height = male ? 0.95 + r() * 0.13 : 0.88 + r() * 0.12;
  a.build = 0.88 + r() * 0.36;
  a.skin = pick(SKIN_TONES, r);
  a.hair = pick(HAIR_TONES, r);
  a.hairStyle = male ? (r() < 0.15 ? 3 : Math.floor(r() * 3)) : 4;
  a.shirt = pick(SHIRT_TONES, r);
  const j = r();
  a.jacket = j < 0.35 ? pick(JACKET_TONES, r) : null;
  a.vest = !a.jacket && r() < 0.12 ? pick(JACKET_TONES, r) : null;
  a.pants = male ? pick(PANTS_TONES, r) : r() < 0.4 ? pick(SHIRT_TONES, r) : pick(PANTS_TONES, r);
  a.shoes = pick(SHOE_TONES, r);
  a.tie = a.jacket && r() < 0.5 ? pick(["#8b1e24", "#1e3a8b", "#2f5d3a", "#4a4a4a"], r) : null;
  a.glasses = r() < 0.3;
  a.hat = r() < 0.12 ? pick(["#2b2b2b", "#7a2e2e", "#3b4a6b"], r) : null;
  a.hatStyle = Math.floor(r() * 3);
  a.beard = male && r() < 0.25;
  a.smoker = false;
  return a;
}

/** 烟人外观：男性，偏向夹克/帽子等"遮掩"造型 */
export function smokerAppearance(seed: number): Appearance {
  const a = randomAppearance(seed, true);
  const r = rand(seed * 7 + 3);
  a.hairStyle = Math.floor(r() * 3);
  if (!a.jacket && r() < 0.6) a.jacket = pick(JACKET_TONES, r);
  a.hat = r() < 0.35 ? pick(["#2b2b2b", "#3b3b3b", "#5a4a3a"], r) : null;
  a.glasses = r() < 0.35;
  a.smoker = true;
  return a;
}

/** 玩家外观：醒目的黄黑执法风衣 */
export function playerAppearance(): Appearance {
  const a = makeAppearance();
  a.male = true;
  a.height = 1.03;
  a.build = 1.12;
  a.skin = "#e8b996";
  a.hair = "#1c1714";
  a.hairStyle = 0;
  a.shirt = "#f2f2f2";
  a.jacket = "#f0b90b";
  a.pants = "#1c1f24";
  a.shoes = "#111111";
  a.tie = "#1c1f24";
  a.isPlayer = true;
  return a;
}

/** 把外观描述成一句中文短描述（用于指证与 UI） */
export function describeAppearance(a: Appearance): string {
  const parts: string[] = [];
  if (a.jacket) parts.push(colorName(a.jacket) + "外套");
  else if (a.vest) parts.push(colorName(a.vest) + "马甲");
  else parts.push(colorName(a.shirt) + "上衣");
  if (a.tie) parts.push("打领带");
  if (a.hat) parts.push(a.hatStyle === 0 ? "戴鸭舌帽" : a.hatStyle === 1 ? "戴礼帽" : "戴毛线帽");
  if (a.glasses) parts.push("戴眼镜");
  if (a.beard) parts.push("络腮胡");
  if (a.hairStyle === 3) parts.push("秃顶");
  if (a.build > 1.14) parts.push("身材发福");
  else if (a.build < 0.94) parts.push("瘦高");
  return parts.join("、");
}

/** 取颜色的中文名（近似） */
export function colorName(hex: string): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const { h, s, l } = hsl;
  if (l < 0.14) return "黑色";
  if (l > 0.9) return "白色";
  if (s < 0.12) return l > 0.6 ? "浅灰" : l > 0.35 ? "灰色" : "深灰";
  if (h < 15 || h >= 345) return "红色";
  if (h < 40) return l > 0.6 ? "橙色" : "棕色";
  if (h < 65) return l > 0.6 ? "黄色" : "土黄";
  if (h < 160) return "绿色";
  if (h < 200) return "青色";
  if (h < 250) return "蓝色";
  if (h < 300) return "紫色";
  return "粉色";
}

function part(
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  parent: THREE.Object3D,
  meshes: THREE.Mesh[]
): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  parent.add(m);
  meshes.push(m);
  return m;
}

/**
 * 构建一个完整的人形角色。
 * 所有材质由调用方提供（材质工厂），以便统一缓存与阴影策略。
 */
export type MaterialFactory = (color: string, kind: "cloth" | "skin" | "hair" | "shoe" | "metal" | "glow") => THREE.Material;

export function createHuman(a: Appearance, makeMat: MaterialFactory): HumanRig {
  const dims: RigDims = { height: a.height, build: a.build, male: a.male };
  const s = a.height;
  const b = a.build;
  const sh = a.male ? 1 : 0.9; // 肩宽
  const hipW = a.male ? 1 : 1.06;

  const root = new THREE.Group();
  root.name = "human";
  const body = new THREE.Group();
  body.name = "body";
  root.add(body);
  root.scale.setScalar(s);

  const joints = {} as Record<JointName, THREE.Object3D>;
  const meshes: THREE.Mesh[] = [];

  for (const name of JOINTS) {
    const o = new THREE.Object3D();
    o.name = name;
    joints[name] = o;
    const parent = PARENT[name];
    if (parent) {
      joints[parent].add(o);
      const r = REST[name];
      o.position.set(r[0] * (name.startsWith("shoulder") ? sh : name.startsWith("thigh") ? hipW : 1), r[1], r[2]);
    } else {
      body.add(o);
      o.position.set(0, REST.hips[1], 0);
    }
  }

  const skin = makeMat(a.skin, "skin");
  const hair = makeMat(a.hair, "hair");
  const shirt = makeMat(a.shirt, "cloth");
  const jacket = a.jacket ? makeMat(a.jacket, "cloth") : null;
  const vest = a.vest ? makeMat(a.vest, "cloth") : null;
  const pants = makeMat(a.pants, "cloth");
  const shoes = makeMat(a.shoes, "shoe");
  const outer = jacket ?? vest;
  const torsoMat = outer ?? shirt;

  // --- 骨盆 ---
  const pelvisW = 0.32 * b * hipW;
  part(boxGeo(pelvisW, 0.2, 0.2 * b), pants, 0, 0.0, 0, joints.hips, meshes);
  // 腰带
  part(boxGeo(pelvisW + 0.01, 0.035, 0.21 * b), makeMat("#1a1a1a", "shoe"), 0, 0.09, 0, joints.hips, meshes);

  // --- 躯干（下腰 + 胸）---
  const waistW = 0.3 * b * sh;
  const chestW = 0.38 * b * sh;
  const chestD = 0.22 * b;
  part(boxGeo(waistW, 0.2, chestD * 0.92), torsoMat, 0, 0.08, 0, joints.spine, meshes);
  part(boxGeo(chestW, 0.3, chestD), torsoMat, 0, 0.13, 0, joints.chest, meshes);
  // 肩部斜方肌过渡
  part(boxGeo(chestW * 0.7, 0.06, chestD * 0.9), torsoMat, 0, 0.29, 0, joints.chest, meshes);
  if (a.male) {
    part(boxGeo(chestW * 0.92, 0.16, 0.03), torsoMat, 0, 0.18, chestD / 2 + 0.005, joints.chest, meshes);
  } else {
    part(boxGeo(chestW * 0.8, 0.13, 0.06), torsoMat, 0, 0.16, chestD / 2 + 0.02, joints.chest, meshes);
  }

  // 外套：前襟敞开露出衬衫
  if (jacket) {
    const lapel = makeMat(a.shirt, "cloth");
    part(boxGeo(chestW * 0.34, 0.3, 0.012), lapel, 0, 0.13, chestD / 2 + 0.022, joints.chest, meshes);
    if (a.tie) {
      const tie = makeMat(a.tie, "cloth");
      part(boxGeo(0.045, 0.26, 0.014), tie, 0, 0.13, chestD / 2 + 0.03, joints.chest, meshes);
      part(boxGeo(0.06, 0.05, 0.016), tie, 0, 0.27, chestD / 2 + 0.03, joints.chest, meshes);
    }
    // 衣领
    const collar = makeMat(a.jacket ?? a.shirt, "cloth");
    part(boxGeo(0.1, 0.05, 0.03), collar, 0.09 * sh, 0.3, chestD / 2 - 0.02, joints.chest, meshes).rotation.z = -0.35;
    part(boxGeo(0.1, 0.05, 0.03), collar, -0.09 * sh, 0.3, chestD / 2 - 0.02, joints.chest, meshes).rotation.z = 0.35;
  } else if (a.tie) {
    const tie = makeMat(a.tie, "cloth");
    part(boxGeo(0.045, 0.26, 0.014), tie, 0, 0.13, chestD / 2 + 0.012, joints.chest, meshes);
  }
  // 衬衫领口（无外套时）
  if (!outer) {
    part(boxGeo(0.16, 0.04, 0.02), shirt, 0, 0.28, chestD / 2 - 0.01, joints.chest, meshes);
  }

  // --- 颈与头 ---
  part(cylGeo(0.05, 0.058, 0.1, 10), skin, 0, 0.03, 0, joints.neck, meshes);
  const headR = 0.105;
  const head = part(sphereGeo(headR, 16, 12), skin, 0, 0.1, 0.005, joints.head, meshes);
  head.scale.set(0.92, 1.08, 0.98);
  // 耳朵
  part(boxGeo(0.02, 0.05, 0.03), skin, 0.095, 0.1, 0, joints.head, meshes);
  part(boxGeo(0.02, 0.05, 0.03), skin, -0.095, 0.1, 0, joints.head, meshes);
  // 鼻子
  part(boxGeo(0.026, 0.04, 0.035), skin, 0, 0.085, 0.105, joints.head, meshes);
  // 眼睛（眼白+瞳孔）
  const white = makeMat("#ffffff", "cloth");
  const pupil = makeMat("#1a1a1a", "hair");
  for (const sx of [1, -1]) {
    part(boxGeo(0.034, 0.018, 0.01), white, 0.04 * sx, 0.115, 0.096, joints.head, meshes);
    part(boxGeo(0.014, 0.016, 0.012), pupil, 0.04 * sx, 0.115, 0.099, joints.head, meshes);
    // 眉毛
    part(boxGeo(0.04, 0.008, 0.012), hair, 0.04 * sx, 0.137, 0.098, joints.head, meshes);
  }
  // 嘴
  const mouthMat = makeMat("#8a4a3a", "skin");
  part(boxGeo(0.045, 0.01, 0.012), mouthMat, 0, 0.048, 0.098, joints.head, meshes);

  // 头发
  const hairParts = buildHair(a, hair, joints.head, meshes);

  // 胡子
  if (a.beard) {
    part(boxGeo(0.13, 0.06, 0.03), hair, 0, 0.03, 0.085, joints.head, meshes);
    part(boxGeo(0.05, 0.02, 0.02), hair, 0, 0.066, 0.1, joints.head, meshes);
  }

  // 眼镜
  if (a.glasses) {
    const frame = makeMat("#161616", "metal");
    for (const sx of [1, -1]) {
      const ring = part(boxGeo(0.05, 0.036, 0.008), frame, 0.04 * sx, 0.115, 0.108, joints.head, meshes);
      ring.scale.set(1, 1, 1);
      part(boxGeo(0.036, 0.022, 0.01), makeMat("#9fd3e6", "metal"), 0.04 * sx, 0.115, 0.111, joints.head, meshes);
      part(boxGeo(0.006, 0.008, 0.09), frame, 0.098 * sx, 0.118, 0.06, joints.head, meshes);
    }
    part(boxGeo(0.03, 0.006, 0.008), frame, 0, 0.12, 0.11, joints.head, meshes);
  }

  // 帽子
  if (a.hat) {
    const hm = makeMat(a.hat, "cloth");
    if (a.hatStyle === 0) {
      // 鸭舌帽
      part(cylGeo(0.112, 0.116, 0.07, 14), hm, 0, 0.2, 0, joints.head, meshes);
      part(boxGeo(0.16, 0.012, 0.1), hm, 0, 0.172, 0.13, joints.head, meshes);
    } else if (a.hatStyle === 1) {
      // 礼帽
      part(cylGeo(0.105, 0.11, 0.1, 14), hm, 0, 0.22, 0, joints.head, meshes);
      part(cylGeo(0.17, 0.17, 0.012, 16), hm, 0, 0.172, 0, joints.head, meshes);
      part(cylGeo(0.112, 0.112, 0.025, 14), makeMat("#1a1a1a", "cloth"), 0, 0.185, 0, joints.head, meshes);
    } else {
      // 毛线帽
      part(sphereGeo(0.118, 14, 10), hm, 0, 0.165, 0, joints.head, meshes).scale.set(1, 0.75, 1);
      part(cylGeo(0.118, 0.118, 0.035, 14), hm, 0, 0.15, 0, joints.head, meshes);
    }
  }

  // --- 手臂 ---
  const armW = 0.085 * (0.85 + b * 0.2);
  const sleeveMat = outer ?? shirt;
  for (const side of ["L", "R"] as const) {
    const sx = side === "L" ? 1 : -1;
    const sh2 = joints[`shoulder${side}`];
    const ua = joints[`upperArm${side}`];
    const fa = joints[`foreArm${side}`];
    const hd = joints[`hand${side}`];
    // 肩球
    part(sphereGeo(armW * 0.72, 10, 8), sleeveMat, 0, 0, 0, sh2, meshes);
    part(boxGeo(armW, 0.3, armW), sleeveMat, 0, -0.14, 0, ua, meshes);
    part(boxGeo(armW * 0.9, 0.26, armW * 0.9), sleeveMat, 0, -0.13, 0, fa, meshes);
    // 袖口
    part(boxGeo(armW * 0.95, 0.025, armW * 0.95), jacket ? shirt : sleeveMat, 0, -0.25, 0, fa, meshes);
    // 手
    part(boxGeo(0.07, 0.1, 0.035), skin, 0, -0.05, 0, hd, meshes);
    // 拇指
    part(boxGeo(0.02, 0.045, 0.025), skin, -0.03 * sx, -0.035, 0.025, hd, meshes);
  }

  // --- 腿 ---
  const legW = 0.125 * (0.85 + b * 0.2);
  for (const side of ["L", "R"] as const) {
    const th = joints[`thigh${side}`];
    const shn = joints[`shin${side}`];
    const ft = joints[`foot${side}`];
    part(boxGeo(legW, 0.46, legW), pants, 0, -0.22, 0, th, meshes);
    part(boxGeo(legW * 0.85, 0.42, legW * 0.85), pants, 0, -0.21, 0, shn, meshes);
    part(boxGeo(0.1, 0.07, 0.25), shoes, 0, -0.035, 0.045, ft, meshes);
    part(boxGeo(0.1, 0.02, 0.26), makeMat("#111111", "shoe"), 0, -0.075, 0.045, ft, meshes);
  }

  // 嘴部挂点（香烟抽的时候挂这里）
  const mouthAnchor = new THREE.Object3D();
  mouthAnchor.position.set(0, 0.048, 0.11);
  joints.head.add(mouthAnchor);

  // 香烟
  let cigarette: THREE.Group | null = null;
  let ember: THREE.Mesh | null = null;
  if (a.smoker) {
    cigarette = new THREE.Group();
    cigarette.name = "cigarette";
    const paper = part(cylGeo(0.0045, 0.0045, 0.075, 6), makeMat("#f5f2ea", "cloth"), 0, 0, 0.0375, cigarette, meshes);
    paper.rotation.x = Math.PI / 2;
    const filter = part(cylGeo(0.0048, 0.0048, 0.022, 6), makeMat("#d98a3c", "cloth"), 0, 0, 0.011, cigarette, meshes);
    filter.rotation.x = Math.PI / 2;
    ember = part(cylGeo(0.005, 0.005, 0.008, 6), makeMat("#ff5a1f", "glow"), 0, 0, 0.078, cigarette, meshes);
    ember.rotation.x = Math.PI / 2;
    cigarette.visible = false;
    mouthAnchor.add(cigarette);
  }

  const eyeHeight = (REST.hips[1] + REST.spine[1] + REST.chest[1] + REST.neck[1] + REST.head[1] + 0.115) * s;

  const rig: HumanRig = {
    root,
    body,
    joints,
    appearance: a,
    dims,
    cigarette,
    ember,
    mouthAnchor,
    eyeHeight,
    meshes,
    getMouthWorld(target: THREE.Vector3) {
      return mouthAnchor.getWorldPosition(target);
    },
    getHandWorld(side, target) {
      return joints[`hand${side}`].getWorldPosition(target);
    },
    getHeadWorld(target) {
      return joints.head.getWorldPosition(target);
    },
    getChestWorld(target) {
      return joints.chest.getWorldPosition(target);
    },
    dispose() {
      for (const m of meshes) {
        if (m.geometry !== undefined && !m.geometry.userData.shared) {
          // 共享几何体由 materials.ts 的缓存统一释放，这里只释放本角色独有的
        }
      }
      void hairParts;
    },
  };
  return rig;
}

function buildHair(a: Appearance, hair: THREE.Material, head: THREE.Object3D, meshes: THREE.Mesh[]): number {
  switch (a.hairStyle) {
    case 0: {
      // 短发：头顶盖 + 后脑 + 鬓角
      const top = part(sphereGeo(0.112, 14, 10), hair, 0, 0.125, -0.008, head, meshes);
      top.scale.set(0.96, 0.86, 1.02);
      part(boxGeo(0.19, 0.09, 0.05), hair, 0, 0.1, -0.085, head, meshes);
      part(boxGeo(0.012, 0.07, 0.06), hair, 0.098, 0.14, 0.0, head, meshes);
      part(boxGeo(0.012, 0.07, 0.06), hair, -0.098, 0.14, 0.0, head, meshes);
      return 3;
    }
    case 1: {
      // 寸头
      const top = part(sphereGeo(0.108, 14, 10), hair, 0, 0.128, -0.004, head, meshes);
      top.scale.set(0.95, 0.82, 1.0);
      return 1;
    }
    case 2: {
      // 偏分
      const top = part(sphereGeo(0.113, 14, 10), hair, 0, 0.128, -0.006, head, meshes);
      top.scale.set(0.97, 0.88, 1.03);
      const fringe = part(boxGeo(0.12, 0.03, 0.05), hair, 0.03, 0.185, 0.075, head, meshes);
      fringe.rotation.z = -0.25;
      part(boxGeo(0.19, 0.08, 0.05), hair, 0, 0.1, -0.088, head, meshes);
      return 3;
    }
    case 3: {
      // 秃顶：只剩两侧与后脑
      part(boxGeo(0.2, 0.05, 0.05), hair, 0, 0.08, -0.085, head, meshes);
      part(boxGeo(0.012, 0.05, 0.07), hair, 0.099, 0.1, -0.01, head, meshes);
      part(boxGeo(0.012, 0.05, 0.07), hair, -0.099, 0.1, -0.01, head, meshes);
      return 3;
    }
    default: {
      // 长发
      const top = part(sphereGeo(0.116, 14, 10), hair, 0, 0.126, -0.008, head, meshes);
      top.scale.set(0.98, 0.9, 1.04);
      part(boxGeo(0.21, 0.24, 0.05), hair, 0, 0.0, -0.09, head, meshes);
      part(boxGeo(0.03, 0.2, 0.08), hair, 0.103, 0.02, -0.02, head, meshes);
      part(boxGeo(0.03, 0.2, 0.08), hair, -0.103, 0.02, -0.02, head, meshes);
      return 4;
    }
  }
}
