import type * as THREE from "three";
import type { PropDef, PropKind } from "../../game/content/levelTypes";
import type { RenderQuality } from "../materials/materials";

/**
 * 道具契约。
 * 约定：每个道具的原点在「占地中心的地面」，局部 +Z 是道具的「正面」，
 * 局部 +X 是宽度方向，局部 +Z 是进深方向；rot 绕 Y 轴旋转。
 */

/** 道具的默认尺寸与碰撞/遮挡规则 */
export interface PropSpec {
  /** 宽度（局部 X，米） */
  w: number;
  /** 进深（局部 Z，米） */
  d: number;
  /** 高度（米） */
  h: number;
  /** 是否挡路（玩家与 NPC 不能穿过） */
  solid: boolean;
  /** 是否挡视线（玻璃、矮栏杆不挡） */
  blocksSight: boolean;
  /** 圆形占地半径（柱子、圆桌、树等）；省略则为矩形占地 */
  radius?: number;
  /** 是否可供角色坐下（长椅、候车椅、沙发、餐椅等） */
  seat?: boolean;
  /** 座位朝向（相对道具局部 +Z 的偏角，弧度），省略为 0 */
  seatYaw?: number;
}

export interface PropEnv {
  /** 已流逝时间（秒），用于屏幕闪烁、指示灯等 */
  t: number;
  /** 帧间隔 */
  dt: number;
  /** 关卡事件进度 0..1（公交车/列车进站等），未开始为 0 */
  eventProgress: number;
  /** 关卡事件是否已发生 */
  eventFired: boolean;
}

export interface PropBuild {
  /** 道具根节点（原点=占地中心地面） */
  object: THREE.Object3D;
  /** 可选：每帧调用，做道具自身动画（屏幕闪烁、列车进站等）。ctx.eventProgress/eventFired 用于事件道具 */
  update?: (env: PropEnv) => void;
}

/** 取某类道具的默认规格 */
export declare function getPropSpec(kind: PropKind): PropSpec;

/** 构建一个道具。尺寸优先用 def.w/d/h 覆盖默认规格。 */
export declare function buildProp(def: PropDef, quality: RenderQuality): PropBuild;
