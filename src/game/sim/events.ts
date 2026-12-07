import type { Npc } from "./entities";
import type { LinePools } from "./lines";

/**
 * 仿真事件：仿真层只负责「发生了什么」，表现层（音效/特效/气泡/镜头）订阅这些事件。
 * 这样规则与表现解耦，慢镜头的时间缩放也只影响仿真，不影响事件派发。
 */

export interface SayEvent {
  npc: Npc;
  /** 用台词池（随机取） */
  pool?: keyof LinePools;
  /** 或直接给文本（优先） */
  text?: string;
  emphasis?: boolean;
  /** 气泡持续时间（秒），省略按字数计算 */
  duration?: number;
}

export interface SimEventMap {
  /** NPC 说话 */
  say: SayEvent;
  /** 玩家说话（气泡挂在玩家身上） */
  playerSay: { text: string; emphasis?: boolean; duration?: number };
  /** 系统提示（Toast） */
  toast: { text: string; kind: "info" | "good" | "bad" | "warn"; duration?: number };
  /** 打火机 */
  lighter: Npc;
  /** 吐烟 */
  puff: Npc;
  /** 踩灭烟头（掉落物证） */
  stomp: Npc;
  /** 咳嗽 */
  cough: Npc;
  /** 烟人警觉（进入 hiding/pretending） */
  alert: Npc;
  /** 烟人溜走 */
  escaped: Npc;
  /** 拍照完成 */
  photo: { target: Npc | null; quality: 0 | 1 | 2; reason?: string };
  /** 拾取烟头 */
  pickup: { npc: Npc };
  /** 获得证词 */
  witness: { npc: Npc; smoker: Npc };
  /** 冤枉好人 */
  wrongAccuse: { npc: Npc };
  /** 进入对质 */
  confrontStart: { smoker: Npc };
  /** 对质中的一句台词（烟人） */
  confrontLine: { smoker: Npc; text: string; tag: "photo" | "butt" | "witness" | "pressure" };
  /** 对质判定 */
  confrontJudge: { kind: "perfect" | "good" | "wrong" | "miss"; text: string; damage: number };
  /** 对质结束 */
  confrontEnd: { smoker: Npc; success: boolean };
  /** 处决开始 */
  execStart: { smoker: Npc };
  /** 处决出招（每招开始） */
  execMove: { smoker: Npc; moveId: string; index: number; total: number; perfect: boolean };
  /** 处决命中 */
  execHit: { smoker: Npc; moveId: string; power: number; perfect: boolean; x: number; y: number; z: number };
  /** 处决 QTE 判定 */
  execJudge: { kind: "perfect" | "good" | "miss" };
  /** 终结技 */
  execFinisher: { smoker: Npc; name: string };
  /** 处决完成 */
  execEnd: { smoker: Npc; perfects: number; total: number };
  /** 关卡事件倒计时归零 */
  levelEvent: { name: string; text: string };
  /** 关卡结束 */
  levelEnd: { success: boolean; reason: string };
}

export type SimEventName = keyof SimEventMap;
export type SimEventHandler<K extends SimEventName> = (payload: SimEventMap[K]) => void;

export interface SimEvents {
  on<K extends SimEventName>(name: K, handler: SimEventHandler<K>): () => void;
  emit<K extends SimEventName>(name: K, payload: SimEventMap[K]): void;
}

export function createSimEvents(): SimEvents {
  const map = new Map<SimEventName, Set<SimEventHandler<never>>>();
  return {
    on(name, handler) {
      let set = map.get(name);
      if (!set) {
        set = new Set();
        map.set(name, set);
      }
      set.add(handler as SimEventHandler<never>);
      return () => {
        set?.delete(handler as SimEventHandler<never>);
      };
    },
    emit(name, payload) {
      const set = map.get(name);
      if (!set) return;
      for (const h of set) {
        try {
          (h as SimEventHandler<typeof name>)(payload);
        } catch (err) {
          console.error("[sim] event handler error", name, err);
        }
      }
    },
  };
}
