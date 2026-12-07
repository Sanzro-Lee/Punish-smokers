import * as THREE from "three";
import "./ui/ui.css";
import "./ui/touch.css";
import { createUi } from "./ui/ui";
import { createAudio } from "./audio/audio";
import { createInput } from "./game/input/input";
import { createCameraRig } from "./render/app/cameraRig";
import { createFx } from "./render/post/fx";
import { createRenderBridge } from "./render/adapters/renderBridge";
import { buildLevelScene, type LevelScene } from "./render/objects/scenes";
import { SHADOW_QUALITY, type RenderQuality } from "./render/materials/materials";
import { createGame, type Game } from "./game/game";
import { LEVELS } from "./game/content/levels";
import { buildHudState, createEmptyHud } from "./game/hudState";
import { loadSave } from "./game/save/save";
import type { MenuLevelView, Phase, ResultView, Settings, UiAction } from "./game/uiContract";
import type { LevelDef } from "./game/content/levelTypes";

/**
 * 入口：创建渲染器、场景、循环，并把输入/音频/界面/游戏控制器接起来。
 */

const root = document.getElementById("app") ?? document.body;
const save = loadSave();
const settings: Settings = save.settings;

// ---- 渲染器 ----
const renderer = new THREE.WebGLRenderer({ antialias: settings.quality !== "low", powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.quality === "high" ? 2 : settings.quality === "medium" ? 1.5 : 1));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = settings.quality !== "low";
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
root.appendChild(renderer.domElement);
renderer.domElement.style.cssText = "position:fixed;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none;";
renderer.domElement.tabIndex = 0;

const scene = new THREE.Scene();
scene.background = new THREE.Color("#0c0f14");
scene.fog = new THREE.Fog("#0c0f14", 30, 120);

// ---- 各层 ----
const audio = createAudio();
const input = createInput({ sens: settings.sens, invertY: settings.invertY, container: renderer.domElement });
const camera = createCameraRig(window.innerWidth / window.innerHeight);
const fx = createFx(scene, settings.quality);
const bridge = createRenderBridge(scene);

let levelScene: LevelScene | null = null;
let currentLevel: LevelDef | null = null;

function unloadLevel(): void {
  if (levelScene) {
    levelScene.dispose();
    levelScene = null;
  }
  currentLevel = null;
  scene.fog = new THREE.Fog("#0c0f14", 30, 120);
  scene.background = new THREE.Color("#0c0f14");
}

function loadLevel(def: LevelDef): { colliders: import("./game/content/levelTypes").Collider[]; dispose(): void } {
  unloadLevel();
  currentLevel = def;
  levelScene = buildLevelScene(def, settings.quality as RenderQuality);
  scene.add(levelScene.root);
  const ud = levelScene.root.userData as { fog?: { color: string; near: number; far: number }; exposure?: number };
  if (ud.fog) {
    scene.fog = new THREE.Fog(ud.fog.color, ud.fog.near, ud.fog.far);
    scene.background = new THREE.Color(ud.fog.color);
  }
  renderer.toneMappingExposure = ud.exposure ?? 1;
  const colliders = levelScene.colliders;
  return {
    colliders,
    dispose() {
      /* 关卡卸载由 unloadLevel 统一处理 */
    },
  };
}

function applySettings(s: Settings): void {
  input.setSens(s.sens);
  input.setInvertY(s.invertY);
  audio.setVolume(s.master, s.music);
  camera.setOptions({ shake: s.shake, reduceMotion: s.reduceMotion });
  const q = SHADOW_QUALITY[s.quality as RenderQuality];
  renderer.shadowMap.enabled = q.enabled;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, s.quality === "high" ? 2 : s.quality === "medium" ? 1.5 : 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
}

let ui: ReturnType<typeof createUi>;

const game: Game = createGame({
  input,
  audio,
  fx,
  camera,
  bridge,
  save,
  settings,
  loadLevel,
  unloadLevel,
  applySettings,
  onPhase(phase: Phase, result?: ResultView) {
    if (phase === "menu") {
      ui.showMenu(menuLevels(), settings);
    } else if (phase === "result" && result) {
      ui.showResult(result);
    } else if (phase === "intro") {
      ui.hideOverlays();
      const def = currentLevel;
      if (def) ui.setIntro(def.name, def.subtitle, def.briefing, def.tips);
    } else {
      ui.hideOverlays();
    }
    input.setGameplayActive(phase === "investigate" || phase === "confront" || phase === "execution");
  },
});

function menuLevels(): MenuLevelView[] {
  return LEVELS.map((l, i) => ({
    index: i,
    name: l.name,
    subtitle: l.subtitle,
    blurb: l.blurb,
    unlocked: i <= save.unlocked,
    bestRank: save.best[i]?.rank ?? "",
    bestScore: save.best[i]?.score ?? 0,
    difficulty: l.difficulty,
  }));
}

