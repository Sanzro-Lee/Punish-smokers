/// <reference path="./vite-env.d.ts" />
/**
 * 灭烟人 —— DOM 界面层。
 * 只依赖 ../game/uiContract；只读 HudState、只发 UiAction；不触碰 Three.js。
 *
 * 性能约定：update() 每帧调用，全部走差量写入（changed() 缓存上次值），
 * 气泡按 id 复用节点，动画交给 CSS。
 */
import type {
  BubbleState,
  ConfrontView,
  ExecutionView,
  HudState,
  InputDevice,
  MenuLevelView,
  QteView,
  ResultView,
  Settings,
  StatementTag,
  UiAction,
  UiApi,
  UiHandlers,
} from "../game/uiContract";
import { icon } from "./icons";
import "./ui.css";

type El = HTMLElement;
type NavDir = "up" | "down" | "left" | "right" | "confirm" | "back";

/* ===========================================================
   小工具
   =========================================================== */

/** 创建元素（仅构建期用 innerHTML，运行时文本一律走 textContent） */
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  html?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

/** 每个元素的上次写入值缓存，用于差量更新 */
const store = new WeakMap<Element, Record<string, unknown>>();

function changed(e: Element, key: string, value: unknown): boolean {
  let rec = store.get(e);
  if (!rec) {
    rec = {};
    store.set(e, rec);
  }
  if (rec[key] === value) return false;
  rec[key] = value;
  return true;
}

function text(e: El, value: string): void {
  if (changed(e, "t", value)) e.textContent = value;
}
function flag(e: El, cls: string, on: boolean): void {
  if (changed(e, "c:" + cls, on)) e.classList.toggle(cls, on);
}
function show(e: El, on: boolean): void {
  if (changed(e, "hidden", on)) e.hidden = !on;
}
function css(e: El, prop: string, value: string): void {
  if (changed(e, "s:" + prop, value)) e.style.setProperty(prop, value);
}
function attr(e: Element, name: string, value: string): void {
  if (changed(e, "a:" + name, value)) e.setAttribute(name, value);
}

/** SVG 元素创建（QTE 环用） */
const SVGNS = "http://www.w3.org/2000/svg";
function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  return e;
}

