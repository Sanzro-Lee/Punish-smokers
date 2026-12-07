/**
 * UI 契约：界面层（ui/）只依赖这里的类型，只读 HudState、只发 UiAction。
 * 仿真层（game/sim）负责产生 HudState。两者不互相 import 具体实现。
 */

export type Phase = 'menu' | 'intro' | 'investigate' | 'confront' | 'execution' | 'result';

export type InputDevice = 'kbm' | 'touch' | 'gamepad';

/** 证据数量（针对当前目标） */
export interface EvidenceView {
  /** 照片证据 0..2（0 无，1 模糊，2 清晰） */
  photo: number;
  /** 烟头物证 0..1 */
  butt: number;
  /** 目击证词 0..2 */
  witness: number;
}

export interface TargetView {
  id: string;
  /** 显示名，例如 "蓝夹克男" */
  name: string;
  /** 外貌短描述 */
  desc: string;
  /** 嫌疑度 0..1（玩家观察到的可疑程度） */
  suspicion: number;
  evidence: EvidenceView;
  /** 距离（米） */
  distance: number;
  /** 该目标是否为可对质的嫌疑人（男性路人） */
  suspect: boolean;
  /** 可执行的动作（UI 据此显示提示） */
  canConfront: boolean;
  canTalk: boolean;
  canPickup: boolean;
}

export interface BubbleState {
  id: string;
  /** 说话人类型，决定气泡配色 */
  speaker: 'smoker' | 'npc' | 'player' | 'system';
  name: string;
  text: string;
  /** 屏幕坐标（CSS 像素），气泡尖角指向该点 */
  x: number;
  y: number;
  /** 气泡放在锚点的哪一侧 */
  side: 'left' | 'right' | 'top';
  visible: boolean;
  /** 强调（大声/震惊），放大并抖动 */
  emphasis: boolean;
  /** 0..1 出现动画进度 */
  appear: number;
}

export type StatementTag = 'photo' | 'butt' | 'witness' | 'pressure';

export interface QteView {
  active: boolean;
  /** 0..1，外圈收拢进度；到达 1 时超时 */
  t: number;
  /** 完美窗口 [start, end]（0..1） */
  perfect: [number, number];
  /** 有效窗口 [start, end] */
  good: [number, number];
}

export interface ConfrontView {
  active: boolean;
  smokerName: string;
  smokerDesc: string;
  /** 嘴硬值 0..100，归零即破防 */
  meter: number;
  /** 归零后为 true */
  broken: boolean;
  /** 烟人当前的话 */
  statement: string;
  statementTag: StatementTag;
  round: number;
  /** 四个选项是否可用（没有的证据不能选） */
  options: { photo: boolean; butt: boolean; witness: boolean; pressure: boolean };
  /** 当前这句是否已被成功反驳 */
  resolved: boolean;
  qte: QteView | null;
  /** 最近一次判定结果，at 为递增序号，用于触发 UI 动画 */
  last: { kind: 'perfect' | 'good' | 'wrong' | 'miss'; text: string; seq: number } | null;
  /** 群众情绪 0..1 */
  crowd: number;
}

export interface ExecutionView {
  active: boolean;
  /** 当前第几击（从 1 开始） */
  step: number;
  totalSteps: number;
  stepName: string;
  combo: number;
  perfects: number;
  qte: QteView | null;
  /** 命中弹字，seq 递增 */
  popup: { text: string; kind: 'perfect' | 'good' | 'final'; seq: number } | null;
  /** 电影黑边 */
  letterbox: boolean;
  /** 怒气 0..1（红色暗角强度） */
  rage: number;
  /** 慢镜头强度 0..1（速度线 + 色调） */
  slowmo: number;
  /** 终结一击命中后的冲击阶段 */
  finalBlow: boolean;
  /** 全屏闪白 0..1 */
  flash: number;
  /** 终结技名称大字，null 隐藏 */
  finisher: string | null;
}

export interface ToastView {
  text: string;
  kind: 'info' | 'good' | 'bad' | 'warn';
  /** 递增序号，变化时重新播放入场动画 */
  seq: number;
  /** 剩余显示比例 0..1 */
  life: number;
}

export interface HudState {
  phase: Phase;
  levelIndex: number;
  levelName: string;
  levelSubtitle: string;

  /** 左上角目标短句 */
  objective: string;
  /** 剩余秒数与总秒数（事件倒计时，例如公交车进站） */
  timeLeft: number;
  timeTotal: number;
  /** 倒计时事件名称，例如 "公交进站" */
  eventName: string;

