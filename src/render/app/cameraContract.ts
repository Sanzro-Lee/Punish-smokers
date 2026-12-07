/**
 * 相机演出契约。
 * 游戏层每帧调用 camera.update，传入第一人称视角参数或处决演出参数；
 * 相机内部负责平滑、震屏、FOV 变化与慢镜头推拉。
 */
import type * as THREE from "three";

export interface FirstPersonView {
  /** 眼睛世界坐标 */
  x: number;
  y: number;
  z: number;
  /** 水平朝向（弧度），yaw=0 朝 +Z */
  yaw: number;
  /** 俯仰（弧度），正值抬头 */
  pitch: number;
  /** 目标视野（度） */
  fov: number;
  /** 走路时的镜头起伏（0..1） */
  bob: number;
  /** 身体倾斜（弧度） */
  roll: number;
}

export interface ExecutionView {
  /** 演出进度 0..1（由处决导演给出） */
  progress: number;
  /** 招式 id（punch/chop/combo/throw/finisher） */
  moveId: string;
  /** 命中进度 0..1（0=出招前，0..1=出招到命中，1=命中后） */
  hitPhase: number;
  /** 玩家位置（脚底） */
  px: number;
  pz: number;
  /** 烟人位置（脚底） */
  sx: number;
  sz: number;
  /** 是否终结技 */
  finisher: boolean;
  /** 慢镜头强度 0..1 */
  slowmo: number;
  /** 暴怒强度 0..1 */
  rage: number;
}

export interface CameraApi {
  camera: THREE.PerspectiveCamera;
  /** 设置第一人称视角（抓人阶段） */
  setFirstPerson(view: FirstPersonView): void;
  /** 进入处决演出（相机切到第三人称） */
  startExecution(target: ExecutionView): void;
  /** 更新处决演出相机 */
  updateExecution(target: ExecutionView): void;
  /**
   * 视线遮挡检测回调（可选）：返回从 (ax,eyeH,az) 看向 (bx,targetH,bz) 是否被场景挡住。
   * 相机用它来避开墙、柱、道具、玻璃隔断，保证处决镜头始终看得见两个人。
   */
  setOcclusionTest(fn: ((ax: number, az: number, eyeH: number, bx: number, bz: number, targetH: number) => boolean) | null): void;
  /** 退出处决演出，回到第一人称 */
  endExecution(blend?: number): void;
  /** 每帧更新（平滑、震屏、FOV） */
  update(dt: number, rawDt: number): void;
  /** 立即应用当前目标（切换模式时避免插值跳变） */
  snap(): void;
  /** 震屏（0..1） */
  shake(amount: number): void;
  /** 视角灵敏度与反转 */
  setOptions(o: { shake: number; reduceMotion: boolean }): void;
  /** 相机当前朝向（用于音效听者与投影） */
  getYaw(): number;
  resize(aspect: number): void;
}

export declare function createCameraRig(aspect: number): CameraApi;
