import type { Npc } from "./entities";
import type { SimEvents } from "./events";

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * 处决导演：把一场处决拆成若干「招式」，每招包含
 *   前摇（出招）→ QTE（收缩圈，抓时机）→ 命中（顿帧 + 慢镜头 + 冲击波）→ 收招
 * 最后一招是终结技：更长的前摇、更长的慢镜头、全屏冲击。
 *
 * 导演只产出「时间轴状态」（当前招式、阶段、进度、慢镜头倍率、震屏、怒气），
 * 由表现层（相机、角色动画、特效、HUD）读取并演出。
 */

export type ExecPhase = "intro" | "windup" | "qte" | "strike" | "impact" | "recover" | "finisher_windup" | "final_impact" | "outro";

export interface ExecMoveState {
  id: string;
  name: string;
  sfx: string;
  index: number; // 0-based
  total: number;
  perfect: boolean;
  /** 命中时间点（秒，相对本招开始） */
  hitTime: number;
  /** 出招总时长（秒） */
  duration: number;
}

export interface ExecutionState {
  smoker: Npc;
  phase: ExecPhase;
  /** 当前阶段已过时间（秒） */
  t: number;
  /** 当前招式 */
  move: ExecMoveState;
  /** 招式进度 0..1（出招动画） */
  moveProgress: number;
  /** 命中进度 0..1（0 = 命中前，1 = 命中瞬间），供相机使用 */
  hitPhase: number;
  /** 整体进度 0..1（供相机做多机位切换） */
  progress: number;
  /** QTE */
  qte: { active: boolean; t: number; perfect: [number, number]; good: [number, number] } | null;
  /** 时间缩放（1 = 正常） */
  timeScale: number;
  /** 慢镜头强度 0..1 */
  slowmo: number;
  /** 怒气 0..1 */
  rage: number;
  /** 震屏 0..1 */
  shake: number;
  /** 全屏闪白 0..1 */
  flash: number;
  /** 连击数 */
  combo: number;
  perfects: number;
  /** 命中弹字 */
  popup: { text: string; kind: "perfect" | "good" | "final"; seq: number } | null;
  popupSeq: number;
  /** 终结技名称 */
  finisher: string | null;
  /** 终结一击是否已命中 */
  finalBlow: boolean;
  /** 顿帧剩余（秒，真实时间） */
  hitStop: number;
  /** 玩家与烟人的站位（由游戏层根据场地设置） */
  px: number;
  pz: number;
  sx: number;
  sz: number;
  /** 演出是否结束 */
  done: boolean;
  /** 招式队列 */
  queue: ExecMoveState[];
  /** 终结技击飞已推进的游戏时间（秒） */
  meteorT: number;
  /** 是否处于「暴怒蓄力」阶段（终结技前） */
  charging: boolean;
  chargeTime: number;
}

const MOVE_ORDER = ["punch", "chop", "combo", "throw", "finisher"];
const MOVE_DUR: Record<string, number> = { punch: 0.62, chop: 0.7, combo: 0.95, throw: 1.25, finisher: 1.9 };
const MOVE_HIT: Record<string, number> = { punch: 0.36, chop: 0.4, combo: 0.28, throw: 0.62, finisher: 0.68 };
const MOVE_NAME: Record<string, string> = {
  punch: "正义铁拳",
  chop: "灭烟手刀",
  combo: "连环夺命掌",
  throw: "过肩摔",
  finisher: "天降正义",
};
const MOVE_SFX: Record<string, string> = { punch: "砰!", chop: "啪!", combo: "啪啪!", throw: "咚!!", finisher: "轰!!!" };

const FINISHER_NAMES = ["正义铁拳", "无烟风暴", "禁烟天降", "清新空气斩", "公共场合终结技", "还我蓝天", "二手烟终结者", "全民监督"];

export function createExecution(smoker: Npc, px: number, pz: number, sx: number, sz: number, rnd: () => number): ExecutionState {
  const total = MOVE_ORDER.length;
  const queue: ExecMoveState[] = MOVE_ORDER.map((id, i) => ({
    id,
    name: MOVE_NAME[id],
    sfx: MOVE_SFX[id],
    index: i,
    total,
    perfect: false,
    hitTime: MOVE_HIT[id] * MOVE_DUR[id],
    duration: MOVE_DUR[id],
  }));
  const s: ExecutionState = {
    smoker,
    phase: "intro",
    t: 0,
    move: queue[0],
    moveProgress: 0,
    hitPhase: 0,
    progress: 0,
    qte: null,
    timeScale: 1,
    slowmo: 0,
    rage: 0.25,
    shake: 0,
    flash: 0,
    combo: 0,
    perfects: 0,
    popup: null,
    popupSeq: 0,
    finisher: null,
    finalBlow: false,
    hitStop: 0,
    px,
    pz,
    sx,
    sz,
    done: false,
    queue,
    meteorT: 0,
    charging: false,
    chargeTime: 0,
  };
  void rnd;
  return s;
}

