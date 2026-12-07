import * as THREE from "three";
import type { Appearance } from "../../render/objects/human";
import type { ActorAnim } from "../../render/objects/actorAnim";
import type { LevelDef, SpotDef, Vec2 } from "../content/levelTypes";

/** 游戏内实体：仿真层持有规则与状态，渲染层只读这些数据去摆模型。 */

export type NpcKind = "smoker" | "bystander";

export type NpcState =
  | "idle" // 站着/坐着
  | "wander" // 走动
  | "going_to_spot" // 烟人走向抽烟点
  | "smoking" // 正在抽（低头、遮挡）
  | "puffing" // 吸一口的动作中
  | "hiding" // 把烟藏起来（被发现后）
  | "pretending" // 假装没事
  | "stomping" // 踩灭烟头
  | "leaving" // 抽完离开（走向出口）
  | "fleeing" // 被识破后逃跑
  | "confronted" // 被玩家对质中（脚本控制）
  | "executed" // 被处决中（脚本控制）
  | "repented" // 认错
  | "coughing" // 被呛到
  | "waving" // 扇烟
  | "watching" // 围观
  | "pointing" // 指证
  | "reporting" // 向玩家提供证词
  | "cheering" // 叫好
  | "wronged"; // 被冤枉

export interface Npc {
  id: string;
  kind: NpcKind;
  name: string;
  desc: string;
  appearance: Appearance;
  /** 位置（脚底，XZ 平面） */
  pos: Vec2;
  /** 朝向 yaw */
  yaw: number;
  /** 目标朝向 */
  targetYaw: number;
  speed: number;
  state: NpcState;
  stateTime: number;
  /** 正在播放的动作（供渲染层） */
  action: string | null;
  /** 动作是否为循环 */
  actionLoop: boolean;
  /** 动作归一化进度 0..1 */
  actionProgress: number;
  /** 动作时长 */
  actionDuration: number;
  /** 坐下 */
  sitting: boolean;
  /** 当前行走路径 */
  path: Vec2[] | null;
  pathIndex: number;
  /** 是否需要重新寻路 */
  repath: boolean;
  /** 目的地 */
  dest: Vec2 | null;
  /** 待机变体 */
  idleVariant: number;
  /** 走路/跑步状态（供渲染层选 locomotion） */
  loco: "idle" | "walk" | "run" | "crouch" | "sit";
  /** 头部注视目标（实体 id 或 null） */
  lookTarget: string | null;
  /** 是否有香烟在手/在嘴 */
  hasCig: boolean;
  /** 烟是否点燃 */
  lit: boolean;
  /** 嘴部世界坐标（每帧由渲染层更新，仿真用） */
  mouth: THREE.Vector3;
  /** 头部世界坐标 */
  headPos: THREE.Vector3;
  /** 胸口世界坐标 */
  chestPos: THREE.Vector3;  /** 是否正在被玩家注视 */
  watched: number;

  // ---- 烟人专属 ----
  /** 警觉度 0..1，到 1 发现玩家 */
  alert: number;
  /** 已抽支数 */
  smoked: number;
  /** 还要抽几支 */
  wantSmoke: number;
  /** 当前所在抽烟点索引 */
  spotIndex: number;
  /** 抽烟点上的面朝方向 */
  spotYaw: number;
  /** 烟头落在哪（踩灭后） */
  butt: { x: number; y: number; z: number; picked: boolean; time: number } | null;
  /** 是否已被拍照取证 */
  photoLevel: number; // 0 无 1 模糊 2 清晰
  /** 是否有目击证人 */
  witnessCount: number;
  /** 是否已经被对质过（失败后不再被对质） */
  burned: boolean;
  /** 是否已被处决 */
  executed: boolean;
  /** 是否已经离开场地 */
  gone: boolean;
  /** 是否处于「死不承认」阶段 */
  denying: boolean;
  /** 颤抖强度 0..1（被证据打脸时） */
  tremble: number;
  /** 玩家对其的怀疑度（UI 显示） */
  suspicion: number;

  // ---- 路人专属 ----
  /** 咳嗽/扇烟的冷却 */
  reactCooldown: number;
  /** 是否已经向玩家提供过证词 */
  reported: boolean;
  /** 性格：0 热心 1 怕事 2 随和 */
  temper: number;
  /** 冤枉值：玩家对质过的好人 */
  accused: boolean;
  /** 是否在围观处决 */
  spectating: boolean;
  /** 叫好延迟 */
  cheerDelay: number;
  /** 连续走不动的时间（秒），用于判定「被卡住」 */
  stuckTime: number;
}

export interface Player {
  pos: Vec2;
  yaw: number;
  pitch: number;
  /** 眼睛高度 */
  eyeY: number;
  crouched: boolean;
  running: boolean;
  /** 当前速度 */
  vel: Vec2;
  /** 举起手机 */
  camera: boolean;
  zoom: number;
  /** 对焦质量 0..1 */
  focus: number;
  /** 对焦目标 id */
  focusTarget: string | null;
  /** 步态相位（脚步声/镜头起伏） */
  stepPhase: number;
  /** 玩家身体模型（处决时第三人称可见） */
  visible: boolean;
}

export interface GameStats {
  perfectPressures: number;
  perfectHits: number;
  wrongAccusations: number;
  photosTaken: number;
  witnesses: number;
  timeUsed: number;
}

export interface Bubble {
  id: string;
  speaker: "smoker" | "npc" | "player" | "system";
  name: string;
  text: string;
  /** 锚点实体 id（玩家或 NPC），由渲染层投影成屏幕坐标 */
  anchor: string;
  life: number;
  maxLife: number;
  emphasis: boolean;
  /** 在锚点上方的高度偏移（米） */
  yOffset: number;
}

export interface LevelRuntime {
  def: LevelDef;
  npcs: Npc[];
  player: Player;
  /** 剩余时间（秒），事件倒计时 */
  timeLeft: number;
  stats: GameStats;
  credibility: number;
  maxCredibility: number;
  caught: number;
  escaped: number;
}

export interface Spot extends SpotDef {
  index: number;
  occupiedBy: string | null;
}
