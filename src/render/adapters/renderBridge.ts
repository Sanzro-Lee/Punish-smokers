import * as THREE from "three";
import type { Appearance, HumanRig } from "../objects/human";
import { createHuman, describeAppearance, playerAppearance, randomAppearance, smokerAppearance } from "../objects/human";
import { createActorAnim, type ActorAnim } from "../objects/actorAnim";
import { mat, glowMat, cylGeo, boxGeo } from "../materials/materials";
import type { Npc } from "../../game/sim/entities";

/**
 * 渲染桥：把仿真层的 Npc / Player 状态变成场景里的模型与动画。
 * 只读仿真状态，不改规则。
 */

export interface NpcView {
  id: string;
  npc: Npc;
  rig: HumanRig;
  anim: ActorAnim;
  /** 手机（拍照/看手机时显示） */
  phone: THREE.Object3D;
  /** 掉落的烟头（踩灭后） */
  butt: THREE.Object3D;
  /** 上一次同步的动作 */
  lastAction: string | null;
  /** 头顶标记（烟人可疑时显示「?」） */
  mark: THREE.Sprite | null;
  markLevel: number;
}

export interface RenderBridge {
  root: THREE.Group;
  views: Map<string, NpcView>;
  playerRig: HumanRig;
  playerAnim: ActorAnim;
  /** 每帧：同步 NPC 位置/朝向/动作 */
  syncNpcs(npcs: Npc[], dt: number, t: number): void;
  /** 同步玩家身体（处决时第三人称可见） */
  syncPlayer(x: number, z: number, yaw: number, visible: boolean, loco: "idle" | "walk" | "run" | "crouch", speed: number, dt: number, t: number): void;
  /** 播放玩家动作（处决招式） */
  playPlayerAction(name: string, speed?: number): void;
  /** 把玩家动作定位到归一化时间（处决出招与命中帧对齐） */
  seekPlayerAction(name: string, norm: number): void;
  stopPlayerAction(fade?: number): void;
  /** 播放烟人动作（处决受击） */
  playNpcAction(id: string, name: string, opts?: { speed?: number; loop?: boolean; fade?: number }): void;
  stopNpcAction(id: string, fade?: number): void;
  /** 同步烟头可见性 */
  syncButts(npcs: Npc[]): void;
  /** 头顶标记：0 隐藏 1 可疑(?) 2 确认(!) */
  setMark(id: string, level: number): void;
  dispose(): void;
}

function makeMat(color: string, kind: "cloth" | "skin" | "hair" | "shoe" | "metal" | "glow"): THREE.Material {
  switch (kind) {
    case "skin":
      return mat(color, { roughness: 0.75 });
    case "hair":
      return mat(color, { roughness: 0.6 });
    case "shoe":
      return mat(color, { roughness: 0.5 });
    case "metal":
      return mat(color, { cheap: false, roughness: 0.35, metalness: 0.7 });
    case "glow":
      return glowMat(color, 1.6);
    default:
      return mat(color, { roughness: 0.85 });
  }
}

function buildPhone(): THREE.Object3D {
  const g = new THREE.Group();
  const body = new THREE.Mesh(boxGeo(0.075, 0.15, 0.01), mat("#15171c", { cheap: false, roughness: 0.3, metalness: 0.5 }));
  const screen = new THREE.Mesh(boxGeo(0.066, 0.135, 0.004), glowMat("#9fd8ff", 1.1));
  screen.position.z = 0.006;
  g.add(body, screen);
  g.visible = false;
  return g;
}

function buildButt(): THREE.Object3D {
  const g = new THREE.Group();
  const filter = new THREE.Mesh(cylGeo(0.006, 0.006, 0.024, 6), mat("#d98a3c"));
  filter.rotation.z = Math.PI / 2;
  const paper = new THREE.Mesh(cylGeo(0.0055, 0.0055, 0.03, 6), mat("#e9e6dc"));
  paper.rotation.z = Math.PI / 2;
  paper.position.x = 0.027;
  const ash = new THREE.Mesh(cylGeo(0.0055, 0.0055, 0.012, 6), mat("#4a4a4a"));
  ash.rotation.z = Math.PI / 2;
  ash.position.x = 0.048;
  g.add(filter, paper, ash);
  g.visible = false;
  return g;
}

function buildMark(): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffd23f";
  ctx.beginPath();
  ctx.arc(64, 64, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#1a1a1a";
  ctx.stroke();
  ctx.fillStyle = "#1a1a1a";
  ctx.font = "900 78px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, fog: false }));
  sp.scale.set(0.42, 0.42, 1);
  sp.renderOrder = 50;
  sp.visible = false;
  return sp;
}

const MARK_TEXTURES: Record<number, THREE.Texture> = {};

