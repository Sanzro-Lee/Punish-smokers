import * as THREE from "three";
import type { LevelDef, SpotDef, Vec2 } from "../content/levelTypes";
import type { Npc, NpcKind } from "./entities";
import { angleDiff, findPath, type NavGrid, resolveCircle, sightBlocked, clampToBounds } from "./collision";
import { fillLine, line, type LinePools } from "./lines";
import type { SimEvents } from "./events";

/**
 * NPC 大脑：烟人与路人的状态机。
 * 仿真层只改 Npc 的状态字段；渲染层根据 state/action/loco 去播放动作。
 *
 * 烟人行为循环（偷偷抽）：
 *   idle → going_to_spot → smoking（低头点烟）→ puffing（吸一口、吐烟）→ smoking ...
 *   期间根据玩家的「注视」与距离积累 alert：
 *     alert 高 → hiding（把烟藏起来）+ pretending（假装看手机/吹口哨）
 *     alert 满 → stomping（踩灭烟头，掉落物证）→ idle（若无其事地走开）
 *   抽够支数 → leaving（走向出口，溜走）
 *   被对质 → confronted（脚本接管）→ executed / repented
 *
 * 路人：
 *   idle / wander（走动）
 *   附近有人抽烟且风向合适 → coughing / waving（扇烟、抱怨），并成为潜在证人
 *   玩家询问 → reporting（提供证词）
 *   对质/处决期间 → watching / pointing / cheering
 */

export interface NpcWorld {
  def: LevelDef;
  npcs: Npc[];
  nav: NavGrid;
  colliders: import("../content/levelTypes").Collider[];
  /** 玩家位置与朝向、是否蹲伏、是否举着手机对着我 */
  playerPos: Vec2;
  playerYaw: number;
  playerCrouched: boolean;
  /** 玩家准星是否正对着该 NPC（由游戏层计算） */
  aimedAt: Set<string>;
  /** 玩家是否在移动（跑动更容易被察觉） */
  playerSpeed: number;
  /** 时间（秒） */
  t: number;
  dt: number;
  /** 事件是否已发生（烟人会趁机离开） */
  eventFired: boolean;
  /** 剧情冻结（对质/处决期间 NPC 不自主行动） */
  frozen: boolean;
  events: SimEvents;
  /** 随机数 */
  rnd: () => number;
}

const SMOKER_NAMES = ["老王", "老李", "老张", "老刘", "老陈", "老赵", "老周", "老吴", "老郑", "老孙"];
const BYSTANDER_NAMES_M = ["路人甲", "上班族", "学生", "快递员", "大叔", "年轻人", "保安", "业务员"];
const BYSTANDER_NAMES_F = ["女士", "学生妹", "上班族", "阿姨", "老太太", "护士", "老师", "游客"];

export function makeNpcName(kind: NpcKind, index: number, male: boolean): string {
  if (kind === "smoker") return SMOKER_NAMES[index % SMOKER_NAMES.length];
  return male ? BYSTANDER_NAMES_M[index % BYSTANDER_NAMES_M.length] : BYSTANDER_NAMES_F[index % BYSTANDER_NAMES_F.length];
}

/** 生成一个 NPC 的初始状态 */
export function createNpc(
  id: string,
  kind: NpcKind,
  index: number,
  male: boolean,
  x: number,
  z: number,
  yaw: number,
  appearance: Npc["appearance"],
  desc: string
): Npc {
  return {
    id,
    kind,
    name: makeNpcName(kind, index, male),
    desc,
    appearance,
    pos: { x, z },
    yaw,
    targetYaw: yaw,
    speed: 0,
    state: "idle",
    stateTime: 0,
    action: null,
    actionLoop: false,
    actionProgress: 0,
    actionDuration: 0,
    sitting: false,
    path: null,
    pathIndex: 0,
    repath: false,
    dest: null,
    idleVariant: Math.floor(Math.random() * 6),
    loco: "idle",
    lookTarget: null,
    hasCig: false,
    lit: false,
    mouth: new THREE.Vector3(x, 1.6, z),
    headPos: new THREE.Vector3(x, 1.7, z),
    chestPos: new THREE.Vector3(x, 1.3, z),
    watched: 0,
    alert: 0,
    smoked: 0,
    wantSmoke: 0,
    spotIndex: -1,
    spotYaw: 0,
    butt: null,
    photoLevel: 0,
    witnessCount: 0,
    burned: false,
    executed: false,
    gone: false,
    denying: false,
    tremble: 0,
    suspicion: 0,
    reactCooldown: 0,
    reported: false,
    temper: Math.floor(Math.random() * 3),
    accused: false,
    spectating: false,
    cheerDelay: 0,
    stuckTime: 0,
  };
}

