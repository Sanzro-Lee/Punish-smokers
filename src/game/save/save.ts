import type { Settings } from "../uiContract";

/** 存档：只保存可序列化的进度与设置，不保存渲染对象。 */

const KEY = "smoker-buster:save:v1";

export interface SaveData {
  /** 已解锁到第几关（0-based） */
  unlocked: number;
  /** 每关最佳成绩 */
  best: { rank: string; score: number }[];
  settings: Settings;
  /** 是否看过新手引导 */
  tutorialDone: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  master: 0.8,
  music: 0.5,
  sens: 1,
  invertY: false,
  quality: "medium",
  shake: 1,
  hints: true,
  reduceMotion: false,
};

function defaultSave(): SaveData {
  return { unlocked: 0, best: [], settings: { ...DEFAULT_SETTINGS }, tutorialDone: false };
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    const data = JSON.parse(raw) as Partial<SaveData>;
    const base = defaultSave();
    return {
      unlocked: typeof data.unlocked === "number" ? Math.max(0, data.unlocked) : 0,
      best: Array.isArray(data.best) ? data.best : [],
      settings: { ...base.settings, ...(data.settings ?? {}) },
      tutorialDone: !!data.tutorialDone,
    };
  } catch {
    return defaultSave();
  }
}

export function storeSave(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* 隐私模式或存储已满：忽略 */
  }
}

/** 记录一次通关，返回是否刷新了最佳成绩 */
export function recordResult(data: SaveData, levelIndex: number, rank: string, score: number, totalLevels: number): boolean {
  const order = "FDCBAS";
  const prev = data.best[levelIndex];
  let newBest = false;
  if (!prev || score > prev.score || order.indexOf(rank) > order.indexOf(prev.rank)) {
    data.best[levelIndex] = { rank, score: Math.max(score, prev?.score ?? 0) };
    newBest = true;
  }
  if (rank !== "F" && levelIndex + 1 < totalLevels) {
    data.unlocked = Math.max(data.unlocked, levelIndex + 1);
  }
  storeSave(data);
  return newBest;
}
