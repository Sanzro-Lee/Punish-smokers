/** 特效层契约：烟雾、烟头、冲击波、速度线、灰尘等。全部程序化，无外部贴图。 */
import type * as THREE from "three";

export interface FxApi {
  /** 香烟燃烧端的一缕烟（每帧调用，跟随世界坐标） */
  emberSmoke(x: number, y: number, z: number, dt: number): void;
  /** 吐出的烟团 */
  puff(x: number, y: number, z: number, dirX: number, dirZ: number, amount?: number): void;
  /** 踩灭烟头的小烟 */
  stompPuff(x: number, y: number, z: number): void;
  /** 流星尾焰（终结技被击飞时每帧调用） */
  meteorTrail(x: number, y: number, z: number, dt: number): void;
  /** 打击命中：星形火花 + 冲击环 + 烟尘 */
  impact(x: number, y: number, z: number, power: number, dirX: number, dirZ: number): void;
  /** 地面冲击波（终结技） */
  shockwave(x: number, z: number, power: number): void;
  /** 屏幕空间速度线强度 0..1（慢镜头时使用） */
  setSpeedLines(v: number): void;
  /** 相机抖动（屏幕空间） */
  shake(amount: number): void;
  /** 每帧更新；dt 为游戏时间增量，rawDt 为真实时间增量 */
  update(dt: number, rawDt: number, camera: THREE.Camera): void;
  /** 清除所有粒子 */
  clear(): void;
  /** 当前粒子数（调试用） */
  count(): number;
  dispose(): void;
}

export declare function createFx(scene: THREE.Scene, quality: "low" | "medium" | "high"): FxApi;
