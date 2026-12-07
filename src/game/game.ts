import type { Collider, LevelDef, SpotDef, Vec2 } from "./content/levelTypes";
import { LEVELS } from "./content/levels";
import type { InputApi } from "./input/input";
import type { AudioApi } from "../audio/audio";
import type { FxApi } from "../render/post/fxContract";
import type { CameraApi } from "../render/app/cameraContract";
import type { RenderBridge } from "../render/adapters/renderBridge";
import { describeAppearance, randomAppearance, smokerAppearance } from "../render/objects/human";
import { MOVES } from "../render/objects/fight";
import type { Appearance } from "../render/objects/human";
import { buildNavGrid, cameraBlocked, findPath, insideSolid, pointBlocked, segmentBlocked, sightBlocked, type NavGrid } from "./sim/collision";
import { createNpc, askBystander, faceToward, separateNpcs, turnToward, updateBystander, updateSmoker, wrongBystander, constrain, type NpcWorld } from "./sim/npcBrain";
import { createPlayer, PLAYER, updatePlayer } from "./sim/player";
import { createSimEvents, type SimEvents } from "./sim/events";
import { chooseOption, createConfront, qteHit, refreshOptions, updateConfront, type ConfrontOption, type ConfrontState } from "./sim/confront";
import { createExecution, execStrike, updateExecution, type ExecutionState } from "./sim/execution";
import { fillLine, line, type LinePools } from "./sim/lines";
import type { Bubble, Npc, Player } from "./sim/entities";
import type { GameSnapshot } from "./snapshot";
import type { Phase, ResultView, Settings, UiAction } from "./uiContract";
import { recordResult, storeSave, type SaveData } from "./save/save";

/**
 * 游戏控制器：关卡流程与规则。
 * 阶段：menu → intro → investigate → confront → execution → result
 * 调查阶段是第一人称；处决阶段相机切到第三人称。
 */

export interface GameDeps {
  input: InputApi;
  audio: AudioApi;
  fx: FxApi;
  camera: CameraApi;
  bridge: RenderBridge;
  save: SaveData;
  settings: Settings;
  /** 重新构建场景（进入新关卡时由 main 调用） */
  loadLevel(level: LevelDef): { colliders: Collider[]; dispose(): void };
  /** 关卡结束/回到菜单时清理 */
  unloadLevel(): void;
  /** 把设置应用到引擎 */
  applySettings(s: Settings): void;
  /** 通知外部（main）：需要显示菜单 / 结算 */
  onPhase(phase: Phase, result?: ResultView): void;
}

const FILM_MAX = 12;

export function createGame(deps: GameDeps): Game {
  const events: SimEvents = createSimEvents();
  const game = new Game(deps, events);
  return game;
}

export class Game {
  readonly events: SimEvents;
  private deps: GameDeps;
  private def: LevelDef | null = null;
  private levelIndex = 0;
  private colliders: Collider[] = [];
  private nav: NavGrid | null = null;
  private npcs: Npc[] = [];
  private player: Player = createPlayer(0, 0, 0);
  private phase: Phase = "menu";
  private t = 0;
  private timeLeft = 0;
  private eventFired = false;
  private eventProgress = 0;
  private credibility = 3;
  private maxCredibility = 3;
  private caught = 0;
  private escaped = 0;
  private smokersTotal = 0;
  private paused = false;
  private film = FILM_MAX;
  private shotFlash = 0;
  private toast: GameSnapshot["toast"] = null;
  private toastSeq = 0;
  private bubbles: Bubble[] = [];
  private bubbleSeq = 0;
  private confront: ConfrontState | null = null;
  private execution: ExecutionState | null = null;
  private targetId: string | null = null;
  private targetDist = 0;
  private alertness = 0;
  private fade = 0;
  private fadeTarget = 0;
  private objective = "";
  private prompt: { key: string; text: string } | null = null;
  private lastLines: Partial<Record<keyof LinePools, string>> = {};
  private stats = { perfectPressures: 0, perfectHits: 0, wrongAccusations: 0, photosTaken: 0, witnesses: 0, timeUsed: 0 };
  private introTime = 0;
  private resultDelay = 0;
  private pendingResult: ResultView | null = null;
  private debug = "";
  private disposers: (() => void)[] = [];
  private levelDisposer: (() => void) | null = null;
  private wanderTimer = 0;
  private executionCameraActive = false;
  private execMoveIndex = -1;
  private execVictimPlayed = false;
  private execFinalDone = false;
  private meteorLanded = false;
  private crowdCheerTimer = 0;
  private hintTimer = 0;
  private shownHints = new Set<string>();

  constructor(deps: GameDeps, events: SimEvents) {
    this.deps = deps;
    this.events = events;
    this.bindEvents();
  }

