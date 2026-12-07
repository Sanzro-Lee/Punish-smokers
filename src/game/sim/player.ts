import type { Collider, LevelDef, Vec2 } from "../content/levelTypes";
import type { Npc, Player } from "../sim/entities";
import { clampToBounds, resolveCircle } from "../sim/collision";
import type { InputApi } from "../input/input";

/**
 * 第一人称玩家控制器：移动、视角、蹲伏、奔跑、举起手机与变焦。
 * 只改 Player 状态；渲染层根据 Player 摆相机。
 */

export const PLAYER = {
  radius: 0.32,
  walkSpeed: 2.6,
  runSpeed: 5.0,
  crouchSpeed: 1.35,
  eyeStand: 1.66,
  eyeCrouch: 1.02,
  /** 举手机时移动减速倍率 */
  aimSlow: 0.55,
  pitchLimit: 1.35,
  /** 举手机移动时的灵敏度倍率 */
  aimLookSlow: 0.6,
  zoomMin: 1,
  zoomMax: 4,
  /** 对焦所需时间（秒），距离越远越久 */
  focusTime: 0.55,
};

export function createPlayer(x: number, z: number, yaw: number): Player {
  return {
    pos: { x, z },
    yaw,
    pitch: 0,
    eyeY: PLAYER.eyeStand,
    crouched: false,
    running: false,
    vel: { x: 0, z: 0 },
    camera: false,
    zoom: 1,
    focus: 0,
    focusTarget: null,
    stepPhase: 0,
    visible: true,
  };
}

export interface PlayerUpdateResult {
  /** 本帧是否走了一步（触发脚步声） */
  stepped: boolean;
  running: boolean;
}

export function updatePlayer(
  p: Player,
  input: InputApi,
  dt: number,
  def: LevelDef,
  colliders: Collider[],
  npcs: Npc[],
  canMove: boolean
): PlayerUpdateResult {
  const s = input.state;
  const res: PlayerUpdateResult = { stepped: false, running: false };

  // 视角
  if (canMove) {
    const lookK = p.camera ? PLAYER.aimLookSlow : 1;
    p.yaw -= s.lookX * lookK;
    p.pitch -= s.lookY * lookK;
    if (p.pitch > PLAYER.pitchLimit) p.pitch = PLAYER.pitchLimit;
    if (p.pitch < -PLAYER.pitchLimit) p.pitch = -PLAYER.pitchLimit;
  }

  // 蹲伏切换
  if (canMove && s.pressed.has("crouch")) {
    p.crouched = !p.crouched;
  }

  // 举手机：键鼠/手柄按住；触屏是切换（由输入层把 touchHeld.camera 保持为开/关）
  const wantCamera = canMove && s.held.camera;
  if (wantCamera !== p.camera) {
    p.camera = wantCamera;
    if (!wantCamera) {
      p.zoom = 1;
      p.focus = 0;
      p.focusTarget = null;
    }
  }

  // 变焦
  if (p.camera) {
    const z = s.zoomDelta !== 0 ? -s.zoomDelta * 0.35 : 0;
    if (z !== 0) p.zoom = Math.max(PLAYER.zoomMin, Math.min(PLAYER.zoomMax, p.zoom + z));
    if (s.pressed.has("zoom_in")) p.zoom = Math.min(PLAYER.zoomMax, p.zoom + 0.5);
    if (s.pressed.has("zoom_out")) p.zoom = Math.max(PLAYER.zoomMin, p.zoom - 0.5);
  }

  // 移动
  let mx = 0;
  let mz = 0;
  if (canMove) {
    // 角色朝向 yaw=0 朝 +Z；前进方向 = (sin yaw, cos yaw)
    // 右手方向：Three.js 相机朝 -Z 时 +X 在右；相机绕 Y 转 yaw+π 后，
    // 屏幕右侧 = (-cos yaw, sin yaw)
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    const rx = -Math.cos(p.yaw);
    const rz = Math.sin(p.yaw);
    mx = fx * s.moveY + rx * s.moveX;
    mz = fz * s.moveY + rz * s.moveX;
  }
  const mag = Math.hypot(mx, mz);
  p.running = canMove && s.held.run && !p.crouched && !p.camera && mag > 0.1;
  let speed = p.crouched ? PLAYER.crouchSpeed : p.running ? PLAYER.runSpeed : PLAYER.walkSpeed;
  if (p.camera) speed *= PLAYER.aimSlow;
  if (mag > 1) {
    mx /= mag;
    mz /= mag;
  }

  // 加速度平滑
  const targetVx = mx * speed;
  const targetVz = mz * speed;
  const k = 1 - Math.exp(-dt * 12);
  p.vel.x += (targetVx - p.vel.x) * k;
  p.vel.z += (targetVz - p.vel.z) * k;

  const ox = p.pos.x;
  const oz = p.pos.z;
  p.pos.x += p.vel.x * dt;
  p.pos.z += p.vel.z * dt;

  // 碰撞：道具 + NPC（把 NPC 当圆）
  resolveCircle(colliders, p.pos, PLAYER.radius);
  for (const n of npcs) {
    if (n.gone || n.state === "executed") continue;
    const dx = p.pos.x - n.pos.x;
    const dz = p.pos.z - n.pos.z;
    const d = Math.hypot(dx, dz);
    const min = PLAYER.radius + 0.3;
    if (d < min && d > 1e-4) {
      const push = min - d;
      p.pos.x += (dx / d) * push;
      p.pos.z += (dz / d) * push;
    }
  }
  clampToBounds(p.pos, def.bounds, PLAYER.radius);

  const moved = Math.hypot(p.pos.x - ox, p.pos.z - oz);
  const actualSpeed = dt > 0 ? moved / dt : 0;

  // 眼睛高度
  const targetEye = p.crouched ? PLAYER.eyeCrouch : PLAYER.eyeStand;
  p.eyeY += (targetEye - p.eyeY) * (1 - Math.exp(-dt * 10));

  // 步态相位（每 1.5 米一步）
  const prev = p.stepPhase;
  p.stepPhase = (p.stepPhase + moved / (p.running ? 2.2 : 1.5)) % 1;
  if (actualSpeed > 0.4 && p.stepPhase < prev) res.stepped = true;
  res.running = p.running;

  return res;
}

/** 玩家视线方向（单位向量） */
export function viewDir(p: Player, out: Vec2 & { y: number }): void {
  const cp = Math.cos(p.pitch);
  out.x = Math.sin(p.yaw) * cp;
  out.z = Math.cos(p.yaw) * cp;
  out.y = Math.sin(p.pitch);
}
