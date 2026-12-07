/**
 * 输入层：把键盘鼠标 / 触摸 / 手柄统一映射成「动作」。
 * 游戏逻辑只读 InputState，不关心物理设备。
 */

export type InputDevice = "kbm" | "touch" | "gamepad";

export type ActionName =
  | "interact" // 互动/对话/拾取
  | "confront" // 对质
  | "camera" // 举起手机（按住）
  | "shutter" // 拍照 / 互动（主按钮）
  | "strike" // 处决出击（QTE）
  | "crouch" // 蹲伏切换
  | "run" // 奔跑（按住）
  | "pause"
  | "confirm"
  | "back"
  | "nav_up"
  | "nav_down"
  | "nav_left"
  | "nav_right"
  | "zoom_in"
  | "zoom_out"
  | "option_1"
  | "option_2"
  | "option_3"
  | "option_4";

export interface InputState {
  /** 移动向量，x 右、y 前，长度 ≤1 */
  moveX: number;
  moveY: number;
  /** 视角增量（弧度），由输入层按灵敏度换算 */
  lookX: number;
  lookY: number;
  /** 当前按住的连续动作 */
  held: Record<"run" | "camera" | "strike", boolean>;
  /** 本帧刚按下的动作（按下沿），消费后需调用 endFrame() 清空 */
  pressed: Set<ActionName>;
  /** 本帧累计的滚轮/变焦增量 */
  zoomDelta: number;
  device: InputDevice;
  /** 是否正在使用指针锁定（键鼠） */
  pointerLocked: boolean;
}

export interface InputOptions {
  /** 灵敏度（默认 1） */
  sens: number;
  invertY: boolean;
  /** 画布容器（用于指针锁定与触摸区域） */
  container: HTMLElement;
}

export interface InputApi {
  state: InputState;
  /** 每帧开始调用：读取手柄、计算 look 增量 */
  poll(dt: number): void;
  /** 每帧结束调用：清空按下沿与增量 */
  endFrame(): void;
  setSens(s: number): void;
  setInvertY(v: boolean): void;
  /** 请求指针锁定（必须在用户手势里调用） */
  requestLock(): void;
  exitLock(): void;
  /** 是否处于可自由环视的游戏状态（由游戏层设置；菜单时忽略视角输入） */
  setGameplayActive(v: boolean): void;
  /** 按键标签（随设备变化） */
  label(action: ActionName): string;
  /** 触屏按钮触发动作（供 UI 的触屏按钮调用） */
  trigger(action: ActionName, down: boolean): void;
  /** 触屏：举手机是「切换」而不是按住（触屏很难同时按住两个按钮） */
  toggleTouchCamera(): void;
  /** 触屏：举手机当前是否处于打开状态 */
  isTouchCameraOn(): boolean;
  /** 添加触摸移动量（供虚拟摇杆调用） */
  setTouchMove(x: number, y: number): void;
  /** 添加触摸视角增量（供触摸视角区调用） */
  addTouchLook(dx: number, dy: number): void;
  dispose(): void;
}

const KEYMAP: Record<string, ActionName | "move"> = {
  KeyE: "interact",
  KeyQ: "confront",
  KeyF: "strike",
  KeyC: "crouch",
  ControlLeft: "crouch",
  ControlRight: "crouch",
  ShiftLeft: "run",
  ShiftRight: "run",
  Escape: "pause",
  KeyP: "pause",
  Enter: "confirm",
  Space: "confirm",
  Backspace: "back",
  ArrowUp: "nav_up",
  ArrowDown: "nav_down",
  ArrowLeft: "nav_left",
  ArrowRight: "nav_right",
  Digit1: "option_1",
  Digit2: "option_2",
  Digit3: "option_3",
  Digit4: "option_4",
  Numpad1: "option_1",
  Numpad2: "option_2",
  Numpad3: "option_3",
  Numpad4: "option_4",
};

const LABELS: Record<InputDevice, Partial<Record<ActionName, string>>> = {
  kbm: {
    interact: "E",
    confront: "Q",
    camera: "右键",
    shutter: "左键",
    strike: "F",
    crouch: "C",
    run: "Shift",
    pause: "Esc",
    confirm: "Enter",
    back: "Esc",
  },
  touch: {
    interact: "互动",
    confront: "对质",
    camera: "手机",
    shutter: "拍照",
    strike: "出击",
    crouch: "蹲伏",
    run: "奔跑",
    pause: "暂停",
    confirm: "点",
    back: "返回",
  },
  gamepad: {
    interact: "A",
    confront: "X",
    camera: "Y",
    shutter: "RB",
    strike: "RT",
    crouch: "B",
    run: "LT",
    pause: "Start",
    confirm: "A",
    back: "B",
  },
};