  // -------------------------------------------------------------------------
  // 事件 → 表现
  // -------------------------------------------------------------------------
  private bindEvents(): void {
    const ev = this.events;
    const { audio } = this.deps;

    this.disposers.push(
      ev.on("say", (e) => {
        const text = e.text ?? line(e.pool ?? "npc_idle_chat", this.lastLines[e.pool ?? "npc_idle_chat"]);
        if (e.pool) this.lastLines[e.pool] = text;
        this.addBubble({
          speaker: e.npc.kind === "smoker" ? "smoker" : "npc",
          name: e.npc.name,
          text,
          anchor: e.npc.id,
          emphasis: !!e.emphasis,
          duration: e.duration,
        });
      }),
      ev.on("playerSay", (e) => {
        this.addBubble({ speaker: "player", name: "你", text: e.text, anchor: "player", emphasis: !!e.emphasis, duration: e.duration });
      }),
      ev.on("toast", (e) => {
        this.showToast(e.text, e.kind, e.duration);
      }),
      ev.on("lighter", (n) => {
        audio.play("lighter", { pos: n.pos, volume: 0.8 });
      }),
      ev.on("puff", (n) => {
        audio.play("puff", { pos: n.pos, volume: 0.7 });
        this.deps.fx.puff(n.mouth.x, n.mouth.y, n.mouth.z, Math.sin(n.yaw), Math.cos(n.yaw), 1);
      }),
      ev.on("stomp", (n) => {
        audio.play("step_run", { pos: n.pos, volume: 0.9 });
        this.deps.fx.stompPuff(n.pos.x + Math.sin(n.yaw) * 0.35, 0.05, n.pos.z + Math.cos(n.yaw) * 0.35);
        this.showToast("地上有个烟头——捡起来当物证", "info", 3.2);
      }),
      ev.on("cough", (n) => {
        audio.play("cough", { pos: n.pos, volume: 0.8 });
      }),
      ev.on("escaped", (n) => {
        this.escaped++;
        this.showToast(`${n.name}溜走了`, "bad", 3);
        audio.play("fail", { volume: 0.5 });
        this.checkLevelEnd();
      }),
      ev.on("photo", (e) => {
        if (e.quality > 0) {
          audio.play("shutter", { volume: 0.9 });
          if (e.quality === 2) audio.play("success", { volume: 0.35 });
        } else {
          audio.play("deny", { volume: 0.5 });
        }
      }),
      ev.on("pickup", () => {
        audio.play("pickup", { volume: 0.8 });
      }),
      ev.on("witness", () => {
        audio.play("phone", { volume: 0.8 });
      }),
      ev.on("wrongAccuse", (e) => {
        audio.play("fail", { volume: 0.7 });
        this.stats.wrongAccusations++;
        this.credibility = Math.max(0, this.credibility - 1);
        this.showToast(`冤枉了${e.npc.name}！公信力 -1`, "bad", 3.5);
        this.events.emit("playerSay", { text: line("player_wrong"), emphasis: false });
        this.checkLevelEnd();
      }),
      ev.on("confrontStart", (e) => {
        audio.setMusic("confront");
        audio.play("alert", { volume: 0.8 });
        void e;
      }),
      ev.on("confrontJudge", (e) => {
        if (e.kind === "perfect") {
          this.stats.perfectPressures++;
          audio.play("hit_heavy", { volume: 0.8 });
          audio.play("gasp", { volume: 0.6 });
        } else if (e.kind === "good") {
          audio.play("hit_light", { volume: 0.7 });
        } else {
          audio.play("deny", { volume: 0.8 });
        }
      }),
      ev.on("confrontEnd", (e) => {
        if (e.success) {
          audio.play("success", { volume: 0.6 });
        } else {
          audio.play("fail", { volume: 0.6 });
        }
      }),
      ev.on("execStart", () => {
        audio.setMusic("execution");
        audio.play("rage", { volume: 0.9 });
      }),
      ev.on("execMove", (e) => {
        audio.play("whoosh", { volume: 0.8 });
        void e;
      }),
      ev.on("execJudge", (e) => {
        if (e.kind === "perfect") {
          this.stats.perfectHits++;
          audio.play("focus", { volume: 0.9 });
        } else if (e.kind === "miss") {
          audio.play("deny", { volume: 0.5 });
        }
      }),
      ev.on("execHit", (e) => {
        const fin = e.moveId === "finisher";
        audio.play(fin ? "hit_final" : e.power > 1.3 ? "hit_heavy" : "hit_light", { pos: { x: e.x, z: e.z }, volume: 1 });
        this.deps.fx.impact(e.x, e.y, e.z, e.power, Math.sin(this.player.yaw), Math.cos(this.player.yaw));
        if (fin) {
          audio.play("shockwave", { volume: 1 });
          this.deps.fx.shockwave(e.x, e.z, 3);
          audio.play("slowmo_in", { volume: 0.9 });
        } else {
          audio.play("gasp", { volume: 0.5 });
        }
        this.deps.camera.shake(Math.min(1, 0.3 * e.power));
      }),
      ev.on("execFinisher", (e) => {
        this.events.emit("playerSay", { text: line("player_execute_final"), emphasis: true, duration: 2.6 });
        this.showToast(`终结技：${e.name}`, "good", 3);
      }),
      ev.on("execEnd", () => {
        audio.setMusic("result");
        audio.play("cheer", { volume: 0.9 });
        audio.play("slowmo_out", { volume: 0.7 });
      }),
      ev.on("levelEvent", (e) => {
        this.showToast(e.text, "warn", 5);
        audio.play("alert", { volume: 0.9 });
      })
    );
  }

  // -------------------------------------------------------------------------
  // 关卡生命周期
  // -------------------------------------------------------------------------
  startLevel(index: number): void {
    const def = LEVELS[index];
    if (!def) return;
    this.unload();
    this.levelIndex = index;
    this.def = def;
    const built = this.deps.loadLevel(def);
    this.levelDisposer = built.dispose;
    this.colliders = built.colliders;
    this.nav = buildNavGrid(this.colliders, def.bounds, 0.5, 0.32);
    // 相机遮挡检测：处决镜头要看得见两个人（墙、柱、道具、玻璃隔断都会挡）
    const cols = this.colliders;
    const bounds = def.bounds;
    this.deps.camera.setOcclusionTest((ax, az, eyeH, bx, bz, targetH) => {
      if (cameraBlocked(cols, ax, az, eyeH, bx, bz, targetH)) return true;
      if (insideSolid(cols, ax, az, 0.25)) return true;
      // 相机不能落在场地外（室内有墙，室外有边界）
      const hw = bounds.w / 2 - 0.2;
      const hd = bounds.d / 2 - 0.2;
      return ax < -hw || ax > hw || az < -hd || az > hd;
    });

    this.npcs = [];
    this.t = 0;
    this.timeLeft = def.event.seconds;
    this.eventFired = false;
    this.eventProgress = 0;
    this.credibility = 3;
    this.maxCredibility = 3;
    this.caught = 0;
    this.escaped = 0;
    this.smokersTotal = def.smokers;
    this.film = FILM_MAX;
    this.shotFlash = 0;
    this.toast = null;
    this.bubbles = [];
    this.confront = null;
    this.execution = null;
    this.targetId = null;
    this.alertness = 0;
    this.fade = 1;
    this.fadeTarget = 0;
    this.paused = false;
    this.stats = { perfectPressures: 0, perfectHits: 0, wrongAccusations: 0, photosTaken: 0, witnesses: 0, timeUsed: 0 };
    this.pendingResult = null;
    this.resultDelay = 0;
    this.introTime = 0;
    this.objective = "";
    this.prompt = null;
    this.hintTimer = 0;
    this.shownHints.clear();
    this.executionCameraActive = false;
    this.execMoveIndex = -1;

    this.player = createPlayer(def.playerStart.x, def.playerStart.z, def.playerStart.yaw);
    this.player.visible = false;

    // 生成烟人
    const spots = this.shuffled(def.hideSpots.map((s, i) => ({ ...s, i })));
    for (let i = 0; i < def.smokers; i++) {
      const sp = spots[i % spots.length];
      const seed = index * 100 + i * 17 + 7;
      const app: Appearance = smokerAppearance(seed);
      const n = createNpc(`smoker${i}`, "smoker", i, true, sp.x, sp.z, sp.yaw, app, describeAppearance(app));
      n.wantSmoke = def.cigarettesPerSmoker;
      n.spotIndex = sp.i;
      n.spotYaw = sp.yaw;
      n.state = "idle";
      n.stateTime = Math.random() * 2;
      this.npcs.push(n);
    }
    // 生成路人
    const crowd = this.shuffled(def.crowdSpots.map((s) => ({ ...s })));
    for (let i = 0; i < def.bystanders; i++) {
      const sp = crowd[i % crowd.length];
      const male = Math.random() < 0.5;
      const seed = index * 1000 + i * 31 + 3;
      const app = randomAppearance(seed, male);
      const n = createNpc(`npc${i}`, "bystander", i, male, sp.x + (Math.random() - 0.5) * 0.4, sp.z + (Math.random() - 0.5) * 0.4, sp.yaw, app, describeAppearance(app));
      n.temper = i % 3;
      this.npcs.push(n);
    }

    this.phase = "intro";
    this.deps.onPhase("intro");
    this.deps.audio.setMusic("explore");
    this.deps.camera.endExecution(0);
    this.deps.camera.setFirstPerson(this.fpView());
    this.deps.camera.snap();
  }

