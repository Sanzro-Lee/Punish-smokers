/**
 * 内联 SVG 图标（零依赖、零网络）。
 * 全部使用 currentColor，由 CSS 控制颜色。
 */

const svg = (body: string, vb = "0 0 24 24"): string =>
  `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  /** 公信力（徽章） */
  badge: svg(
    '<path d="M12 2l2.6 2.1 3.3-.4 1 3.2 2.9 1.7-1.2 3.1 1.2 3.1-2.9 1.7-1 3.2-3.3-.4L12 22l-2.6-2.1-3.3.4-1-3.2-2.9-1.7L3.4 12 2.2 8.9l2.9-1.7 1-3.2 3.3.4z"/><path d="M8.5 12.2l2.4 2.4 4.6-5"/>',
  ),
  /** 眼睛（被注意程度） */
  eye: svg('<path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>'),
  /** 相机 / 照片证据 */
  photo: svg('<path d="M3 8h3l1.6-2.5h8.8L18 8h3v11H3z"/><circle cx="12" cy="13" r="3.6"/>'),
  /** 烟头物证 */
  butt: svg('<rect x="4" y="9" width="12" height="6" rx="1.5"/><path d="M16 9v6"/><path d="M19 6c1.6 1.2 1.6 2.6 0 3.8s-1.6 2.6 0 3.8"/><path d="M6 12h6"/>'),
  /** 证词（对话） */
  witness: svg('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>'),
  /** 怒斥（闪电） */
  pressure: svg('<path d="M13 2L5 13h6l-1 9 8-12h-6z"/>'),
  /** 键鼠 */
  kbm: svg('<rect x="2" y="6" width="14" height="10" rx="2"/><path d="M5 9h1M8 9h1M11 9h1M5 12h7"/><rect x="18" y="4" width="4" height="12" rx="2"/><path d="M20 7v2"/>'),
  /** 触摸 */
  touch: svg('<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M10 5h4"/><circle cx="12" cy="18" r="1"/>'),
  /** 手柄 */
  gamepad: svg('<path d="M6 9h12a4 4 0 014 4v2a3 3 0 01-5.4 1.8L15.5 15h-7l-1.1 1.8A3 3 0 012 15v-2a4 4 0 014-4z"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="16.5" cy="11.5" r=".8"/><circle cx="18.5" cy="13.5" r=".8"/>'),
  /** 锁 */
  lock: svg('<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/>'),
  /** 星（难度） */
  star: '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.7L12 17.4 6.1 20.8l1.3-6.7L2.5 9.5l6.6-.8z"/></svg>',
  /** 对质（交叉的手指/剑） */
  confront: svg('<path d="M5 19L19 5M19 5h-5M19 5v5"/><path d="M5 5l14 14M5 5h5M5 5v5"/>'),
  /** 出击（拳头/冲击） */
  strike: svg('<path d="M4 13l5-5 4 1 3-3 4 4-3 3 1 4-4 4H8z"/><path d="M9 10l2 2"/>'),
  /** 暂停 */
  pause: svg('<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>'),
  /** 设置（齿轮） */
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/>'),
  /** 说明书 */
  help: svg('<path d="M4 4h7a3 3 0 013 3v13a2.5 2.5 0 00-2.5-2.5H4z"/><path d="M20 4h-7a3 3 0 00-3 3v13a2.5 2.5 0 012.5-2.5H20z"/>'),
  /** 关闭 */
  close: svg('<path d="M5 5l14 14M19 5L5 19"/>'),
  /** 计时器 */
  clock: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/>'),
  /** 目标 */
  target: svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/>'),
  /** 逃跑（跑动） */
  run: svg('<circle cx="15" cy="5" r="2"/><path d="M6 21l3-6 3-2 1-4-4 2-2 3M13 9l3 2 3 1M12 15l3 2v4"/>'),
  /** 勾 */
  check: svg('<path d="M4 12.5l5 5L20 6.5"/>'),
} as const;

export type IconName = keyof typeof ICONS;

/** 返回图标 HTML 字符串（未知名字返回空串） */
export function icon(name: IconName | (string & {})): string {
  return (ICONS as Record<string, string>)[name] ?? "";
}