function setState(n: Npc, state: Npc["state"], action: string | null = null, duration = 0, loop = false): void {
  n.state = state;
  n.stateTime = 0;
  n.action = action;
  n.actionLoop = loop;
  n.actionDuration = duration;
  n.actionProgress = 0;
}

/** 让 NPC 走到某点（寻路） */
function goTo(w: NpcWorld, n: Npc, x: number, z: number): boolean {
  const path = findPath(w.nav, n.pos, { x, z });
  if (!path || path.length === 0) return false;
  n.path = path;
  n.pathIndex = 0;
  n.dest = { x, z };
  return true;
}

function randomSpot(spots: SpotDef[], rnd: () => number, avoid?: Vec2): SpotDef {
  for (let i = 0; i < 8; i++) {
    const s = spots[Math.floor(rnd() * spots.length) % spots.length];
    if (!avoid || Math.hypot(s.x - avoid.x, s.z - avoid.z) > 3) return s;
  }
  return spots[Math.floor(rnd() * spots.length) % spots.length];
}

/** 沿路径移动；返回是否已到达 */
function followPath(w: NpcWorld, n: Npc, speed: number): boolean {
  if (!n.path || n.pathIndex >= n.path.length) {
    n.speed = 0;
    n.loco = n.sitting ? "sit" : "idle";
    return true;
  }
  const p = n.path[n.pathIndex];
  const dx = p.x - n.pos.x;
  const dz = p.z - n.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.35) {
    n.pathIndex++;
    if (n.pathIndex >= n.path.length) {
      n.speed = 0;
      n.loco = n.sitting ? "sit" : "idle";
      return true;
    }
    return false;
  }
  const step = Math.min(d, speed * w.dt);
  n.pos.x += (dx / d) * step;
  n.pos.z += (dz / d) * step;
  n.speed = speed;
  n.loco = speed > 2.4 ? "run" : "walk";
  n.targetYaw = Math.atan2(dx, dz);
  return false;
}

