import type { Npc } from "./entities";
import type { SimEvents } from "./events";
import { line, type LinePools } from "./lines";
import type { StatementTag } from "../uiContract";

/**
 * 对质剧本：烟人死不承认，玩家用证据一句一句打脸，直到「嘴硬值」归零。
 *
 * 规则：
 *  - 每回合烟人抛出一句狡辩，带一个标签（photo/butt/witness/pressure），表示他在反驳哪类证据。
 *  - 玩家从四个选项里选：
 *      photo    出示照片   —— 需要 photoLevel ≥ 1（模糊 1 / 清晰 2）
 *      butt     出示烟头   —— 需要捡到他的烟头
 *      witness  传唤证人   —— 需要 witnessCount ≥ 1
 *      pressure 怒斥       —— 不需要证据，但风险最高
 *  - 选对（与标签匹配，且证据足够）→ 嘴硬值大幅下降；选错 → 烟人得意，嘴硬值小幅回升。
 *  - 怒斥总是可用：进入 QTE（收缩圈），按准时机 → 完美/有效/失误。
 *      完美 = 大幅下降；有效 = 小幅下降；失误 = 被反唇相讥，嘴硬值上升。
 *  - 照片清晰度、证词数量会放大对应选项的伤害。
 *  - 嘴硬值归零 → 破防 → 进入处决。
 *  - 没有任何证据也可以硬刚：连续怒斥也能打穿，但更慢、更容易失误。
 */

export type ConfrontOption = "photo" | "butt" | "witness" | "pressure";
export type JudgeKind = "perfect" | "good" | "wrong" | "miss";

export interface ConfrontState {
  smoker: Npc;
  /** 嘴硬值 0..100 */
  meter: number;
  maxMeter: number;
  round: number;
  statement: string;
  statementTag: StatementTag;
  resolved: boolean;
  /** 当前这句是否已经处理完（等待下一句） */
  waiting: number;
  /** 群众情绪 0..1 */
  crowd: number;
  /** QTE 状态 */
  qte: { active: boolean; t: number; perfect: [number, number]; good: [number, number]; result: JudgeKind | null } | null;
  /** 最近一次判定 */
  last: { kind: JudgeKind; text: string; seq: number } | null;
  seq: number;
  /** 玩家当前可用的选项 */
  options: Record<ConfrontOption, boolean>;
  /** 已经用过的证据（每类只能打脸一次） */
  used: Record<"photo" | "butt" | "witness", boolean>;
  /** 阶段：opening（开场嘴硬）→ rounds → broken */
  phase: "opening" | "rounds" | "broken";
  /** 破防后的计时 */
  brokenTime: number;
  /** 上一句用过的台词，避免重复 */
  lastLines: Partial<Record<StatementTag, string>>;
  perfects: number;
  /** 怒斥连击 */
  streak: number;
}

const REBUT_POOL: Record<StatementTag, keyof LinePools> = {
  photo: "smoker_rebut_photo",
  butt: "smoker_rebut_butt",
  witness: "smoker_rebut_witness",
  pressure: "smoker_rebut_pressure",
};

const TAG_LABEL: Record<StatementTag, string> = {
  photo: "照片",
  butt: "烟头",
  witness: "证词",
  pressure: "怒斥",
};

export function createConfront(smoker: Npc, events: SimEvents): ConfrontState {
  const s: ConfrontState = {
    smoker,
    meter: 100,
    maxMeter: 100,
    round: 0,
    statement: line("smoker_confront_open"),
    statementTag: "pressure",
    resolved: false,
    waiting: 0,
    crowd: 0.15,
    qte: null,
    last: null,
    seq: 0,
    options: { photo: false, butt: false, witness: false, pressure: true },
    used: { photo: false, butt: false, witness: false },
    phase: "opening",
    brokenTime: 0,
    lastLines: {},
    perfects: 0,
    streak: 0,
  };
  refreshOptions(s);
  events.emit("confrontLine", { smoker, text: s.statement, tag: s.statementTag });
  return s;
}

export function refreshOptions(s: ConfrontState): void {
  const n = s.smoker;
  // 每类证据只能「打脸」一次：用过后置灰，避免同一张照片反复提交
  s.options.photo = n.photoLevel >= 1 && !s.used.photo;
  s.options.butt = !!n.butt && n.butt.picked && !s.used.butt;
  s.options.witness = n.witnessCount >= 1 && !s.used.witness;
  s.options.pressure = true;
}

/** 进入下一回合：烟人换一句狡辩 */
export function nextRound(s: ConfrontState, events: SimEvents, rnd: () => number): void {
  s.round++;
  s.phase = "rounds";
  s.resolved = false;
  // 标签选择：优先选玩家「有证据」的标签，让玩家有机会打脸；偶尔出玩家没有的（需要靠怒斥）
  const pool: StatementTag[] = [];
  if (s.options.photo) pool.push("photo", "photo");
  if (s.options.butt) pool.push("butt", "butt");
  if (s.options.witness) pool.push("witness", "witness");
  pool.push("pressure");
  // 35% 概率出玩家没有证据的标签（制造压力）
  if (rnd() < 0.35) {
    const all: StatementTag[] = ["photo", "butt", "witness"];
    const locked = all.filter((t) => !s.options[t]);
    if (locked.length > 0) pool.push(locked[Math.floor(rnd() * locked.length) % locked.length]);
  }
  const tag = pool[Math.floor(rnd() * pool.length) % pool.length];
  s.statementTag = tag;
  const text = line(REBUT_POOL[tag], s.lastLines[tag]);
  s.lastLines[tag] = text;
  s.statement = text;
  s.waiting = 0;
  events.emit("confrontLine", { smoker: s.smoker, text, tag });
}