  private shuffled<T>(arr: T[]): T[] {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  unload(): void {
    if (this.levelDisposer) {
      this.levelDisposer();
      this.levelDisposer = null;
    }
    this.def = null;
    this.npcs = [];
    this.confront = null;
    this.execution = null;
    this.bubbles = [];
    this.toast = null;
    this.phase = "menu";
    this.deps.fx.clear();
  }

  toMenu(): void {
    this.unload();
    this.deps.unloadLevel();
    this.deps.audio.setMusic("menu");
    this.deps.onPhase("menu");
  }

  // -------------------------------------------------------------------------
  // UI 动作
  // -------------------------------------------------------------------------
  handleAction(a: UiAction): void {
    switch (a.type) {
      case "start_level":
        this.startLevel(a.index);
        break;
      case "restart":
        this.startLevel(this.levelIndex);
        break;
      case "next_level":
        this.startLevel(Math.min(LEVELS.length - 1, this.levelIndex + 1));
        break;
      case "to_menu":
        this.toMenu();
        break;
      case "resume":
        this.setPaused(false);
        break;
      case "pause":
        this.setPaused(!this.paused);
        break;
      case "toggle_help":
      case "toggle_settings":
        break;
      case "setting":
        (this.deps.settings as unknown as Record<string, unknown>)[a.key] = a.value;
        storeSave(this.deps.save);
        this.deps.applySettings(this.deps.settings);
        break;
      case "confront_option":
        this.onConfrontOption(a.option);
        break;
      case "qte_hit":
        this.onQteHit();
        break;
      default:
        break;
    }
  }

  setPaused(v: boolean): void {
    this.paused = v;
    this.deps.audio.setPaused(v);
    if (v) this.deps.input.exitLock();
  }

  // -------------------------------------------------------------------------
  // 每帧
  // -------------------------------------------------------------------------
  update(rawDt: number): void {
    const { input, audio, camera, bridge } = this.deps;
    input.poll(rawDt);

    if (this.phase === "menu") {
      input.endFrame();
      return;
    }

    // 暂停
    if (input.state.pressed.has("pause") && this.phase !== "result") {
      this.setPaused(!this.paused);
    }
    if (this.paused) {
      camera.update(0, rawDt);
      input.endFrame();
      return;
    }

    // 淡入淡出
    this.fade += (this.fadeTarget - this.fade) * Math.min(1, rawDt * 5);

    // 气泡寿命
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      this.bubbles[i].life -= rawDt;
      if (this.bubbles[i].life <= 0) this.bubbles.splice(i, 1);
    }
    if (this.toast) {
      this.toast.life -= rawDt / 3.2;
      if (this.toast.life <= 0) this.toast = null;
    }
    this.shotFlash = Math.max(0, this.shotFlash - rawDt * 3.5);

    switch (this.phase) {
      case "intro":
        this.updateIntro(rawDt);
        break;
      case "investigate":
        this.updateInvestigate(rawDt);
        break;
      case "confront":
        this.updateConfrontPhase(rawDt);
        break;
      case "execution":
        this.updateExecutionPhase(rawDt);
        break;
      case "result":
        this.updateResult(rawDt);
        break;
      default:
        break;
    }

    // 渲染同步
    const dt = this.lastDt;
    bridge.syncNpcs(this.npcs, dt, this.t);
    bridge.syncButts(this.npcs);
    camera.update(dt, rawDt);
    audio.setListener(this.player.pos.x, this.player.pos.z, camera.getYaw());
    audio.setTimeScale(this.execution ? this.execution.timeScale : 1);
    input.endFrame();
  }

  private lastDt = 0;

  private updateIntro(rawDt: number): void {
    this.introTime += rawDt;
    this.lastDt = rawDt;
    this.t += rawDt;
    const input = this.deps.input;
    const anyKey =
      input.state.pressed.has("confirm") ||
      input.state.pressed.has("interact") ||
      input.state.pressed.has("shutter") ||
      input.state.pressed.has("strike");
    // 同步 NPC（让他们在开场就在动）
    const world = this.makeWorld(rawDt, true);
    for (const n of this.npcs) {
      if (n.kind === "smoker") updateSmoker(world, n);
      else updateBystander(world, n);
      turnToward(n, rawDt);
    }
    if (anyKey || this.introTime > 6) {
      this.phase = "investigate";
      this.objective = this.makeObjective();
      this.deps.onPhase("investigate");
      this.deps.input.requestLock();
      for (const tip of this.def?.tips ?? []) this.queueHint(tip);
    }
  }

  private makeWorld(dt: number, frozen: boolean): NpcWorld {
    return {
      def: this.def!,
      npcs: this.npcs,
      nav: this.nav!,
      colliders: this.colliders,
      playerPos: this.player.pos,
      playerYaw: this.player.yaw,
      playerCrouched: this.player.crouched,
      aimedAt: this.aimedSet,
      playerSpeed: Math.hypot(this.player.vel.x, this.player.vel.z),
      t: this.t,
      dt,
      eventFired: this.eventFired,
      frozen,
      events: this.events,
      rnd: Math.random,
    };
  }

  private aimedSet = new Set<string>();