const onAction = (a: UiAction) => {
  audio.unlock();
  if (a.type === "ui_sound") {
    audio.play(a.name, { volume: 0.6 });
    return;
  }
  if (a.type === "nav") {
    ui.navigate(a.dir);
    return;
  }
  if (a.type === "start_level" || a.type === "restart" || a.type === "next_level") {
    audio.play("ui_click", { volume: 0.7 });
    audio.unlock();
  }
  game.handleAction(a);
};

ui = createUi(document.body, { onAction });
applySettings(settings);

// ---- 触屏控制（虚拟摇杆 + 视角区 + 按钮）----
setupTouchControls(renderer.domElement, input);

// ---- 点击画布：解锁音频 + 指针锁定（仅调查阶段需要锁定；对质/处决要点 DOM 按钮，不能锁）----
renderer.domElement.addEventListener("pointerdown", () => {
  audio.unlock();
  if (game.getPhase() === "investigate") input.requestLock();
});

// ---- 尺寸 ----
function onResize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  camera.resize(w / h);
}
window.addEventListener("resize", onResize);
window.addEventListener("orientationchange", () => setTimeout(onResize, 120));

// ---- 循环 ----
const hud = createEmptyHud();
let last = performance.now();
let fpsAcc = 0;
let fpsFrames = 0;
let fpsText = "";
const params = new URLSearchParams(location.search);
const showDebug = params.has("debug");

function frame(now: number): void {
  const rawDt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;

  game.update(rawDt);

  if (levelScene) {
    const s = game.snapshot();
    const eventTotal = currentLevel?.event.seconds ?? 1;
    const prog = s.timeLeft <= 0 ? 1 : 0;
    levelScene.update(rawDt, now / 1000, s.timeLeft <= 0 ? Math.min(1, (eventTotal - s.timeLeft) / 3.5) : prog, s.timeLeft <= 0);
  }
  fx.update(rawDt * (game.snapshot().execution ? game.snapshot().execution!.timeScale : 1), rawDt, camera.camera);

  renderer.render(scene, camera.camera);
  window.__cam = { x: camera.camera.position.x, y: camera.camera.position.y, z: camera.camera.position.z };

  buildHudState(game.snapshot(), camera.camera, window.innerWidth, window.innerHeight, hud);
  if (showDebug) {
    fpsAcc += rawDt;
    fpsFrames++;
    if (fpsAcc >= 0.5) {
      fpsText = `${Math.round(fpsFrames / fpsAcc)} fps | fx ${fx.count()}`;
      fpsAcc = 0;
      fpsFrames = 0;
    }
    hud.debug = fpsText;
  }
  ui.update(hud);

  requestAnimationFrame(frame);
}

// ---- WebGL 上下文丢失 ----
renderer.domElement.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
});
renderer.domElement.addEventListener("webglcontextrestored", () => {
  renderer.shadowMap.needsUpdate = true;
});

// ---- 启动 ----
document.getElementById("boot")?.remove();
audio.setMusic("menu");
ui.showMenu(menuLevels(), settings);
requestAnimationFrame(frame);

// 调试钩子（自动化试玩用）
declare global {
  interface Window {
    __game?: Game;
    __input?: typeof input;
    __levels?: typeof LEVELS;
    /** 相机当前世界位置 */
    __cam?: { x: number; y: number; z: number };
  }
}
window.__game = game;
window.__input = input;
window.__levels = LEVELS;

