import * as THREE from "three";
import {
  applyPose,
  blendPose,
  blendUpper,
  blendLower,
  copyPose,
  createPose,
  type Appearance,
  type HumanRig,
  type Pose,
} from "./human";
import {
  CLIPS,
  ease,
  poseCrouch,
  poseIdle,
  poseRun,
  poseSit,
  poseWalk,
  sampleClip,
  type Clip,
} from "./animation";

/**
 * 角色动画控制器：每个角色一个实例。
 * 层级（自下而上）：
 *   1. 基础层：idle / walk / run / crouch / sit（按 locomotion 状态与速度混合）
 *   2. 动作层：单次或循环的关键帧 clip，带淡入淡出权重；可指定全身体 / 仅上半身 / 仅下半身
 *   3. 叠加层：呼吸、看向目标（头部转向）、受击抖动
 * 约定：update(dt) 每帧调用一次，dt 为「游戏时间」增量（慢镜头时会被缩小）。
 */

export type LocoState = "idle" | "walk" | "run" | "crouch" | "sit";

export type LayerMask = "full" | "upper" | "lower";

export interface PlayOptions {
  /** 淡入时间（秒） */
  fade?: number;
  /** 淡出时间（秒） */
  fadeOut?: number;
  /** 作用部位 */
  mask?: LayerMask;
  /** 播放速度倍率 */
  speed?: number;
  /** 是否循环（省略则用 clip.loop） */
  loop?: boolean;
  /** 播放完毕后的回调（循环 clip 不会触发） */
  onDone?: () => void;
  /** 立即从头开始（否则若正在播放同一 clip 则继续） */
  restart?: boolean;
}

export interface ActorAnim {
  rig: HumanRig;
  /** 当前基础状态 */
  loco: LocoState;
  /** 移动速度（米/秒），决定 walk/run 混合与步频 */
  speed: number;
  /** 待机变体 */
  idleVariant: number;
  /** 步态相位（0..1） */
  phase: number;
  /** 每走一步触发（左右脚交替） */
  onStep: ((foot: "L" | "R") => void) | null;
  /** 播放一个动作 */
  play(name: string, opts?: PlayOptions): void;
  /**
   * 把动作定位到归一化时间 norm（0..1）并停在该处（不自动推进）。
   * 用于处决出招：招式进度由导演精确控制，保证命中帧与冲击特效对齐。
   */
  seek(name: string, norm: number, fade?: number): void;
  /** 停止当前动作 */
  stop(fade?: number): void;
  /** 是否正在播放动作 */
  isPlaying(name?: string): boolean;
  /** 当前动作名 */
  current: string | null;
  /** 每帧更新 */
  update(dt: number, t: number): void;
  /** 头部注视目标（世界坐标），null 取消 */
  lookAt: THREE.Vector3 | null;
  /** 头部注视权重 0..1 */
  lookWeight: number;
  /** 额外抖动（受击/震惊），0..1 */
  tremble: number;
  /** 上半身倾斜（看向/躲闪） */
  lean: number;
  dispose(): void;
}

interface ActiveClip {
  clip: Clip;
  time: number;
  speed: number;
  mask: LayerMask;
  loop: boolean;
  fadeIn: number;
  fadeOut: number;
  fade: number; // 当前淡入进度 0..1
  releasing: boolean;
  onDone: (() => void) | null;
  lastEventT: number;
}

const _base = createPose();
const _clipPose = createPose();
const _tmp = createPose();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();