/** 当前招式是否为终结技 */
export function isFinisher(s: ExecutionState): boolean {
  return s.move.id === "finisher";
}

/** 玩家按下出击（QTE）：前摇/终结技蓄力阶段都有效 */
export function execStrike(s: ExecutionState, events: SimEvents): void {
  if (s.phase !== "windup" && s.phase !== "finisher_windup") return;
  if (!s.qte) return;
  const t = s.qte.t;
  const perfect = t >= s.qte.perfect[0] && t <= s.qte.perfect[1];
  const good = t >= s.qte.good[0] && t <= s.qte.good[1];
  s.qte = null;
  s.charging = false;
  if (perfect) {
    s.perfects++;
    s.move.perfect = true;
  }
  s.phase = "strike";
  s.t = 0;
  events.emit("execJudge", { kind: perfect ? "perfect" : good ? "good" : "miss" });
}

/** 每帧推进；rawDt 为真实时间，dt 为游戏时间（已乘 timeScale） */
export function updateExecution(s: ExecutionState, rawDt: number, events: SimEvents, rnd: () => number): number {
  // 顿帧：真实时间内几乎冻结
  if (s.hitStop > 0) {
    s.hitStop -= rawDt;
    s.timeScale = 0.02;
    s.shake = Math.max(0, s.shake - rawDt * 2.5);
    return 0.02;
  }

  s.t += rawDt;
  const m = s.move;
  const fin = isFinisher(s);

  // 震屏与闪白衰减（真实时间）
  s.shake = Math.max(0, s.shake - rawDt * 2.2);
  s.flash = Math.max(0, s.flash - rawDt * 2.6);

  let scale = 1;
  switch (s.phase) {
    case "intro": {
      // 开场：镜头切到第三人称，两人对峙，怒气上升
      s.rage = Math.min(1, 0.25 + s.t / 1.4);
      s.slowmo = Math.min(0.3, s.t / 1.4);
      scale = 0.75;
      if (s.t >= 1.4) {
        s.phase = "windup";
        s.t = 0;
        events.emit("execMove", { smoker: s.smoker, moveId: m.id, index: m.index, total: m.total, perfect: false });
      }
      break;
    }

    case "windup": {
      // 前摇：玩家摆出招式起手式，QTE 圈开始收拢；直到玩家按下或超时才出招
      const windup = fin ? 0.9 : 0.5;
      s.moveProgress = Math.min(1, s.t / (m.duration * 0.3)) * 0.3;
      s.hitPhase = 0;
      s.rage = Math.min(1, s.rage + rawDt * 0.4);
      if (!s.qte && s.t >= windup * 0.25) {
        s.qte = { active: true, t: 0, perfect: [0.72, 0.88], good: [0.56, 0.96] };
      }
      if (s.qte) {
        const speed = fin ? 0.55 : 0.9;
        s.qte.t += rawDt * speed;
        if (s.qte.t >= 1) {
          // 超时：自动出招（不完美）
          s.qte = null;
          s.phase = "strike";
          s.t = 0;
          events.emit("execJudge", { kind: "miss" });
        }
      }
      scale = 1;
      break;
    }

    case "strike": {
      // 出招动画播放到命中点
      const strikeDur = m.duration * (fin ? 0.68 : 0.42);
      s.moveProgress = Math.min(1, 0.3 + (s.t / strikeDur) * 0.7);
      s.hitPhase = Math.min(1, s.t / strikeDur);
      // 终结技：下砸途中进入慢镜头
      scale = fin ? (s.hitPhase > 0.55 ? 0.18 : 0.55) : 0.8;
      s.slowmo = fin ? Math.min(1, s.hitPhase * 1.4) : 0.25;
      if (s.t >= strikeDur) {
        s.phase = "impact";
        s.t = 0;
        s.moveProgress = 1;
        s.hitPhase = 1;
        s.combo++;
        const power = fin ? 3 : m.id === "throw" ? 1.8 : m.id === "combo" ? 1.4 : 1.1;
        const perfect = m.perfect;
        // 顿帧：完美更长
        s.hitStop = fin ? 0.42 : perfect ? 0.2 : 0.12;
        s.shake = Math.min(1, (fin ? 1 : 0.45) * (perfect ? 1.25 : 1));
        s.flash = fin ? 1 : perfect ? 0.35 : 0.15;
        s.popupSeq++;
        s.popup = {
          text: perfect ? `完美! ${m.sfx}` : m.sfx,
          kind: fin ? "final" : perfect ? "perfect" : "good",
          seq: s.popupSeq,
        };
        s.rage = Math.min(1, s.rage + 0.2);
        if (fin) {
          s.finalBlow = true;
          s.finisher = FINISHER_NAMES[Math.floor(rnd() * FINISHER_NAMES.length) % FINISHER_NAMES.length];
          events.emit("execFinisher", { smoker: s.smoker, name: s.finisher });
        }
        events.emit("execHit", {
          smoker: s.smoker,
          moveId: m.id,
          power,
          perfect,
          x: s.sx,
          y: 1.45,
          z: s.sz,
        });
      }
      break;
    }

    case "impact": {
      // 命中后的慢镜头：烟人飞出。
      // 终结技是「流星击飞」：受击动作长 2.4 秒游戏时间，按游戏时间累计推进——
      // 前段极慢（看清被击飞的一瞬），后段加速（看清坠回）。
      if (fin) {
        // 先用上一帧的缩放推进，再按已推进的游戏时间决定本帧缩放
        s.meteorT += rawDt * Math.max(scale, 0.05);
        const g = s.meteorT;
        scale = g < 0.25 ? 0.16 : Math.min(1.1, 0.16 + (g - 0.25) * 1.2);
        s.slowmo = g < 0.9 ? 1 : Math.max(0, 1 - (g - 0.9) * 1.6);
        if (g >= 2.4) {
          s.phase = "outro";
          s.t = 0;
        }
      } else {
        s.slowmo = 0.6;
        scale = 0.3;
        if (s.t >= 0.85) {
          s.phase = "recover";
          s.t = 0;
        }
      }
      break;
    }

    case "recover": {
      // 收招并进入下一招
      const dur = 0.55;
      s.slowmo = Math.max(0, 0.6 - s.t * 2);
      scale = 0.6 + Math.min(0.4, s.t / dur);
      if (s.t >= dur) {
        const next = s.queue[m.index + 1];
        if (next) {
          s.move = next;
          s.move.perfect = false;
          s.phase = next.id === "finisher" ? "finisher_windup" : "windup";
          s.t = 0;
          s.moveProgress = 0;
          s.hitPhase = 0;
          s.qte = null;
          if (next.id === "finisher") {
            s.charging = true;
            s.chargeTime = 0;
            s.rage = 1;
            events.emit("say", { npc: s.smoker, pool: "smoker_repent", emphasis: true, duration: 2.4 });
          } else {
            events.emit("execMove", { smoker: s.smoker, moveId: next.id, index: next.index, total: next.total, perfect: false });
          }
        } else {
          s.phase = "outro";
          s.t = 0;
        }
      }
      break;
    }

    case "finisher_windup": {
      // 终结技蓄力：暴怒、镜头环绕、慢镜头渐入
      const dur = 2.0;
      s.charging = true;
      s.chargeTime += rawDt;
      s.rage = 1;
      s.slowmo = Math.min(1, s.t / dur);
      s.moveProgress = Math.min(0.3, (s.t / dur) * 0.3);
      s.hitPhase = 0;
      scale = 0.7 - Math.min(0.35, (s.t / dur) * 0.35);
      if (!s.qte && s.t >= dur * 0.45) {
        s.qte = { active: true, t: 0, perfect: [0.74, 0.9], good: [0.58, 0.97] };
      }
      if (s.qte) {
        s.qte.t += rawDt * 0.55;
        if (s.qte.t >= 1) {
          s.qte = null;
          s.charging = false;
          events.emit("execJudge", { kind: "miss" });
          s.phase = "strike";
          s.t = 0;
        }
      } else if (s.t >= dur) {
        s.phase = "strike";
        s.t = 0;
        s.charging = false;
        events.emit("execMove", { smoker: s.smoker, moveId: m.id, index: m.index, total: m.total, perfect: false });
      }
      break;
    }

    case "outro": {
      // 收尾：群众叫好，烟人认错
      s.slowmo = Math.max(0, 1 - s.t / 1.2);
      scale = 0.5 + Math.min(0.5, s.t / 1.5);
      s.rage = Math.max(0, 1 - s.t / 2);
      if (s.t >= 2.6) {
        s.done = true;
      }
      break;
    }

    default:
      break;
  }

  // 整体进度（供相机多机位）
  const seg = 1 / s.queue.length;
  const localP =
    s.phase === "intro"
      ? 0
      : s.phase === "windup"
        ? 0.15
        : s.phase === "finisher_windup"
          ? Math.min(0.3, s.t / 2.0 * 0.3)
          : s.phase === "strike"
            ? 0.3 + s.hitPhase * 0.4
            : s.phase === "impact"
              ? 0.7 + Math.min(0.3, s.t / (isFinisher(s) ? 2.6 : 0.85) * 0.3)
              : 1;
  s.progress = Math.min(1, m.index * seg + localP * seg);

  s.timeScale = scale;
  return scale;
}