/** 手柄标准映射 */
const PAD_BUTTONS: Record<number, ActionName | "run_hold" | "camera_hold" | "strike_hold"> = {
  0: "interact", // A
  1: "crouch", // B
  2: "confront", // X
  3: "camera", // Y
  4: "nav_left", // LB
  5: "shutter", // RB
  6: "run_hold", // LT
  7: "strike_hold", // RT
  9: "pause", // Start
  12: "nav_up",
  13: "nav_down",
  14: "nav_left",
  15: "nav_right",
};

export function createInput(opts: InputOptions): InputApi {
  const state: InputState = {
    moveX: 0,
    moveY: 0,
    lookX: 0,
    lookY: 0,
    held: { run: false, camera: false, strike: false },
    pressed: new Set<ActionName>(),
    zoomDelta: 0,
    device: "kbm",
    pointerLocked: false,
  };

  let sens = opts.sens;
  let invertY = opts.invertY;
  let gameplayActive = false;
  const keys = new Set<string>();
  let mouseDX = 0;
  let mouseDY = 0;
  let wheel = 0;
  let mouseRun = false;
  let mouseCamera = false;
  let touchMoveX = 0;
  let touchMoveY = 0;
  let touchLookX = 0;
  let touchLookY = 0;
  const touchHeld = { run: false, camera: false, strike: false };
  const padHeld = { run: false, camera: false, strike: false };
  const padPrev: boolean[] = [];
  let padNavRepeat = 0;
  let padNavDir: ActionName | null = null;

  const press = (a: ActionName) => {
    state.pressed.add(a);
  };

  const el = opts.container;

  // ---------------- 键盘 ----------------
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) {
      if (KEYMAP[e.code] || e.code.startsWith("Key") || e.code.startsWith("Arrow")) e.preventDefault();
      return;
    }
    state.device = "kbm";
    keys.add(e.code);
    const mapped = KEYMAP[e.code];
    if (mapped && mapped !== "move") {
      press(mapped);
      if (e.code.startsWith("Arrow") || e.code === "Space" || e.code === "Backspace") e.preventDefault();
    }
    if (e.code === "Space" && gameplayActive) e.preventDefault();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };
  const onBlur = () => {
    keys.clear();
    mouseRun = false;
    mouseCamera = false;
  };

  // ---------------- 鼠标 ----------------
  const onMouseMove = (e: MouseEvent) => {
    if (!state.pointerLocked) return;
    mouseDX += e.movementX;
    mouseDY += e.movementY;
  };
  const onMouseDown = (e: MouseEvent) => {
    state.device = "kbm";
    if (!gameplayActive) return;
    if (!state.pointerLocked) {
      // 点击画面时请求锁定（由引擎在 gesture 里调用 requestLock，这里兜底）
      return;
    }
    if (e.button === 0) press("shutter");
    if (e.button === 2) {
      mouseCamera = true;
      press("camera");
    }
    if (e.button === 1) {
      mouseRun = true;
      e.preventDefault();
    }
  };
  const onMouseUp = (e: MouseEvent) => {
    if (e.button === 2) mouseCamera = false;
    if (e.button === 1) mouseRun = false;
  };
  const onWheel = (e: WheelEvent) => {
    if (!gameplayActive) return;
    wheel += Math.sign(e.deltaY);
    e.preventDefault();
  };
  const onContext = (e: Event) => e.preventDefault();
  const onLockChange = () => {
    state.pointerLocked = document.pointerLockElement === el;
    if (!state.pointerLocked) {
      mouseCamera = false;
      mouseRun = false;
    }
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  document.addEventListener("mousemove", onMouseMove);
  el.addEventListener("mousedown", onMouseDown);
  window.addEventListener("mouseup", onMouseUp);
  el.addEventListener("wheel", onWheel, { passive: false });
  el.addEventListener("contextmenu", onContext);
  document.addEventListener("pointerlockchange", onLockChange);

  // ---------------- 手柄 ----------------
  const readPad = () => {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad: Gamepad | null = null;
    for (const p of pads) {
      if (p && p.connected && p.mapping === "standard") {
        pad = p;
        break;
      }
    }
    if (!pad) {
      for (const p of pads) {
        if (p && p.connected) {
          pad = p;
          break;
        }
      }
    }
    return pad;
  };

  const dead = (v: number, d = 0.18) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));

  const pollPad = (dt: number) => {
    const pad = readPad();
    if (!pad) {
      padHeld.run = padHeld.camera = padHeld.strike = false;
      return { mx: 0, my: 0, lx: 0, ly: 0 };
    }
    let any = false;
    for (let i = 0; i < pad.buttons.length; i++) {
      const b = pad.buttons[i];
      const down = b.pressed || b.value > 0.5;
      const was = padPrev[i] ?? false;
      if (down) any = true;
      if (down && !was) {
        const m = PAD_BUTTONS[i];
        if (m === "run_hold") padHeld.run = true;
        else if (m === "camera_hold") padHeld.camera = true;
        else if (m === "strike_hold") {
          padHeld.strike = true;
          press("strike");
        } else if (m) {
          press(m);
          if (m === "interact") press("confirm");
          if (m === "crouch") press("back");
          if (m === "confront") press("shutter");
          if (m === "shutter") press("strike");
        }
      }
      if (!down && was) {
        const m = PAD_BUTTONS[i];
        if (m === "run_hold") padHeld.run = false;
        else if (m === "camera_hold") padHeld.camera = false;
        else if (m === "strike_hold") padHeld.strike = false;
      }
      padPrev[i] = down;
    }
    // 摇杆当方向键（菜单导航，带重复）
    const lxRaw = dead(pad.axes[0] ?? 0, 0.55);
    const lyRaw = dead(pad.axes[1] ?? 0, 0.55);
    const dir: ActionName | null =
      Math.abs(lxRaw) > Math.abs(lyRaw)
        ? lxRaw > 0
          ? "nav_right"
          : "nav_left"
        : lyRaw > 0
          ? "nav_down"
          : lyRaw < 0
            ? "nav_up"
            : null;
    if (dir !== padNavDir) {
      padNavDir = dir;
      padNavRepeat = 0.35;
      if (dir) press(dir);
    } else if (dir) {
      padNavRepeat -= dt;
      if (padNavRepeat <= 0) {
        padNavRepeat = 0.12;
        press(dir);
      }
    }
    const mx = dead(pad.axes[0] ?? 0);
    const my = -dead(pad.axes[1] ?? 0);
    const lx = dead(pad.axes[2] ?? 0, 0.12);
    const ly = dead(pad.axes[3] ?? 0, 0.12);
    if (any || mx || my || lx || ly) state.device = "gamepad";
    return { mx, my, lx, ly };
  };

  // ---------------- 每帧 ----------------
  const api: InputApi = {
    state,
    poll(dt) {
      const pad = pollPad(dt);

      // 键盘移动
      let kx = 0;
      let ky = 0;
      if (keys.has("KeyW")) ky += 1;
      if (keys.has("KeyS")) ky -= 1;
      if (keys.has("KeyD")) kx += 1;
      if (keys.has("KeyA")) kx -= 1;
      const kl = Math.hypot(kx, ky);
      if (kl > 1) {
        kx /= kl;
        ky /= kl;
      }

      let mx = kx + touchMoveX + pad.mx;
      let my = ky + touchMoveY + pad.my;
      const ml = Math.hypot(mx, my);
      if (ml > 1) {
        mx /= ml;
        my /= ml;
      }
      state.moveX = mx;
      state.moveY = my;

      // 视角
      const mouseSens = 0.0022 * sens;
      const padSens = 2.6 * sens * dt;
      const touchSens = 0.0045 * sens;
      let lx = mouseDX * mouseSens + pad.lx * padSens + touchLookX * touchSens;
      let ly = mouseDY * mouseSens + pad.ly * padSens * 0.8 + touchLookY * touchSens;
      mouseDX = 0;
      mouseDY = 0;
      touchLookX = 0;
      touchLookY = 0;
      if (invertY) ly = -ly;
      state.lookX = gameplayActive ? lx : 0;
      state.lookY = gameplayActive ? ly : 0;

      state.zoomDelta = wheel;
      wheel = 0;

      // 连续按住
      state.held.run = keys.has("ShiftLeft") || keys.has("ShiftRight") || mouseRun || touchHeld.run || padHeld.run;
      state.held.camera = mouseCamera || touchHeld.camera || padHeld.camera;
      state.held.strike = touchHeld.strike || padHeld.strike || keys.has("KeyF");
    },
    endFrame() {
      state.pressed.clear();
    },
    setSens(s) {
      sens = s;
    },
    setInvertY(v) {
      invertY = v;
    },
    requestLock() {
      if (document.pointerLockElement === el) return;
      try {
        const p = el.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {
        /* 部分浏览器不支持或被拒绝 */
      }
    },
    exitLock() {
      if (document.pointerLockElement === el) document.exitPointerLock?.();
    },
    setGameplayActive(v) {
      gameplayActive = v;
    },
    label(action) {
      return LABELS[state.device][action] ?? LABELS.kbm[action] ?? "";
    },
    trigger(action, down) {
      state.device = "touch";
      if (down) {
        press(action);
        if (action === "run") touchHeld.run = true;
        if (action === "strike") touchHeld.strike = true;
        if (action === "interact") press("confirm");
      } else {
        if (action === "run") touchHeld.run = false;
        if (action === "strike") touchHeld.strike = false;
      }
    },
    toggleTouchCamera() {
      state.device = "touch";
      touchHeld.camera = !touchHeld.camera;
      press("camera");
    },
    isTouchCameraOn() {
      return touchHeld.camera;
    },
    setTouchMove(x, y) {
      touchMoveX = x;
      touchMoveY = y;
      if (x || y) state.device = "touch";
    },
    addTouchLook(dx, dy) {
      touchLookX += dx;
      touchLookY += dy;
      state.device = "touch";
    },
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("mousemove", onMouseMove);
      el.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("contextmenu", onContext);
      document.removeEventListener("pointerlockchange", onLockChange);
    },
  };
  return api;
}
