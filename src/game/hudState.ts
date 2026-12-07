import * as THREE from "three";
import type { BubbleState, HudState, TargetView } from "./uiContract";
import type { GameSnapshot } from "./snapshot";
import type { Npc } from "./sim/entities";

/** 把游戏快照转成 UI 契约里的 HudState。纯函数式构建（复用同一个对象，UI 层再做差量更新）。 */

export function createEmptyHud(): HudState {
  return {
    phase: "menu",
    levelIndex: 0,
    levelName: "",
    levelSubtitle: "",
    objective: "",
    timeLeft: 0,
    timeTotal: 0,
    eventName: "",
    credibility: 3,
    maxCredibility: 3,
    smokersTotal: 0,
    caught: 0,
    escaped: 0,
    prompt: null,
    target: null,
    viewfinder: false,
    zoom: 1,
    focus: 0,
    shotFlash: 0,
    crouched: false,
    alertness: 0,
    toast: null,
    bubbles: [],
    confront: null,
    execution: null,
    shake: 0,
    paused: false,
    showHints: true,
    inputDevice: "kbm",
    fade: 0,
    debug: "",
  };
}

const _v = new THREE.Vector3();

function buildTarget(s: GameSnapshot): TargetView | null {
  if (!s.targetId || !s.player) return null;
  const n = s.npcs.find((m) => m.id === s.targetId);
  if (!n || n.gone) return null;
  return {
    id: n.id,
    name: n.name,
    desc: n.desc,
    suspicion: n.kind === "smoker" ? Math.max(n.suspicion, s.targetSuspicion) : 0,
    evidence: {
      photo: n.kind === "smoker" ? n.photoLevel : 0,
      butt: n.butt && n.butt.picked ? 1 : 0,
      witness: n.kind === "smoker" ? n.witnessCount : 0,
    },
    distance: s.targetDist,
    suspect: n.kind === "smoker",
    canConfront: n.kind === "smoker" && !n.burned && !n.executed && s.targetDist < 4.2,
    canTalk: n.kind === "bystander" && !n.reported && s.targetDist < 3.2,
    canPickup: false,
  };
}

/** 把世界坐标投影成屏幕坐标；返回是否在相机前方 */
export function projectToScreen(
  camera: THREE.Camera,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  out: { x: number; y: number; front: boolean }
): void {
  _v.set(x, y, z).project(camera);
  out.front = _v.z < 1 && _v.z > -1;
  out.x = (_v.x * 0.5 + 0.5) * w;
  out.y = (-_v.y * 0.5 + 0.5) * h;
}

export function buildHudState(
  s: GameSnapshot,
  camera: THREE.Camera,
  viewW: number,
  viewH: number,
  out: HudState
): HudState {
  out.phase = s.phase;
  out.levelIndex = s.levelIndex;
  out.levelName = s.def?.name ?? "";
  out.levelSubtitle = s.def?.subtitle ?? "";
  out.objective = s.objective;
  out.timeLeft = Math.max(0, s.timeLeft);
  out.timeTotal = s.timeTotal;
  out.eventName = s.def?.event.name ?? "";
  out.credibility = s.credibility;
  out.maxCredibility = s.maxCredibility;
  out.smokersTotal = s.smokersTotal;
  out.caught = s.caught;
  out.escaped = s.escaped;
  out.prompt = s.prompt;
  out.target = buildTarget(s);
  out.viewfinder = s.viewfinder;
  out.zoom = s.zoom;
  out.focus = s.focus;
  out.shotFlash = s.shotFlash;
  out.crouched = s.crouched;
  out.alertness = s.alertness;
  out.toast = s.toast
    ? { text: s.toast.text, kind: s.toast.kind, seq: s.toast.seq, life: Math.max(0, Math.min(1, s.toast.life)) }
    : null;
  out.shake = s.shake;
  out.paused = s.paused;
  out.showHints = s.showHints;
  out.inputDevice = s.inputDevice;
  out.fade = s.fade;
  out.debug = s.debug;

  // 气泡投影
  const bubbles: BubbleState[] = out.bubbles;
  bubbles.length = 0;
  if (s.bubbles.length > 0) {
    const p = { x: 0, y: 0, front: false };
    for (const b of s.bubbles) {
      let ax = 0;
      let ay = 1.9;
      let az = 0;
      if (b.anchor === "player" && s.player) {
        ax = s.player.pos.x;
        az = s.player.pos.z;
        ay = s.player.eyeY + 0.25;
      } else {
        const n = s.npcs.find((m) => m.id === b.anchor);
        if (!n || n.gone) continue;
        ax = n.pos.x;
        az = n.pos.z;
        ay = n.headPos.y + b.yOffset;
      }
      projectToScreen(camera, ax, ay, az, viewW, viewH, p);
      if (!p.front) continue;
      // 夹在屏幕内
      const x = Math.max(90, Math.min(viewW - 90, p.x));
      const y = Math.max(70, Math.min(viewH - 120, p.y));
      bubbles.push({
        id: b.id,
        speaker: b.speaker,
        name: b.name,
        text: b.text,
        x,
        y,
        side: x < viewW * 0.5 ? "right" : "left",
        visible: true,
        emphasis: b.emphasis,
        appear: Math.min(1, (b.maxLife - b.life) / 0.18),
      });
    }
  }

  // 对质
  const c = s.confront;
  if (c) {
    out.confront = {
      active: true,
      smokerName: c.smoker.name,
      smokerDesc: c.smoker.desc,
      meter: c.meter,
      broken: c.phase === "broken",
      statement: c.statement,
      statementTag: c.statementTag,
      round: c.round,
      options: { ...c.options },
      resolved: c.resolved,
      qte: c.qte ? { active: c.qte.active, t: Math.min(1, c.qte.t), perfect: c.qte.perfect, good: c.qte.good } : null,
      last: c.last ? { kind: c.last.kind, text: c.last.text, seq: c.last.seq } : null,
      crowd: c.crowd,
    };
  } else {
    out.confront = null;
  }

  // 处决
  const e = s.execution;
  if (e) {
    out.execution = {
      active: true,
      step: e.move.index + 1,
      totalSteps: e.queue.length,
      stepName: e.move.name,
      combo: e.combo,
      perfects: e.perfects,
      qte: e.qte ? { active: true, t: Math.min(1, e.qte.t), perfect: e.qte.perfect, good: e.qte.good } : null,
      popup: e.popup ? { text: e.popup.text, kind: e.popup.kind, seq: e.popup.seq } : null,
      letterbox: true,
      rage: e.rage,
      slowmo: e.slowmo,
      finalBlow: e.finalBlow,
      flash: e.flash,
      finisher: e.finalBlow ? e.finisher : null,
    };
  } else {
    out.execution = null;
  }

  return out;
}

export type { Npc };