  private updateInvestigate(rawDt: number): void {
    const { input, audio, fx, camera, bridge } = this.deps;
    const p = this.player;
    const dt = rawDt;
    this.lastDt = dt;
    this.t += dt;

    // 玩家
    const res = updatePlayer(p, input, dt, this.def!, this.colliders, this.npcs, true);
    if (res.stepped) audio.play(res.running ? "step_run" : "step", { volume: res.running ? 0.5 : 0.35 });
    bridge.syncPlayer(p.pos.x, p.pos.z, p.yaw, false, "idle", 0, dt, this.t);

    // 准星指向的目标
    this.updateTargeting(dt);

    // 事件倒计时
    if (!this.eventFired) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.eventFired = true;
        this.eventProgress = 0;
        this.events.emit("levelEvent", { name: this.def!.event.name, text: this.def!.event.text });
      } else if (this.timeLeft < 10 && Math.floor(this.timeLeft) !== Math.floor(this.timeLeft + dt)) {
        audio.play("focus", { volume: 0.4 });
      }
    } else if (this.eventProgress < 1) {
      this.eventProgress = Math.min(1, this.eventProgress + dt / 3.5);
    }

    // NPC
    const world = this.makeWorld(dt, false);
    let maxAlert = 0;
    for (const n of this.npcs) {
      if (n.kind === "smoker") {
        updateSmoker(world, n);
        if (!n.gone) maxAlert = Math.max(maxAlert, Math.min(1, n.alert));
      } else {
        updateBystander(world, n);
      }
      turnToward(n, dt);
      constrain(world, n);
      // 香烟燃烧端的细烟
      if (n.lit && n.state === "smoking") fx.emberSmoke(n.mouth.x, n.mouth.y, n.mouth.z, dt);
      // 头顶标记
      if (n.kind === "smoker") {
        const lvl = n.photoLevel >= 1 || n.witnessCount > 0 || (n.butt && n.butt.picked) ? 2 : n.suspicion > 0.45 ? 1 : 0;
        bridge.setMark(n.id, n.gone ? 0 : lvl);
      }
    }
    separateNpcs(world);
    this.alertness = maxAlert;

    // 音乐随警觉度变化
    audio.setMusic(maxAlert > 0.6 ? "tension" : "explore");

    // 互动
    this.updateInteractions();

    // 目标与提示
    this.objective = this.makeObjective();
    this.updatePrompt();

    // 相机
    camera.setFirstPerson(this.fpView(res.running));
    this.tickLevelEnd(rawDt);
  }

  private fpView(running = false): Parameters<CameraApi["setFirstPerson"]>[0] {
    const p = this.player;
    return {
      x: p.pos.x,
      y: p.eyeY,
      z: p.pos.z,
      yaw: p.yaw,
      pitch: p.pitch,
      fov: p.camera ? 60 / p.zoom : running ? 72 : 68,
      bob: Math.min(1, Math.hypot(p.vel.x, p.vel.z) / 3),
      roll: 0,
    };
  }

  /** 计算准星指向的 NPC（视角中心 ± 锥角内最近者） */
  private updateTargeting(dt: number): void {
    const p = this.player;
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    let best: Npc | null = null;
    let bestScore = Infinity;
    const cone = p.camera ? 0.22 / Math.sqrt(p.zoom) : 0.32;
    for (const n of this.npcs) {
      if (n.gone) continue;
      const dx = n.pos.x - p.pos.x;
      const dz = n.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 30 || d < 0.01) continue;
      const cosA = (dx * fx + dz * fz) / d;
      const ang = Math.acos(Math.max(-1, Math.min(1, cosA)));
      // 距离越近允许的锥角越大
      const allow = cone + Math.atan2(0.45, d);
      if (ang > allow) continue;
      if (sightBlocked(this.colliders, p.pos.x, p.pos.z, n.pos.x, n.pos.z)) continue;
      const score = ang * 4 + d * 0.05;
      if (score < bestScore) {
        bestScore = score;
        best = n;
      }
    }
    this.targetId = best ? best.id : null;
    this.aimedSet.clear();
    if (best) this.aimedSet.add(best.id);
    if (best) {
      this.targetDist = Math.hypot(best.pos.x - p.pos.x, best.pos.z - p.pos.z);
      best.watched = 1;
      // 对焦
      if (p.camera) {
        if (p.focusTarget !== best.id) {
          p.focusTarget = best.id;
          p.focus = 0;
        }
        const need = PLAYER.focusTime * (0.6 + this.targetDist / 14) / Math.max(1, p.zoom * 0.5);
        p.focus = Math.min(1, p.focus + dt / need);
      }
    } else if (p.camera) {
      p.focusTarget = null;
      p.focus = Math.max(0, p.focus - dt * 3);
    }
  }

  private updateInteractions(): void {
    const { input, audio } = this.deps;
    const p = this.player;
    const s = input.state;
    const target = this.targetId ? this.npcs.find((n) => n.id === this.targetId) ?? null : null;

    // 拍照
    if (p.camera && s.pressed.has("shutter")) {
      if (this.film <= 0) {
        this.showToast("胶卷用完了", "warn", 2);
        audio.play("deny", { volume: 0.5 });
      } else {
        this.film--;
        this.shotFlash = 1;
        this.stats.photosTaken++;
        this.takePhoto(target);
      }
    }

    // 拾取烟头（准星对着烟头）
    const buttNpc = this.findButtInView();
    if (buttNpc && (s.pressed.has("interact") || s.pressed.has("shutter"))) {
      buttNpc.butt!.picked = true;
      this.events.emit("pickup", { npc: buttNpc });
      this.showToast(`捡到${buttNpc.name}的烟头（物证）`, "good", 3);
      audio.play("pickup", { volume: 0.8 });
      return;
    }

    // 对质
    if (target && s.pressed.has("confront") && this.targetDist < 4.2) {
      if (target.kind === "smoker") {
        if (target.executed) {
          this.showToast(`${target.name}已经认错了`, "info", 2);
        } else if (target.burned) {
          this.showToast(`${target.name}已经打草惊蛇了`, "warn", 2.5);
          audio.play("deny", { volume: 0.5 });
        } else {
          this.beginConfront(target);
        }
      } else {
        this.wrongAccuse(target);
      }
      return;
    }

    // 询问路人
    if (target && target.kind === "bystander" && s.pressed.has("interact") && this.targetDist < 3.2) {
      if (target.reported) {
        this.showToast(`${target.name}已经说过了`, "info", 2);
      } else {
        this.askBystander(target);
      }
    }
  }

  private findButtInView(): Npc | null {
    const p = this.player;
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    for (const n of this.npcs) {
      if (!n.butt || n.butt.picked || n.gone) continue;
      const dx = n.butt.x - p.pos.x;
      const dz = n.butt.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 3.2 || d < 0.01) continue;
      const cosA = (dx * fx + dz * fz) / d;
      if (cosA < 0.82) continue;
      return n;
    }
    return null;
  }

  private takePhoto(target: Npc | null): void {
    const p = this.player;
    if (!target) {
      this.events.emit("photo", { target: null, quality: 0, reason: "没拍到人" });
      this.showToast("没拍到人", "info", 1.6);
      return;
    }
    if (target.kind !== "smoker") {
      this.events.emit("photo", { target, quality: 0, reason: "路人" });
      this.showToast("这位看起来不像在抽烟", "info", 1.8);
      return;
    }
    // 判定：画面里必须有烟。
    //   清晰（2）：烟已点着且正在抽/吐烟
    //   模糊（1）：拿着没点的烟、正在点烟、把烟藏起来、刚踩灭（地上有烟头）
    const smoking = target.lit && (target.state === "smoking" || target.state === "puffing");
    const holding =
      target.hasCig && !target.lit && (target.state === "smoking" || target.state === "puffing" || target.state === "going_to_spot");
    const covering = target.state === "hiding" || target.state === "pretending";
    const stomped = target.state === "stomping" || (target.butt !== null && !target.butt.picked);
    if (!smoking && !holding && !covering && !stomped) {
      this.events.emit("photo", { target, quality: 0, reason: "没抓到现行" });
      this.showToast("没拍到烟——等他拿出烟再拍", "info", 2.4);
      return;
    }
    // 对焦质量
    const dist = Math.hypot(target.pos.x - p.pos.x, target.pos.z - p.pos.z);
    let quality: 1 | 2 = 2;
    if (p.focus < 0.999 || dist > 14) quality = 1;
    if (!smoking) quality = 1;
    if (quality > target.photoLevel) target.photoLevel = quality;
    // 拍照会让烟人警觉
    target.alert = Math.min(1.2, target.alert + 0.45);
    this.events.emit("photo", { target, quality });
    if (quality === 2) {
      this.showToast(`拍到了！${target.name}抽烟的清晰照片`, "good", 3);
    } else if (holding) {
      this.showToast("拍到烟了，但还没点着——等他吸一口再拍更清晰", "warn", 3.2);
    } else if (covering) {
      this.showToast("拍到他藏烟了——照片有点糊，但能当证据", "warn", 3.2);
    } else {
      this.showToast("拍到了，但有点糊——靠近点、等他吐烟再拍", "warn", 3.2);
    }
  }

  private askBystander(n: Npc): void {
    const world = this.makeWorld(0, false);
    n.state = "reporting";
    n.stateTime = 0;
    faceToward(n, this.player.pos.x, this.player.pos.z);
    n.lookTarget = this.player.pos ? "player" : null;
    const r = askBystander(world, n, this.npcs.filter((m) => m.kind === "smoker"));
    if (r.witnessed && r.smoker) {
      this.stats.witnesses++;
      this.events.emit("witness", { npc: n, smoker: r.smoker });
      this.showToast(`${n.name}愿意作证：${r.smoker.name}`, "good", 3.2);
    }
    // 恢复
    setTimeout(() => {
      if (n.state === "reporting") {
        n.state = "idle";
        n.stateTime = 0;
        n.lookTarget = null;
      }
    }, 2600);
  }

  private wrongAccuse(n: Npc): void {
    const world = this.makeWorld(0, false);
    faceToward(n, this.player.pos.x, this.player.pos.z);
    wrongBystander(world, n);
    this.events.emit("wrongAccuse", { npc: n });
    setTimeout(() => {
      if (n.state === "wronged") {
        n.state = "idle";
        n.stateTime = 0;
      }
    }, 1700);
  }

  // -------------------------------------------------------------------------
  // 对质
  // -------------------------------------------------------------------------
  private beginConfront(smoker: Npc): void {
    this.phase = "confront";
    this.player.camera = false;
    this.player.zoom = 1;
    this.player.focus = 0;
    this.targetId = null;
    this.confront = createConfront(smoker, this.events);
    this.bubbles.length = 0;
    smoker.state = "confronted";
    smoker.stateTime = 0;
    smoker.hasCig = false;
    smoker.lit = false;
    smoker.action = "deny";
    smoker.actionLoop = true;
    smoker.denying = true;
    faceToward(smoker, this.player.pos.x, this.player.pos.z);
    this.player.yaw = Math.atan2(smoker.pos.x - this.player.pos.x, smoker.pos.z - this.player.pos.z);
    this.player.pitch = 0;
    // 围观：附近路人转过来看
    for (const n of this.npcs) {
      if (n.kind !== "bystander" || n.gone) continue;
      const d = Math.hypot(n.pos.x - smoker.pos.x, n.pos.z - smoker.pos.z);
      if (d < 9) {
        n.state = "watching";
        n.stateTime = 0;
        n.lookTarget = smoker.id;
        n.spectating = true;
        n.path = null;
        n.speed = 0;
        n.loco = "idle";
      }
    }
    this.events.emit("playerSay", { text: line("player_confront"), emphasis: true, duration: 2.4 });
    this.events.emit("confrontStart", { smoker });
    this.deps.onPhase("confront");
    // 必须释放鼠标锁定，否则点击只会落到画布上，DOM 选项按钮点不到
    this.deps.input.exitLock();
  }

  private onConfrontOption(option: ConfrontOption): void {
    const c = this.confront;
    if (!c) return;
    chooseOption(c, option, this.events, Math.random, (pool) => {
      this.events.emit("playerSay", { text: line(pool), emphasis: option === "pressure", duration: 2 });
    });
    this.playConfrontReaction(option);
  }

  private playConfrontReaction(option: ConfrontOption): void {
    const c = this.confront;
    if (!c) return;
    const bridge = this.deps.bridge;
    const n = c.smoker;
    // 玩家动作
    if (option === "pressure") {
      bridge.playPlayerAction("pressure");
    } else {
      bridge.playPlayerAction("present");
    }
    // 烟人反应：命中就震惊，选错就得意
    const last = c.last;
    if (!last) return;
    if (last.kind === "perfect" || last.kind === "good") {
      bridge.playNpcAction(n.id, "shock", { loop: true, fade: 0.12 });
      n.action = "shock";
      n.actionLoop = true;
      n.tremble = 1;
    } else {
      bridge.playNpcAction(n.id, "deny", { loop: true, fade: 0.12 });
      n.action = "deny";
      n.actionLoop = true;
    }
  }

  private onQteHit(): void {
    if (this.phase === "confront" && this.confront) {
      qteHit(this.confront, this.events, Math.random);
      this.playConfrontReaction("pressure");
    } else if (this.phase === "execution" && this.execution) {
      execStrike(this.execution, this.events);
    }
  }

  private updateConfrontPhase(rawDt: number): void {
    const c = this.confront;
    if (!c) return;
    const input = this.deps.input;
    const p = this.player;
    this.lastDt = rawDt;
    this.t += rawDt;

    // 键盘/手柄直接选选项
    if (input.state.pressed.has("option_1")) this.onConfrontOption("photo");
    if (input.state.pressed.has("option_2")) this.onConfrontOption("butt");
    if (input.state.pressed.has("option_3")) this.onConfrontOption("witness");
    if (input.state.pressed.has("option_4")) this.onConfrontOption("pressure");
    if (input.state.pressed.has("strike") || input.state.pressed.has("confirm") || input.state.pressed.has("shutter")) {
      if (c.qte?.active) this.onQteHit();
    }

    updateConfront(c, rawDt, this.events, Math.random);
    refreshOptions(c);

    // 烟人颤抖衰减
    c.smoker.tremble = Math.max(0, (c.smoker.tremble ?? 0) - rawDt * 1.5);
    turnToward(c.smoker, rawDt, 8);
    for (const n of this.npcs) {
      if (n.spectating) turnToward(n, rawDt, 4);
    }

    // 破防 → 进入处决
    if (c.phase === "broken" && c.brokenTime > 1.6) {
      this.beginExecution(c.smoker);
      return;
    }

    // 相机：保持第一人称但轻微推近
    this.deps.camera.setFirstPerson({
      x: p.pos.x,
      y: p.eyeY,
      z: p.pos.z,
      yaw: p.yaw,
      pitch: p.pitch * 0.5,
      fov: 58,
      bob: 0,
      roll: 0,
    });
    this.prompt = null;
  }

  // -------------------------------------------------------------------------
  // 处决
  // -------------------------------------------------------------------------
  private beginExecution(smoker: Npc): void {
    const p = this.player;
    this.phase = "execution";
    this.confront = null;
    this.targetId = null;
    this.prompt = null;
    this.bubbles.length = 0;
    // 站位：玩家与烟人面对面，间距 1.5 米
    let nx = Math.sin(p.yaw);
    let nz = Math.cos(p.yaw);
    // 烟人必须在玩家正前方；偏得太远就强行把烟人挪到玩家面前
    const dx0 = smoker.pos.x - p.pos.x;
    const dz0 = smoker.pos.z - p.pos.z;
    const d0 = Math.hypot(dx0, dz0) || 1;
    if ((dx0 * nx + dz0 * nz) / d0 < 0.6 || d0 > 5) {
      smoker.pos.x = p.pos.x + nx * 1.5;
      smoker.pos.z = p.pos.z + nz * 1.5;
    } else {
      nx = dx0 / d0;
      nz = dz0 / d0;
      p.pos.x = smoker.pos.x - nx * 1.5;
      p.pos.z = smoker.pos.z - nz * 1.5;
    }
    // 把围观者推到 3.6 米开外，给镜头留出空间（否则会挡住镜头）
    const cx = (p.pos.x + smoker.pos.x) / 2;
    const cz = (p.pos.z + smoker.pos.z) / 2;
    for (const m of this.npcs) {
      if (m === smoker || m.gone) continue;
      const ox = m.pos.x - cx;
      const oz = m.pos.z - cz;
      const od = Math.hypot(ox, oz) || 1;
      if (od < 3.6) {
        m.pos.x = cx + (ox / od) * 3.6;
        m.pos.z = cz + (oz / od) * 3.6;
      }
      m.path = null;
      m.dest = null;
      m.speed = 0;
      m.loco = "idle";
      m.action = null;
      m.actionLoop = false;
      m.lookTarget = smoker.id;
      m.state = "watching";
      m.stateTime = 0;
      m.spectating = true;
    }
    p.yaw = Math.atan2(nx, nz);
    p.pitch = 0;
    p.visible = true;
    smoker.state = "executed";
    smoker.stateTime = 0;
    smoker.yaw = Math.atan2(-nx, -nz);
    smoker.targetYaw = smoker.yaw;
    smoker.action = null;
    smoker.actionLoop = false;

    this.execution = createExecution(smoker, p.pos.x, p.pos.z, smoker.pos.x, smoker.pos.z, Math.random);
    this.execMoveIndex = -1;
    this.execVictimPlayed = false;
    this.execFinalDone = false;
    this.meteorLanded = false;
    this.crowdCheerTimer = 0;
    this.events.emit("playerSay", { text: line("player_execute"), emphasis: true, duration: 2.2 });
    this.events.emit("execStart", { smoker });
    this.deps.onPhase("execution");
    this.deps.bridge.syncPlayer(p.pos.x, p.pos.z, p.yaw, true, "idle", 0, 0, this.t);
    this.deps.camera.startExecution(this.execView());
    this.executionCameraActive = true;
  }

  private execView(): Parameters<CameraApi["updateExecution"]>[0] {
    const e = this.execution!;
    return {
      progress: e.progress,
      moveId: e.move.id,
      hitPhase: e.hitPhase,
      px: e.px,
      pz: e.pz,
      sx: e.sx,
      sz: e.sz,
      finisher: e.move.id === "finisher",
      slowmo: e.slowmo,
      rage: e.rage,
    };
  }

  private updateExecutionPhase(rawDt: number): void {
    const e = this.execution;
    if (!e) return;
    const { input, bridge, fx, audio } = this.deps;
    const p = this.player;
    const n = e.smoker;

    if (input.state.pressed.has("strike") || input.state.pressed.has("confirm") || input.state.pressed.has("shutter")) {
      this.onQteHit();
    }

    const scale = updateExecution(e, rawDt, this.events, Math.random);
    const dt = rawDt * scale;
    this.lastDt = dt;
    this.t += dt;

    // 观众散开：缓慢后退到 3.6 米开外，给镜头让路
    const ccx = (p.pos.x + n.pos.x) / 2;
    const ccz = (p.pos.z + n.pos.z) / 2;
    for (const m of this.npcs) {
      if (m === n || m.gone) continue;
      const ox = m.pos.x - ccx;
      const oz = m.pos.z - ccz;
      const od = Math.hypot(ox, oz) || 1;
      if (od < 3.6) {
        const push = Math.min(3.6 - od, rawDt * 3.2);
        m.pos.x += (ox / od) * push;
        m.pos.z += (oz / od) * push;
      }
    }

    // 招式切换：播放玩家出招动作
    if (e.move.index !== this.execMoveIndex) {
      this.execMoveIndex = e.move.index;
      this.execVictimPlayed = false;
    }
    // 玩家出招动画：由导演的招式进度驱动，保证命中帧与冲击特效对齐
    {
      const mv = MOVES[e.move.index];
      const attackName = `exec_${mv.id}`;
      // 导演的 moveProgress 0..1 表示「从起手到命中」，映射到动画的 0..hitAt：
      // 命中瞬间正好停在出拳/劈砍的关键帧上
      const animNorm = e.moveProgress * mv.hitAt;
      if (e.phase === "strike" || e.phase === "impact" || e.phase === "windup" || e.phase === "finisher_windup") {
        bridge.seekPlayerAction(attackName, animNorm);
      } else if (e.phase === "recover") {
        bridge.seekPlayerAction(attackName, Math.min(1, mv.hitAt + (e.t / 0.55) * (1 - mv.hitAt)));
      }
    }

    // 命中瞬间：播放烟人受击动作
    if (e.phase === "impact" && !this.execVictimPlayed) {
      this.execVictimPlayed = true;
      const mv = MOVES[e.move.index];
      bridge.playNpcAction(n.id, `exec_${mv.id}_v`, { speed: 1, fade: 0.04 });
      n.action = `exec_${mv.id}_v`;
      n.actionLoop = false;
      // 击退
      const dx = n.pos.x - p.pos.x;
      const dz = n.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      n.pos.x += (dx / d) * mv.knockback * 0.35;
      n.pos.z += (dz / d) * mv.knockback * 0.35;
    }

    // 终结技：流星击飞结束（砸回地面）后才切到倒地姿态
    if (e.finalBlow && e.phase === "outro" && !this.execFinalDone) {
      this.execFinalDone = true;
      bridge.playNpcAction(n.id, "down", { loop: true, fade: 0.25 });
      n.action = "down";
      n.actionLoop = true;
      // 围观群众叫好
      this.crowdCheerTimer = 0.6;
      for (const m of this.npcs) {
        if (m.kind !== "bystander" || m.gone) continue;
        const d = Math.hypot(m.pos.x - n.pos.x, m.pos.z - n.pos.z);
        if (d < 10) {
          m.cheerDelay = Math.random() * 0.8;
        }
      }
    }

    // 群众叫好
    if (this.crowdCheerTimer > 0) {
      this.crowdCheerTimer -= rawDt;
      for (const m of this.npcs) {
        if (m.kind !== "bystander" || m.gone || m.cheerDelay <= 0) continue;
        m.cheerDelay -= rawDt;
        if (m.cheerDelay <= 0) {
          m.state = "cheering";
          m.action = Math.random() < 0.5 ? "cheer" : "cheer_up";
          m.actionLoop = true;
          if (Math.random() < 0.5) {
            this.events.emit("say", { npc: m, pool: "npc_crowd_cheer", emphasis: true, duration: 2.4 });
          }
        }
      }
    }

    // 终结技：流星击飞——烟人飞向远处天空，拖着尾焰
    if (e.finalBlow) {
      if (e.phase === "impact") {
        fx.meteorTrail(n.chestPos.x, n.chestPos.y, n.chestPos.z, dt);
      }
      if (e.phase === "outro" && !this.meteorLanded) {
        this.meteorLanded = true;
        // 砸回地面：冲击波 + 烟尘
        fx.shockwave(n.pos.x, n.pos.z, 2.5);
        audio.play("hit_final", { pos: n.pos, volume: 0.9 });
        this.deps.camera.shake(0.6);
      }
    }

    // 烟人位置跟随演出
    e.px = p.pos.x;
    e.pz = p.pos.z;
    e.sx = n.pos.x;
    e.sz = n.pos.z;
    turnToward(n, dt, 10);
    for (const m of this.npcs) {
      if (m.spectating) turnToward(m, dt, 4);
    }

    fx.setSpeedLines(e.slowmo);
    this.deps.camera.updateExecution(this.execView());
    bridge.syncPlayer(p.pos.x, p.pos.z, p.yaw, true, "idle", 0, dt, this.t);

    if (e.done) {
      this.endExecution();
    }
  }

  private endExecution(): void {
    const e = this.execution;
    if (!e) return;
    const n = e.smoker;
    this.events.emit("execEnd", { smoker: n, perfects: e.perfects, total: e.queue.length });
    n.executed = true;
    n.state = "repented";
    n.stateTime = 0;
    n.action = "repent";
    n.actionLoop = true;
    this.caught++;
    this.execution = null;
    this.deps.fx.setSpeedLines(0);
    this.deps.camera.endExecution(0.8);
    this.executionCameraActive = false;
    this.player.visible = false;
    this.events.emit("say", { npc: n, pool: "smoker_repent", emphasis: true, duration: 3.2 });
    this.showToast(`${n.name}认错了！`, "good", 3);
    this.phase = "investigate";
    this.deps.onPhase("investigate");
    this.deps.bridge.stopPlayerAction(0.2);
    // 围观群众散开
    for (const m of this.npcs) {
      if (m.spectating) {
        m.spectating = false;
        m.state = "idle";
        m.stateTime = 0;
        m.action = null;
        m.lookTarget = null;
      }
    }
    this.checkLevelEnd();
  }

  // -------------------------------------------------------------------------
  // 关卡结束
  // -------------------------------------------------------------------------
  private checkLevelEnd(): void {
    if (this.phase === "result" || this.phase === "execution" || this.phase === "menu") return;
    const remaining = this.npcs.filter((n) => n.kind === "smoker" && !n.gone && !n.executed).length;
    if (remaining === 0 || this.credibility <= 0) {
      this.resultDelay = 2.2;
    }
  }

  /** 关卡收尾倒计时：在调查阶段运行，倒计时结束进入结算 */
  private tickLevelEnd(rawDt: number): void {
    if (this.resultDelay <= 0 || this.phase === "result") return;
    this.resultDelay -= rawDt;
    if (this.resultDelay <= 0) {
      this.finishLevel();
    }
  }

  private updateResult(rawDt: number): void {
    this.lastDt = rawDt;
    this.t += rawDt;
  }

  private finishLevel(): void {
    const def = this.def!;
    const success = this.credibility > 0 && this.caught > 0;
    const failReason = this.credibility <= 0 ? "公信力耗尽——冤枉了太多好人" : "烟人全都溜走了";
    this.stats.timeUsed = def.event.seconds - Math.max(0, this.timeLeft);
    const score = this.computeScore(success);
    const rank = this.computeRank(success, score);
    const newBest = recordResult(this.deps.save, this.levelIndex, rank, score, LEVELS.length);
    const result: ResultView = {
      levelIndex: this.levelIndex,
      levelName: def.name,
      success,
      failReason,
      caught: this.caught,
      smokersTotal: this.smokersTotal,
      escaped: this.escaped,
      timeUsed: this.stats.timeUsed,
      timeTotal: def.event.seconds,
      perfectPressures: this.stats.perfectPressures,
      perfectHits: this.stats.perfectHits,
      wrongAccusations: this.stats.wrongAccusations,
      photosTaken: this.stats.photosTaken,
      witnesses: this.stats.witnesses,
      score,
      rank,
      unlockedNext: this.deps.save.unlocked > this.levelIndex,
      isLastLevel: this.levelIndex >= LEVELS.length - 1,
      newBest,
    };
    this.pendingResult = result;
    this.phase = "result";
    this.deps.input.exitLock();
    this.deps.audio.setMusic("result");
    this.deps.onPhase("result", result);
  }

  private computeScore(success: boolean): number {
    const s = this.stats;
    let score = this.caught * 1000;
    score += s.perfectPressures * 150;
    score += s.perfectHits * 120;
    score -= s.wrongAccusations * 400;
    score += Math.max(0, 600 - Math.floor(s.timeUsed * 6));
    score += this.credibility * 100;
    if (!success) score = Math.floor(score * 0.4);
    return Math.max(0, Math.floor(score));
  }

  private computeRank(success: boolean, score: number): ResultView["rank"] {
    if (!success) return "F";
    if (this.caught >= this.smokersTotal && this.stats.wrongAccusations === 0 && score >= 3200) return "S";
    if (this.caught >= this.smokersTotal && score >= 2400) return "A";
    if (this.caught >= Math.ceil(this.smokersTotal * 0.6)) return "B";
    return "C";
  }

  // -------------------------------------------------------------------------
  // 提示 / 气泡 / 目标
  // -------------------------------------------------------------------------
  private showToast(text: string, kind: "info" | "good" | "bad" | "warn", duration = 3): void {
    this.toastSeq++;
    this.toast = { text, kind, life: duration / 3.2, seq: this.toastSeq };
  }

  private queueHint(text: string): void {
    if (this.shownHints.has(text)) return;
    this.shownHints.add(text);
    this.showToast(text, "info", 4.5);
  }

  private addBubble(o: { speaker: Bubble["speaker"]; name: string; text: string; anchor: string; emphasis: boolean; duration?: number }): void {
    // 对质/处决期间只允许玩家与被对质的烟人说话（围观群众保持安静，终结一击后才可以叫好）
    if (this.phase === "confront" || this.phase === "execution") {
      const c = this.confront;
      const e = this.execution;
      const subject = c?.smoker.id ?? e?.smoker.id;
      const cheering = this.phase === "execution" && !!e?.finalBlow;
      if (o.speaker !== "player" && o.anchor !== subject && !cheering) return;
    }
    this.bubbleSeq++;
    const dur = o.duration ?? Math.min(5, 1.6 + o.text.length * 0.13);
    this.bubbles.push({
      id: `b${this.bubbleSeq}`,
      speaker: o.speaker,
      name: o.name,
      text: o.text,
      anchor: o.anchor,
      life: dur,
      maxLife: dur,
      emphasis: o.emphasis,
      yOffset: 0.28,
    });
    if (this.bubbles.length > 6) this.bubbles.shift();
  }

  private makeObjective(): string {
    const remaining = this.npcs.filter((n) => n.kind === "smoker" && !n.gone && !n.executed).length;
    if (remaining === 0) return "收工";
    if (this.caught === 0) return "找到偷偷抽烟的人，拍下证据";
    return `还有 ${remaining} 个烟人`;
  }

  private updatePrompt(): void {
    const input = this.deps.input;
    const p = this.player;
    const target = this.targetId ? this.npcs.find((n) => n.id === this.targetId) ?? null : null;
    const butt = this.findButtInView();
    this.prompt = null;
    if (butt) {
      this.prompt = { key: input.label("interact"), text: "捡起烟头" };
      return;
    }
    if (p.camera) {
      this.prompt = { key: input.label("shutter"), text: this.film > 0 ? `拍照（剩 ${this.film} 张）` : "胶卷用完" };
      return;
    }
    if (!target) return;
    if (target.kind === "smoker" && !target.burned && !target.executed && this.targetDist < 4.2) {
      this.prompt = { key: input.label("confront"), text: `对质 ${target.name}` };
      return;
    }
    if (target.kind === "bystander" && !target.reported && this.targetDist < 3.2) {
      this.prompt = { key: input.label("interact"), text: `询问 ${target.name}` };
    }
  }

  // -------------------------------------------------------------------------
  // 快照
  // -------------------------------------------------------------------------
  snapshot(): GameSnapshot {
    const p = this.player;
    return {
      phase: this.phase,
      levelIndex: this.levelIndex,
      def: this.def,
      player: this.player,
      npcs: this.npcs,
      timeLeft: this.timeLeft,
      timeTotal: this.def?.event.seconds ?? 0,
      credibility: this.credibility,
      maxCredibility: this.maxCredibility,
      caught: this.caught,
      escaped: this.escaped,
      smokersTotal: this.smokersTotal,
      objective: this.objective,
      prompt: this.prompt,
      targetId: this.targetId,
      targetDist: this.targetDist,
      targetSuspicion: 0,
      viewfinder: p.camera,
      zoom: p.zoom,
      focus: p.focus,
      shotFlash: this.shotFlash,
      alertness: this.alertness,
      crouched: p.crouched,
      toast: this.toast,
      bubbles: this.bubbles,
      confront: this.confront,
      execution: this.execution,
      shake: this.execution ? this.execution.shake : 0,
      paused: this.paused,
      showHints: this.deps.settings.hints,
      inputDevice: this.deps.input.state.device,
      fade: this.fade,
      debug: this.debug,
      film: this.film,
      filmMax: FILM_MAX,
    };
  }

  getLevelIndex(): number {
    return this.levelIndex;
  }

  getPhase(): Phase {
    return this.phase;
  }

  getPendingResult(): ResultView | null {
    return this.pendingResult;
  }

  /** 调试/自动化：直接跳到某阶段 */
  debugForce(kind: "confront" | "execution", smokerIndex = 0): boolean {
    const smoker = this.npcs.filter((n) => n.kind === "smoker")[smokerIndex];
    if (!smoker) return false;
    if (kind === "confront") {
      this.beginConfront(smoker);
    } else {
      this.beginExecution(smoker);
    }
    return true;
  }

  /** 调试：给当前烟人全部证据 */
  debugGiveEvidence(): void {
    for (const n of this.npcs) {
      if (n.kind !== "smoker") continue;
      n.photoLevel = 2;
      n.witnessCount = 2;
      n.butt = { x: n.pos.x, y: 0.02, z: n.pos.z, picked: true, time: this.t };
    }
    this.showToast("调试：已获得全部证据", "info", 2);
  }

  dispose(): void {
    for (const d of this.disposers) d();
    this.disposers = [];
  }
}

export { LEVELS, fillLine };