function markTexture(level: number): THREE.Texture {
  if (MARK_TEXTURES[level]) return MARK_TEXTURES[level];
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = level === 2 ? "#ff3b30" : "#ffd23f";
  ctx.beginPath();
  ctx.arc(64, 64, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#1a1a1a";
  ctx.stroke();
  ctx.fillStyle = level === 2 ? "#ffffff" : "#1a1a1a";
  ctx.font = "900 78px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(level === 2 ? "!" : "?", 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  MARK_TEXTURES[level] = tex;
  return tex;
}

export function createRenderBridge(scene: THREE.Scene): RenderBridge {
  const root = new THREE.Group();
  root.name = "actors";
  scene.add(root);
  const views = new Map<string, NpcView>();

  // 玩家身体（第三人称处决时可见；第一人称时隐藏）
  const pApp: Appearance = playerAppearance();
  const playerRig = createHuman(pApp, makeMat);
  const playerAnim = createActorAnim(playerRig, 0);
  playerRig.root.visible = false;
  root.add(playerRig.root);
  for (const m of playerRig.meshes) {
    m.castShadow = true;
  }

  const tmp = new THREE.Vector3();

  const ensureView = (n: Npc): NpcView => {
    let v = views.get(n.id);
    if (v) return v;
    const rig = createHuman(n.appearance, makeMat);
    const anim = createActorAnim(rig, n.idleVariant);
    const phone = buildPhone();
    rig.joints.handR.add(phone);
    phone.position.set(0, -0.09, 0.05);
    phone.rotation.set(-1.2, 0, 0);
    const butt = buildButt();
    root.add(butt);
    const mark = buildMark();
    rig.joints.head.add(mark);
    mark.position.set(0, 0.42, 0);
    for (const m of rig.meshes) {
      m.castShadow = true;
    }
    root.add(rig.root);
    v = { id: n.id, npc: n, rig, anim, phone, butt, lastAction: null, mark, markLevel: 0 };
    views.set(n.id, v);
    return v;
  };

  const bridge: RenderBridge = {
    root,
    views,
    playerRig,
    playerAnim,

    syncNpcs(npcs, dt, t) {
      for (const n of npcs) {
        const v = ensureView(n);
        v.npc = n;
        v.rig.root.visible = !n.gone;
        if (n.gone) {
          v.butt.visible = false;
          continue;
        }
        v.rig.root.position.set(n.pos.x, 0, n.pos.z);
        v.rig.root.rotation.y = n.yaw;

        // locomotion
        v.anim.loco = n.loco;
        v.anim.speed = n.speed;
        v.anim.idleVariant = n.idleVariant;

        // 动作切换
        const want = n.action;
        if (want !== v.lastAction) {
          v.lastAction = want;
          if (want) {
            v.anim.play(want, { fade: 0.16, fadeOut: 0.22, loop: n.actionLoop, restart: true });
          } else {
            v.anim.stop(0.22);
          }
        }

        // 香烟可见性
        if (v.rig.cigarette) {
          const showCig = n.hasCig && (n.state === "smoking" || n.state === "puffing" || n.state === "hiding" || n.state === "going_to_spot");
          v.rig.cigarette.visible = showCig;
          if (v.rig.ember) v.rig.ember.visible = n.lit;
        }

        // 手机：看手机/拍照时显示
        v.phone.visible = n.idleVariant === 1 || n.state === "pretending" || n.state === "reporting" || n.state === "watching";

        // 头部注视
        if (n.lookTarget) {
          const target = npcs.find((m) => m.id === n.lookTarget);
          if (target) {
            tmp.set(target.pos.x, 1.55, target.pos.z);
            v.anim.lookAt = tmp.clone();
            v.anim.lookWeight = Math.min(1, v.anim.lookWeight + dt * 4);
          }
        } else {
          v.anim.lookWeight = Math.max(0, v.anim.lookWeight - dt * 3);
        }

        v.anim.update(dt, t);

        // 更新仿真用的世界坐标（嘴/头/胸）
        v.rig.root.updateMatrixWorld(true);
        v.rig.getMouthWorld(n.mouth);
        v.rig.getHeadWorld(n.headPos);
        v.rig.getChestWorld(n.chestPos);
      }
    },

    syncPlayer(x, z, yaw, visible, loco, speed, dt, t) {
      playerRig.root.visible = visible;
      playerRig.root.position.set(x, 0, z);
      playerRig.root.rotation.y = yaw;
      playerAnim.loco = loco;
      playerAnim.speed = speed;
      playerAnim.update(dt, t);
    },

    playPlayerAction(name, speed = 1) {
      playerAnim.play(name, { fade: 0.08, fadeOut: 0.2, speed, restart: true });
    },
    seekPlayerAction(name, norm) {
      playerAnim.seek(name, norm, 0.1);
    },
    stopPlayerAction(fade = 0.25) {
      playerAnim.stop(fade);
    },
    playNpcAction(id, name, opts = {}) {
      const v = views.get(id);
      if (!v) return;
      v.anim.play(name, { fade: opts.fade ?? 0.08, fadeOut: 0.2, speed: opts.speed ?? 1, loop: opts.loop ?? false, restart: true });
      v.lastAction = name;
    },
    stopNpcAction(id, fade = 0.25) {
      const v = views.get(id);
      if (!v) return;
      v.anim.stop(fade);
      v.lastAction = null;
    },

    syncButts(npcs) {
      for (const n of npcs) {
        const v = views.get(n.id);
        if (!v) continue;
        if (n.butt && !n.butt.picked) {
          v.butt.visible = true;
          v.butt.position.set(n.butt.x, 0.012, n.butt.z);
          v.butt.rotation.y = n.yaw + 0.7;
        } else {
          v.butt.visible = false;
        }
      }
    },

    setMark(id, level) {
      const v = views.get(id);
      if (!v || !v.mark) return;
      if (v.markLevel === level) return;
      v.markLevel = level;
      v.mark.visible = level > 0;
      if (level > 0) {
        (v.mark.material as THREE.SpriteMaterial).map = markTexture(level);
        (v.mark.material as THREE.SpriteMaterial).needsUpdate = true;
      }
    },

    dispose() {
      for (const v of views.values()) {
        v.anim.dispose();
        v.butt.removeFromParent();
      }
      views.clear();
      playerAnim.dispose();
      root.removeFromParent();
    },
  };
  return bridge;
}

export { describeAppearance, randomAppearance, smokerAppearance };
