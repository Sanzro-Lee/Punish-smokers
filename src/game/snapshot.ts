import type { LevelDef } from "./content/levelTypes";
import type { Bubble, Npc, Player } from "./sim/entities";
import type { ConfrontState } from "./sim/confront";
import type { ExecutionState } from "./sim/execution";
import type { InputDevice, Phase } from "./uiContract";

/**
 * 游戏快照：游戏控制器每帧汇总的只读视图，供 HUD 构建器使用。
 * HUD 不直接读仿真内部对象。
 */
export interface GameSnapshot {
  phase: Phase;
  levelIndex: number;
  def: LevelDef | null;
  player: Player | null;
  npcs: Npc[];
  timeLeft: number;
  timeTotal: number;
  credibility: number;
  maxCredibility: number;
  caught: number;
  escaped: number;
  smokersTotal: number;
  objective: string;
  prompt: { key: string; text: string } | null;
  targetId: string | null;
  /** 玩家与目标的距离 */
  targetDist: number;
  /** 目标嫌疑度 */
  targetSuspicion: number;
  viewfinder: boolean;
  zoom: number;
  focus: number;
  shotFlash: number;
  alertness: number;
  crouched: boolean;
  toast: { text: string; kind: "info" | "good" | "bad" | "warn"; life: number; seq: number } | null;
  bubbles: Bubble[];
  confront: ConfrontState | null;
  execution: ExecutionState | null;
  shake: number;
  paused: boolean;
  showHints: boolean;
  inputDevice: InputDevice;
  fade: number;
  debug: string;
  /** 剩余胶卷 */
  film: number;
  filmMax: number;
}