/** 玩家选择一个选项 */
export function chooseOption(
  s: ConfrontState,
  option: ConfrontOption,
  events: SimEvents,
  rnd: () => number,
  playerLine: (pool: keyof LinePools) => void
): void {
  if (s.phase === "broken" || s.qte?.active) return;
  if (!s.options[option]) return;
  if (s.resolved) return;

  if (option === "pressure") {
    // 进入 QTE
    const speed = 0.55 + Math.min(0.35, s.round * 0.04);
    s.qte = {
      active: true,
      t: 0,
      perfect: [0.74, 0.9],
      good: [0.6, 0.97],
      result: null,
    };
    void speed;
    playerLine("player_pressure");
    return;
  }

  // 证据类选项：选对标签 → 打脸；选错 → 被反驳
  const playerPool: keyof LinePools =
    option === "photo" ? "player_present_photo" : option === "butt" ? "player_present_butt" : "player_call_witness";
  playerLine(playerPool);
  // 证据一旦出示就消耗掉（不管这次有没有说到点上），不能再提交第二次
  s.used[option] = true;

  // 开场阶段：烟人还没开始具体狡辩，先发制人——任何证据都算有效打击
  const opening = s.phase === "opening";
  if (opening || option === s.statementTag) {
    // 命中：伤害取决于证据质量
    let dmg = 26;
    if (option === "photo") dmg = s.smoker.photoLevel >= 2 ? 38 : 22;
    if (option === "witness") dmg = 22 + (s.smoker.witnessCount - 1) * 9;
    if (option === "butt") dmg = 34;
    applyDamage(s, dmg, "good", events, option === "photo" && s.smoker.photoLevel >= 2 ? "铁证如山!" : "反驳成功!");
  } else {
    // 选错：烟人得意，嘴硬值小幅回升（但证据是真的，不会完全白给）
    applyDamage(s, -6, "wrong", events, "没说到点上");
    events.emit("say", { npc: s.smoker, pool: "smoker_cocky", emphasis: true });
  }
  void rnd;
}

/** QTE 按下 */
export function qteHit(s: ConfrontState, events: SimEvents, rnd: () => number): void {
  const q = s.qte;
  if (!q || !q.active) return;
  const t = q.t;
  let kind: JudgeKind;
  if (t >= q.perfect[0] && t <= q.perfect[1]) kind = "perfect";
  else if (t >= q.good[0] && t <= q.good[1]) kind = "good";
  else kind = "miss";
  q.active = false;
  q.result = kind;
  s.qte = null;

  if (kind === "perfect") {
    s.perfects++;
    s.streak++;
    const dmg = 30 + Math.min(12, s.streak * 3);
    applyDamage(s, dmg, "perfect", events, "完美怒斥!");
    events.emit("say", { npc: s.smoker, pool: "smoker_rebut_pressure", emphasis: false });
  } else if (kind === "good") {
    s.streak = 0;
    applyDamage(s, 16, "good", events, "怒斥有效");
    events.emit("say", { npc: s.smoker, pool: "smoker_rebut_pressure", emphasis: false });
  } else {
    s.streak = 0;
    applyDamage(s, -10, "miss", events, "被顶了回来");
    events.emit("say", { npc: s.smoker, pool: "smoker_cocky", emphasis: true });
  }
  void rnd;
}

/** QTE 超时 */
export function qteTimeout(s: ConfrontState, events: SimEvents): void {
  if (!s.qte?.active) return;
  s.qte = null;
  s.streak = 0;
  applyDamage(s, -6, "miss", events, "错过时机");
  events.emit("say", { npc: s.smoker, pool: "smoker_cocky", emphasis: true });
}

function applyDamage(s: ConfrontState, dmg: number, kind: JudgeKind, events: SimEvents, text: string): void {
  s.meter = Math.max(0, Math.min(s.maxMeter, s.meter - dmg));
  s.seq++;
  s.last = { kind, text, seq: s.seq };
  s.crowd = Math.max(0, Math.min(1, s.crowd + (dmg > 0 ? 0.18 : -0.1)));
  s.resolved = true;
  s.waiting = 0;
  events.emit("confrontJudge", { kind, text, damage: dmg });
  if (s.meter <= 0 && s.phase !== "broken") {
    s.phase = "broken";
    s.brokenTime = 0;
    s.statement = line("smoker_breakdown");
    s.statementTag = "pressure";
    events.emit("say", { npc: s.smoker, pool: "smoker_breakdown", emphasis: true, duration: 3 });
    events.emit("confrontLine", { smoker: s.smoker, text: s.statement, tag: "pressure" });
  }
}

/** 每帧推进 */
export function updateConfront(s: ConfrontState, dt: number, events: SimEvents, rnd: () => number): void {
  if (s.qte?.active) {
    s.qte.t += dt * 0.62;
    if (s.qte.t >= 1) qteTimeout(s, events);
    return;
  }
  if (s.phase === "broken") {
    s.brokenTime += dt;
    return;
  }
  if (s.resolved) {
    s.waiting += dt;
    if (s.waiting > 1.25) nextRound(s, events, rnd);
  } else if (s.phase === "opening") {
    // 开场：玩家可以选择直接开打；也可以先听他说
    s.waiting += dt;
    if (s.waiting > 4.5) nextRound(s, events, rnd);
  }
}

export function tagLabel(tag: StatementTag): string {
  return TAG_LABEL[tag];
}