  /** 公信力（冤枉人会掉） */
  credibility: number;
  maxCredibility: number;

  smokersTotal: number;
  caught: number;
  escaped: number;

  /** 情境提示；key 为按键标签（随输入设备变化，如 "E" / "A" / "点"） */
  prompt: { key: string; text: string } | null;

  /** 准星对着的可交互对象 */
  target: TargetView | null;

  /** 举起手机取景器 */
  viewfinder: boolean;
  /** 变焦倍率 1..4 */
  zoom: number;
  /** 对焦质量 0..1（准星变成绿色） */
  focus: number;
  /** 拍照闪光 0..1 */
  shotFlash: number;

  /** 潜行状态 */
  crouched: boolean;
  /** 被注意程度 0..1（最高的那位烟人的警觉） */
  alertness: number;

  toast: ToastView | null;
  bubbles: BubbleState[];

  confront: ConfrontView | null;
  execution: ExecutionView | null;

  /** 屏幕震动强度 0..1（由引擎设置） */
  shake: number;
  /** 暂停 */
  paused: boolean;
  /** 显示操作提示 */
  showHints: boolean;
  inputDevice: InputDevice;
  /** 淡入淡出黑幕 0..1（1 全黑） */
  fade: number;
  /** 调试信息（可为空串） */
  debug: string;
}

export interface ResultView {
  levelIndex: number;
  levelName: string;
  success: boolean;
  failReason: string;
  caught: number;
  smokersTotal: number;
  escaped: number;
  timeUsed: number;
  timeTotal: number;
  perfectPressures: number;
  perfectHits: number;
  wrongAccusations: number;
  photosTaken: number;
  witnesses: number;
  score: number;
  rank: 'S' | 'A' | 'B' | 'C' | 'F';
  unlockedNext: boolean;
  isLastLevel: boolean;
  /** 新纪录 */
  newBest: boolean;
}

export interface MenuLevelView {
  index: number;
  name: string;
  subtitle: string;
  /** 一句话场景描述 */
  blurb: string;
  unlocked: boolean;
  bestRank: string;
  bestScore: number;
  /** 难度 1..5 */
  difficulty: number;
}

export interface Settings {
  /** 主音量 0..1 */
  master: number;
  /** 音乐音量 0..1 */
  music: number;
  /** 视角灵敏度 0.2..3 */
  sens: number;
  invertY: boolean;
  /** 画质 */
  quality: 'low' | 'medium' | 'high';
  /** 镜头震动 0..1 */
  shake: number;
  /** 显示操作提示 */
  hints: boolean;
  /** 减少动态效果（关闭闪白/速度线/剧烈震动） */
  reduceMotion: boolean;
}

export type UiAction =
  | { type: 'start_level'; index: number }
  | { type: 'resume' }
  | { type: 'restart' }
  | { type: 'next_level' }
  | { type: 'to_menu' }
  | { type: 'pause' }
  | { type: 'toggle_help' }
  | { type: 'toggle_settings' }
  | { type: 'setting'; key: keyof Settings; value: number | boolean | string }
  | { type: 'confront_option'; option: 'photo' | 'butt' | 'witness' | 'pressure' }
  | { type: 'qte_hit' }
  | { type: 'ui_sound'; name: 'ui_click' | 'ui_hover' }
  /** 菜单导航（手柄/键盘）：引擎把物理输入转成这些动作交给 UI */
  | { type: 'nav'; dir: 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' };

export interface UiHandlers {
  onAction(action: UiAction): void;
}

export interface UiApi {
  /** 每帧调用；内部必须做差量更新，不能每帧重建 DOM */
  update(state: HudState): void;
  /** 显示/刷新主菜单 */
  showMenu(levels: MenuLevelView[], settings: Settings): void;
  /** 关卡开场卡片（phase==='intro' 时由 update 驱动内容） */
  setIntro(levelName: string, subtitle: string, briefing: string, tips: string[]): void;
  /** 结算界面 */
  showResult(result: ResultView): void;
  /** 隐藏结算/菜单等模态层，回到游戏 HUD */
  hideOverlays(): void;
  /** 手动触发一次导航焦点移动（来自键盘/手柄） */
  navigate(dir: 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back'): void;
  dispose(): void;
}

export declare function createUi(root: HTMLElement, handlers: UiHandlers): UiApi;