/** 重播一个 CSS 动画类（移除 → 强制 reflow → 加回） */
function replay(e: El, cls: string): void {
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const fmtTime = (sec: number): string => {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? "0" : ""}${r}`;
};
/** 量化到 0.001，避免每帧写几乎相同的值 */
const q3 = (v: number): string => String(Math.round(clamp01(v) * 1000) / 1000);

/* ===========================================================
   HUD 骨架
   =========================================================== */

interface HudRefs {
  root: El;
  obj: El;
  objText: El;
  objCount: El;
  objBar: El;
  objEsc: El;
  objEscNum: El;
  cred: El;
  credBar: El;
  credNum: El;
  timer: El;
  timerEv: El;
  timerNum: El;
  device: El;
  cross: El;
  vf: El;
  vfZoom: El;
  stealth: El;
  stealthBar: El;
  stealthTag: El;
  stealthEye: El;
  prompt: El;
  promptKey: El;
  promptText: El;
  tcard: El;
  tcName: El;
  tcKind: El;
  tcDist: El;
  tcDesc: El;
  susBar: El;
  susNum: El;
  evPhoto: El;
  evPhotoNum: El;
  evButt: El;
  evButtNum: El;
  evWit: El;
  evWitNum: El;
  actConfront: El;
  actTalk: El;
  actPickup: El;
  toast: El;
  bubbles: El;
  debug: El;
  flash: El;
  fade: El;
}

function buildHud(): HudRefs {
  const root = h("div", "ui");
  const hud = h("div", "hud");

  /* 左上：目标条 */
  const obj = h("div", "obj plate");
  const objText = h("div", "obj-text");
  const objRow = h("div", "obj-row");
  const objCount = h("span", "obj-count");
  const objBarWrap = h("span", "obj-bar");
  const objBar = h("i");
  objBarWrap.append(objBar);
  const objEsc = h("span", "obj-escaped", icon("run"));
  const objEscNum = h("b");
  objEsc.append(objEscNum);
  objRow.append(objCount, objBarWrap, objEsc);
  obj.append(objText, objRow);

  /* 右上：状态条 */
  const status = h("div", "status");
  const cred = h("div", "st-box st-cred plate", icon("badge"));
  const credBarWrap = h("div", "st-bar");
  const credBar = h("i");
  credBarWrap.append(credBar);
  const credNum = h("span", "st-num");
  cred.append(credBarWrap, credNum);
  const timer = h("div", "st-box st-timer plate", icon("clock"));
  const timerEv = h("span", "st-ev");
  const timerNum = h("span", "st-time");
  timer.append(timerEv, timerNum);
  const device = h("div", "st-box st-device plate");
  status.append(cred, timer, device);

  /* 准星 + 取景框 */
  const cross = h("div", "cross");
  cross.append(h("div", "cross-dot"));
  const vf = h("div", "vf");
  vf.append(h("i"), h("i"), h("i"), h("i"));
  const ring = h("div", "vf-ring");
  ring.innerHTML =
    '<svg viewBox="0 0 46 46" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    '<circle class="bg" cx="23" cy="23" r="20"/><circle class="fg" cx="23" cy="23" r="20"/></svg>';
  const vfZoom = h("div", "vf-zoom");
  const vfOk = h("div", "vf-ok", "对焦完成");
  vf.append(ring, vfZoom, vfOk);
  cross.append(vf);

  /* 左下：潜行 / 警觉 */
  const stealth = h("div", "stealth plate");
  const stealthEye = h("span", "stealth-eye", icon("eye"));
  const stealthBarWrap = h("div", "stealth-bar");
  const stealthBar = h("i");
  stealthBarWrap.append(stealthBar);
  const stealthTag = h("span", "stealth-tag", "潜行");
  stealth.append(stealthEye, stealthBarWrap, stealthTag);

  /* 底部中央：情境提示 */
  const prompt = h("div", "prompt");
  const promptKey = h("kbd");
  const promptText = h("span");
  prompt.append(promptKey, promptText);

  /* 目标信息卡 */
  const tcard = h("div", "tcard");
  const tcTop = h("div", "tcard-top");
  const tcName = h("span", "tcard-name");
  const tcKind = h("span", "tcard-kind");
  const tcDist = h("span", "tcard-dist");
  tcTop.append(tcName, tcKind, tcDist);
  const tcDesc = h("div", "tcard-desc");
  const tcSus = h("div", "tcard-sus");
  const susBarWrap = h("span", "sus-bar");
  const susBar = h("i");
  susBarWrap.append(susBar);
  const susNum = h("b", "sus-num");
  tcSus.append(h("span", "", "嫌疑"), susBarWrap, susNum);
  const tcEv = h("div", "tcard-ev");
  const mkEv = (cls: string, ic: string): [El, El] => {
    const wrap = h("span", "ev " + cls, icon(ic));
    const num = h("i");
    wrap.append(num);
    return [wrap, num];
  };
  const [evPhoto, evPhotoNum] = mkEv("ev-photo", "photo");
  const [evButt, evButtNum] = mkEv("ev-butt", "butt");
  const [evWit, evWitNum] = mkEv("ev-wit", "witness");
  tcEv.append(evPhoto, evButt, evWit);
  const tcActs = h("div", "tcard-acts");
  const actConfront = h("span", "act pri", "对质");
  const actTalk = h("span", "act", "对话");
  const actPickup = h("span", "act", "拾取");
  tcActs.append(actConfront, actTalk, actPickup);
  tcard.append(tcTop, tcDesc, tcSus, tcEv, tcActs);

  /* Toast / 气泡 / 调试 */
  const toast = h("div", "toast");
  const bubbles = h("div", "bubbles");
  const debug = h("div", "debug");

  hud.append(obj, status, cross, stealth, prompt, tcard, toast, bubbles, debug);

  /* 全屏层：闪白在上、黑幕在最上 */
  const flash = h("div", "flash");
  const fade = h("div", "fade");

  root.append(hud, flash, fade);

  return {
    root,
    obj,
    objText,
    objCount,
    objBar,
    objEsc,
    objEscNum,
    cred,
    credBar,
    credNum,
    timer,
    timerEv,
    timerNum,
    device,
    cross,
    vf,
    vfZoom,
    stealth,
    stealthBar,
    stealthTag,
    stealthEye,
    prompt,
    promptKey,
    promptText,
    tcard,
    tcName,
    tcKind,
    tcDist,
    tcDesc,
    susBar,
    susNum,
    evPhoto,
    evPhotoNum,
    evButt,
    evButtNum,
    evWit,
    evWitNum,
    actConfront,
    actTalk,
    actPickup,
    toast,
    bubbles,
    debug,
    flash,
    fade,
  };
}

/* ===========================================================
   气泡（按 id 复用节点）
   =========================================================== */

interface BubbleNode {
  el: El;
  box: El;
  name: El;
  text: El;
  seen: boolean;
}

class BubblePool {
  private nodes = new Map<string, BubbleNode>();
  constructor(private host: El) {}

  /** 同步本帧气泡列表：复用节点、移除消失的 */
  sync(list: BubbleState[]): void {
    for (const n of this.nodes.values()) n.seen = false;
    for (const b of list) {
      let n = this.nodes.get(b.id);
      if (!n) {
        const el = h("div", "bb");
        const box = h("div", "bb-box");
        const name = h("div", "bb-name");
        const textEl = h("div", "bb-text");
        box.append(name, textEl);
        el.append(box);
        this.host.append(el);
        n = { el, box, name, text: textEl, seen: true };
        this.nodes.set(b.id, n);
      }
      n.seen = true;
      // 侧向与说话人决定布局与配色
      flag(n.el, "side-left", b.side === "left");
      flag(n.el, "side-right", b.side === "right");
      flag(n.el, "side-top", b.side === "top");
      flag(n.el, "s-smoker", b.speaker === "smoker");
      flag(n.el, "s-npc", b.speaker === "npc");
      flag(n.el, "s-player", b.speaker === "player");
      flag(n.el, "s-system", b.speaker === "system");
      flag(n.el, "emph", b.emphasis);
      show(n.el, b.visible);
      text(n.name, b.name);
      text(n.text, b.text);
      // 入场：appear 驱动透明度和缩放
      const a = clamp01(b.appear);
      css(n.el, "transform", `translate(${Math.round(b.x)}px, ${Math.round(b.y)}px)`);
      css(n.el, "opacity", q3(a));
      css(n.box, "scale", String(0.6 + 0.4 * a));
    }
    for (const [id, n] of this.nodes) {
      if (!n.seen) {
        n.el.remove();
        this.nodes.delete(id);
      }
    }
  }

  clear(): void {
    for (const n of this.nodes.values()) n.el.remove();
    this.nodes.clear();
  }
}

/* ===========================================================
   HUD 差量更新
   =========================================================== */

const DEVICE_ICON: Record<InputDevice, string> = {
  kbm: "kbm",
  touch: "touch",
  gamepad: "gamepad",
};
const DEVICE_LABEL: Record<InputDevice, string> = {
  kbm: "键鼠",
  touch: "触摸",
  gamepad: "手柄",
};

function updateHud(r: HudRefs, s: HudState, bubbles: BubblePool): void {
  /* ---- 左上目标条 ---- */
  text(r.objText, s.objective);
  text(r.objCount, `抓获 ${s.caught}/${s.smokersTotal}`);
  css(r.objBar, "transform", `scaleX(${q3(s.smokersTotal > 0 ? s.caught / s.smokersTotal : 0)})`);
  show(r.objEsc, s.escaped > 0);
  if (s.escaped > 0) text(r.objEscNum, `逃脱 ${s.escaped}`);

  /* ---- 右上状态条 ---- */
  const credRatio = s.maxCredibility > 0 ? s.credibility / s.maxCredibility : 0;
  css(r.credBar, "transform", `scaleX(${q3(credRatio)})`);
  text(r.credNum, `${Math.round(s.credibility)}/${Math.round(s.maxCredibility)}`);
  flag(r.cred, "low", credRatio <= 0.34);
  show(r.timer, s.timeTotal > 0);
  text(r.timerEv, s.eventName);
  text(r.timerNum, fmtTime(s.timeLeft));
  flag(r.timer, "hot", s.timeTotal > 0 && s.timeLeft <= 10);
  // 输入设备图标（换设备时换 SVG）
  if (changed(r.device, "dev", s.inputDevice)) {
    r.device.innerHTML = icon(DEVICE_ICON[s.inputDevice]);
    r.device.title = DEVICE_LABEL[s.inputDevice];
  }

  /* ---- 准星 / 取景框 ---- */
  // 注意：状态类名用 vf-on，不能用 vf（会与子元素 .vf 的样式冲突）
  flag(r.cross, "vf-on", s.viewfinder);
  flag(r.root, "vf-on", s.viewfinder);
  const focus = clamp01(s.focus);
  css(r.vf, "--focus", q3(focus));
  flag(r.vf, "focus-ok", focus >= 0.999);
  text(r.vfZoom, `${s.zoom.toFixed(1)}x`);

  /* ---- 潜行 / 警觉 ---- */
  const al = clamp01(s.alertness);
  css(r.stealthBar, "transform", `scaleX(${q3(al)})`);
  flag(r.stealth, "mid", al >= 0.34 && al < 0.7);
  flag(r.stealth, "high", al >= 0.7);
  show(r.stealthTag, s.crouched);

  /* ---- 情境提示 ---- */
  const showPrompt = !!s.prompt && s.showHints;
  show(r.prompt, showPrompt);
  if (s.prompt) {
    text(r.promptKey, s.prompt.key);
    text(r.promptText, s.prompt.text);
  }

  /* ---- 目标信息卡 ---- */
  const t = s.target;
  show(r.tcard, !!t);
  if (t) {
    text(r.tcName, t.name);
    text(r.tcKind, t.suspect ? "嫌疑人" : "路人");
    flag(r.tcKind, "sus", t.suspect);
    text(r.tcDist, `${t.distance.toFixed(1)}m`);
    text(r.tcDesc, t.desc);
    css(r.susBar, "transform", `scaleX(${q3(t.suspicion)})`);
    text(r.susNum, `${Math.round(clamp01(t.suspicion) * 100)}%`);
    // 证据：点亮=已有，hot=满值
    text(r.evPhotoNum, `${t.evidence.photo}/2`);
    flag(r.evPhoto, "on", t.evidence.photo > 0);
    flag(r.evPhoto, "hot", t.evidence.photo >= 2);
    text(r.evButtNum, `${t.evidence.butt}/1`);
    flag(r.evButt, "on", t.evidence.butt > 0);
    flag(r.evButt, "hot", t.evidence.butt >= 1);
    text(r.evWitNum, `${t.evidence.witness}/2`);
    flag(r.evWit, "on", t.evidence.witness > 0);
    flag(r.evWit, "hot", t.evidence.witness >= 2);
    show(r.actConfront, t.canConfront);
    show(r.actTalk, t.canTalk);
    show(r.actPickup, t.canPickup);
    show(r.tcard, true);
  }

  /* ---- Toast ---- */
  const toast = s.toast;
  show(r.toast, !!toast);
  if (toast) {
    if (changed(r.toast, "kind", toast.kind)) {
      r.toast.classList.remove("info", "good", "bad", "warn");
      r.toast.classList.add(toast.kind);
    }
    if (changed(r.toast, "seq", toast.seq)) {
      text(r.toast, toast.text);
      replay(r.toast, "play");
    }
    // life 驱动淡出（最后 25% 逐渐变淡）
    css(r.toast, "opacity", q3(Math.min(1, toast.life * 4)));
  }

  /* ---- 气泡 ---- */
  bubbles.sync(s.bubbles);

  /* ---- 调试信息 ---- */
  text(r.debug, s.debug);
  show(r.debug, s.debug.length > 0);

  /* ---- 黑幕 ---- */
  css(r.fade, "opacity", q3(s.fade));
}

/* ===========================================================
   QTE 收缩圈（对质与处决共用，extra class 控制粗细）
   =========================================================== */

interface QteRefs {
  el: El;
  target: SVGCircleElement;
  good: SVGCircleElement;
  perfect: SVGCircleElement;
  ring: SVGCircleElement;
  /** 圆环半径范围：t=0 最外，t=1 最内 */
  rMax: number;
  rMin: number;
}

function buildQte(cls: string, onHit: () => void): QteRefs {
  const rMax = 92;
  const rMin = 20;
  const el = h("div", "qte " + cls);
  const svg = svgEl("svg", { viewBox: "0 0 200 200" });
  const good = svgEl("circle", { class: "qte-good", cx: 100, cy: 100, r: 0 });
  const perfect = svgEl("circle", { class: "qte-perfect", cx: 100, cy: 100, r: 0 });
  const target = svgEl("circle", { class: "qte-target", cx: 100, cy: 100, r: 0 });
  const ring = svgEl("circle", { class: "qte-ring", cx: 100, cy: 100, r: rMax });
  svg.append(good, perfect, target, ring);
  const tip = h("div", "qte-tip", "点击 / 按键");
  el.append(svg, tip);
  // 按下即命中（比 click 少延迟）
  el.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    onHit();
  });
  return { el, target, good, perfect, ring, rMax, rMin };
}

/** t(0..1) → 半径 */
function qteRadius(q: QteRefs, t: number): number {
  return q.rMax + (q.rMin - q.rMax) * clamp01(t);
}

/** 用一个带 stroke-width 的圆画出 [t0,t1] 区间对应的环带 */
function setBand(c: SVGCircleElement, q: QteRefs, t0: number, t1: number): void {
  const a = qteRadius(q, Math.min(t0, t1));
  const b = qteRadius(q, Math.max(t0, t1));
  attr(c, "r", ((a + b) / 2).toFixed(1));
  attr(c, "stroke-width", Math.max(0.5, a - b).toFixed(1));
}

function updateQte(q: QteRefs, v: QteView | null): void {
  show(q.el, !!v && v.active);
  if (!v || !v.active) return;
  setBand(q.good, q, v.good[0], v.good[1]);
  setBand(q.perfect, q, v.perfect[0], v.perfect[1]);
  // 固定目标圆环 = 完美窗口中线
  attr(q.target, "r", qteRadius(q, (v.perfect[0] + v.perfect[1]) / 2).toFixed(1));
  attr(q.ring, "r", qteRadius(q, v.t).toFixed(1));
}

/* ===========================================================
   对质面板
   =========================================================== */

interface ConfrontRefs {
  el: El;
  round: El;
  crowdBar: El;
  crowdNum: El;
  face: El;
  avatar: El;
  name: El;
  desc: El;
  meterBox: El;
  meterBar: El;
  meterNum: El;
  meterFill: El;
  broken: El;
  tag: El;
  statement: El;
  opts: Record<"photo" | "butt" | "witness" | "pressure", El>;
  verdict: El;
  success: El;
  qte: QteRefs;
}

const OPTION_META: {
  key: "photo" | "butt" | "witness" | "pressure";
  label: string;
  ic: string;
}[] = [
  { key: "photo", label: "出示照片", ic: "photo" },
  { key: "butt", label: "出示烟头", ic: "butt" },
  { key: "witness", label: "传唤证人", ic: "witness" },
  { key: "pressure", label: "怒斥", ic: "pressure" },
];

const TAG_LABEL: Record<StatementTag, string> = {
  photo: "照片",
  butt: "烟头",
  witness: "证词",
  pressure: "怒斥",
};

const VERDICT_LABEL: Record<"perfect" | "good" | "wrong" | "miss", string> = {
  perfect: "完美!",
  good: "有效",
  wrong: "被反驳!",
  miss: "错过",
};

function buildConfront(send: (a: UiAction) => void): ConfrontRefs {
  const el = h("div", "cf");

  const top = h("div", "cf-top");
  const round = h("div", "cf-round skew", "<b>回合</b><span></span>");
  const crowd = h("div", "cf-crowd plate");
  const crowdBarWrap = h("span", "cf-crowd-bar");
  const crowdBar = h("i");
  crowdBarWrap.append(crowdBar);
  const crowdNum = h("b", "cf-crowd-num");
  crowd.append(h("span", "cf-crowd-label", "群众情绪"), crowdBarWrap, crowdNum);
  top.append(round, crowd);

  const panel = h("div", "cf-panel plate");

  /* 左：烟人头像位 */
  const face = h("div", "cf-face");
  const avatar = h("div", "cf-avatar", "😤");
  const name = h("div", "cf-name");
  const desc = h("div", "cf-desc");
  face.append(avatar, name, desc);

  /* 中：嘴硬值 + 烟人的话 */
  const mid = h("div", "cf-mid");
  const meterBox = h("div", "cf-meter");
  const meterHead = h("div", "cf-meter-head");
  const meterNum = h("b");
  meterHead.append(h("span", "", "嘴硬值"), meterNum);
  const meterTrack = h("div", "cf-meter-track");
  const meterFill = h("i");
  meterTrack.append(meterFill);
  const meterBar = h("div", "cf-meter-bar");
  meterBar.append(meterTrack);
  const broken = h("div", "cf-broken", "破防!");
  meterBox.append(meterHead, meterBar, broken);

  const say = h("div", "cf-say");
  const tag = h("span", "cf-tag");
  const statement = h("div", "cf-statement");
  say.append(tag, statement);
  mid.append(meterBox, say);

  /* 右：四个选项 */
  const optBox = h("div", "cf-opts");
  const opts = {} as ConfrontRefs["opts"];
  for (const m of OPTION_META) {
    const b = h(
      "button",
      "cf-opt",
      `<span class="cf-opt-ic">${icon(m.ic)}</span><span class="cf-opt-label">${m.label}</span><span class="cf-opt-none">无此证据</span>`,
    );
    b.type = "button";
    b.dataset.nav = m.key;
    b.dataset.opt = m.key;
    b.addEventListener("click", () => {
      if (b.classList.contains("off")) return;
      send({ type: "ui_sound", name: "ui_click" });
      send({ type: "confront_option", option: m.key });
    });
    opts[m.key] = b;
    optBox.append(b);
  }

  panel.append(face, mid, optBox);

  const verdict = h("div", "cf-verdict");
  const success = h("div", "cf-success skew", "<span>反驳成功!</span>");
  const qte = buildQte("qte-cf", () => send({ type: "qte_hit" }));

  el.append(top, panel, verdict, success, qte.el);

  return {
    el,
    round: round.querySelector("span") as El,
    crowdBar,
    crowdNum,
    face,
    avatar,
    name,
    desc,
    meterBox,
    meterBar,
    meterNum,
    meterFill,
    broken,
    tag,
    statement,
    opts,
    verdict,
    success,
    qte,
  };
}

function updateConfront(r: ConfrontRefs, c: ConfrontView | null): void {
  show(r.el, !!c && c.active);
  if (!c || !c.active) return;

  text(r.round, String(c.round));
  const crowd = clamp01(c.crowd);
  css(r.crowdBar, "transform", `scaleX(${q3(crowd)})`);
  text(r.crowdNum, `${Math.round(crowd * 100)}%`);
  flag(r.el, "crowd-hot", crowd >= 0.7);

  text(r.name, c.smokerName);
  text(r.desc, c.smokerDesc);
  if (changed(r.avatar, "face", c.broken)) {
    r.avatar.textContent = c.broken ? "😵" : "😤";
  }
  flag(r.face, "broken", c.broken);

  /* 嘴硬值：黄→红，broken 时碎裂 */
  const m = Math.max(0, Math.min(100, c.meter));
  css(r.meterFill, "transform", `scaleX(${q3(m / 100)})`);
  text(r.meterNum, String(Math.round(m)));
  flag(r.meterBox, "broken", c.broken);
  flag(r.meterBox, "low", !c.broken && m <= 30);

  /* 烟人的话 */
  if (changed(r.tag, "tag", c.statementTag)) {
    r.tag.className = "cf-tag tag-" + c.statementTag;
    r.tag.textContent = TAG_LABEL[c.statementTag];
  }
  text(r.statement, c.statement);

  /* 选项 */
  for (const meta of OPTION_META) {
    const b = r.opts[meta.key];
    const on = c.options[meta.key];
    flag(b, "off", !on);
    attr(b, "aria-disabled", on ? "false" : "true");
    // QTE 进行中不抢焦点
    flag(b, "busy", !!c.qte);
  }

  show(r.success, c.resolved);

  /* 判定动画：seq 变化时重播，并让血条抖动 */
  const last = c.last;
  if (last && changed(r.verdict, "seq", last.seq)) {
    r.verdict.className = "cf-verdict k-" + last.kind;
    r.verdict.textContent = last.text || VERDICT_LABEL[last.kind];
    replay(r.verdict, "play");
    replay(r.meterBar, "shake");
    if (last.kind === "perfect" || last.kind === "good") replay(r.meterBar, "hurt");
  }
  if (!last && changed(r.verdict, "seq", -1)) {
    r.verdict.textContent = "";
    r.verdict.className = "cf-verdict";
  }

  updateQte(r.qte, c.qte);
}

/* ===========================================================
   处决特效层
   =========================================================== */

interface ExecRefs {
  el: El;
  lbTop: El;
  lbBot: El;
  rage: El;
  speed: El;
  tint: El;
  comboBox: El;
  comboNum: El;
  comboLabel: El;
  stepName: El;
  dots: El;
  popup: El;
  finisher: El;
  finisherText: El;
  flash: El;
  qte: QteRefs;
}

function buildExec(send: (a: UiAction) => void): ExecRefs {
  const el = h("div", "ex");
  const lbTop = h("div", "ex-lb ex-lb-top");
  const lbBot = h("div", "ex-lb ex-lb-bot");
  const rage = h("div", "ex-rage");
  const speed = h("div", "ex-speed");
  const tint = h("div", "ex-tint");

  const comboBox = h("div", "ex-combo");
  const comboNum = h("b", "ex-combo-num");
  const comboLabel = h("span", "ex-combo-label", "连击");
  comboBox.append(comboNum, comboLabel);

  const stepBox = h("div", "ex-step");
  const stepName = h("div", "ex-step-name");
  const dots = h("div", "ex-dots");
  stepBox.append(stepName, dots);

  // 左上信息区：连击 + 步骤，用纵向流式布局，避免大号连击数压住步骤名
  const info = h("div", "ex-info");
  info.append(comboBox, stepBox);

  const popup = h("div", "ex-popup");
  const finisher = h("div", "ex-finisher");
  const finisherText = h("span", "ex-finisher-text");
  finisher.append(finisherText);

  const flash = h("div", "ex-flash");
  const qte = buildQte("qte-ex", () => send({ type: "qte_hit" }));

  el.append(rage, speed, tint, lbTop, lbBot, info, popup, finisher, qte.el, flash);

  return {
    el,
    lbTop,
    lbBot,
    rage,
    speed,
    tint,
    comboBox,
    comboNum,
    comboLabel,
    stepName,
    dots,
    popup,
    finisher,
    finisherText,
    flash,
    qte,
  };
}

function updateExec(r: ExecRefs, e: ExecutionView | null, fx: number): void {
  show(r.el, !!e && e.active);
  if (!e || !e.active) return;

  flag(r.el, "lb", e.letterbox);
  css(r.rage, "opacity", q3(e.rage));
  css(r.speed, "opacity", q3(e.slowmo * fx));
  css(r.tint, "opacity", q3(e.slowmo * 0.55));

  /* 连击：数值变化时弹跳，档位越高字越大 */
  if (changed(r.comboNum, "n", e.combo)) {
    text(r.comboNum, String(e.combo));
    const tier = e.combo >= 20 ? 4 : e.combo >= 10 ? 3 : e.combo >= 5 ? 2 : 1;
    attr(r.comboBox, "data-tier", String(tier));
    replay(r.comboBox, "bump");
  }
  show(r.comboBox, e.combo > 0);

  text(r.stepName, e.stepName);
  // 进度点：数量变化才重建
  if (changed(r.dots, "n", e.totalSteps)) {
    r.dots.textContent = "";
    for (let i = 0; i < e.totalSteps; i++) r.dots.append(h("i"));
  }
  if (changed(r.dots, "step", e.step)) {
    const kids = r.dots.children;
    for (let i = 0; i < kids.length; i++) {
      kids[i].classList.toggle("done", i < e.step - 1);
      kids[i].classList.toggle("cur", i === e.step - 1);
    }
  }

  /* 拟声弹字 */
  const p = e.popup;
  if (p && changed(r.popup, "seq", p.seq)) {
    r.popup.className = "ex-popup k-" + p.kind;
    r.popup.textContent = p.text;
    replay(r.popup, "play");
  }
  if (!p && changed(r.popup, "seq", -1)) {
    r.popup.textContent = "";
    r.popup.className = "ex-popup";
  }

  /* 终结一击 */
  const fin = e.finalBlow && !!e.finisher;
  show(r.finisher, fin);
  if (fin) {
    // 键用 finisher 自身，避免与 text() 的 "t" 缓存键撞车导致不写入
    if (changed(r.finisher, "fin", e.finisher as string)) {
      text(r.finisherText, e.finisher as string);
      replay(r.finisher, "play");
    }
  }
  css(r.flash, "opacity", q3(e.flash * (fx > 0 ? 1 : 0.3)));
  flag(r.el, "final", e.finalBlow);

  updateQte(r.qte, e.qte);
}

/* ===========================================================
   导航（[data-nav] 焦点索引）
   =========================================================== */

class Nav {
  /** 焦点索引；-1 表示无焦点 */
  index = -1;
  private items: HTMLElement[] = [];
  constructor(private host: El) {}

  /** 重新收集当前可见、可用的导航元素 */
  refresh(): void {
    const list = Array.from(
      this.host.querySelectorAll<HTMLElement>("[data-nav]"),
    ).filter((n) => !n.hasAttribute("disabled") && n.getClientRects().length > 0);
    this.items = list;
    if (this.items.length === 0) {
      this.clear();
      return;
    }
    if (this.index >= this.items.length) this.index = this.items.length - 1;
    if (this.index < 0) this.apply();
    else this.paint();
  }

  /** 首次进入某层时聚焦默认项 */
  focusFirst(): void {
    this.index = -1;
    this.refresh();
  }

  clear(): void {
    this.index = -1;
    for (const n of this.items) n.classList.remove("nav-on");
  }

  private apply(): void {
    this.index = 0;
    this.paint();
  }

  private paint(): void {
    this.items.forEach((n, i) => n.classList.toggle("nav-on", i === this.index));
  }

  current(): HTMLElement | null {
    const n = this.items[this.index];
    if (!n || n.offsetParent === null) {
      this.refresh();
      return this.items[this.index] ?? null;
    }
    return n;
  }

  /** 按方向移动焦点（几何最近邻，适配网格与列表） */
  move(dir: "up" | "down" | "left" | "right"): void {
    if (this.items.length === 0) return;
    const cur = this.items[Math.max(0, this.index)];
    const cr = cur.getBoundingClientRect();
    const cx = cr.left + cr.width / 2;
    const cy = cr.top + cr.height / 2;
    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < this.items.length; i++) {
      if (i === this.index) continue;
      const r = this.items[i].getBoundingClientRect();
      const dx = r.left + r.width / 2 - cx;
      const dy = r.top + r.height / 2 - cy;
      // 只考虑主方向上位于前方的元素
      const along = dir === "up" ? -dy : dir === "down" ? dy : dir === "left" ? -dx : dx;
      if (along <= 1) continue;
      const across = dir === "up" || dir === "down" ? Math.abs(dx) : Math.abs(dy);
      const score = along + across * 2.5;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best < 0) return;
    this.index = best;
    this.paint();
  }
}

/* ===========================================================
   暂停面板
   =========================================================== */

interface PauseRefs {
  el: El;
  btns: El[];
}

function buildPause(send: (a: UiAction) => void): PauseRefs {
  const el = h("div", "modal pause");
  const card = h("div", "modal-card plate");
  card.append(h("div", "modal-title skew", "<span>暂停</span>"));
  const list = h("div", "btn-col");
  const mk = (label: string, ic: string, act: UiAction | null, cls = ""): El => {
    const b = h("button", "btn " + cls, `<span class="btn-ic">${icon(ic)}</span><span>${label}</span>`);
    b.type = "button";
    b.dataset.nav = "pause";
    b.addEventListener("click", () => {
      send({ type: "ui_sound", name: "ui_click" });
      if (act) send(act);
    });
    list.append(b);
    return b;
  };
  const btns = [
    mk("继续", "check", { type: "resume" }, "btn-pri"),
    mk("重新开始", "target", { type: "restart" }),
    // 设置 / 说明：面板由 createUi 的 toggleSub 打开并发送动作
    mk("设置", "gear", null),
    mk("操作说明", "help", null),
    mk("返回菜单", "run", { type: "to_menu" }),
  ];
  card.append(list);
  el.append(card);
  return { el, btns };
}

/* ===========================================================
   开场卡片
   =========================================================== */

interface IntroRefs {
  el: El;
  title: El;
  sub: El;
  brief: El;
  tips: El;
}

function buildIntro(): IntroRefs {
  const el = h("div", "intro");
  const card = h("div", "intro-card");
  const title = h("div", "intro-title skew", "<span></span>");
  const sub = h("div", "intro-sub");
  const brief = h("div", "intro-brief");
  const tips = h("ul", "intro-tips");
  const go = h("div", "intro-go", "按任意键 / 点击开始");
  card.append(title, sub, brief, tips, go);
  el.append(card);
  return {
    el,
    title: title.querySelector("span") as El,
    sub,
    brief,
    tips,
  };
}

function setIntroContent(r: IntroRefs, name: string, sub: string, brief: string, tips: string[]): void {
  text(r.title, name);
  text(r.sub, sub);
  text(r.brief, brief);
  r.tips.textContent = "";
  for (const t of tips) {
    const li = h("li", "", `<span class="tip-dot">${icon("check")}</span><span></span>`);
    (li.querySelector("span:last-child") as El).textContent = t;
    r.tips.append(li);
  }
}

/* ===========================================================
   结算界面
   =========================================================== */

interface ResultRefs {
  el: El;
  title: El;
  sub: El;
  rank: El;
  stamp: El;
  score: El;
  newBest: El;
  stats: El;
  btnNext: El;
  btnReplay: El;
  btnMenu: El;
}

function buildResult(send: (a: UiAction) => void): ResultRefs {
  const el = h("div", "modal result");
  const card = h("div", "modal-card result-card plate");
  const head = h("div", "res-head");
  const titleWrap = h("div", "res-title skew", "<span></span>");
  const sub = h("div", "res-sub");
  const rankWrap = h("div", "res-rank");
  const rank = h("b", "res-rank-letter");
  // 印章只留圆环，文字放在字母下方避免与评级字母重叠
  const stamp = h("div", "res-stamp");
  rankWrap.append(rank, stamp);
  head.append(titleWrap, sub, rankWrap);

  const body = h("div", "res-body");
  const scoreBox = h("div", "res-score");
  const score = h("b");
  const newBest = h("span", "res-newbest", "新纪录!");
  scoreBox.append(h("span", "res-score-label", "得分"), score, newBest);
  const stats = h("div", "res-stats");
  body.append(scoreBox, stats);

  const btns = h("div", "btn-row");
  const mk = (label: string, ic: string, act: UiAction, cls = ""): El => {
    const b = h("button", "btn " + cls, `<span class="btn-ic">${icon(ic)}</span><span>${label}</span>`);
    b.type = "button";
    b.dataset.nav = "result";
    b.addEventListener("click", () => {
      send({ type: "ui_sound", name: "ui_click" });
      send(act);
    });
    btns.append(b);
    return b;
  };
  const btnNext = mk("下一关", "target", { type: "next_level" }, "btn-pri");
  const btnReplay = mk("重玩", "target", { type: "restart" });
  const btnMenu = mk("返回菜单", "run", { type: "to_menu" });

  card.append(head, body, btns);
  el.append(card);
  return {
    el,
    title: titleWrap.querySelector("span") as El,
    sub,
    rank,
    stamp,
    score,
    newBest,
    stats,
    btnNext,
    btnReplay,
    btnMenu,
  };
}

const RANK_TEXT: Record<string, string> = { S: "S", A: "A", B: "B", C: "C", F: "F" };

function setResult(r: ResultRefs, v: ResultView): void {
  flag(r.el, "ok", v.success);
  flag(r.el, "bad", !v.success);
  text(r.title, v.success ? "烟人伏法！" : "执法失败");
  text(r.sub, v.success ? `${v.levelName} · 秩序恢复` : v.failReason || "任务未完成");
  text(r.rank, RANK_TEXT[v.rank] ?? v.rank);
  attr(r.el, "data-rank", v.rank);
  text(r.score, String(Math.round(v.score)));
  show(r.newBest, v.newBest);

  const rows: [string, string][] = [
    ["抓获 / 总数", `${v.caught} / ${v.smokersTotal}`],
    ["逃脱", String(v.escaped)],
    ["用时", `${fmtTime(v.timeUsed)} / ${fmtTime(v.timeTotal)}`],
    ["完美怒斥", String(v.perfectPressures)],
    ["完美命中", String(v.perfectHits)],
    ["冤枉次数", String(v.wrongAccusations)],
    ["照片数", String(v.photosTaken)],
    ["证词数", String(v.witnesses)],
  ];
  r.stats.textContent = "";
  for (const [k, val] of rows) {
    const row = h("div", "res-stat");
    const b = h("b");
    b.textContent = val;
    row.append(h("span", "", k), b);
    // 冤枉 / 逃脱标红提示
    if ((k === "冤枉次数" && v.wrongAccusations > 0) || (k === "逃脱" && v.escaped > 0)) {
      row.classList.add("bad");
    }
    r.stats.append(row);
  }

  const nextOk = v.unlockedNext && !v.isLastLevel;
  show(r.btnNext, !v.isLastLevel);
  flag(r.btnNext, "off", !nextOk);
  if (nextOk) r.btnNext.removeAttribute("disabled");
  else r.btnNext.setAttribute("disabled", "");
  r.btnNext.title = nextOk ? "" : "尚未解锁";

  // 盖章动画
  replay(r.stamp, "play");
  replay(r.el, "play");
}

/* ===========================================================
   菜单：主菜单 / 设置 / 操作说明
   =========================================================== */

interface MenuRefs {
  el: El;
  smoke: El;
  levels: El;
  btnStart: El;
  btnSettings: El;
  btnHelp: El;
  settings: El;
  help: El;
  /** 设置面板里的控件，回填用 */
  ctl: Record<string, El>;
  qBtns: Record<string, El>;
  /** 「开始/继续」默认指向的关卡 */
  selected: number;
}

const QUALITY_LABEL: Record<Settings["quality"], string> = {
  low: "低",
  medium: "中",
  high: "高",
};

function stars(n: number): string {
  let s = "";
  for (let i = 1; i <= 5; i++) s += `<span class="star${i <= n ? " on" : ""}">${icon("star")}</span>`;
  return s;
}

function buildMenu(send: (a: UiAction) => void): MenuRefs {
  const el = h("div", "menu");
  const smoke = h("div", "menu-smoke");

  /* ---- 主面板 ---- */
  const main = h("div", "menu-main");
  const brand = h("div", "menu-brand");
  const logo = h("div", "menu-logo skew", "<span>灭烟人</span>");
  const tag = h("div", "menu-tag", "公共场合禁止吸烟");
  brand.append(logo, tag);

  const levels = h("div", "menu-levels");

  const btns = h("div", "menu-btns");
  const mkBtn = (label: string, ic: string, nav: string, cls = ""): El => {
    const b = h("button", "btn " + cls, `<span class="btn-ic">${icon(ic)}</span><span>${label}</span>`);
    b.type = "button";
    b.dataset.nav = nav;
    btns.append(b);
    return b;
  };
  const btnStart = mkBtn("开始", "target", "menu", "btn-pri");
  const btnSettings = mkBtn("设置", "gear", "menu");
  const btnHelp = mkBtn("操作说明", "help", "menu");
  // 面板开关与动作发送由 createUi 的 toggleSub 统一处理

  main.append(brand, levels, btns);

  /* ---- 设置面板 ---- */
  const settings = h("div", "subpanel settings plate");
  settings.append(h("div", "sub-title skew", "<span>设置</span>"));
  const grid = h("div", "set-grid");
  const ctl: Record<string, El> = {};

  const slider = (key: keyof Settings, label: string, min: number, max: number, step: number): void => {
    const row = h("label", "set-row");
    const name = h("span", "set-name", label);
    const input = h("input", "set-range");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.dataset.nav = "set";
    const val = h("b", "set-val");
    input.addEventListener("input", () => {
      const v = Number(input.value);
      text(val, key === "sens" ? v.toFixed(1) : `${Math.round(v * 100)}%`);
      send({ type: "setting", key, value: v });
    });
    row.append(name, input, val);
    grid.append(row);
    ctl[key as string] = input;
    ctl[key as string + ":val"] = val;
  };

  const toggle = (key: keyof Settings, label: string): void => {
    const row = h("div", "set-row");
    const name = h("span", "set-name", label);
    const b = h("button", "set-toggle", `<span class="set-knob"></span><b></b>`);
    b.type = "button";
    b.dataset.nav = "set";
    b.addEventListener("click", () => {
      const on = b.classList.toggle("on");
      (b.querySelector("b") as El).textContent = on ? "开" : "关";
      send({ type: "ui_sound", name: "ui_click" });
      send({ type: "setting", key, value: on });
    });
    row.append(name, b);
    grid.append(row);
    ctl[key as string] = b;
  };

  slider("master", "主音量", 0, 1, 0.05);
  slider("music", "音乐音量", 0, 1, 0.05);
  slider("sens", "视角灵敏度", 0.2, 3, 0.1);
  toggle("invertY", "反转 Y 轴");

  /* 画质：三段选择 */
  const qRow = h("div", "set-row");
  qRow.append(h("span", "set-name", "画质"));
  const qBox = h("div", "set-seg");
  const qBtns: Record<string, El> = {};
  (["low", "medium", "high"] as const).forEach((q) => {
    const b = h("button", "set-seg-btn", QUALITY_LABEL[q]);
    b.type = "button";
    b.dataset.nav = "set";
    b.addEventListener("click", () => {
      send({ type: "ui_sound", name: "ui_click" });
      send({ type: "setting", key: "quality", value: q });
    });
    qBtns[q] = b;
    qBox.append(b);
  });
  qRow.append(qBox);
  grid.append(qRow);
  ctl.quality = qBox;

  slider("shake", "镜头震动", 0, 1, 0.05);
  toggle("hints", "操作提示");
  toggle("reduceMotion", "减少动态效果");

  const setClose = h("button", "btn set-close", `<span class="btn-ic">${icon("close")}</span><span>返回</span>`);
  setClose.type = "button";
  setClose.dataset.nav = "set";
  setClose.dataset.sub = "settings";
  settings.append(grid, setClose);

  /* ---- 操作说明 ---- */
  const help = h("div", "subpanel help plate");
  help.append(h("div", "sub-title skew", "<span>操作说明</span>"));
  const cols = h("div", "help-cols");
  const col = (title: string, ic: string, rows: [string, string][]): void => {
    const c = h("div", "help-col");
    c.append(h("div", "help-col-title", `<span class="help-ic">${icon(ic)}</span><span>${title}</span>`));
    const dl = h("div", "help-rows");
    for (const [k, v] of rows) {
      const row = h("div", "help-row");
      const kk = h("span", "help-keys");
      // 多个按键用 "/" 分隔，各占一个键帽
      for (const part of k.split("/")) kk.append(h("kbd", "", part.trim()));
      const vv = h("span", "help-act");
      vv.textContent = v;
      row.append(kk, vv);
      dl.append(row);
    }
    c.append(dl);
    cols.append(c);
  };
  col("键鼠", "kbm", [
    ["W A S D", "移动"],
    ["鼠标", "视角"],
    ["Shift", "奔跑"],
    ["Ctrl / C", "蹲伏潜行"],
    ["右键", "举起手机"],
    ["滚轮", "变焦"],
    ["左键", "拍照 / 互动"],
    ["E", "互动 / 对话"],
    ["Q", "对质"],
    ["F", "处决出击（QTE）"],
    ["Esc", "暂停"],
  ]);
  col("触屏", "touch", [
    ["左半屏", "虚拟摇杆移动"],
    ["右半屏", "拖动转视角"],
    ["拍照", "按钮"],
    ["互动", "按钮"],
    ["蹲伏", "按钮"],
    ["奔跑", "按钮"],
    ["对质", "按钮"],
    ["出击", "按钮"],
    ["暂停", "按钮"],
  ]);
  col("手柄", "gamepad", [
    ["左摇杆", "移动"],
    ["右摇杆", "视角"],
    ["A", "互动"],
    ["B", "蹲伏"],
    ["X", "拍照"],
    ["Y", "举起手机"],
    ["RT", "奔跑"],
    ["LT", "变焦"],
    ["RB", "出击 / 确认"],
    ["Start", "暂停"],
  ]);
  const helpClose = h("button", "btn set-close", `<span class="btn-ic">${icon("close")}</span><span>返回</span>`);
  helpClose.type = "button";
  helpClose.dataset.nav = "help";
  helpClose.dataset.sub = "help";
  help.append(cols, helpClose);

  el.append(smoke, main, settings, help);

  const refs: MenuRefs = {
    el,
    smoke,
    levels,
    btnStart,
    btnSettings,
    btnHelp,
    settings,
    help,
    ctl,
    qBtns,
    selected: 0,
  };
  return refs;
}

function setSettings(m: MenuRefs, s: Settings): void {
  const range = (key: string, v: number, fmt: (n: number) => string): void => {
    const input = m.ctl[key] as HTMLInputElement | undefined;
    if (!input) return;
    const str = String(v);
    if (input.value !== str) input.value = str;
    const val = m.ctl[key + ":val"];
    if (val) text(val, fmt(v));
  };
  range("master", s.master, (v) => `${Math.round(v * 100)}%`);
  range("music", s.music, (v) => `${Math.round(v * 100)}%`);
  range("sens", s.sens, (v) => v.toFixed(1));
  range("shake", s.shake, (v) => `${Math.round(v * 100)}%`);
  const tgl = (key: string, on: boolean): void => {
    const b = m.ctl[key];
    if (!b) return;
    flag(b, "on", on);
    (b.querySelector("b") as El).textContent = on ? "开" : "关";
  };
  tgl("invertY", s.invertY);
  tgl("hints", s.hints);
  tgl("reduceMotion", s.reduceMotion);
  for (const k in m.qBtns) flag(m.qBtns[k], "on", k === s.quality);
}

function setLevels(m: MenuRefs, levels: MenuLevelView[], send: (a: UiAction) => void): void {
  m.levels.textContent = "";
  levels.forEach((lv) => {
    const card = h("button", "lv" + (lv.unlocked ? "" : " locked"));
    card.type = "button";
    card.dataset.nav = "level";
    if (!lv.unlocked) card.setAttribute("disabled", "");
    const idx = h("span", "lv-idx", String(lv.index + 1).padStart(2, "0"));
    const info = h("span", "lv-info");
    const nm = h("span", "lv-name");
    nm.textContent = lv.name;
    const sub = h("span", "lv-sub");
    sub.textContent = lv.subtitle;
    const blurb = h("span", "lv-blurb");
    blurb.textContent = lv.blurb;
    info.append(nm, sub, blurb);
    const meta = h("span", "lv-meta");
    const diff = h("span", "lv-diff");
    diff.innerHTML = stars(lv.difficulty);
    const best = h("span", "lv-best");
    if (lv.unlocked && lv.bestRank) {
      best.innerHTML = `<b class="rk rk-${lv.bestRank}">${lv.bestRank}</b><i>${Math.round(lv.bestScore)}</i>`;
    } else if (!lv.unlocked) {
      best.innerHTML = `<span class="lv-lock">${icon("lock")}未解锁</span>`;
    } else {
      best.innerHTML = `<i>未挑战</i>`;
    }
    meta.append(diff, best);
    card.append(idx, info, meta);
    card.addEventListener("click", () => {
      if (!lv.unlocked) return;
      send({ type: "ui_sound", name: "ui_click" });
      send({ type: "start_level", index: lv.index });
    });
    m.levels.append(card);
  });
}

/* ===========================================================
   createUi：组装与分发
   =========================================================== */

type Overlay = "none" | "menu" | "result";

export function createUi(root: HTMLElement, handlers: UiHandlers): UiApi {
  const send = (a: UiAction): void => handlers.onAction(a);

  const hud = buildHud();
  const cf = buildConfront(send);
  const ex = buildExec(send);
  const pause = buildPause(send);
  const intro = buildIntro();
  const result = buildResult(send);
  const menu = buildMenu(send);
  const bubbles = new BubblePool(hud.bubbles);

  /* 层级：HUD < 对质 < 处决 < 开场 < 暂停 < 结算 < 菜单 < 子面板 */
  hud.root.append(cf.el, ex.el, intro.el, pause.el, result.el, menu.el, menu.settings, menu.help);
  hud.root.hidden = true;
  root.append(hud.root);

  const nav = new Nav(hud.root);
  let overlay: Overlay = "none";
  let sub: "none" | "settings" | "help" = "none";
  let fx = 1; // 减少动态效果：0 / 1
  let menuLevels: MenuLevelView[] = [];
  let disposed = false;

  /** 当前可导航的顶层（决定 nav 作用域） */
  const navScope = (): El | null => {
    if (sub !== "none") return sub === "settings" ? menu.settings : menu.help;
    if (overlay === "menu") return menu.el;
    if (overlay === "result") return result.el;
    if (!pause.el.hidden) return pause.el;
    if (!cf.el.hidden) return cf.el;
    if (!ex.el.hidden && !ex.qte.el.hidden) return ex.el;
    return null;
  };

  /** 打开/关闭设置或说明子面板（同时通知引擎） */
  const toggleSub = (which: "settings" | "help"): void => {
    sub = sub === which ? "none" : which;
    show(menu.settings, sub === "settings");
    show(menu.help, sub === "help");
    send({ type: "ui_sound", name: "ui_click" });
    send(which === "settings" ? { type: "toggle_settings" } : { type: "toggle_help" });
    nav.index = -1;
    nav.refresh();
  };
  const closeSub = (): boolean => {
    if (sub === "none") return false;
    sub = "none";
    show(menu.settings, false);
    show(menu.help, false);
    nav.index = -1;
    nav.refresh();
    return true;
  };
  menu.btnSettings.addEventListener("click", () => toggleSub("settings"));
  menu.btnHelp.addEventListener("click", () => toggleSub("help"));
  pause.btns[2].addEventListener("click", () => toggleSub("settings"));
  pause.btns[3].addEventListener("click", () => toggleSub("help"));

  /* ---- 鼠标悬停 / 点击音效 ---- */
  const onOver = (ev: Event): void => {
    const t = (ev.target as El | null)?.closest?.("button,[data-nav]") as HTMLElement | null;
    if (!t || t.hasAttribute("disabled")) return;
    send({ type: "ui_sound", name: "ui_hover" });
  };
  const onDown = (ev: Event): void => {
    const t = (ev.target as El | null)?.closest?.("button") as HTMLElement | null;
    if (!t || t.hasAttribute("disabled")) return;
    // hover 已发过声音的不重复；此处只覆盖触摸
    if ((ev as PointerEvent).pointerType === "touch") send({ type: "ui_sound", name: "ui_click" });
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.repeat) return;
    const scope = navScope();
    if (!scope) return;
    const k = ev.key;
    if (k === "ArrowUp" || k === "w" || k === "W") nav.move("up");
    else if (k === "ArrowDown" || k === "s" || k === "S") nav.move("down");
    else if (k === "ArrowLeft" || k === "a" || k === "A") nav.move("left");
    else if (k === "ArrowRight" || k === "d" || k === "D") nav.move("right");
    else if (k === "Enter" || k === " ") {
      nav.current()?.click();
      ev.preventDefault();
    } else if (k === "Escape" || k === "Backspace") api.navigate("back");
  };
  hud.root.addEventListener("pointerover", onOver);
  hud.root.addEventListener("pointerdown", onDown);
  window.addEventListener("keydown", onKey);

  /* ---- 菜单内交互 ---- */
  menu.btnStart.addEventListener("click", () => {
    send({ type: "ui_sound", name: "ui_click" });
    const lv = menuLevels.find((l) => l.unlocked && l.index === menu.selected);
    const first = lv ?? menuLevels.find((l) => l.unlocked);
    if (first) send({ type: "start_level", index: first.index });
  });
  // 子面板的「返回」按钮：委托关闭
  hud.root.addEventListener("click", (ev) => {
    const t = (ev.target as El | null)?.closest?.("[data-sub]") as HTMLElement | null;
    if (!t) return;
    const which = t.dataset.sub as "settings" | "help";
    if (sub === which) toggleSub(which);
    else closeSub();
  });

  const setOverlay = (o: Overlay): void => {
    overlay = o;
    show(menu.el, o === "menu");
    show(result.el, o === "result");
    flag(hud.root, "dim", o !== "none");
    nav.index = -1;
    nav.refresh();
  };

  const api: UiApi = {
    update(state: HudState): void {
      if (disposed) return;
      show(hud.root, true);
      fx = reduceMotionSetting ? 0 : 1;

      /* 震动强度：量化到 0.05，交给 CSS 用变量做抖动（reduceMotion 时关闭） */
      const shake = Math.round(clamp01(state.shake) * 20) / 20;
      css(hud.root, "--shake", shake.toFixed(2));
      flag(hud.root, "shake-on", shake > 0 && fx > 0);

      updateHud(hud, state, bubbles);
      updateConfront(cf, state.confront);
      updateExec(ex, state.execution, fx);
      // 对质/处决时收起准星，避免从 QTE 圈里透出来
      flag(hud.root, "no-cross", !!state.confront || !!state.execution);

      /* 拍照闪白：reduceMotion 减弱到 0.3 倍 */
      const sf = clamp01(state.shotFlash);
      css(hud.flash, "opacity", q3(sf * (fx > 0 ? 1 : 0.3)));

      /* 开场卡片 */
      show(intro.el, state.phase === "intro" && overlay === "none");

      /* 暂停面板 */
      show(pause.el, state.paused && overlay === "none");

      /* HUD 在菜单/结算/开场时整体隐藏，保持画面干净 */
      const hudOn = overlay === "none" && state.phase !== "menu" && state.phase !== "result" && state.phase !== "intro";
      flag(hud.root, "hud-off", !hudOn);

      /* 层级变化时刷新导航表 */
      const key = `${overlay}|${sub}|${state.paused}|${!!state.confront}|${!!state.execution}`;
      if (changed(hud.root, "navkey", key)) nav.refresh();
    },

    showMenu(levels: MenuLevelView[], settings: Settings): void {
      menuLevels = levels;
      setSettings(menu, settings);
      reduceMotionSetting = settings.reduceMotion;
      flag(hud.root, "rm", settings.reduceMotion);
      setLevels(menu, levels, send);
      // 「开始/继续」：指向已解锁的最高关卡
      const unlocked = levels.filter((l) => l.unlocked);
      const best = unlocked.length > 0 ? unlocked[unlocked.length - 1] : null;
      menu.selected = best ? best.index : 0;
      const played = unlocked.some((l) => l.bestScore > 0 || l.bestRank !== "");
      text(menu.btnStart.querySelector("span:last-child") as El, played ? "继续" : "开始");
      sub = "none";
      show(menu.settings, false);
      show(menu.help, false);
      setOverlay("menu");
      nav.focusFirst();
    },

    setIntro(levelName: string, subtitle: string, briefing: string, tips: string[]): void {
      setIntroContent(intro, levelName, subtitle, briefing, tips);
    },

    showResult(v: ResultView): void {
      setResult(result, v);
      setOverlay("result");
      nav.focusFirst();
    },

    hideOverlays(): void {
      sub = "none";
      show(menu.settings, false);
      show(menu.help, false);
      setOverlay("none");
      bubbles.clear();
    },

    navigate(dir: NavDir): void {
      if (disposed) return;
      if (dir === "back") {
        if (closeSub()) {
          send({ type: "ui_sound", name: "ui_click" });
          return;
        }
        if (overlay === "menu") {
          send({ type: "to_menu" });
          return;
        }
        if (!pause.el.hidden) {
          send({ type: "ui_sound", name: "ui_click" });
          send({ type: "resume" });
        }
        return;
      }
      const scope = navScope();
      if (!scope) return;
      if (dir === "confirm") {
        nav.current()?.click();
        return;
      }
      const before = nav.index;
      nav.move(dir);
      if (nav.index !== before) send({ type: "ui_sound", name: "ui_hover" });
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      window.removeEventListener("keydown", onKey);
      hud.root.removeEventListener("pointerover", onOver);
      hud.root.removeEventListener("pointerdown", onDown);
      bubbles.clear();
      hud.root.remove();
    },
  };

  return api;
}

let reduceMotionSetting = false;

export default createUi;