/** NPC 之间的软碰撞（互相推开） */
export function separateNpcs(w: NpcWorld): void {
  const list = w.npcs;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.gone || a.state === "executed") continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (b.gone || b.state === "executed") continue;
      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      const min = 0.62;
      if (d < min && d > 1e-4) {
        const push = (min - d) * 0.5;
        a.pos.x -= (dx / d) * push;
        a.pos.z -= (dz / d) * push;
        b.pos.x += (dx / d) * push;
        b.pos.z += (dz / d) * push;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 烟人
// ---------------------------------------------------------------------------

/**
 * 推进当前动作的归一化进度（0..1）。
 * 规则由仿真自己计时，不依赖渲染层的动画播放器——否则动作会永远停在 0。
 */
function tickAction(n: Npc, dt: number): void {
  if (!n.action || n.actionDuration <= 0) {
    n.actionProgress = 0;
    return;
  }
  n.actionProgress = Math.min(1, n.actionProgress + dt / n.actionDuration);
}

export function updateSmoker(w: NpcWorld, n: Npc): void {
  if (n.gone) return;
  const def = w.def;
  n.stateTime += w.dt;
  tickAction(n, w.dt);
  n.watched = Math.max(0, n.watched - w.dt * 2);
  // 被撞开等情况下速度会被清零，导致「卡住」误判；单独记录连续低速的时间
  n.stuckTime = n.speed < 0.05 ? n.stuckTime + w.dt : 0;

  const dp = Math.hypot(n.pos.x - w.playerPos.x, n.pos.z - w.playerPos.z);
  const aimed = w.aimedAt.has(n.id);

  // ---- 警觉度 ----
  // 玩家盯着看 + 在视野内 + 距离近 → 警觉上升；蹲伏、侧面/背后 → 上升慢
  let rise = 0;
  if (aimed && dp < 16 && !w.frozen) {
    const facing = Math.cos(angleDiff(Math.atan2(w.playerPos.x - n.pos.x, w.playerPos.z - n.pos.z), n.yaw));
    // facing>0 表示玩家在烟人正前方
    const front = Math.max(0, facing);
    let k = 0.25 + front * 0.75;
    k *= dp < 4 ? 1.6 : dp < 8 ? 1.0 : 0.6;
    if (w.playerCrouched) k *= 0.45;
    if (n.state === "smoking" || n.state === "puffing") k *= 1.25;
    rise = k * def.smokerSharpness * 0.55;
  }
  // 玩家在近处跑动也会引起注意
  if (w.playerSpeed > 3 && dp < 5) rise += 0.25 * def.smokerSharpness;
  if (w.playerCrouched && dp < 2.2 && !aimed) rise += 0.15;
  // 站在烟人面前 2.5 米内，就算没举手机盯着也会被察觉（盯着看 1.5 秒左右就会藏烟）
  if (!w.frozen && dp < 2.6) {
    const facing = Math.cos(angleDiff(Math.atan2(w.playerPos.x - n.pos.x, w.playerPos.z - n.pos.z), n.yaw));
    if (facing > 0.5) rise += (w.playerCrouched ? 0.2 : 0.55) * def.smokerSharpness;
  }

  if (n.state === "smoking" || n.state === "puffing" || n.state === "hiding" || n.state === "pretending") {
    n.alert = Math.min(1.2, n.alert + rise * w.dt);
  } else {
    n.alert = Math.max(0, n.alert - w.dt * 0.12);
  }

  // 怀疑度（给 UI 用）：玩家看到烟/烟头/异常行为的累计
  const susTarget =
    (n.lit ? 0.45 : 0) +
    (n.state === "stomping" ? 0.35 : 0) +
    (n.state === "hiding" || n.state === "pretending" ? 0.3 : 0) +
    n.alert * 0.35 +
    (n.photoLevel > 0 ? 0.2 : 0);
  n.suspicion += (Math.min(1, susTarget) - n.suspicion) * Math.min(1, w.dt * 3);

  // ---- 状态机 ----
  switch (n.state) {
    case "idle": {
      // 空闲：过一会儿去抽烟
      const wait = 1.5 + w.rnd() * 3.5;
      if (n.stateTime > wait && n.smoked < n.wantSmoke && !w.eventFired) {
        // 选一个没人的抽烟点
        const free = def.hideSpots
          .map((s, i) => ({ s, i }))
          .filter((o) => !w.npcs.some((m) => m !== n && !m.gone && Math.hypot(m.pos.x - o.s.x, m.pos.z - o.s.z) < 1.0));
        if (free.length > 0) {
          const pick = free[Math.floor(w.rnd() * free.length) % free.length];
          if (goTo(w, n, pick.s.x, pick.s.z)) {
            n.spotIndex = pick.i;
            n.spotYaw = pick.s.yaw;
            setState(n, "going_to_spot");
          } else {
            n.stateTime = 0;
          }
        } else {
          n.stateTime = 0;
        }
      } else if (n.smoked >= n.wantSmoke || w.eventFired) {
        // 抽够了或事件发生：溜走
        if (n.stateTime > 1 + w.rnd() * 2) {
          const exit = def.exits[Math.floor(w.rnd() * def.exits.length) % def.exits.length];
          if (goTo(w, n, exit.x, exit.z)) setState(n, "leaving");
          else n.stateTime = 0;
        }
      } else {
        // 偶尔换位置
        if (n.stateTime > 6 + w.rnd() * 6) {
          const s = randomSpot(def.crowdSpots, w.rnd, w.playerPos);
          if (goTo(w, n, s.x, s.z)) setState(n, "wander");
        }
      }
      break;
    }

    case "wander": {
      if (followPath(w, n, 1.15)) setState(n, "idle");
      break;
    }

    case "going_to_spot": {
      const arrived = followPath(w, n, 1.25);
      if (arrived) {
        n.targetYaw = n.spotYaw;
        n.hasCig = true;
        n.lit = false;
        setState(n, "smoking", "light_up", 2.2, false);
      }
      // 路上被盯太久：放弃
      if (n.alert > 0.9) setState(n, "idle");
      break;
    }

    case "smoking": {
      // 站定，面朝遮挡物
      n.speed = 0;
      n.loco = "idle";
      n.targetYaw = n.spotYaw;
      if (n.action === "light_up") {
        // 点烟动作
        if (n.actionProgress >= 0.42 && !n.lit) {
          n.lit = true;
          w.events.emit("lighter", n);
        }
        if (n.actionProgress >= 1) {
          n.action = null;
        }
      } else if (!n.action) {
        // 每隔几秒吸一口
        if (n.stateTime > 2.2 + w.rnd() * 2.5) {
          setState(n, "puffing", "puff", 2.6, false);
          n.stateTime = 0;
        }
      }
      // 警觉反应
      if (n.alert > 0.55 && n.action !== "light_up") {
        if (n.lit) {
          setState(n, "hiding", "hide_cig", 0.8, false);
          w.events.emit("say", { npc: n, pool: "smoker_excuse", emphasis: false });
        } else {
          setState(n, "pretending", "pretend", 2.4, false);
          w.events.emit("say", { npc: n, pool: "smoker_excuse", emphasis: false });
        }
      }
      break;
    }

    case "puffing": {
      n.speed = 0;
      n.loco = "idle";
      n.targetYaw = n.spotYaw;
      if (n.actionProgress >= 0.5 && n.actionProgress - w.dt / Math.max(0.01, n.actionDuration) < 0.5) {
        w.events.emit("puff", n);
        // 附近路人被呛到
        notifyBystanders(w, n);
      }
      if (n.alert > 0.6) {
        setState(n, "hiding", "hide_cig", 0.8, false);
        w.events.emit("say", { npc: n, pool: "smoker_cover_hum", emphasis: false });
      } else if (n.actionProgress >= 1) {
        n.smoked++;
        n.action = null;
        setState(n, "smoking");
        n.stateTime = 0;
        if (n.smoked >= n.wantSmoke) {
          // 抽完：若无其事地踩灭、走人
          setState(n, "stomping", "stomp", 1.5, false);
        }
      }
      break;
    }

    case "hiding": {
      n.speed = 0;
      n.loco = "idle";
      if (n.actionProgress >= 1) {
        if (n.alert >= 1) {
          setState(n, "stomping", "stomp", 1.5, false);
          w.events.emit("say", { npc: n, pool: "smoker_stomp_hum", emphasis: false });
        } else if (n.alert > 0.55) {
          setState(n, "pretending", "pretend", 2.4, false);
        } else {
          n.action = null;
          setState(n, "smoking");
          n.stateTime = 0;
        }
      }
      break;
    }

    case "pretending": {
      n.speed = 0;
      n.loco = "idle";
      if (n.alert >= 1) {
        setState(n, "stomping", "stomp", 1.5, false);
        w.events.emit("say", { npc: n, pool: "smoker_stomp_hum", emphasis: false });
      } else if (n.actionProgress >= 1 && n.alert < 0.35) {
        n.action = null;
        setState(n, "smoking");
        n.stateTime = 0;
      }
      break;
    }

    case "stomping": {
      n.speed = 0;
      n.loco = "idle";
      if (n.actionProgress >= 0.52 && n.lit) {
        n.lit = false;
        n.hasCig = false;
        // 掉落烟头（物证）
        const fx = Math.sin(n.yaw);
        const fz = Math.cos(n.yaw);
        n.butt = { x: n.pos.x + fx * 0.35, y: 0.02, z: n.pos.z + fz * 0.35, picked: false, time: w.t };
        w.events.emit("stomp", n);
      }
      if (n.actionProgress >= 1) {
        n.action = null;
        // 走开
        const s = randomSpot(def.crowdSpots, w.rnd, w.playerPos);
        if (goTo(w, n, s.x, s.z)) setState(n, "wander");
        else setState(n, "idle");
        n.alert = 0.3;
        if (n.smoked >= n.wantSmoke) {
          const exit = def.exits[Math.floor(w.rnd() * def.exits.length) % def.exits.length];
          if (goTo(w, n, exit.x, exit.z)) setState(n, "leaving");
        }
      }
      break;
    }

    case "leaving": {
      const arrived = followPath(w, n, 1.35);
      // 兜底：出口可能贴着墙或道具，NPC 走不到精确位置；连续 1.5 秒走不动也算离开
      const stuck = n.stuckTime > 1.5 && n.stateTime > 2;
      if (arrived || stuck) {
        n.gone = true;
        n.speed = 0;
        w.events.emit("escaped", n);
      }
      break;
    }

    case "fleeing": {
      const arrived = followPath(w, n, 3.6);
      const stuck = n.stuckTime > 1.5 && n.stateTime > 2;
      if (arrived || stuck) {
        n.gone = true;
        w.events.emit("escaped", n);
      }
      break;
    }

    case "confronted":
    case "executed":
    case "repented": {
      n.speed = 0;
      n.loco = "idle";
      break;
    }

    default:
      break;
  }
}

/** 通知附近路人：有人吐烟了 */
function notifyBystanders(w: NpcWorld, smoker: Npc): void {
  for (const m of w.npcs) {
    if (m.kind !== "bystander" || m.gone) continue;
    const d = Math.hypot(m.pos.x - smoker.pos.x, m.pos.z - smoker.pos.z);
    if (d > 5.5) continue;
    if (m.reactCooldown > 0) continue;
    if (m.state !== "idle" && m.state !== "wander") continue;
    // 烟人背对的人更容易被呛到
    m.reactCooldown = 6 + w.rnd() * 8;
    if (m.temper === 1 && w.rnd() < 0.5) {
      // 怕事的人只是走开
      const s = randomSpot(w.def.crowdSpots, w.rnd, smoker.pos);
      if (goTo(w, m, s.x, s.z)) setState(m, "wander");
      continue;
    }
    if (w.rnd() < 0.55) {
      setState(m, "coughing", "cough", 1.3, false);
      w.events.emit("say", { npc: m, pool: "npc_cough", emphasis: false });
      w.events.emit("cough", m);
    } else {
      setState(m, "waving", "wave_smoke", 1.4, true);
      w.events.emit("say", { npc: m, pool: "npc_wave", emphasis: false });
    }
    m.lookTarget = smoker.id;
  }
}

// ---------------------------------------------------------------------------
// 路人
// ---------------------------------------------------------------------------

export function updateBystander(w: NpcWorld, n: Npc): void {
  if (n.gone) return;
  n.stateTime += w.dt;
  tickAction(n, w.dt);
  n.reactCooldown = Math.max(0, n.reactCooldown - w.dt);
  n.watched = Math.max(0, n.watched - w.dt * 2);

  switch (n.state) {
    case "idle": {
      n.speed = 0;
      n.loco = n.sitting ? "sit" : "idle";
      if (n.stateTime > 5 + w.rnd() * 9 && !w.frozen) {
        const s = randomSpot(w.def.crowdSpots, w.rnd, n.pos);
        if (goTo(w, n, s.x, s.z)) {
          n.sitting = false;
          setState(n, "wander");
        } else n.stateTime = 0;
      }
      break;
    }
    case "wander": {
      if (followPath(w, n, 1.0 + (n.id.charCodeAt(n.id.length - 1) % 3) * 0.15)) setState(n, "idle");
      break;
    }
    case "coughing": {
      n.speed = 0;
      n.loco = "idle";
      if (n.actionProgress >= 1) {
        n.action = null;
        setState(n, "idle");
      }
      break;
    }
    case "waving": {
      n.speed = 0;
      n.loco = "idle";
      if (n.stateTime > 2.8) {
        n.action = null;
        setState(n, "idle");
      }
      break;
    }
    case "watching":
    case "pointing":
    case "reporting":
    case "cheering":
    case "wronged": {
      n.speed = 0;
      n.loco = "idle";
      // 由游戏层脚本推进
      break;
    }
    default:
      break;
  }
}

/** 路人被问话：给出证词或敷衍 */
export function askBystander(w: NpcWorld, n: Npc, smokers: Npc[]): { witnessed: boolean; smoker: Npc | null } {
  // 找 6 米内、正在抽或刚抽过的烟人
  let best: Npc | null = null;
  let bestD = 7.5;
  for (const s of smokers) {
    if (s.gone || s.executed) continue;
    const recently = s.smoked > 0 || s.lit || s.state === "stomping" || s.butt !== null;
    if (!recently) continue;
    const d = Math.hypot(s.pos.x - n.pos.x, s.pos.z - n.pos.z);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  if (!best) {
    // 没看到：敷衍
    const pool: keyof LinePools = n.temper === 1 ? "npc_tolerant" : "npc_idle_chat";
    w.events.emit("say", { npc: n, pool, emphasis: false });
    return { witnessed: false, smoker: null };
  }
  if (n.temper === 1 && w.rnd() < 0.6) {
    w.events.emit("say", { npc: n, pool: "npc_tolerant", emphasis: false });
    return { witnessed: false, smoker: null };
  }
  if (n.temper === 2 && w.rnd() < 0.4) {
    w.events.emit("say", { npc: n, pool: "npc_sympathy", emphasis: false });
    return { witnessed: false, smoker: null };
  }
  // 热心指证
  n.lookTarget = best.id;
  const desc = describeForWitness(best);
  const text = fillLine(line("npc_witness_report"), desc);
  w.events.emit("say", { npc: n, text, emphasis: true });
  if (!n.reported) {
    n.reported = true;
    best.witnessCount = Math.min(2, best.witnessCount + 1);
  }
  return { witnessed: true, smoker: best };
}

function describeForWitness(s: Npc): string {
  return `那个${s.desc}的${s.name}`;
}

/** 路人被冤枉 */
export function wrongBystander(w: NpcWorld, n: Npc): void {
  n.accused = true;
  setState(n, "wronged", "wronged", 1.6, false);
  w.events.emit("say", { npc: n, pool: "npc_wrong_accuse", emphasis: true });
}

/** 让 NPC 面向某点 */
export function faceToward(n: Npc, x: number, z: number): void {
  n.targetYaw = Math.atan2(x - n.pos.x, z - n.pos.z);
}

/** 让 NPC 转向目标（平滑） */
export function turnToward(n: Npc, dt: number, rate = 6): void {
  const d = angleDiff(n.targetYaw, n.yaw);
  const step = rate * dt;
  n.yaw += Math.abs(d) < step ? d : Math.sign(d) * step;
}

/** NPC 位置约束（碰撞体 + 边界） */
export function constrain(w: NpcWorld, n: Npc): void {
  resolveCircle(w.colliders, n.pos, 0.3);
  clampToBounds(n.pos, w.def.bounds, 0.3);
}

/** 视线是否被挡（NPC 到玩家） */
export function canSeePlayer(w: NpcWorld, n: Npc): boolean {
  return !sightBlocked(w.colliders, n.pos.x, n.pos.z, w.playerPos.x, w.playerPos.z);
}