export function createActorAnim(rig: HumanRig, idleVariant = 0): ActorAnim {
  let active: ActiveClip | null = null;
  let blendWalk = 0; // 0 idle -> 1 walk/run
  let blendRun = 0;
  let blendCrouch = 0;
  let blendSit = 0;
  let lastStepHalf = 0;
  let time = 0;

  const anim: ActorAnim = {
    rig,
    loco: "idle",
    speed: 0,
    idleVariant,
    phase: Math.random(),
    onStep: null,
    current: null,
    lookAt: null,
    lookWeight: 0,
    tremble: 0,
    lean: 0,

    play(name, opts = {}) {
      const clip = CLIPS[name];
      if (!clip) return;
      if (active && active.clip.name === name && !opts.restart && !active.releasing) {
        // 同一动作继续播放
        if (opts.onDone) active.onDone = opts.onDone;
        return;
      }
      const fadeIn = opts.fade ?? 0.15;
      active = {
        clip,
        time: 0,
        speed: opts.speed ?? 1,
        mask: opts.mask ?? "full",
        loop: opts.loop ?? clip.loop,
        fadeIn,
        fadeOut: opts.fadeOut ?? 0.2,
        fade: fadeIn > 0 ? 0 : 1,
        releasing: false,
        onDone: opts.onDone ?? null,
        lastEventT: -1,
      };
      anim.current = name;
    },

    stop(fade = 0.2) {
      if (!active) return;
      active.releasing = true;
      active.fadeOut = Math.max(0.01, fade);
    },

    seek(name, norm, fade = 0.08) {
      const clip = CLIPS[name];
      if (!clip) return;
      if (!active || active.clip.name !== name || active.releasing) {
        active = {
          clip,
          time: 0,
          speed: 0,
          mask: "full",
          loop: false,
          fadeIn: fade,
          fadeOut: 0.2,
          fade: fade > 0 ? 0 : 1,
          releasing: false,
          onDone: null,
          lastEventT: -1,
        };
        anim.current = name;
      }
      const n = Math.max(0, Math.min(1, norm));
      // 停在最后一帧之前一点点，避免触发「播放完毕」的淡出
      active.time = Math.min(clip.duration * 0.999, n * clip.duration);
    },

    isPlaying(name) {
      if (!active || active.releasing) return false;
      return name ? active.clip.name === name : true;
    },

    update(dt, t) {
      time = t;
      const dtReal = dt;

      // --- 基础层 ---
      const moving = anim.speed > 0.15;
      const targetWalk = moving && anim.loco !== "sit" ? 1 : 0;
      const targetRun = anim.loco === "run" && moving ? 1 : 0;
      const targetCrouch = anim.loco === "crouch" ? 1 : 0;
      const targetSit = anim.loco === "sit" ? 1 : 0;
      const k = 1 - Math.exp(-dtReal * 9);
      blendWalk += (targetWalk - blendWalk) * k;
      blendRun += (targetRun - blendRun) * k;
      blendCrouch += (targetCrouch - blendCrouch) * k;
      blendSit += (targetSit - blendSit) * k;

      // 步频：走 1.9Hz，跑 2.9Hz（每周期两步）
      const freq = anim.loco === "run" ? 1.45 : anim.loco === "crouch" ? 0.95 : 0.95;
      const prevPhase = anim.phase;
      if (moving) anim.phase = (anim.phase + dtReal * freq * (anim.loco === "run" ? 1.5 : 1)) % 1;
      // 脚步事件：每半个周期一次
      if (moving && anim.onStep) {
        const halfPrev = Math.floor(prevPhase * 2);
        const halfNow = Math.floor(anim.phase * 2);
        if (halfNow !== halfPrev || lastStepHalf === 0) {
          anim.onStep(halfNow % 2 === 0 ? "L" : "R");
        }
        lastStepHalf = halfNow;
      }

      poseIdle(_base, anim.phase * (moving ? 0 : 1), anim.idleVariant, time);
      if (blendWalk > 0.001) {
        poseWalk(_tmp, anim.phase, Math.min(1.25, anim.speed / 1.4));
        blendLower(_base, _tmp, blendWalk);
        blendUpper(_base, _tmp, blendWalk * 0.85);
      }
      if (blendRun > 0.001) {
        poseRun(_tmp, anim.phase);
        blendPose(_base, _tmp, blendRun);
      }
      if (blendCrouch > 0.001) {
        poseCrouch(_tmp, anim.phase, blendWalk);
        blendPose(_base, _tmp, blendCrouch);
      }
      if (blendSit > 0.001) {
        poseSit(_tmp, anim.phase, anim.idleVariant, time);
        blendPose(_base, _tmp, blendSit);
      }

      // --- 动作层 ---
      let clipWeight = 0;
      if (active) {
        const a = active;
        if (!a.releasing) {
          a.time += dtReal * a.speed;
          if (a.fade < 1) a.fade = Math.min(1, a.fade + dtReal / Math.max(0.001, a.fadeIn));
        } else {
          a.fade -= dtReal / Math.max(0.001, a.fadeOut);
          if (a.fade <= 0) {
            active = null;
            anim.current = null;
          }
        }
        if (active) {
          const dur = a.clip.duration;
          if (a.loop) {
            if (a.time >= dur) {
              a.time %= dur;
              a.lastEventT = -1;
            }
          } else if (a.time >= dur) {
            a.time = dur;
            if (!a.releasing) {
              const cb = a.onDone;
              a.releasing = true;
              a.fadeOut = a.fadeOut || 0.2;
              a.onDone = null;
              if (cb) cb();
            }
          }
          sampleClip(a.clip, a.time, _clipPose);
          const w = ease("inOut", Math.max(0, Math.min(1, a.fade)));
          clipWeight = w;
          if (a.mask === "full") blendPose(_base, _clipPose, w);
          else if (a.mask === "upper") blendUpper(_base, _clipPose, w);
          else blendLower(_base, _clipPose, w);
        }
      }

      // --- 叠加层：头部注视 ---
      if (anim.lookAt && anim.lookWeight > 0.001 && clipWeight < 0.9) {
        // 头部在角色局部空间的目标方向
        const head = rig.joints.head;
        head.getWorldPosition(_v);
        const local = rig.root.worldToLocal(_v.copy(anim.lookAt));
        const dx = local.x;
        const dz = local.z;
        const dy = local.y - (rig.eyeHeight / rig.dims.height);
        const yaw = Math.atan2(dx, dz);
        const pitch = -Math.atan2(dy, Math.hypot(dx, dz));
        const wy = THREE.MathUtils.clamp(yaw, -1.1, 1.1) * anim.lookWeight * (1 - clipWeight);
        const wp = THREE.MathUtils.clamp(pitch, -0.6, 0.6) * anim.lookWeight * (1 - clipWeight);
        _base.neck.y += wy * 0.45;
        _base.head.y += wy * 0.55;
        _base.neck.x += wp * 0.4;
        _base.head.x += wp * 0.6;
      }

      // --- 叠加层：颤抖 ---
      if (anim.tremble > 0.001) {
        const s = anim.tremble;
        const n = Math.sin(time * 61) * 0.5 + Math.sin(time * 37) * 0.5;
        _base.chest.z += n * 0.03 * s;
        _base.head.z += Math.sin(time * 53) * 0.04 * s;
        _base.upperArmL.z += n * 0.03 * s;
        _base.upperArmR.z -= n * 0.03 * s;
        _base.rootPos.x += Math.sin(time * 47) * 0.006 * s;
      }

      // --- 叠加层：倾斜 ---
      if (Math.abs(anim.lean) > 0.001) {
        _base.spine.z += anim.lean * 0.5;
        _base.chest.z += anim.lean * 0.5;
      }

      applyPose(rig, _base);
    },

    dispose() {
      active = null;
      rig.dispose();
    },
  };
  return anim;
}

/** 工具：把一个 Object3D 挂到骨骼关节上（手机、打火机等） */
export function attachToJoint(
  rig: HumanRig,
  joint: keyof HumanRig["joints"],
  obj: THREE.Object3D,
  pos: [number, number, number] = [0, 0, 0],
  rot: [number, number, number] = [0, 0, 0]
): void {
  rig.joints[joint].add(obj);
  obj.position.set(pos[0], pos[1], pos[2]);
  obj.rotation.set(rot[0], rot[1], rot[2]);
}

export { copyPose, createPose, _q as _tmpQuat, _q2 as _tmpQuat2, _e as _tmpEuler, _m as _tmpMat };