// ---------------------------------------------------------------------------
// 触屏控制
// ---------------------------------------------------------------------------
function setupTouchControls(canvas: HTMLCanvasElement, inp: typeof input): void {
  // 仅在真正的触屏设备上显示虚拟摇杆与按钮（桌面端不显示）
  const hasTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const mobileUA = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent);
  if (!hasTouch || !(coarse || mobileUA)) return;

  const layer = document.createElement("div");
  layer.id = "touch-controls";
  layer.style.cssText = "position:fixed;inset:0;z-index:20;pointer-events:none;user-select:none;-webkit-user-select:none;display:none;";
  document.body.appendChild(layer);
  // 只在游戏进行中显示（菜单/结算/开场时隐藏）；
  // 对质/处决期间隐藏移动、视角、蹲跑等按钮，只保留「出击」，避免盖住面板
  const moveGroup: HTMLElement[] = [];
  const keepGroup: HTMLElement[] = [];
  let lastMode = "";
  const syncVisible = () => {
    const ph = game.getPhase();
    const mode = ph === "investigate" ? "play" : ph === "confront" || ph === "execution" ? "cinematic" : "hidden";
    if (mode === lastMode) return;
    lastMode = mode;
    layer.style.display = mode === "hidden" ? "none" : "block";
    for (const el of moveGroup) el.style.display = mode === "play" ? "" : "none";
    for (const el of keepGroup) el.style.display = mode === "cinematic" ? "" : "none";
    // 「出击」在对质/处决时挪到右上，避免压住底部面板（位置由 CSS 的 .tc-strike.cine 控制）
    layer.classList.toggle("cine", mode === "cinematic");
  };
  setInterval(syncVisible, 150);

  // 左摇杆
  const stick = document.createElement("div");
  stick.className = "tc-stick";
  stick.style.cssText =
    "position:absolute;left:max(24px,env(safe-area-inset-left));bottom:max(28px,env(safe-area-inset-bottom));width:132px;height:132px;border-radius:50%;background:rgba(10,12,16,.38);border:2px solid rgba(255,255,255,.28);pointer-events:auto;touch-action:none;";
  const knob = document.createElement("div");
  knob.style.cssText =
    "position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:rgba(255,210,63,.85);box-shadow:0 2px 10px rgba(0,0,0,.5);";
  stick.appendChild(knob);
  layer.appendChild(stick);

  let stickId: number | null = null;
  const updateStick = (t: Touch) => {
    const r = stick.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let dx = (t.clientX - cx) / (r.width / 2);
    let dy = (t.clientY - cy) / (r.height / 2);
    const l = Math.hypot(dx, dy);
    if (l > 1) {
      dx /= l;
      dy /= l;
    }
    knob.style.transform = `translate(${dx * 38}px,${dy * 38}px)`;
    inp.setTouchMove(dx, -dy);
  };
  stick.addEventListener(
    "touchstart",
    (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      stickId = t.identifier;
      updateStick(t);
    },
    { passive: false }
  );
  stick.addEventListener(
    "touchmove",
    (e) => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) if (t.identifier === stickId) updateStick(t);
    },
    { passive: false }
  );
  const endStick = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === stickId) {
        stickId = null;
        knob.style.transform = "translate(0,0)";
        inp.setTouchMove(0, 0);
      }
    }
  };
  stick.addEventListener("touchend", endStick);
  stick.addEventListener("touchcancel", endStick);

  // 右半屏视角区
  const look = document.createElement("div");
  look.style.cssText = "position:absolute;right:0;top:0;width:55%;height:100%;pointer-events:auto;touch-action:none;";
  layer.appendChild(look);
  let lookId: number | null = null;
  let lx = 0;
  let ly = 0;
  look.addEventListener(
    "touchstart",
    (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      lookId = t.identifier;
      lx = t.clientX;
      ly = t.clientY;
    },
    { passive: false }
  );
  look.addEventListener(
    "touchmove",
    (e) => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === lookId) {
          inp.addTouchLook(t.clientX - lx, t.clientY - ly);
          lx = t.clientX;
          ly = t.clientY;
        }
      }
    },
    { passive: false }
  );
  const endLook = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) if (t.identifier === lookId) lookId = null;
  };
  look.addEventListener("touchend", endLook);
  look.addEventListener("touchcancel", endLook);

  // 按钮组
  const btn = (label: string, action: Parameters<typeof inp.trigger>[0], hold = false) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.className = "tc-btn";
    b.style.cssText =
      "position:absolute;min-width:60px;min-height:60px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(10,12,16,.55);color:#fff;font:700 14px system-ui,sans-serif;pointer-events:auto;touch-action:manipulation;";
    const down = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      inp.trigger(action, true);
    };
    const up = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      if (hold) inp.trigger(action, false);
    };
    b.addEventListener("touchstart", down, { passive: false });
    b.addEventListener("touchend", up, { passive: false });
    b.addEventListener("touchcancel", up, { passive: false });
    layer.appendChild(b);
    return b;
  };
  const right = "right:max(18px,env(safe-area-inset-right))";
  const place = (b: HTMLElement, css: string) => {
    b.style.cssText += css;
  };
  // 按钮位置全部交给 CSS（按横屏/竖屏分别布局）
  const bShutter = btn("拍照", "shutter");
  bShutter.classList.add("tc-shutter");
  const bStrike = btn("出击", "strike");
  bStrike.classList.add("tc-strike");
  const bInteract = btn("互动", "interact");
  bInteract.classList.add("tc-interact");
  const bConfront = btn("对质", "confront");
  bConfront.classList.add("tc-confront");
  const bCamera = btn("手机", "camera", false);
  bCamera.classList.add("tc-camera");
  // 触屏：点一下举手机，再点一下收起（不用按住）
  bCamera.addEventListener(
    "touchstart",
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      inp.toggleTouchCamera();
      const on = inp.isTouchCameraOn();
      bCamera.classList.toggle("on", on);
      bCamera.textContent = on ? "收起" : "手机";
    },
    { passive: false }
  );
  const bCrouch = btn("蹲", "crouch");
  bCrouch.classList.add("tc-crouch");
  const bRun = btn("跑", "run", true);
  bRun.classList.add("tc-run");
  const bPause = btn("Ⅱ", "pause");
  bPause.classList.add("tc-pause");
  void right;
  void place;

  // 对质/处决期间只保留「出击」与「暂停」，其余让位给面板
  moveGroup.push(stick, look, bShutter, bInteract, bConfront, bCamera, bCrouch, bRun);
  keepGroup.push(bStrike);
  syncVisible();
}
