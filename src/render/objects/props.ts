import * as THREE from "three";
import type { Collider, LevelDef, PropDef, PropKind } from "../../game/content/levelTypes";
import {
  box,
  boxGeo,
  canvasTexture,
  cyl,
  cylGeo,
  FONT_STACK,
  glowMat,
  mat,
  sphereGeo,
  textTexture,
  type RenderQuality,
} from "../materials/materials";
import type { PropBuild, PropEnv, PropSpec } from "./propsContract";

/**
 * 道具库：每种 PropKind 的默认规格 + 造型构建 + 碰撞体生成。
 *
 * 约定：
 * - 原点在占地中心的地面，局部 +Z 为正面，+X 为宽度，+Z 为进深。
 * - 造型一律按「默认规格」搭建，def.w/d/h 的覆盖通过外层 group.scale 等比缩放实现，
 *   因此不会出现悬空或穿模。
 * - 材质全部走 mat()/glowMat() 或本文件内的贴图材质缓存，不为单个道具新建材质。
 * - 只有真正需要动画的道具（departure_board / station_clock / vending / bus / train）返回 update。
 */

/* ===========================================================
   规格表
   =========================================================== */

const SPECS: Record<PropKind, PropSpec> = {
  // ---- 通用 ----
  wall: { w: 4, d: 0.3, h: 3, solid: true, blocksSight: true },
  glass_wall: { w: 4, d: 0.12, h: 2.4, solid: true, blocksSight: false },
  pillar: { w: 0.7, d: 0.7, h: 3.2, solid: true, blocksSight: true, radius: 0.35 },
  bench: { w: 1.8, d: 0.6, h: 0.9, solid: true, blocksSight: false, seat: true },
  bin: { w: 0.7, d: 0.45, h: 1.05, solid: true, blocksSight: false },
  planter: { w: 1.6, d: 0.6, h: 0.95, solid: true, blocksSight: false },
  plant: { w: 0.7, d: 0.7, h: 1.4, solid: true, blocksSight: false, radius: 0.3 },
  vending: { w: 1, d: 0.8, h: 1.9, solid: true, blocksSight: true },
  sign: { w: 0.9, d: 0.16, h: 2.6, solid: true, blocksSight: false },
  lamp: { w: 0.3, d: 0.3, h: 4.2, solid: true, blocksSight: false, radius: 0.15 },
  fence: { w: 2, d: 0.12, h: 1, solid: true, blocksSight: false },
  rail: { w: 2, d: 0.12, h: 1.1, solid: true, blocksSight: false },
  // ---- 公交站 ----
  shelter: { w: 4.2, d: 1.7, h: 2.6, solid: true, blocksSight: true },
  bus: { w: 10.5, d: 2.5, h: 3, solid: true, blocksSight: true },
  stop_sign: { w: 0.6, d: 0.16, h: 2.6, solid: true, blocksSight: false },
  tree: { w: 0.9, d: 0.9, h: 4.6, solid: true, blocksSight: false, radius: 0.32 },
  shop_front: { w: 6, d: 0.5, h: 3.4, solid: true, blocksSight: true },
  awning: { w: 3, d: 1.2, h: 2.9, solid: false, blocksSight: false },
  parked_car: { w: 4.4, d: 1.9, h: 1.5, solid: true, blocksSight: true },
  bike: { w: 1.7, d: 0.5, h: 1.05, solid: true, blocksSight: false },
  hydrant: { w: 0.4, d: 0.4, h: 0.8, solid: true, blocksSight: false, radius: 0.2 },
  mailbox: { w: 0.5, d: 0.5, h: 1.2, solid: true, blocksSight: false, radius: 0.25 },
  bollard: { w: 0.26, d: 0.26, h: 0.9, solid: true, blocksSight: false, radius: 0.13 },
  dumpster: { w: 1.8, d: 1.1, h: 1.3, solid: true, blocksSight: false },
  manhole: { w: 0.9, d: 0.9, h: 0.03, solid: false, blocksSight: false, radius: 0.45 },
  crosswalk: { w: 4, d: 3, h: 0.02, solid: false, blocksSight: false },
  // ---- 办公室 ----
  desk: { w: 1.6, d: 0.8, h: 1.15, solid: true, blocksSight: false },
  office_chair: { w: 0.62, d: 0.62, h: 1.1, solid: true, blocksSight: false, radius: 0.3, seat: true },
  cubicle: { w: 2, d: 1.6, h: 1.4, solid: true, blocksSight: false },
  cabinet: { w: 0.9, d: 0.45, h: 1.9, solid: true, blocksSight: true },
  printer: { w: 0.6, d: 0.6, h: 1.1, solid: true, blocksSight: false },
  water_cooler: { w: 0.4, d: 0.4, h: 1.4, solid: true, blocksSight: false, radius: 0.2 },
  whiteboard: { w: 2, d: 0.1, h: 2.05, solid: false, blocksSight: false },
  sofa: { w: 1.9, d: 0.9, h: 0.85, solid: true, blocksSight: false, seat: true },
  coffee_table: { w: 1.1, d: 0.6, h: 0.42, solid: true, blocksSight: false },
  door: { w: 1, d: 0.14, h: 2.1, solid: false, blocksSight: false },
  ceiling_light: { w: 1.2, d: 0.6, h: 3.1, solid: false, blocksSight: false },
  // ---- 火车站台 ----
  platform_canopy: { w: 8, d: 3, h: 3.6, solid: false, blocksSight: false },
  train: { w: 16, d: 3, h: 3.6, solid: true, blocksSight: true },
  platform_bench: { w: 2, d: 0.6, h: 0.85, solid: true, blocksSight: false, seat: true },
  ticket_machine: { w: 0.8, d: 0.6, h: 1.8, solid: true, blocksSight: true },
  departure_board: { w: 2.4, d: 0.3, h: 3, solid: false, blocksSight: false },
  station_clock: { w: 0.7, d: 0.4, h: 2.8, solid: true, blocksSight: false, radius: 0.18 },
  luggage: { w: 0.5, d: 0.35, h: 0.95, solid: true, blocksSight: false },
  track: { w: 12, d: 2.6, h: 0.22, solid: false, blocksSight: false },
  vending_station: { w: 2.4, d: 1.2, h: 2.4, solid: true, blocksSight: true },
  // ---- 餐厅 ----
  table_round: { w: 1, d: 1, h: 0.75, solid: true, blocksSight: false, radius: 0.5 },
  table_long: { w: 2, d: 0.9, h: 0.75, solid: true, blocksSight: false },
  dining_chair: { w: 0.46, d: 0.5, h: 0.9, solid: true, blocksSight: false, seat: true },
  booth: { w: 1.6, d: 1.5, h: 1.15, solid: true, blocksSight: false, seat: true },
  counter: { w: 3, d: 0.7, h: 1.1, solid: true, blocksSight: false },
  bar_stool: { w: 0.4, d: 0.4, h: 0.78, solid: true, blocksSight: false, radius: 0.2, seat: true },
  menu_board: { w: 1.6, d: 0.12, h: 2.3, solid: false, blocksSight: false },
  pendant_lamp: { w: 0.5, d: 0.5, h: 3.2, solid: false, blocksSight: false, radius: 0.25 },
  kitchen_door: { w: 1.1, d: 0.14, h: 2.1, solid: false, blocksSight: false },
  high_chair: { w: 0.5, d: 0.5, h: 0.95, solid: true, blocksSight: false },
  partition: { w: 1.8, d: 0.16, h: 1.75, solid: true, blocksSight: true },
  service_cart: { w: 0.9, d: 0.5, h: 0.95, solid: true, blocksSight: false },
};

/** 取某类道具的默认规格（返回副本，避免调用方改到表） */
export function getPropSpec(kind: PropKind): PropSpec {
  const s = SPECS[kind];
  return { ...s };
}

/* ===========================================================
   碰撞体
   =========================================================== */

/**
 * 遍历关卡道具生成碰撞体。
 * - 只为 spec.solid 的 kind 生成；level.noCollide 里的 kind 跳过。
 * - level.blocksSight 里列出的 kind 强制挡视线（只做「强制为 true」）。
 * - 圆形占地（spec.radius）用 hw=hd=radius、rot=0，并附加 round:true。
 */
export function buildColliders(level: LevelDef): Collider[] {
  const out: Collider[] = [];
  const skip = new Set<PropKind>(level.noCollide ?? []);
  const forceSight = new Set<PropKind>(level.blocksSight ?? []);
  level.props.forEach((def, i) => {
    const spec = SPECS[def.kind];
    if (!spec || !spec.solid || skip.has(def.kind)) return;
    const w = def.w ?? spec.w;
    const d = def.d ?? spec.d;
    const h = def.h ?? spec.h;
    const c: Collider = {
      x: def.x,
      z: def.z,
      hw: w / 2,
      hd: d / 2,
      rot: def.rot ?? 0,
      h,
      blocksSight: spec.blocksSight || forceSight.has(def.kind),
      solid: true,
      propIndex: i,
    };
    if (spec.radius !== undefined) {
      // 圆形占地：尺寸覆盖时按比例放大半径
      const k = Math.max(w / spec.w, d / spec.d);
      c.hw = spec.radius * k;
      c.hd = c.hw;
      c.rot = 0;
      (c as Collider & { round?: boolean }).round = true;
    }
    out.push(c);
  });
  return out;
}

/* ===========================================================
   构建上下文与工具
   =========================================================== */

interface Ctx {
  def: PropDef;
  q: RenderQuality;
  /** 构造用尺寸：默认规格（def 的尺寸覆盖由外层缩放完成） */
  W: number;
  D: number;
  H: number;
  /** 变体 0..3 */
  v: number;
  /** 是否投射阴影（由画质决定） */
  cast: boolean;
  /** 造型容器（原点=占地中心地面） */
  g: THREE.Group;
}

interface Built {
  update?: (env: PropEnv) => void;
}

type Builder = (c: Ctx) => Built;

/** 主色：def.color 覆盖，否则用 kind 的默认色 */
function mainOf(c: Ctx, fallback: string): string {
  return c.def.color ?? fallback;
}

/** 变体取色 */
function pick<T>(arr: readonly T[], v: number): T {
  return arr[((v % arr.length) + arr.length) % arr.length];
}

/** 调亮（k>1）或调暗（k<1）一个颜色，返回 css 字符串；结果缓存 */
const shadeCache = new Map<string, string>();
function shade(color: string, k: number): string {
  const key = `${color}|${k}`;
  const hit = shadeCache.get(key);
  if (hit) return hit;
  const col = new THREE.Color(color);
  if (k <= 1) col.multiplyScalar(k);
  else col.lerp(new THREE.Color("#ffffff"), k - 1);
  const out = `#${col.getHexString()}`;
  shadeCache.set(key, out);
  return out;
}

/** 盒子（y 为底面高度），带阴影标记 */
function B(c: Ctx, w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  return box(w, h, d, m, x, y, z, { cast: c.cast, receive: true });
}

/** 圆柱（y 为底面高度） */
function C(c: Ctx, rTop: number, rBot: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 12): THREE.Mesh {
  return cyl(rTop, rBot, h, m, x, y, z, seg, { cast: c.cast, receive: true });
}

/** 球（y 为球心高度） */
function S(c: Ctx, r: number, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(sphereGeo(r), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = c.cast;
  mesh.receiveShadow = true;
  return mesh;
}

/** 竖直平面（中心在 y，朝 +Z；ry 为绕 Y 的朝向），用于贴图面/灯箱面 */
const planeCache = new Map<string, THREE.BufferGeometry>();
function planeGeo(w: number, h: number): THREE.BufferGeometry {
  const key = `${w.toFixed(3)}|${h.toFixed(3)}`;
  let g = planeCache.get(key);
  if (!g) {
    g = new THREE.PlaneGeometry(w, h);
    planeCache.set(key, g);
  }
  return g;
}
function P(c: Ctx, w: number, h: number, m: THREE.Material, x: number, y: number, z: number, ry = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(planeGeo(w, h), m);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  return mesh;
}

/** 贴图材质（模块级缓存，所有道具共用）。lit=true 用 Lambert，否则用不受光的 Basic */
const texMatCache = new Map<string, THREE.Material>();
function texMat(
  key: string,
  tex: THREE.Texture,
  opts: { lit?: boolean; transparent?: boolean; opacity?: number; side?: THREE.Side; intensity?: number } = {}
): THREE.Material {
  const ck = `${key}|${opts.lit ? "l" : "b"}|${opts.transparent ? 1 : 0}|${opts.opacity ?? 1}|${opts.side ?? 0}|${opts.intensity ?? 1}`;
  const hit = texMatCache.get(ck);
  if (hit) return hit;
  const params: THREE.MeshBasicMaterialParameters & THREE.MeshLambertMaterialParameters = {
    map: tex,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
  };
  let m: THREE.Material;
  if (opts.lit) {
    m = new THREE.MeshLambertMaterial(params);
  } else {
    params.fog = false;
    params.color = new THREE.Color("#ffffff").multiplyScalar(opts.intensity ?? 1);
    m = new THREE.MeshBasicMaterial(params);
  }
  texMatCache.set(ck, m);
  return m;
}

/** 常用材质简写 */
const M = {
  metal: (color = "#8d939b") => mat(color, { cheap: false, roughness: 0.45, metalness: 0.6 }),
  darkMetal: () => mat("#3a3f47", { cheap: false, roughness: 0.5, metalness: 0.5 }),
  rubber: () => mat("#1d1f22", { roughness: 0.9 }),
  plastic: (color: string) => mat(color, { roughness: 0.6 }),
  wood: (color = "#9a6b42") => mat(color, { roughness: 0.75 }),
  glass: (color = "#bfe3f2") => mat(color, { transparent: true, opacity: 0.32, roughness: 0.1, depthWrite: false, side: THREE.DoubleSide }),
  leaf: (color = "#3f8a45") => mat(color, { roughness: 0.85, flatShading: true }),
  white: () => mat("#f2f3f5", { roughness: 0.7 }),
  black: () => mat("#1b1d21", { roughness: 0.7 }),
};

/* ===========================================================
   入口
   =========================================================== */

/** 构建一个道具。尺寸优先用 def.w/d/h 覆盖默认规格（等比缩放）。 */
export function buildProp(def: PropDef, quality: RenderQuality): PropBuild {
  const spec = SPECS[def.kind];
  const root = new THREE.Group();
  const g = new THREE.Group();
  root.add(g);
  const c: Ctx = {
    def,
    q: quality,
    W: spec.w,
    D: spec.d,
    H: spec.h,
    v: (((def.variant ?? 0) % 4) + 4) % 4,
    cast: quality !== "low",
    g,
  };
  const builder = BUILDERS[def.kind];
  let built: Built = {};
  if (builder) {
    built = builder(c) ?? {};
  } else {
    // 理论上不会走到这里（Record<PropKind, Builder> 保证全覆盖）；保底给个盒子
    g.add(B(c, spec.w, spec.h, spec.d, M.plastic("#888888")));
  }
  const sx = (def.w ?? spec.w) / spec.w;
  const sy = (def.h ?? spec.h) / spec.h;
  const sz = (def.d ?? spec.d) / spec.d;
  if (sx !== 1 || sy !== 1 || sz !== 1) g.scale.set(sx, sy, sz);
  return built.update ? { object: root, update: built.update } : { object: root };
}

/* ===========================================================
   分类注册表：每个分类的 key 写全，漏 kind 会在类型检查时暴露
   =========================================================== */

type Reg<K extends PropKind> = Record<K, Builder>;


/* ===========================================================
   通用类
   =========================================================== */

const SIGN_TEXT = ["禁止吸烟", "文明乘车", "小心地滑", "公交优先"];
const SIGN_BG = ["#c0392b", "#1f6fb2", "#d99a1e", "#2e7d4f"];

const wall: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, "#d9d4cb");
  g.add(B(c, W, H, D, mat(col, { roughness: 0.9 })));
  // 踢脚线 + 顶线
  g.add(B(c, W + 0.02, 0.14, D + 0.04, mat(shade(col, 0.72), { roughness: 0.8 })));
  g.add(B(c, W + 0.02, 0.08, D + 0.04, mat(shade(col, 0.82), { roughness: 0.8 }), 0, H - 0.08, 0));
  // 墙面浅色装饰带
  g.add(B(c, W - 0.04, 0.5, D + 0.02, mat(shade(col, 1.12), { roughness: 0.85 }), 0, H * 0.55, 0));
  return {};
};

const glass_wall: Builder = (c) => {
  const { W, D, H, g } = c;
  const fr = M.metal(mainOf(c, "#7f8894"));
  const t = 0.06;
  g.add(B(c, W, t, D, fr));
  g.add(B(c, W, t, D, fr, 0, H - t, 0));
  const n = Math.max(2, Math.round(W / 1.2) + 1);
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + t / 2 + (i * (W - t)) / (n - 1);
    g.add(B(c, t, H - t * 2, D, fr, x, t, 0));
  }
  g.add(B(c, W - t * 2, 0.04, D * 0.7, fr, 0, H * 0.62, 0));
  const pane = B(c, W - t * 2, H - t * 2, 0.02, M.glass(mainOf(c, "#bfe3f2")), 0, t, 0);
  pane.castShadow = false;
  pane.renderOrder = 2;
  g.add(pane);
  return {};
};

const pillar: Builder = (c) => {
  const { W, H, g } = c;
  const col = mainOf(c, "#cfcac2");
  const round = c.v % 2 === 1;
  const m = mat(col, { roughness: 0.85 });
  const md = mat(shade(col, 0.78), { roughness: 0.8 });
  if (round) {
    const r = W * 0.4;
    g.add(C(c, r * 1.25, r * 1.3, 0.22, md));
    g.add(C(c, r, r, H - 0.4, m, 0, 0.2, 0, 16));
    g.add(C(c, r * 1.3, r * 1.05, 0.2, md, 0, H - 0.2, 0, 16));
  } else {
    const s = W * 0.8;
    g.add(B(c, s * 1.2, 0.22, s * 1.2, md));
    g.add(B(c, s, H - 0.4, s, m, 0, 0.2, 0));
    g.add(B(c, s * 1.2, 0.2, s * 1.2, md, 0, H - 0.2, 0));
  }
  // 腰线
  if (round) g.add(C(c, W * 0.42, W * 0.42, 0.06, md, 0, H * 0.5, 0, 16));
  else g.add(B(c, W * 0.84, 0.06, W * 0.84, md, 0, H * 0.5, 0));
  return {};
};

const bench: Builder = (c) => {
  const { W, D, H, g } = c;
  const wood = M.wood(mainOf(c, "#a5713f"));
  const leg = M.darkMetal();
  const sh = 0.45;
  // 座面板条（3 条）
  for (let i = 0; i < 3; i++) {
    const z = -D * 0.18 + i * (D * 0.2);
    g.add(B(c, W, 0.04, D * 0.16, wood, 0, sh - 0.04, z));
  }
  // 靠背板条（2 条）
  for (let i = 0; i < 2; i++) {
    g.add(B(c, W, 0.14, 0.035, wood, 0, sh + 0.16 + i * 0.19, -D * 0.4));
  }
  // 腿 + 扶手
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 - 0.12);
    g.add(B(c, 0.06, sh - 0.04, 0.06, leg, x, 0, D * 0.3));
    g.add(B(c, 0.06, H, 0.06, leg, x, 0, -D * 0.4));
    g.add(B(c, 0.06, 0.05, D * 0.5, leg, x, sh + 0.2, -D * 0.14));
  }
  return {};
};

const bin: Builder = (c) => {
  const { W, D, H, g } = c;
  const body = mat(mainOf(c, "#4d5560"), { roughness: 0.7 });
  const lid = mat(shade(mainOf(c, "#4d5560"), 0.7), { roughness: 0.6 });
  const tag = ["#2f9e5b", "#d8a31c", "#3a7bd5", "#c0392b"];
  g.add(B(c, W, H * 0.82, D, body, 0, 0, 0));
  g.add(B(c, W + 0.04, H * 0.18, D + 0.04, lid, 0, H * 0.82, 0));
  // 两个投口 + 分类色标
  for (let i = 0; i < 2; i++) {
    const x = (i === 0 ? -1 : 1) * W * 0.24;
    g.add(B(c, W * 0.36, 0.12, 0.03, M.black(), x, H * 0.88, D / 2 + 0.012));
    g.add(B(c, W * 0.36, 0.14, 0.02, mat(pick(tag, c.v + i), { roughness: 0.6 }), x, H * 0.6, D / 2 + 0.008));
  }
  // 底座
  g.add(B(c, W * 0.9, 0.05, D * 0.9, M.black()));
  return {};
};

const planter: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, "#8a6b4e");
  const boxH = H * 0.5;
  g.add(B(c, W, boxH, D, mat(col, { roughness: 0.85 })));
  g.add(B(c, W + 0.06, 0.06, D + 0.06, mat(shade(col, 0.8), { roughness: 0.8 }), 0, boxH - 0.03, 0));
  g.add(B(c, W - 0.1, 0.03, D - 0.1, mat("#3a2a1e", { roughness: 0.95 }), 0, boxH, 0));
  // 灌木丛
  const leaf = M.leaf(pick(["#3f8a45", "#4f9a3c", "#2f7a4a", "#5a9a4a"], c.v));
  const n = Math.max(3, Math.round(W / 0.45));
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + 0.25 + (i * (W - 0.5)) / Math.max(1, n - 1);
    const r = 0.2 + ((i * 7 + c.v * 3) % 5) * 0.02;
    g.add(S(c, r, leaf, x, boxH + r * 0.75, ((i * 3) % 3 - 1) * D * 0.12));
  }
  // 花点缀
  const flower = mat(pick(["#e86a8a", "#f2c94c", "#ffffff", "#b07ad8"], c.v), { roughness: 0.7 });
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + 0.3 + (i * (W - 0.6)) / Math.max(1, n - 1);
    g.add(S(c, 0.06, flower, x, boxH + 0.36, D * 0.2));
  }
  return {};
};

const plant: Builder = (c) => {
  const { H, g } = c;
  const potCol = mainOf(c, "#b5653c");
  const leaf = M.leaf(pick(["#3f8a45", "#4a9a52", "#2f7a4a", "#6aa84f"], c.v));
  const pr = 0.24;
  g.add(C(c, pr, pr * 0.72, 0.4, mat(potCol, { roughness: 0.8 }), 0, 0, 0, 12));
  g.add(C(c, pr * 1.1, pr * 1.1, 0.05, mat(shade(potCol, 0.8), { roughness: 0.8 }), 0, 0.38, 0, 12));
  g.add(C(c, 0.03, 0.04, H - 0.75, mat("#5b4028", { roughness: 0.9 }), 0, 0.4, 0, 6));
  const blobs: [number, number, number, number][] = [
    [0, H - 0.35, 0, 0.28],
    [0.2, H - 0.6, 0.08, 0.22],
    [-0.18, H - 0.55, -0.06, 0.21],
    [0.04, H - 0.72, 0.18, 0.18],
    [-0.05, H - 0.8, -0.16, 0.17],
  ];
  for (const [x, y, z, r] of blobs) g.add(S(c, r, leaf, x, y, z));
  return {};
};

const vending: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, pick(["#c0392b", "#1f6fb2", "#2e7d4f", "#d8a31c"], c.v));
  const body = mat(col, { roughness: 0.5 });
  g.add(B(c, W, H, D, body));
  g.add(B(c, W * 0.96, 0.08, D * 0.96, M.black()));
  // 货道橱窗（发光）+ 层板
  const winW = W * 0.62;
  const winH = H * 0.52;
  const win = B(c, winW, winH, 0.02, glowMat("#eaf6ff", 0.9), -W * 0.14, H * 0.4, D / 2 + 0.006);
  g.add(win);
  for (let i = 0; i < 3; i++) {
    g.add(B(c, winW, 0.03, 0.03, M.darkMetal(), -W * 0.14, H * 0.4 + (i + 1) * (winH / 4) - 0.015, D / 2 + 0.02));
  }
  // 货品色块
  const item = ["#e74c3c", "#f39c12", "#27ae60", "#2980b9", "#8e44ad"];
  for (let r = 0; r < 3; r++) {
    for (let k = 0; k < 4; k++) {
      g.add(
        B(c, winW * 0.16, winH * 0.15, 0.02, mat(pick(item, r * 2 + k + c.v), { roughness: 0.5 }), -W * 0.14 - winW * 0.34 + k * winW * 0.23, H * 0.4 + r * (winH / 3) + 0.03, D / 2 + 0.016)
      );
    }
  }
  // 右侧面板：投币口 + 按键 + 指示灯
  g.add(B(c, W * 0.26, H * 0.52, 0.03, mat(shade(col, 0.7), { roughness: 0.5 }), W * 0.32, H * 0.4, D / 2 + 0.01));
  g.add(B(c, W * 0.12, 0.05, 0.02, M.black(), W * 0.32, H * 0.72, D / 2 + 0.03));
  g.add(B(c, W * 0.16, 0.1, 0.02, glowMat("#9be7ff", 0.8), W * 0.32, H * 0.56, D / 2 + 0.03));
  const led = B(c, 0.05, 0.05, 0.02, glowMat("#ff4d4d", 1), W * 0.32, H * 0.86, D / 2 + 0.03);
  g.add(led);
  // 取货口
  g.add(B(c, W * 0.7, H * 0.14, 0.04, M.black(), 0, H * 0.1, D / 2 + 0.01));
  g.add(B(c, W * 0.72, 0.02, 0.06, M.darkMetal(), 0, H * 0.25, D / 2 + 0.02));
  return {
    update(env: PropEnv) {
      led.visible = env.t % 1.2 < 0.75;
    },
  };
};

const sign: Builder = (c) => {
  const { W, H, g } = c;
  const post = M.metal("#8d939b");
  g.add(C(c, 0.035, 0.035, H, post, 0, 0, 0, 8));
  g.add(C(c, 0.11, 0.13, 0.08, M.darkMetal(), 0, 0, 0, 10));
  const bw = W;
  const bh = bw * 0.62;
  const by = H - bh - 0.05;
  g.add(B(c, bw, bh, 0.05, mat(mainOf(c, pick(SIGN_BG, c.v)), { roughness: 0.6 }), 0, by, 0));
  const tex = textTexture(`sign:${c.v}`, pick(SIGN_TEXT, c.v), { w: 256, h: 160, bg: pick(SIGN_BG, c.v), fg: "#ffffff", border: "#ffffff" });
  g.add(P(c, bw * 0.9, bh * 0.86, texMat(`sign:${c.v}`, tex), 0, by + bh / 2, 0.027));
  g.add(P(c, bw * 0.9, bh * 0.86, texMat(`sign:${c.v}`, tex), 0, by + bh / 2, -0.027, Math.PI));
  return {};
};

const lamp: Builder = (c) => {
  const { H, g } = c;
  const pole = M.metal("#5c636d");
  const headY = H - 0.35;
  g.add(C(c, 0.12, 0.15, 0.2, M.darkMetal(), 0, 0, 0, 10));
  g.add(C(c, 0.05, 0.07, H - 0.2, pole, 0, 0.1, 0, 10));
  // 灯臂（朝 +Z）
  g.add(B(c, 0.06, 0.06, 0.7, pole, 0, headY + 0.28, 0.32));
  g.add(B(c, 0.22, 0.1, 0.42, M.darkMetal(), 0, headY + 0.2, 0.62));
  // 发光面（朝下）
  const face = new THREE.Mesh(boxGeo(0.18, 0.02, 0.36), glowMat(mainOf(c, "#fff1c9"), 1.3));
  face.position.set(0, headY + 0.195, 0.62);
  g.add(face);
  return {};
};

const fence: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, "#2f6b4f");
  const m = mat(col, { cheap: false, roughness: 0.5, metalness: 0.4 });
  const n = Math.max(2, Math.round(W / 1) + 1);
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + 0.04 + (i * (W - 0.08)) / (n - 1);
    g.add(B(c, 0.07, H, 0.07, m, x, 0, 0));
  }
  g.add(B(c, W, 0.05, D * 0.5, m, 0, H - 0.07, 0));
  g.add(B(c, W, 0.04, D * 0.4, m, 0, H * 0.5, 0));
  g.add(B(c, W, 0.04, D * 0.4, m, 0, 0.14, 0));
  return {};
};

const rail: Builder = (c) => {
  const { W, D, H, g } = c;
  const post = M.metal(mainOf(c, "#9aa1ab"));
  const n = Math.max(2, Math.round(W / 1.6) + 1);
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + 0.05 + (i * (W - 0.1)) / (n - 1);
    g.add(B(c, 0.09, H, D, post, x, 0, 0));
  }
  // 上下横杆 + 警示色条
  g.add(B(c, W, 0.08, D * 0.8, post, 0, H - 0.08, 0));
  g.add(B(c, W, 0.06, D * 0.6, post, 0, H * 0.52, 0));
  const warn = mat("#f2c230", { roughness: 0.6 });
  g.add(B(c, W * 0.98, 0.09, D * 0.86, warn, 0, H * 0.26, 0));
  return {};
};

const GENERIC: Reg<
  "wall" | "glass_wall" | "pillar" | "bench" | "bin" | "planter" | "plant" | "vending" | "sign" | "lamp" | "fence" | "rail"
> = { wall, glass_wall, pillar, bench, bin, planter, plant, vending, sign, lamp, fence, rail };


/* ===========================================================
   公交站 / 街道类
   =========================================================== */

const ROUTE_LINES = ["12 路 火车站", "28 路 市政府", "5 路 动物园", "快 1 线 机场"];

const shelter: Builder = (c) => {
  const { W, D, H, g } = c;
  const fr = M.metal(mainOf(c, "#59616b"));
  const roofY = H - 0.14;
  // 顶棚
  g.add(B(c, W, 0.08, D, mat(shade(mainOf(c, "#59616b"), 1.1), { roughness: 0.6 }), 0, roofY, 0));
  g.add(B(c, W - 0.1, 0.04, D - 0.1, glowMat("#fff6dc", 0.55), 0, roofY - 0.04, 0));
  // 立柱
  for (const sx of [-1, 1]) {
    g.add(B(c, 0.08, roofY, 0.08, fr, sx * (W / 2 - 0.06), 0, -D / 2 + 0.06));
    g.add(B(c, 0.08, roofY, 0.08, fr, sx * (W / 2 - 0.06), 0, D / 2 - 0.06));
  }
  // 背板（下半实板 + 上半玻璃）
  const bz = -D / 2 + 0.06;
  g.add(B(c, W - 0.16, 0.9, 0.05, mat("#dfe5ea", { roughness: 0.7 }), 0, 0.15, bz));
  const pane = B(c, W - 0.16, roofY - 1.15, 0.02, M.glass(), 0, 1.05, bz);
  pane.renderOrder = 2;
  g.add(pane);
  g.add(B(c, W - 0.16, 0.05, 0.07, fr, 0, 1.05, bz));
  // 左侧板（玻璃）+ 右侧板（广告灯箱）
  const side = B(c, 0.02, roofY - 0.3, D - 0.24, M.glass(), -W / 2 + 0.06, 0.2, 0);
  side.renderOrder = 2;
  g.add(side);
  g.add(B(c, 0.1, roofY - 0.2, D - 0.2, fr, W / 2 - 0.06, 0.1, 0));
  const adTex = textTexture(`shelter_ad:${c.v}`, pick(["全民禁烟", "文明城市", "绿色出行", "无烟候车"], c.v), {
    w: 256,
    h: 512,
    bg: pick(["#1f6fb2", "#c0392b", "#2e7d4f", "#7a4fb2"], c.v),
    fg: "#ffffff",
  });
  g.add(P(c, D - 0.3, roofY - 0.4, texMat(`shelter_ad:${c.v}`, adTex), W / 2 - 0.115, 0.1 + (roofY - 0.2) / 2, 0, -Math.PI / 2));
  // 路线图灯箱（背板内侧）
  const mapTex = textTexture(`shelter_map:${c.v}`, pick(ROUTE_LINES, c.v), { w: 512, h: 128, bg: "#f4f6f8", fg: "#1c1f24", border: "#1f6fb2" });
  g.add(P(c, W * 0.42, 0.34, texMat(`shelter_map:${c.v}`, mapTex), -W * 0.2, 0.62, bz + 0.03));
  return {};
};

const bus: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, pick(["#2f7fd6", "#d94f3a", "#2e9d6b", "#e0a21e"], c.v));
  const body = mat(col, { roughness: 0.5 });
  const dark = mat("#1c2026", { roughness: 0.4 });
  const bodyH = H * 0.52;
  const cabinH = H * 0.36;
  const wheelY = 0.5;
  // 下车身 + 上车舱
  g.add(B(c, W, bodyH - wheelY * 0.5, D, body, 0, wheelY * 0.5, 0));
  g.add(B(c, W - 0.1, cabinH, D - 0.08, body, 0, bodyH, 0));
  g.add(B(c, W - 0.3, 0.08, D - 0.4, mat("#e9edf1", { roughness: 0.7 }), 0, H - 0.08, 0));
  // 腰线
  g.add(B(c, W + 0.01, 0.1, D + 0.01, mat("#f4f6f8", { roughness: 0.6 }), 0, bodyH - 0.05, 0));
  // 车窗（两侧）
  const nWin = 6;
  const winW = (W - 2.4) / nWin;
  for (let i = 0; i < nWin; i++) {
    const x = -W / 2 + 1.9 + winW * (i + 0.5);
    for (const sz of [-1, 1]) g.add(B(c, winW * 0.86, cabinH * 0.6, 0.03, dark, x, bodyH + cabinH * 0.2, sz * (D / 2 - 0.035)));
  }
  // 前后风挡
  g.add(B(c, 0.03, cabinH * 0.66, D - 0.3, dark, W / 2 - 0.045, bodyH + cabinH * 0.18, 0));
  g.add(B(c, 0.03, cabinH * 0.5, D - 0.5, dark, -W / 2 + 0.045, bodyH + cabinH * 0.25, 0));
  // 车门（+Z 侧前部与中部）
  for (const dx of [W / 2 - 1.25, -W * 0.12]) {
    g.add(B(c, 0.9, H * 0.62, 0.04, dark, dx, 0.45, D / 2 + 0.005));
    g.add(B(c, 0.04, H * 0.62, 0.05, body, dx, 0.45, D / 2 + 0.01));
  }
  // 车轮
  const tyre = M.rubber();
  for (const wx of [W / 2 - 2.2, -W / 2 + 2.2]) {
    for (const sz of [-1, 1]) {
      const t = C(c, 0.48, 0.48, 0.28, tyre, wx, 0, sz * (D / 2 - 0.14), 14);
      t.rotation.x = Math.PI / 2;
      t.position.y = 0.48;
      g.add(t);
      const hub = C(c, 0.22, 0.22, 0.3, M.metal("#c9ced6"), wx, 0, sz * (D / 2 - 0.14), 10);
      hub.rotation.x = Math.PI / 2;
      hub.position.y = 0.48;
      g.add(hub);
    }
  }
  // 车头灯 + 线路牌
  for (const sz of [-1, 1]) {
    g.add(B(c, 0.04, 0.16, 0.34, glowMat("#fff4c8", 1.2), W / 2 + 0.01, 0.85, sz * (D / 2 - 0.4)));
    g.add(B(c, 0.04, 0.14, 0.26, mat("#c0392b", { roughness: 0.4 }), -W / 2 - 0.01, 0.95, sz * (D / 2 - 0.4)));
  }
  const lineTex = textTexture(`bus_line:${c.v}`, pick(ROUTE_LINES, c.v), { w: 512, h: 128, bg: "#101418", fg: "#ffb52e" });
  g.add(P(c, D - 0.5, 0.32, texMat(`bus_line:${c.v}`, lineTex), W / 2 - 0.03, bodyH + cabinH * 0.86, 0, Math.PI / 2));
  return {
    update(env: PropEnv) {
      // 进站：从 +X 远处滑入到位；eventFired 后保持停靠
      const p = env.eventFired ? 1 : Math.min(1, Math.max(0, env.eventProgress));
      const k = 1 - (1 - p) * (1 - p);
      const inner = g;
      inner.position.x = (1 - k) * 40;
    },
  };
};

const stop_sign: Builder = (c) => {
  const { W, H, g } = c;
  g.add(C(c, 0.04, 0.04, H, M.metal("#8d939b"), 0, 0, 0, 8));
  g.add(C(c, 0.14, 0.16, 0.1, M.darkMetal(), 0, 0, 0, 10));
  const bw = W;
  const bh = bw * 1.5;
  const by = H - bh - 0.06;
  g.add(B(c, bw, bh, 0.05, mat(mainOf(c, "#1f6fb2"), { roughness: 0.55 }), 0, by, 0));
  const tex = textTexture("stop_sign", "公交站", { w: 192, h: 288, bg: "#1f6fb2", fg: "#ffffff", border: "#ffffff" });
  g.add(P(c, bw * 0.9, bh * 0.94, texMat("stop_sign", tex), 0, by + bh / 2, 0.027));
  g.add(P(c, bw * 0.9, bh * 0.94, texMat("stop_sign", tex), 0, by + bh / 2, -0.027, Math.PI));
  // 线路小牌
  const sub = textTexture(`stop_sub:${c.v}`, pick(ROUTE_LINES, c.v), { w: 256, h: 96, bg: "#f4f6f8", fg: "#1c1f24" });
  g.add(B(c, bw, 0.26, 0.04, M.white(), 0, by - 0.3, 0));
  g.add(P(c, bw * 0.92, 0.22, texMat(`stop_sub:${c.v}`, sub), 0, by - 0.17, 0.022));
  return {};
};

const tree: Builder = (c) => {
  const { H, g } = c;
  const trunk = mat("#6b4a2e", { roughness: 0.95 });
  const leaf = M.leaf(pick(["#3f8a45", "#4f9a3c", "#2f7a4a", "#6aa84f"], c.v));
  g.add(C(c, 0.12, 0.19, H * 0.55, trunk, 0, 0, 0, 8));
  g.add(C(c, 0.42, 0.48, 0.06, mat("#4a3a2c", { roughness: 0.95 }), 0, 0, 0, 12));
  const cy = H * 0.62;
  const blobs: [number, number, number, number][] = [
    [0, cy + 0.5, 0, 1.0],
    [0.62, cy + 0.1, 0.2, 0.72],
    [-0.6, cy + 0.12, -0.15, 0.74],
    [0.1, cy + 0.2, 0.62, 0.68],
    [-0.12, cy + 0.18, -0.62, 0.66],
    [0.05, cy + 1.1, 0.05, 0.66],
  ];
  for (const [x, y, z, r] of blobs) g.add(S(c, r, leaf, x, y, z));
  return {};
};

const SHOP_NAMES = ["便利店", "老王面馆", "鲜果铺", "社区药房"];
const SHOP_BG = ["#1f6fb2", "#c0392b", "#2e7d4f", "#8e44ad"];

const shop_front: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, "#d8d2c8");
  const wallM = mat(col, { roughness: 0.9 });
  const signH = 0.7;
  // 墙体（上方留招牌位）
  g.add(B(c, W, H - signH, D, wallM));
  g.add(B(c, W, 0.16, D + 0.04, mat(shade(col, 0.7), { roughness: 0.8 })));
  // 招牌
  const sb = pick(SHOP_BG, c.v);
  g.add(B(c, W, signH, D + 0.06, mat(sb, { roughness: 0.55 }), 0, H - signH, 0));
  const tex = textTexture(`shop:${c.v}`, pick(SHOP_NAMES, c.v), { w: 1024, h: 192, bg: sb, fg: "#ffffff", border: "#f7e3a1" });
  g.add(P(c, W * 0.86, signH * 0.78, texMat(`shop:${c.v}`, tex), 0, H - signH / 2, D / 2 + 0.035));
  // 橱窗（左侧）与门（右侧）
  const fz = D / 2 + 0.01;
  const winW = W * 0.5;
  g.add(B(c, winW, H * 0.42, 0.05, mat("#5b4636", { roughness: 0.7 }), -W * 0.2, 0.5, fz));
  const glass = B(c, winW - 0.12, H * 0.42 - 0.12, 0.02, glowMat("#cfe9f5", 0.55), -W * 0.2, 0.56, fz + 0.03);
  g.add(glass);
  const doorW = W * 0.2;
  const doorH = H * 0.6;
  g.add(B(c, doorW + 0.12, doorH + 0.08, 0.05, mat("#4a3a2c", { roughness: 0.7 }), W * 0.28, 0, fz));
  g.add(B(c, doorW, doorH, 0.04, mat("#8a5a34", { roughness: 0.7 }), W * 0.28, 0, fz + 0.02));
  g.add(B(c, doorW * 0.6, doorH * 0.42, 0.02, glowMat("#cfe9f5", 0.5), W * 0.28, doorH * 0.48, fz + 0.045));
  g.add(B(c, 0.05, 0.22, 0.05, M.metal("#d6c08a"), W * 0.28 - doorW * 0.36, doorH * 0.42, fz + 0.06));
  // 雨棚位（横梁）
  g.add(B(c, W * 0.96, 0.1, 0.18, mat(shade(col, 0.75), { roughness: 0.8 }), 0, H * 0.68, D / 2 + 0.08));
  return {};
};

const awning: Builder = (c) => {
  const { W, D, H, g } = c;
  const base = mainOf(c, pick(["#c0392b", "#1f6fb2", "#2e7d4f", "#d8a31c"], c.v));
  const stripe = mat("#f4f1ea", { roughness: 0.8 });
  const n = Math.max(4, Math.round(W / 0.5));
  const sw = W / n;
  // 条纹布面（朝前下方倾斜）：用两个斜盒近似
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + sw * (i + 0.5);
    const m = i % 2 === 0 ? mat(base, { roughness: 0.8 }) : stripe;
    const seg = B(c, sw, 0.04, D * 0.56, m, x, H - 0.42, 0);
    seg.rotation.x = 0.5;
    seg.position.y = H - 0.16;
    g.add(seg);
    // 垂边
    g.add(B(c, sw, 0.2, 0.03, m, x, H - 0.5, D / 2 - 0.05));
  }
  // 支架
  for (const sx of [-1, 1]) g.add(B(c, 0.04, 0.04, D * 0.9, M.darkMetal(), sx * (W / 2 - 0.05), H - 0.42, 0));
  return {};
};

const parked_car: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, pick(["#b8322a", "#2b5fa8", "#e6e8ea", "#3a3f47"], c.v));
  const body = mat(col, { cheap: false, roughness: 0.35, metalness: 0.4 });
  const dark = mat("#1b2027", { roughness: 0.3 });
  const lowH = H * 0.42;
  const topH = H * 0.38;
  g.add(B(c, W, lowH, D, body, 0, 0.26, 0));
  g.add(B(c, W * 0.58, topH, D * 0.88, body, -W * 0.04, 0.26 + lowH, 0));
  // 车窗
  for (const sz of [-1, 1]) g.add(B(c, W * 0.5, topH * 0.66, 0.03, dark, -W * 0.04, 0.26 + lowH + topH * 0.2, sz * (D * 0.44)));
  g.add(B(c, 0.03, topH * 0.62, D * 0.8, dark, -W * 0.04 + W * 0.29 + 0.005, 0.26 + lowH + topH * 0.2, 0));
  g.add(B(c, 0.03, topH * 0.62, D * 0.8, dark, -W * 0.04 - W * 0.29 - 0.005, 0.26 + lowH + topH * 0.2, 0));
  // 车轮
  const tyre = M.rubber();
  for (const wx of [W / 2 - 0.85, -W / 2 + 0.85]) {
    for (const sz of [-1, 1]) {
      const t = C(c, 0.33, 0.33, 0.22, tyre, wx, 0, sz * (D / 2 - 0.11), 14);
      t.rotation.x = Math.PI / 2;
      t.position.y = 0.33;
      g.add(t);
    }
  }
  // 车灯
  for (const sz of [-1, 1]) {
    g.add(B(c, 0.04, 0.13, 0.34, glowMat("#fff4c8", 0.9), W / 2 + 0.01, 0.26 + lowH * 0.6, sz * (D / 2 - 0.32)));
    g.add(B(c, 0.04, 0.11, 0.3, mat("#b02a20", { roughness: 0.4 }), -W / 2 - 0.01, 0.26 + lowH * 0.62, sz * (D / 2 - 0.32)));
  }
  // 保险杠
  g.add(B(c, W + 0.04, 0.12, D + 0.04, M.darkMetal(), 0, 0.22, 0));
  return {};
};

const bike: Builder = (c) => {
  const { W, H, g } = c;
  const frame = mat(mainOf(c, pick(["#f2c230", "#2f9e5b", "#3a7bd5", "#e6553a"], c.v)), { cheap: false, roughness: 0.4, metalness: 0.4 });
  const tyre = M.rubber();
  const r = 0.3;
  // 两轮
  for (const sx of [-1, 1]) {
    const t = new THREE.Mesh(cylGeo(r, r, 0.05, 14), tyre);
    t.rotation.x = Math.PI / 2;
    t.position.set(sx * (W / 2 - r), r, 0);
    t.castShadow = c.cast;
    g.add(t);
  }
  // 车架
  g.add(B(c, W * 0.5, 0.05, 0.05, frame, 0, r + 0.26, 0));
  g.add(B(c, 0.05, 0.42, 0.05, frame, -W * 0.16, r, 0));
  g.add(B(c, 0.05, H - r - 0.1, 0.05, frame, W * 0.26, r, 0));
  g.add(B(c, 0.05, 0.34, 0.05, frame, W * 0.26, r + 0.1, 0));
  // 车把 + 座
  g.add(B(c, 0.06, 0.05, 0.42, M.darkMetal(), W * 0.26, H - 0.1, 0));
  g.add(B(c, 0.24, 0.05, 0.14, M.black(), -W * 0.16, r + 0.42, 0));
  // 脚踏
  g.add(B(c, 0.06, 0.05, 0.3, M.darkMetal(), -W * 0.02, r - 0.03, 0));
  return {};
};

const hydrant: Builder = (c) => {
  const { H, g } = c;
  const col = mat(mainOf(c, "#c0392b"), { cheap: false, roughness: 0.45, metalness: 0.3 });
  g.add(C(c, 0.16, 0.18, 0.08, M.darkMetal(), 0, 0, 0, 12));
  g.add(C(c, 0.11, 0.12, H * 0.62, col, 0, 0.08, 0, 12));
  g.add(C(c, 0.14, 0.14, 0.05, col, 0, H * 0.7, 0, 12));
  g.add(S(c, 0.115, col, 0, H * 0.78, 0));
  g.add(C(c, 0.03, 0.03, 0.07, M.metal("#d9dde2"), 0, H * 0.86, 0, 8));
  // 出水口
  const noz = C(c, 0.05, 0.05, 0.14, M.metal("#d9dde2"), 0.13, 0, 0, 10);
  noz.rotation.z = Math.PI / 2;
  noz.position.set(0.14, H * 0.5, 0);
  g.add(noz);
  const front = C(c, 0.06, 0.06, 0.12, M.metal("#d9dde2"), 0, 0, 0.13, 10);
  front.rotation.x = Math.PI / 2;
  front.position.set(0, H * 0.5, 0.14);
  g.add(front);
  return {};
};

const mailbox: Builder = (c) => {
  const { H, g } = c;
  const col = mat(mainOf(c, "#2a7a3f"), { cheap: false, roughness: 0.5, metalness: 0.2 });
  g.add(C(c, 0.2, 0.22, 0.08, M.darkMetal(), 0, 0, 0, 12));
  g.add(C(c, 0.19, 0.19, H * 0.62, col, 0, 0.08, 0, 14));
  g.add(C(c, 0.21, 0.21, 0.05, mat(shade(mainOf(c, "#2a7a3f"), 0.75), { roughness: 0.5 }), 0, H * 0.7, 0, 14));
  const dome = new THREE.Mesh(sphereGeo(0.19, 14, 8), col);
  dome.position.set(0, H * 0.72, 0);
  dome.scale.set(1, 0.7, 1);
  dome.castShadow = c.cast;
  g.add(dome);
  // 投信口 + 取信门
  g.add(B(c, 0.22, 0.04, 0.03, M.black(), 0, H * 0.56, 0.185));
  g.add(B(c, 0.2, 0.2, 0.02, mat(shade(mainOf(c, "#2a7a3f"), 0.8), { roughness: 0.5 }), 0, H * 0.18, 0.185));
  const tex = textTexture("mailbox", "邮政", { w: 128, h: 64, bg: "#2a7a3f", fg: "#f7e3a1" });
  g.add(P(c, 0.18, 0.09, texMat("mailbox", tex), 0, H * 0.42, 0.192));
  return {};
};

const bollard: Builder = (c) => {
  const { H, g } = c;
  const col = mat(mainOf(c, "#3c424b"), { cheap: false, roughness: 0.5, metalness: 0.4 });
  g.add(C(c, 0.13, 0.15, 0.06, M.darkMetal(), 0, 0, 0, 12));
  g.add(C(c, 0.1, 0.1, H - 0.14, col, 0, 0.06, 0, 12));
  g.add(C(c, 0.105, 0.105, 0.08, glowMat(pick(["#f2c230", "#ffffff", "#e74c3c", "#f2c230"], c.v), 0.9), 0, H - 0.16, 0, 12));
  g.add(S(c, 0.1, col, 0, H - 0.08, 0));
  return {};
};

const dumpster: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, "#2f6b4f");
  const body = mat(col, { roughness: 0.7 });
  g.add(B(c, W, H * 0.78, D, body, 0, 0.12, 0));
  // 斜盖
  const lid = B(c, W + 0.06, 0.06, D + 0.06, mat(shade(col, 0.72), { roughness: 0.6 }), 0, H * 0.9, 0);
  lid.rotation.x = 0.1;
  g.add(lid);
  // 加强筋
  for (const x of [-W * 0.3, 0, W * 0.3]) g.add(B(c, 0.06, H * 0.6, D + 0.03, mat(shade(col, 0.82), { roughness: 0.7 }), x, 0.22, 0));
  // 轮子
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(B(c, 0.12, 0.14, 0.08, M.rubber(), sx * (W / 2 - 0.2), 0, sz * (D / 2 - 0.12)));
  // 把手 + 标牌
  g.add(B(c, 0.04, 0.04, D * 0.5, M.darkMetal(), W / 2 + 0.04, H * 0.62, 0));
  const tex = textTexture("dumpster", "垃圾箱", { w: 256, h: 96, bg: "#f4f6f8", fg: "#2f6b4f" });
  g.add(P(c, 0.6, 0.22, texMat("dumpster", tex), 0, H * 0.45, D / 2 + 0.02));
  return {};
};

const manhole: Builder = (c) => {
  const { g } = c;
  const r = 0.45;
  g.add(C(c, r, r, 0.012, mat("#2b2e33", { roughness: 0.8 }), 0, 0, 0, 20));
  const tex = canvasTexture("manhole_top", 128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#4a4e55";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#2b2e33";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(w / 2 + i * 14, h * 0.2);
      ctx.lineTo(w / 2 + i * 14, h * 0.8);
      ctx.stroke();
    }
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r * 0.94, 24), texMat("manhole_top", tex, { lit: true }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.013;
  g.add(disc);
  return {};
};

const crosswalk: Builder = (c) => {
  const { W, D, g } = c;
  const white = mat("#f2f3f5", { roughness: 0.9 });
  const n = Math.max(3, Math.round(W / 0.8));
  const sw = (W / n) * 0.55;
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + (W / n) * (i + 0.5);
    g.add(B(c, sw, 0.012, D, white, x, 0, 0));
  }
  return {};
};

const STREET: Reg<
  | "shelter"
  | "bus"
  | "stop_sign"
  | "tree"
  | "shop_front"
  | "awning"
  | "parked_car"
  | "bike"
  | "hydrant"
  | "mailbox"
  | "bollard"
  | "dumpster"
  | "manhole"
  | "crosswalk"
> = {
  shelter,
  bus,
  stop_sign,
  tree,
  shop_front,
  awning,
  parked_car,
  bike,
  hydrant,
  mailbox,
  bollard,
  dumpster,
  manhole,
  crosswalk,
};


/* ===========================================================
   办公室类
   =========================================================== */

/** 办公桌：桌面 + 抽屉柜 + 显示器（发光屏）+ 键盘 */
const desk: Builder = (c) => {
  const { W, D, H, g } = c;
  const top = M.wood(mainOf(c, pick(["#c9a77a", "#b98f62", "#d8d2c8", "#8a6b4e"], c.v)));
  const metal = M.metal("#8d939b");
  const topH = 0.75;
  g.add(B(c, W, 0.04, D, top, 0, topH - 0.04, 0));
  // 腿
  g.add(B(c, 0.05, topH - 0.04, D * 0.9, metal, -W / 2 + 0.06, 0, 0));
  g.add(B(c, 0.05, topH - 0.04, 0.05, metal, -W / 2 + 0.06, 0, -D / 2 + 0.06));
  // 抽屉柜（右侧）
  const cw = W * 0.3;
  const cx = W / 2 - cw / 2 - 0.04;
  g.add(B(c, cw, topH - 0.06, D * 0.86, mat("#e6e8ea", { roughness: 0.6 }), cx, 0.02, 0));
  for (let i = 0; i < 3; i++) {
    const y = 0.06 + i * ((topH - 0.12) / 3);
    g.add(B(c, cw * 0.9, (topH - 0.12) / 3 - 0.03, 0.02, mat("#f4f5f7", { roughness: 0.6 }), cx, y, D * 0.43 + 0.005));
    g.add(B(c, cw * 0.3, 0.02, 0.02, metal, cx, y + (topH - 0.12) / 6, D * 0.43 + 0.02));
  }
  // 挡板
  g.add(B(c, W - 0.1, 0.3, 0.03, mat("#6c7a89", { roughness: 0.9 }), 0, topH - 0.32, -D / 2 + 0.04));
  // 显示器
  const mw = 0.52;
  const mh = 0.32;
  const mx = -W * 0.12;
  g.add(B(c, 0.2, 0.02, 0.16, M.black(), mx, topH, -D * 0.2));
  g.add(B(c, 0.04, 0.12, 0.04, M.black(), mx, topH + 0.02, -D * 0.2));
  g.add(B(c, mw, mh, 0.03, M.black(), mx, topH + 0.12, -D * 0.2));
  const screen = glowMat(pick(["#7fd3ff", "#9be7a8", "#ffd27f", "#c7b3ff"], c.v), 0.85);
  g.add(P(c, mw - 0.04, mh - 0.04, screen, mx, topH + 0.12 + mh / 2, -D * 0.2 + 0.017));
  // 键盘 + 鼠标
  g.add(B(c, 0.4, 0.02, 0.14, mat("#2b2e33", { roughness: 0.6 }), mx, topH, D * 0.12));
  g.add(B(c, 0.06, 0.025, 0.1, mat("#2b2e33", { roughness: 0.6 }), mx + 0.3, topH, D * 0.14));
  return {};
};

/** 办公椅：座 + 靠背 + 五星脚 */
const office_chair: Builder = (c) => {
  const { H, g } = c;
  const fabric = mat(mainOf(c, pick(["#2f3a48", "#3a5a7a", "#7a3a3a", "#4a5a3a"], c.v)), { roughness: 0.9 });
  const metal = M.metal("#8d939b");
  const seatY = 0.46;
  // 五星脚
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leg = B(c, 0.05, 0.04, 0.3, metal, Math.sin(a) * 0.15, 0.05, Math.cos(a) * 0.15);
    leg.rotation.y = a;
    g.add(leg);
    g.add(S(c, 0.045, M.rubber(), Math.sin(a) * 0.29, 0.045, Math.cos(a) * 0.29));
  }
  g.add(C(c, 0.035, 0.035, seatY - 0.1, metal, 0, 0.05, 0, 8));
  // 座 + 靠背 + 扶手
  g.add(B(c, 0.5, 0.08, 0.48, fabric, 0, seatY, 0));
  g.add(B(c, 0.46, H - seatY - 0.1, 0.07, fabric, 0, seatY + 0.1, -0.22));
  g.add(B(c, 0.06, 0.22, 0.05, metal, 0, seatY + 0.02, -0.24));
  for (const sx of [-1, 1]) {
    g.add(B(c, 0.04, 0.2, 0.04, metal, sx * 0.26, seatY, 0));
    g.add(B(c, 0.06, 0.03, 0.26, M.black(), sx * 0.26, seatY + 0.2, 0));
  }
  return {};
};

/** 隔断工位：半高隔板（带吸音板）+ 桌面 + 显示器 */
const cubicle: Builder = (c) => {
  const { W, D, H, g } = c;
  const panelCol = mainOf(c, "#7f8a96");
  const panel = mat(panelCol, { roughness: 0.9 });
  const felt = mat(pick(["#5b6b7a", "#6a7a5b", "#7a5b5b", "#5b5b7a"], c.v), { roughness: 0.95 });
  const t = 0.06;
  // 后隔板 + 两侧隔板
  g.add(B(c, W, H, t, panel, 0, 0, -D / 2 + t / 2));
  for (const sx of [-1, 1]) g.add(B(c, t, H, D, panel, sx * (W / 2 - t / 2), 0, 0));
  // 吸音板
  g.add(B(c, W - 0.24, H * 0.42, 0.02, felt, 0, H * 0.48, -D / 2 + t + 0.01));
  for (const sx of [-1, 1]) g.add(B(c, 0.02, H * 0.42, D - 0.24, felt, sx * (W / 2 - t - 0.01), H * 0.48, 0));
  // 顶压条
  g.add(B(c, W, 0.04, t + 0.02, M.metal("#aab1ba"), 0, H, -D / 2 + t / 2));
  // 桌面
  g.add(B(c, W - t * 2 - 0.04, 0.04, D * 0.5, M.wood("#d8c8ae"), 0, 0.71, -D * 0.22));
  // 显示器 + 主机
  g.add(B(c, 0.46, 0.3, 0.03, M.black(), 0, 0.86, -D * 0.34));
  g.add(P(c, 0.42, 0.26, glowMat("#8fd6ff", 0.8), 0, 1.01, -D * 0.34 + 0.017));
  g.add(B(c, 0.05, 0.12, 0.05, M.black(), 0, 0.75, -D * 0.34));
  g.add(B(c, 0.2, 0.42, 0.42, mat("#2b2e33", { roughness: 0.6 }), W * 0.3, 0, -D * 0.2));
  return {};
};

/** 文件柜：柜体 + 抽屉 + 把手 */
const cabinet: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, "#9aa3ad");
  const body = mat(col, { cheap: false, roughness: 0.5, metalness: 0.3 });
  const front = mat(shade(col, 1.15), { cheap: false, roughness: 0.5, metalness: 0.2 });
  const handle = M.metal("#d9dde2");
  g.add(B(c, W, H, D, body));
  const n = 4;
  const dh = (H - 0.1) / n;
  for (let i = 0; i < n; i++) {
    const y = 0.05 + i * dh;
    g.add(B(c, W - 0.08, dh - 0.04, 0.02, front, 0, y, D / 2 + 0.01));
    g.add(B(c, W * 0.3, 0.03, 0.03, handle, 0, y + dh * 0.55, D / 2 + 0.03));
    g.add(B(c, W * 0.2, 0.08, 0.012, M.white(), 0, y + dh * 0.18, D / 2 + 0.022));
  }
  return {};
};

/** 打印机：机身 + 纸盒 + 出纸托盘 + 面板 */
const printer: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, "#e6e8ea");
  const body = mat(col, { roughness: 0.6 });
  const dark = mat("#3a3f47", { roughness: 0.6 });
  const bodyH = H * 0.55;
  // 支架柜
  g.add(B(c, W * 0.92, 0.42, D * 0.9, mat(shade(col, 0.85), { roughness: 0.6 })));
  for (let i = 0; i < 2; i++) g.add(B(c, W * 0.86, 0.16, 0.02, mat(shade(col, 1.05), { roughness: 0.6 }), 0, 0.05 + i * 0.19, D * 0.45 + 0.01));
  // 机身
  g.add(B(c, W, bodyH, D, body, 0, 0.42, 0));
  g.add(B(c, W * 0.96, 0.05, D * 0.94, dark, 0, 0.42 + bodyH, 0));
  // 扫描盖 + 控制面板
  g.add(B(c, W * 0.94, 0.06, D * 0.9, mat(shade(col, 0.92), { roughness: 0.6 }), 0, 0.47 + bodyH, 0));
  g.add(B(c, W * 0.3, 0.03, 0.16, dark, W * 0.26, 0.42 + bodyH * 0.72, D / 2 + 0.03));
  g.add(B(c, 0.12, 0.02, 0.08, glowMat("#7fd3ff", 0.9), W * 0.26, 0.42 + bodyH * 0.74, D / 2 + 0.045));
  // 出纸口 + 纸张
  g.add(B(c, W * 0.7, 0.07, 0.03, dark, 0, 0.42 + bodyH * 0.3, D / 2 + 0.01));
  g.add(B(c, W * 0.6, 0.01, 0.14, M.white(), 0, 0.42 + bodyH * 0.36, D / 2 + 0.08));
  // 顶部进纸托盘
  const tray = B(c, W * 0.7, 0.02, 0.2, dark, 0, 0.53 + bodyH, -D * 0.32);
  tray.rotation.x = -0.5;
  g.add(tray);
  return {};
};

/** 饮水机：机身 + 水桶 + 龙头 + 接水盘 */
const water_cooler: Builder = (c) => {
  const { H, g } = c;
  const col = mainOf(c, "#e9ecef");
  const bodyH = H * 0.62;
  g.add(B(c, 0.34, bodyH, 0.34, mat(col, { roughness: 0.5 })));
  g.add(B(c, 0.36, 0.03, 0.36, M.darkMetal()));
  // 水桶（半透明蓝）
  const bottleM = mat("#7fc8f0", { transparent: true, opacity: 0.7, roughness: 0.2 });
  const bottle = C(c, 0.14, 0.15, H - bodyH - 0.06, bottleM, 0, bodyH + 0.04, 0, 14);
  bottle.castShadow = false;
  g.add(bottle);
  g.add(C(c, 0.07, 0.14, 0.06, bottleM, 0, bodyH, 0, 12));
  // 龙头（冷/热）
  g.add(B(c, 0.05, 0.06, 0.05, glowMat("#3aa0ff", 0.9), -0.07, bodyH * 0.72, 0.185));
  g.add(B(c, 0.05, 0.06, 0.05, glowMat("#ff5a4d", 0.9), 0.07, bodyH * 0.72, 0.185));
  // 接水盘
  g.add(B(c, 0.26, 0.03, 0.1, M.darkMetal(), 0, bodyH * 0.5, 0.2));
  // 杯架
  g.add(C(c, 0.04, 0.04, 0.24, M.white(), 0.21, bodyH * 0.45, 0, 8));
  return {};
};

/** 白板：边框 + 板面 + 内容线条（贴图）+ 笔槽 */
const whiteboard: Builder = (c) => {
  const { W, H, g } = c;
  const frame = M.metal(mainOf(c, "#b9c0c9"));
  const bw = W;
  const bh = bw * 0.5;
  const by = H - bh;
  g.add(B(c, bw, bh, 0.04, frame, 0, by, 0));
  const tex = canvasTexture(`whiteboard:${c.v}`, 512, 256, (ctx, w, h) => {
    ctx.fillStyle = "#fbfcfd";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#2b5fa8";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(24, 40);
    ctx.lineTo(220, 40);
    ctx.moveTo(24, 70);
    ctx.lineTo(180, 70);
    ctx.stroke();
    ctx.strokeStyle = "#c0392b";
    ctx.lineWidth = 4;
    ctx.strokeRect(260, 30, 220, 90);
    ctx.strokeStyle = "#2e7d4f";
    ctx.beginPath();
    ctx.moveTo(270, 190);
    ctx.lineTo(340, 150);
    ctx.lineTo(400, 200);
    ctx.lineTo(480, 140);
    ctx.stroke();
    ctx.fillStyle = "#3a3f47";
    ctx.font = `700 30px ${FONT_STACK}`;
    ctx.textAlign = "left";
    ctx.fillText(pick(["本周目标", "禁烟巡查", "排班表", "会议纪要"], c.v), 24, 150);
    ctx.fillStyle = "#7a828c";
    for (let i = 0; i < 4; i++) ctx.fillRect(24, 176 + i * 16, 150 + ((i * 37) % 60), 5);
  });
  g.add(P(c, bw - 0.08, bh - 0.08, texMat(`whiteboard:${c.v}`, tex, { lit: true }), 0, by + bh / 2, 0.022));
  // 笔槽 + 笔
  g.add(B(c, bw * 0.6, 0.03, 0.08, frame, 0, by - 0.04, 0.04));
  g.add(B(c, 0.12, 0.02, 0.02, mat("#c0392b", { roughness: 0.5 }), -0.1, by - 0.01, 0.05));
  g.add(B(c, 0.12, 0.02, 0.02, mat("#2b5fa8", { roughness: 0.5 }), 0.06, by - 0.01, 0.05));
  return {};
};

/** 沙发：底座 + 坐垫 + 靠背 + 扶手 + 腿 */
const sofa: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, pick(["#5b6b7a", "#8a5a44", "#4a5a48", "#6a5a7a"], c.v));
  const fabric = mat(col, { roughness: 0.95 });
  const dark = mat(shade(col, 0.75), { roughness: 0.95 });
  const seatY = 0.2;
  const armW = 0.2;
  // 腿
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(B(c, 0.06, 0.14, 0.06, M.wood("#3a2a1e"), sx * (W / 2 - 0.1), 0, sz * (D / 2 - 0.1)));
  // 底座 + 靠背 + 扶手
  g.add(B(c, W - armW * 2, 0.2, D, dark, 0, seatY - 0.06, 0));
  g.add(B(c, W - armW * 2, H - 0.3, 0.24, fabric, 0, seatY + 0.1, -D / 2 + 0.12));
  for (const sx of [-1, 1]) g.add(B(c, armW, H * 0.62, D, fabric, sx * (W / 2 - armW / 2), seatY - 0.06, 0));
  // 坐垫
  const n = 2;
  const cw = (W - armW * 2) / n;
  for (let i = 0; i < n; i++) g.add(B(c, cw - 0.03, 0.16, D - 0.3, fabric, -W / 2 + armW + cw * (i + 0.5), seatY + 0.14, 0.1));
  // 抱枕
  const pillow = mat(pick(["#e0a13a", "#c0392b", "#e6e8ea", "#3a7bd5"], c.v), { roughness: 0.95 });
  const pl = B(c, 0.34, 0.34, 0.12, pillow, -W * 0.26, seatY + 0.3, -D / 2 + 0.3);
  pl.rotation.x = -0.25;
  g.add(pl);
  return {};
};

/** 茶几：桌面 + 下层搁板 + 腿 + 摆件 */
const coffee_table: Builder = (c) => {
  const { W, D, H, g } = c;
  const wood = M.wood(mainOf(c, "#8a6b4e"));
  const leg = M.darkMetal();
  g.add(B(c, W, 0.05, D, wood, 0, H - 0.05, 0));
  g.add(B(c, W * 0.88, 0.03, D * 0.82, mat(shade(mainOf(c, "#8a6b4e"), 0.85), { roughness: 0.75 }), 0, 0.14, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(B(c, 0.05, H - 0.05, 0.05, leg, sx * (W / 2 - 0.06), 0, sz * (D / 2 - 0.06)));
  // 杂志 + 杯子
  g.add(B(c, 0.3, 0.02, 0.22, mat(pick(["#c0392b", "#1f6fb2", "#2e7d4f", "#d8a31c"], c.v), { roughness: 0.7 }), -W * 0.2, H, 0.04));
  g.add(C(c, 0.04, 0.035, 0.09, M.white(), W * 0.22, H, -0.05, 10));
  return {};
};

/** 门：门框 + 门扇 + 把手 + 观察窗 */
const door: Builder = (c) => {
  const { W, H, g } = c;
  const frameCol = mainOf(c, "#6b5a4a");
  const leafCol = pick(["#9a7b58", "#b9a58a", "#7a8a96", "#8a6b4e"], c.v);
  const fr = mat(frameCol, { roughness: 0.7 });
  const t = 0.07;
  g.add(B(c, t, H, 0.14, fr, -W / 2 + t / 2, 0, 0));
  g.add(B(c, t, H, 0.14, fr, W / 2 - t / 2, 0, 0));
  g.add(B(c, W, t, 0.14, fr, 0, H - t, 0));
  const lw = W - t * 2;
  const lh = H - t;
  g.add(B(c, lw, lh, 0.05, mat(leafCol, { roughness: 0.7 }), 0, 0, 0));
  // 门板凹槽
  g.add(B(c, lw * 0.7, lh * 0.32, 0.06, mat(shade(leafCol, 0.88), { roughness: 0.7 }), 0, lh * 0.08, 0));
  g.add(B(c, lw * 0.7, lh * 0.34, 0.06, mat(shade(leafCol, 0.88), { roughness: 0.7 }), 0, lh * 0.52, 0));
  // 观察窗
  const win = B(c, lw * 0.3, lh * 0.22, 0.07, M.glass("#bfe3f2"), 0, lh * 0.62, 0);
  win.castShadow = false;
  g.add(win);
  // 把手
  for (const sz of [-1, 1]) {
    g.add(B(c, 0.05, 0.14, 0.03, M.metal("#d6c08a"), lw / 2 - 0.1, lh * 0.46, sz * 0.04));
    g.add(B(c, 0.12, 0.03, 0.03, M.metal("#d6c08a"), lw / 2 - 0.14, lh * 0.5, sz * 0.055));
  }
  return {};
};

/** 吊顶灯：贴顶灯盘 + 发光面（原点仍在地面，灯体在 h 高度贴顶） */
const ceiling_light: Builder = (c) => {
  const { W, D, H, g } = c;
  const body = M.white();
  g.add(B(c, W, 0.06, D, body, 0, H - 0.06, 0));
  const face = new THREE.Mesh(boxGeo(W - 0.08, 0.02, D - 0.08), glowMat(mainOf(c, "#fff8e6"), 1.25));
  face.position.set(0, H - 0.07, 0);
  g.add(face);
  // 吊杆
  for (const sx of [-1, 1]) g.add(B(c, 0.02, 0.3, 0.02, M.darkMetal(), sx * (W / 2 - 0.12), H - 0.02, 0));
  return {};
};

const OFFICE: Reg<
  | "desk"
  | "office_chair"
  | "cubicle"
  | "cabinet"
  | "printer"
  | "water_cooler"
  | "whiteboard"
  | "sofa"
  | "coffee_table"
  | "door"
  | "ceiling_light"
> = {
  desk,
  office_chair,
  cubicle,
  cabinet,
  printer,
  water_cooler,
  whiteboard,
  sofa,
  coffee_table,
  door,
  ceiling_light,
};


/* ===========================================================
   火车站台类
   =========================================================== */

/** 站台雨棚：顶棚 + 立柱 + 檐口 */
const platform_canopy: Builder = (c) => {
  const { W, D, H, g } = c;
  const steel = M.metal(mainOf(c, "#59616b"));
  const roofY = H - 0.3;
  g.add(B(c, W, 0.14, D, mat(shade(mainOf(c, "#59616b"), 1.05), { roughness: 0.6 }), 0, roofY, 0));
  // 檐口（前后）
  g.add(B(c, W, 0.24, 0.08, mat(mainOf(c, "#2f6b8f"), { roughness: 0.6 }), 0, roofY - 0.1, D / 2 - 0.02));
  g.add(B(c, W, 0.24, 0.08, mat(mainOf(c, "#2f6b8f"), { roughness: 0.6 }), 0, roofY - 0.1, -D / 2 + 0.02));
  // 纵梁
  g.add(B(c, W, 0.18, 0.12, steel, 0, roofY - 0.18, 0));
  // 立柱 + 牛腿
  const n = Math.max(2, Math.round(W / 4) + 1);
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + 0.4 + (i * (W - 0.8)) / (n - 1);
    g.add(B(c, 0.16, roofY - 0.18, 0.16, steel, x, 0, 0));
    g.add(B(c, 0.5, 0.1, 0.12, steel, x, roofY - 0.28, 0));
    g.add(B(c, 0.26, 0.06, 0.26, M.darkMetal(), x, 0, 0));
  }
  // 灯带
  g.add(B(c, W * 0.9, 0.03, 0.1, glowMat("#fff2cf", 1.0), 0, roofY - 0.03, D * 0.25));
  return {};
};

const TRAIN_LINES = ["G1204 北京南", "D312 上海虹桥", "K818 广州", "T66 西安"];

/** 列车车厢：长车厢 + 一排车窗 + 车门 + 转向架 + 进站位移 */
const train: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, pick(["#e9edf1", "#2f6fb2", "#2e8b57", "#b8322a"], c.v));
  const body = mat(col, { cheap: false, roughness: 0.45, metalness: 0.2 });
  const dark = mat("#1b2027", { roughness: 0.3 });
  const stripe = mat(pick(["#c0392b", "#f2c230", "#1f6fb2", "#2e7d4f"], c.v), { roughness: 0.5 });
  const floorY = 0.85;
  const bodyH = H - floorY - 0.2;
  g.add(B(c, W, bodyH, D, body, 0, floorY, 0));
  g.add(B(c, W, 0.24, D + 0.02, stripe, 0, floorY + bodyH * 0.22, 0));
  g.add(B(c, W - 0.4, 0.16, D - 0.5, mat("#c9ced6", { cheap: false, roughness: 0.5, metalness: 0.3 }), 0, H - 0.16, 0));
  // 车窗
  const nWin = 7;
  const span = W - 4.2;
  const winW = span / nWin;
  for (let i = 0; i < nWin; i++) {
    const x = -span / 2 + winW * (i + 0.5);
    for (const sz of [-1, 1]) g.add(B(c, winW * 0.8, bodyH * 0.3, 0.03, dark, x, floorY + bodyH * 0.48, sz * (D / 2 + 0.005)));
  }
  // 车门（两端）
  for (const dx of [-W / 2 + 1.1, W / 2 - 1.1]) {
    for (const sz of [-1, 1]) {
      g.add(B(c, 1.0, bodyH * 0.74, 0.04, mat(shade(col, 0.85), { roughness: 0.5 }), dx, floorY + 0.06, sz * (D / 2 + 0.01)));
      g.add(B(c, 0.7, bodyH * 0.3, 0.05, dark, dx, floorY + bodyH * 0.48, sz * (D / 2 + 0.02)));
    }
  }
  // 转向架
  const bogie = M.darkMetal();
  for (const bx of [-W / 2 + 2.2, W / 2 - 2.2]) {
    g.add(B(c, 2.4, 0.3, D * 0.7, bogie, bx, 0.3, 0));
    for (const wx of [-0.8, 0.8]) {
      for (const sz of [-1, 1]) {
        const t = C(c, 0.42, 0.42, 0.14, M.metal("#6a7078"), bx + wx, 0, sz * (D / 2 - 0.5), 14);
        t.rotation.x = Math.PI / 2;
        t.position.y = 0.42;
        g.add(t);
      }
    }
  }
  // 车头灯 + 线路牌
  for (const sz of [-1, 1]) {
    g.add(B(c, 0.04, 0.18, 0.3, glowMat("#fff4c8", 1.2), W / 2 + 0.01, floorY + 0.3, sz * (D / 2 - 0.45)));
    g.add(B(c, 0.04, 0.14, 0.26, mat("#c0392b", { roughness: 0.4 }), -W / 2 - 0.01, floorY + 0.3, sz * (D / 2 - 0.45)));
  }
  const lineTex = textTexture(`train_line:${c.v}`, pick(TRAIN_LINES, c.v), { w: 512, h: 128, bg: "#101418", fg: "#ffb52e" });
  g.add(P(c, D * 0.6, 0.34, texMat(`train_line:${c.v}`, lineTex), W / 2 - 0.03, floorY + bodyH * 0.82, 0, Math.PI / 2));
  return {
    update(env: PropEnv) {
      const p = env.eventFired ? 1 : Math.min(1, Math.max(0, env.eventProgress));
      const k = 1 - (1 - p) * (1 - p);
      g.position.x = (1 - k) * 60;
    },
  };
};

/** 站台候车椅：排椅（3 座）+ 金属横梁 */
const platform_bench: Builder = (c) => {
  const { W, D, H, g } = c;
  const seatM = mat(mainOf(c, pick(["#2f6fb2", "#c0392b", "#3a3f47", "#2e7d4f"], c.v)), { roughness: 0.5, metalness: 0.2 });
  const steel = M.metal("#8d939b");
  const n = 3;
  const sw = (W - 0.1) / n;
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + 0.05 + sw * (i + 0.5);
    g.add(B(c, sw - 0.06, 0.05, D * 0.7, seatM, x, 0.42, D * 0.08));
    g.add(B(c, sw - 0.06, H - 0.5, 0.05, seatM, x, 0.5, -D * 0.32));
  }
  // 横梁 + 腿
  g.add(B(c, W - 0.06, 0.06, 0.08, steel, 0, 0.36, D * 0.05));
  for (const sx of [-1, 1]) {
    g.add(B(c, 0.07, 0.36, 0.07, steel, sx * (W / 2 - 0.2), 0, D * 0.05));
    g.add(B(c, 0.07, 0.05, D * 0.8, steel, sx * (W / 2 - 0.2), 0, 0));
  }
  // 扶手
  for (let i = 0; i <= n; i++) {
    const x = -W / 2 + 0.05 + sw * i;
    g.add(B(c, 0.04, 0.16, D * 0.5, steel, x, 0.47, D * 0.05));
  }
  return {};
};

/** 自动售票机：机身 + 发光屏 + 出票口 + 顶部灯箱 */
const ticket_machine: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, "#2f6fb2");
  const body = mat(col, { roughness: 0.5 });
  const dark = mat("#23272d", { roughness: 0.5 });
  g.add(B(c, W, H * 0.86, D, body));
  g.add(B(c, W * 0.96, 0.08, D * 0.96, M.darkMetal()));
  // 顶部灯箱
  g.add(B(c, W, H * 0.14, D * 0.9, mat("#f4f6f8", { roughness: 0.6 }), 0, H * 0.86, 0));
  const headTex = textTexture("ticket_head", "自动售票", { w: 256, h: 96, bg: "#1f6fb2", fg: "#ffffff" });
  g.add(P(c, W * 0.9, H * 0.11, texMat("ticket_head", headTex), 0, H * 0.93, D * 0.45 + 0.012));
  // 屏幕（倾斜）
  const scr = B(c, W * 0.62, H * 0.26, 0.03, glowMat("#8fd6ff", 0.9), -W * 0.12, H * 0.52, D / 2 + 0.012);
  g.add(scr);
  g.add(B(c, W * 0.66, H * 0.3, 0.02, dark, -W * 0.12, H * 0.5, D / 2 + 0.004));
  // 右侧：投币/银行卡
  g.add(B(c, W * 0.2, H * 0.3, 0.02, dark, W * 0.33, H * 0.5, D / 2 + 0.01));
  g.add(B(c, W * 0.1, 0.04, 0.02, M.metal("#d9dde2"), W * 0.33, H * 0.7, D / 2 + 0.03));
  g.add(B(c, W * 0.1, 0.06, 0.02, glowMat("#9be7ff", 0.8), W * 0.33, H * 0.6, D / 2 + 0.03));
  // 出票口
  g.add(B(c, W * 0.6, H * 0.08, 0.04, dark, 0, H * 0.22, D / 2 + 0.012));
  g.add(B(c, W * 0.62, 0.02, 0.06, M.darkMetal(), 0, H * 0.31, D / 2 + 0.02));
  return {};
};

/** 车次信息屏：时刻表文字贴图（中文车次）+ 滚动高亮 + 屏幕闪烁 */
const departure_board: Builder = (c) => {
  const { W, D, H, g } = c;
  const frame = M.darkMetal();
  const bw = W;
  const bh = bw * 0.46;
  const by = H - bh - 0.1;
  // 吊装支架
  for (const sx of [-1, 1]) g.add(B(c, 0.08, 0.3, 0.08, frame, sx * (W / 2 - 0.2), H - 0.1, 0));
  g.add(B(c, bw, bh, D, frame, 0, by, 0));
  const rows: [string, string, string, string][] = [
    ["G1204", "北京南", "18:42", "正在检票"],
    ["D312", "上海虹桥", "18:55", "候车"],
    ["K818", "广州", "19:10", "候车"],
    ["T66", "西安", "19:28", "晚点"],
  ];
  const tex = canvasTexture("departure_board", 768, 352, (ctx, w, h) => {
    ctx.fillStyle = "#0c1116";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1a2632";
    ctx.fillRect(0, 0, w, 56);
    ctx.fillStyle = "#ffb52e";
    ctx.font = `700 30px ${FONT_STACK}`;
    ctx.textAlign = "left";
    ctx.fillText("车次", 24, 30);
    ctx.fillText("终到站", 190, 30);
    ctx.fillText("开点", 420, 30);
    ctx.fillText("状态", 560, 30);
    ctx.font = `600 28px ${FONT_STACK}`;
    rows.forEach((r, i) => {
      const y = 96 + i * 64;
      ctx.fillStyle = i % 2 === 0 ? "#111a22" : "#0e141b";
      ctx.fillRect(0, y - 28, w, 56);
      ctx.fillStyle = "#e8f4ff";
      ctx.fillText(r[0], 24, y);
      ctx.fillText(r[1], 190, y);
      ctx.fillText(r[2], 420, y);
      ctx.fillStyle = r[3] === "晚点" ? "#ff6a5a" : r[3] === "正在检票" ? "#7dffa0" : "#e8f4ff";
      ctx.fillText(r[3], 560, y);
    });
  });
  const screenMat = texMat("departure_board", tex, { intensity: 1 });
  const face = P(c, bw - 0.12, bh - 0.12, screenMat, 0, by + bh / 2, D / 2 + 0.006);
  g.add(face);
  // 高亮条（循环下移）
  const hl = new THREE.Mesh(boxGeo(bw - 0.14, 0.02, 0.01), glowMat("#ffd27f", 1));
  hl.position.set(0, by + bh - 0.1, D / 2 + 0.012);
  g.add(hl);
  // 背面
  g.add(P(c, bw - 0.12, bh - 0.12, texMat("departure_board", tex, { intensity: 1 }), 0, by + bh / 2, -D / 2 - 0.006, Math.PI));
  return {
    update(env: PropEnv) {
      const idx = Math.floor(env.t / 1.6) % rows.length;
      const rowH = (bh - 0.12) / (rows.length + 0.9);
      hl.position.y = by + bh - 0.06 - rowH * (idx + 1.25);
      // 屏幕轻微闪烁
      const flick = 0.92 + 0.08 * Math.sin(env.t * 9) + (Math.sin(env.t * 31) > 0.97 ? -0.12 : 0);
      (screenMat as THREE.MeshBasicMaterial).color.setScalar(flick);
    },
  };
};

/** 站台钟：立柱 + 双面钟面 + 走动指针 */
const station_clock: Builder = (c) => {
  const { H, g } = c;
  const steel = M.metal(mainOf(c, "#59616b"));
  const r = 0.3;
  const cy = H - r - 0.08;
  g.add(C(c, 0.06, 0.08, cy - r, steel, 0, 0, 0, 10));
  g.add(C(c, 0.16, 0.18, 0.08, M.darkMetal(), 0, 0, 0, 12));
  // 钟壳
  const shell = C(c, r + 0.04, r + 0.04, 0.16, steel, 0, 0, 0, 20);
  shell.rotation.x = Math.PI / 2;
  shell.position.set(0, cy, 0);
  g.add(shell);
  // 钟面（正反两面）
  const tex = canvasTexture("station_clock_face", 256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#fdfdf8";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#1c1f24";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 8, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r0 = i % 3 === 0 ? w * 0.32 : w * 0.38;
      ctx.lineWidth = i % 3 === 0 ? 7 : 4;
      ctx.beginPath();
      ctx.moveTo(w / 2 + Math.sin(a) * r0, h / 2 - Math.cos(a) * r0);
      ctx.lineTo(w / 2 + Math.sin(a) * (w * 0.44), h / 2 - Math.cos(a) * (h * 0.44));
      ctx.stroke();
    }
  });
  const faceMat = texMat("station_clock_face", tex, { lit: false, intensity: 0.95 });
  const discGeo = new THREE.CircleGeometry(r, 24);
  const hands: THREE.Group[] = [];
  for (const sz of [1, -1]) {
    const disc = new THREE.Mesh(discGeo, faceMat);
    disc.position.set(0, cy, sz * 0.085);
    if (sz < 0) disc.rotation.y = Math.PI;
    g.add(disc);
    // 指针组（绕 Z 轴转）
    const pivot = new THREE.Group();
    pivot.position.set(0, cy, sz * 0.09);
    if (sz < 0) pivot.rotation.y = Math.PI;
    const hour = new THREE.Mesh(boxGeo(0.03, r * 0.5, 0.008), M.black());
    hour.position.y = r * 0.25;
    const hourG = new THREE.Group();
    hourG.add(hour);
    const minute = new THREE.Mesh(boxGeo(0.02, r * 0.78, 0.008), M.black());
    minute.position.y = r * 0.39;
    const minG = new THREE.Group();
    minG.add(minute);
    const sec = new THREE.Mesh(boxGeo(0.012, r * 0.86, 0.008), mat("#c0392b", { roughness: 0.5 }));
    sec.position.y = r * 0.36;
    const secG = new THREE.Group();
    secG.add(sec);
    pivot.add(hourG, minG, secG);
    g.add(pivot);
    hands.push(hourG, minG, secG);
  }
  return {
    update(env: PropEnv) {
      // 起始时间 18:42，加上已流逝秒数
      const total = 18 * 3600 + 42 * 60 + env.t;
      const sec = total % 60;
      const min = (total / 60) % 60;
      const hr = (total / 3600) % 12;
      for (let i = 0; i < hands.length; i += 3) {
        hands[i].rotation.z = -(hr / 12) * Math.PI * 2;
        hands[i + 1].rotation.z = -(min / 60) * Math.PI * 2;
        hands[i + 2].rotation.z = -(Math.floor(sec) / 60) * Math.PI * 2;
      }
    },
  };
};

/** 行李箱：箱体 + 拉杆 + 轮子 + 提手 */
const luggage: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, pick(["#2f6fb2", "#c0392b", "#3a3f47", "#2e7d4f"], c.v));
  const shell = mat(col, { roughness: 0.45, metalness: 0.2 });
  const bodyH = H * 0.68;
  g.add(B(c, W, bodyH, D, shell, 0, 0.06, 0));
  // 箱面凹槽条
  for (const x of [-W * 0.25, 0, W * 0.25]) g.add(B(c, 0.03, bodyH * 0.8, D + 0.02, mat(shade(col, 0.8), { roughness: 0.5 }), x, 0.06 + bodyH * 0.1, 0));
  // 轮子
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(S(c, 0.04, M.rubber(), sx * (W / 2 - 0.06), 0.04, sz * (D / 2 - 0.06)));
  // 拉杆
  for (const sx of [-1, 1]) g.add(B(c, 0.025, H - bodyH - 0.06, 0.025, M.metal("#c9ced6"), sx * (W / 2 - 0.08), bodyH + 0.04, -D / 2 + 0.04));
  g.add(B(c, W - 0.1, 0.035, 0.04, M.black(), 0, H - 0.04, -D / 2 + 0.04));
  // 顶部提手 + 贴纸
  g.add(B(c, W * 0.3, 0.03, 0.05, M.black(), 0, bodyH + 0.06, 0));
  g.add(B(c, W * 0.3, 0.1, 0.012, M.white(), W * 0.15, bodyH * 0.62, D / 2 + 0.008));
  return {};
};

/** 轨道：道床 + 枕木 + 钢轨（贴地，不可进入） */
const track: Builder = (c) => {
  const { W, D, g } = c;
  const bed = mat("#6b665e", { roughness: 0.95 });
  const sleeper = M.wood("#4a3a2c");
  const rail = M.metal("#9aa1ab");
  // 道床（梯形近似：下宽上窄）
  g.add(B(c, W, 0.08, D, bed));
  g.add(B(c, W, 0.05, D * 0.82, bed, 0, 0.08, 0));
  // 枕木（数量封顶，避免长轨道时 mesh 过多）
  const n = Math.min(18, Math.max(4, Math.round(W / 0.7)));
  const sw = W / n;
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + sw * (i + 0.5);
    g.add(B(c, sw * 0.45, 0.06, D * 0.72, sleeper, x, 0.13, 0));
  }
  // 钢轨
  for (const sz of [-1, 1]) {
    g.add(B(c, W, 0.06, 0.07, rail, 0, 0.19, sz * D * 0.24));
    g.add(B(c, W, 0.03, 0.12, rail, 0, 0.17, sz * D * 0.24));
  }
  return {};
};

/** 站台售货亭：亭体 + 售货窗口 + 招牌灯箱 + 货架 */
const vending_station: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, pick(["#2e7d4f", "#1f6fb2", "#c0392b", "#d8a31c"], c.v));
  const body = mat(col, { roughness: 0.6 });
  const signH = 0.5;
  g.add(B(c, W, H - signH, D, body));
  g.add(B(c, W, 0.12, D + 0.04, mat(shade(col, 0.7), { roughness: 0.7 })));
  // 招牌灯箱
  g.add(B(c, W + 0.1, signH, D + 0.1, mat("#f4f6f8", { roughness: 0.6 }), 0, H - signH, 0));
  const tex = textTexture(`kiosk:${c.v}`, pick(["站台便利亭", "旅途小卖部", "咖啡茶饮", "书报亭"], c.v), {
    w: 768,
    h: 160,
    bg: "#101418",
    fg: "#ffb52e",
    border: "#ffb52e",
  });
  g.add(P(c, W * 0.86, signH * 0.74, texMat(`kiosk:${c.v}`, tex), 0, H - signH / 2, D / 2 + 0.056));
  // 售货窗口（发光）
  const winW = W * 0.62;
  const winH = (H - signH) * 0.42;
  const fz = D / 2 + 0.01;
  g.add(B(c, winW + 0.1, winH + 0.1, 0.05, mat("#3a3f47", { roughness: 0.6 }), -W * 0.1, H * 0.42, fz));
  g.add(B(c, winW, winH, 0.03, glowMat("#fff3d0", 0.9), -W * 0.1, H * 0.42 + 0.05, fz + 0.02));
  // 窗口台面 + 货架色块
  g.add(B(c, winW + 0.16, 0.04, 0.2, M.metal("#c9ced6"), -W * 0.1, H * 0.4, fz + 0.08));
  const item = ["#e74c3c", "#f39c12", "#27ae60", "#2980b9", "#8e44ad"];
  for (let r = 0; r < 2; r++) {
    for (let k = 0; k < 5; k++) {
      g.add(B(c, winW * 0.13, winH * 0.24, 0.02, mat(pick(item, r + k + c.v), { roughness: 0.5 }), -W * 0.1 - winW * 0.38 + k * winW * 0.19, H * 0.42 + 0.1 + r * winH * 0.4, fz + 0.04));
    }
  }
  // 侧门
  g.add(B(c, W * 0.2, H * 0.5, 0.04, mat(shade(col, 0.78), { roughness: 0.6 }), W * 0.34, 0.12, fz));
  g.add(B(c, 0.04, 0.12, 0.03, M.metal("#d9dde2"), W * 0.28, H * 0.3, fz + 0.03));
  // 顶部檐
  g.add(B(c, W + 0.3, 0.06, D + 0.3, mat(shade(col, 0.75), { roughness: 0.6 }), 0, H, 0));
  return {};
};

const STATION: Reg<
  | "platform_canopy"
  | "train"
  | "platform_bench"
  | "ticket_machine"
  | "departure_board"
  | "station_clock"
  | "luggage"
  | "track"
  | "vending_station"
> = {
  platform_canopy,
  train,
  platform_bench,
  ticket_machine,
  departure_board,
  station_clock,
  luggage,
  track,
  vending_station,
};


/* ===========================================================
   餐厅类
   =========================================================== */

/** 圆桌：桌面 + 中柱 + 底盘 + 桌布边 */
const table_round: Builder = (c) => {
  const { H, g } = c;
  const top = M.wood(mainOf(c, pick(["#a5713f", "#8a6b4e", "#c9a77a", "#5a3f2c"], c.v)));
  const steel = M.darkMetal();
  const r = 0.5;
  g.add(C(c, r, r, 0.04, top, 0, H - 0.04, 0, 24));
  g.add(C(c, r * 0.96, r * 0.9, 0.06, mat(shade(mainOf(c, "#a5713f"), 0.85), { roughness: 0.8 }), 0, H - 0.1, 0, 24));
  g.add(C(c, 0.05, 0.05, H - 0.12, steel, 0, 0.04, 0, 10));
  g.add(C(c, r * 0.5, r * 0.56, 0.04, steel, 0, 0, 0, 16));
  // 桌上摆件：调味瓶 + 纸巾盒
  g.add(C(c, 0.03, 0.035, 0.1, M.white(), 0.08, H, 0.06, 8));
  g.add(C(c, 0.03, 0.035, 0.1, mat("#c0392b", { roughness: 0.5 }), 0.14, H, -0.02, 8));
  g.add(B(c, 0.14, 0.07, 0.1, M.white(), -0.1, H, 0));
  return {};
};

/** 长桌：桌面 + 桌腿 + 横撑 */
const table_long: Builder = (c) => {
  const { W, D, H, g } = c;
  const wood = M.wood(mainOf(c, pick(["#a5713f", "#8a6b4e", "#c9a77a", "#5a3f2c"], c.v)));
  const leg = M.wood(shade(mainOf(c, "#a5713f"), 0.7));
  g.add(B(c, W, 0.05, D, wood, 0, H - 0.05, 0));
  g.add(B(c, W - 0.16, 0.08, D - 0.16, leg, 0, H - 0.13, 0));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) g.add(B(c, 0.08, H - 0.13, 0.08, leg, sx * (W / 2 - 0.12), 0, sz * (D / 2 - 0.12)));
    g.add(B(c, 0.06, 0.06, D - 0.3, leg, sx * (W / 2 - 0.12), 0.18, 0));
  }
  g.add(B(c, W - 0.3, 0.06, 0.06, leg, 0, 0.18, 0));
  // 摆件
  g.add(B(c, 0.16, 0.08, 0.1, M.white(), 0, H, 0));
  g.add(C(c, 0.035, 0.04, 0.12, mat(pick(["#c0392b", "#2e7d4f", "#f2c230", "#7a4fb2"], c.v), { roughness: 0.5 }), W * 0.22, H, 0, 8));
  return {};
};

/** 餐椅：座 + 靠背 + 四条腿 */
const dining_chair: Builder = (c) => {
  const { W, D, H, g } = c;
  const wood = M.wood(mainOf(c, "#8a5a34"));
  const seatM = mat(pick(["#7a3a3a", "#3a5a7a", "#4a5a3a", "#6a5a3a"], c.v), { roughness: 0.9 });
  const seatY = 0.45;
  g.add(B(c, W, 0.04, D * 0.9, wood, 0, seatY - 0.04, 0));
  g.add(B(c, W * 0.9, 0.04, D * 0.82, seatM, 0, seatY, 0));
  // 前腿
  for (const sx of [-1, 1]) g.add(B(c, 0.04, seatY - 0.04, 0.04, wood, sx * (W / 2 - 0.03), 0, D / 2 - 0.06));
  // 后腿（一直通到靠背顶）
  for (const sx of [-1, 1]) g.add(B(c, 0.04, H, 0.04, wood, sx * (W / 2 - 0.03), 0, -D / 2 + 0.05));
  // 靠背板条
  for (let i = 0; i < 2; i++) g.add(B(c, W - 0.06, 0.1, 0.03, wood, 0, seatY + 0.14 + i * 0.2, -D / 2 + 0.05));
  return {};
};

/** 卡座：靠背沙发（两侧）+ 桌面 */
const booth: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, pick(["#7a2f2f", "#2f4a7a", "#3a5a44", "#5a3a6a"], c.v));
  const fabric = mat(col, { roughness: 0.95 });
  const dark = mat(shade(col, 0.72), { roughness: 0.95 });
  const wood = M.wood("#7a5236");
  const benchW = 0.42;
  // 两端卡座（沿 Z 方向相对）
  for (const sz of [-1, 1]) {
    const z = sz * (D / 2 - benchW / 2);
    const backZ = sz * (D / 2 - 0.08);
    g.add(B(c, W, 0.3, benchW, dark, 0, 0.06, z));
    g.add(B(c, W - 0.06, 0.12, benchW - 0.06, fabric, 0, 0.36, z - sz * 0.02));
    g.add(B(c, W, H - 0.3, 0.16, fabric, 0, 0.3, backZ));
    g.add(B(c, W, 0.06, benchW, wood, 0, 0, z));
  }
  // 桌面 + 中柱
  g.add(B(c, W * 0.92, 0.05, D - benchW * 2 - 0.06, wood, 0, 0.7, 0));
  g.add(B(c, 0.1, 0.66, 0.1, M.darkMetal(), -W * 0.3, 0.04, 0));
  g.add(B(c, 0.1, 0.66, 0.1, M.darkMetal(), W * 0.3, 0.04, 0));
  g.add(B(c, W * 0.7, 0.04, 0.3, M.darkMetal(), 0, 0, 0));
  // 桌摆
  g.add(C(c, 0.03, 0.035, 0.1, M.white(), 0.06, 0.75, 0.04, 8));
  g.add(B(c, 0.12, 0.07, 0.09, mat(pick(["#c0392b", "#f2c230", "#2e7d4f", "#1f6fb2"], c.v), { roughness: 0.6 }), -0.08, 0.75, -0.02));
  return {};
};

/** 吧台：台面 + 柜体 + 脚踏杆 + 装饰条 */
const counter: Builder = (c) => {
  const { W, D, H, g } = c;
  const col = mainOf(c, "#5a3f2c");
  const body = M.wood(col);
  const topM = mat(shade(col, 1.25), { roughness: 0.45 });
  g.add(B(c, W, H - 0.06, D * 0.86, body, 0, 0, -D * 0.05));
  g.add(B(c, W + 0.06, 0.06, D, topM, 0, H - 0.06, 0));
  // 正面装饰条
  const slat = mat(shade(col, 0.75), { roughness: 0.7 });
  const n = Math.max(4, Math.round(W / 0.3));
  for (let i = 0; i < n; i++) g.add(B(c, 0.04, H * 0.7, 0.02, slat, -W / 2 + 0.1 + (i * (W - 0.2)) / (n - 1), 0.1, D * 0.38 + 0.01));
  // 脚踏杆
  g.add(B(c, W - 0.2, 0.04, 0.04, M.metal("#c9ced6"), 0, 0.18, D / 2 - 0.04));
  for (const sx of [-1, 0, 1]) g.add(B(c, 0.04, 0.04, 0.16, M.metal("#c9ced6"), sx * (W / 2 - 0.2), 0.18, D / 2 - 0.12));
  // 台面摆件：收银机 + 小费罐
  g.add(B(c, 0.3, 0.16, 0.26, M.black(), W * 0.3, H, 0));
  g.add(B(c, 0.24, 0.14, 0.02, glowMat("#8fd6ff", 0.8), W * 0.3, H + 0.16, -0.04));
  g.add(C(c, 0.05, 0.05, 0.12, M.glass("#bfe3f2"), -W * 0.3, H, 0.05, 10));
  return {};
};

/** 吧台凳：圆座 + 中柱 + 底盘 + 脚踏圈 */
const bar_stool: Builder = (c) => {
  const { H, g } = c;
  const steel = M.metal("#b9c0c9");
  const seat = mat(mainOf(c, pick(["#7a2f2f", "#3a3f47", "#8a5a34", "#2f4a7a"], c.v)), { roughness: 0.6 });
  g.add(C(c, 0.2, 0.22, 0.03, M.darkMetal(), 0, 0, 0, 14));
  g.add(C(c, 0.03, 0.03, H - 0.1, steel, 0, 0.03, 0, 8));
  g.add(C(c, 0.15, 0.15, 0.02, steel, 0, H * 0.36, 0, 14));
  g.add(C(c, 0.19, 0.17, 0.06, seat, 0, H - 0.06, 0, 16));
  g.add(C(c, 0.17, 0.19, 0.03, mat(shade(mainOf(c, "#7a2f2f"), 0.75), { roughness: 0.6 }), 0, H - 0.09, 0, 16));
  return {};
};

/** 菜单灯箱：灯箱 + 中文菜名贴图 + 吊架 */
const menu_board: Builder = (c) => {
  const { W, D, H, g } = c;
  const frame = M.wood(mainOf(c, "#3a2a1e"));
  const bw = W;
  const bh = bw * 0.62;
  const by = H - bh - 0.06;
  g.add(B(c, bw, bh, D, frame, 0, by, 0));
  const dishes: [string, string][] = [
    ["红烧牛肉面", "28"],
    ["宫保鸡丁饭", "24"],
    ["番茄鸡蛋盖饭", "18"],
    ["清炒时蔬", "15"],
    ["酸梅汤", "8"],
  ];
  const tex = canvasTexture("menu_board", 512, 320, (ctx, w, h) => {
    ctx.fillStyle = "#1c1410";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#ffcf7a";
    ctx.font = `700 40px ${FONT_STACK}`;
    ctx.textAlign = "center";
    ctx.fillText(pick(["今日菜单", "家常小馆", "招牌菜", "今日推荐"], c.v), w / 2, 40);
    ctx.strokeStyle = "#ffcf7a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(40, 70);
    ctx.lineTo(w - 40, 70);
    ctx.stroke();
    ctx.font = `600 30px ${FONT_STACK}`;
    dishes.forEach((d, i) => {
      const y = 110 + i * 44;
      ctx.fillStyle = "#fff3dc";
      ctx.textAlign = "left";
      ctx.fillText(d[0], 40, y);
      ctx.fillStyle = "#ffcf7a";
      ctx.textAlign = "right";
      ctx.fillText(`¥${d[1]}`, w - 40, y);
    });
  });
  g.add(P(c, bw - 0.1, bh - 0.1, texMat("menu_board", tex, { intensity: 1.05 }), 0, by + bh / 2, D / 2 + 0.006));
  // 吊架
  for (const sx of [-1, 1]) g.add(B(c, 0.03, 0.12, 0.03, M.darkMetal(), sx * (W / 2 - 0.15), H - 0.06, 0));
  return {};
};

/** 吊灯：吊线 + 灯罩 + 发光灯泡（原点仍在地面，灯体在 h 高度） */
const pendant_lamp: Builder = (c) => {
  const { H, g } = c;
  const shadeCol = mainOf(c, pick(["#c0392b", "#2b2e33", "#d8a31c", "#2e7d4f"], c.v));
  const shadeM = mat(shadeCol, { roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide });
  const topY = H;
  const shadeH = 0.24;
  // 吸顶盘 + 吊线
  g.add(C(c, 0.07, 0.07, 0.03, M.darkMetal(), 0, topY - 0.03, 0, 12));
  g.add(C(c, 0.008, 0.008, topY - shadeH - 0.05, M.black(), 0, shadeH + 0.05, 0, 6));
  // 灯罩（开口朝下的圆锥台）
  g.add(C(c, 0.06, 0.25, shadeH, shadeM, 0, topY - shadeH - 0.05 - shadeH, 0, 16));
  // 发光灯泡
  const bulb = S(c, 0.07, glowMat("#ffe2a8", 1.3), 0, topY - shadeH * 1.6 - 0.05, 0);
  g.add(bulb);
  return {};
};

/** 后厨门：门框 + 不锈钢门扇 + 推板 + 观察窗 */
const kitchen_door: Builder = (c) => {
  const { W, H, g } = c;
  const frame = M.metal(mainOf(c, "#8d939b"));
  const leaf = M.metal("#c9ced6");
  const t = 0.07;
  g.add(B(c, t, H, 0.14, frame, -W / 2 + t / 2, 0, 0));
  g.add(B(c, t, H, 0.14, frame, W / 2 - t / 2, 0, 0));
  g.add(B(c, W, t, 0.14, frame, 0, H - t, 0));
  const lw = W - t * 2;
  const lh = H - t;
  g.add(B(c, lw, lh, 0.05, leaf, 0, 0, 0));
  // 观察窗 + 防撞板 + 推板
  const win = B(c, lw * 0.4, lh * 0.2, 0.07, M.glass("#bfe3f2"), 0, lh * 0.62, 0);
  win.castShadow = false;
  g.add(win);
  g.add(B(c, lw * 0.96, 0.3, 0.06, M.metal("#9aa1ab"), 0, 0.04, 0));
  for (const sz of [-1, 1]) g.add(B(c, lw * 0.22, 0.3, 0.02, M.metal("#8d939b"), 0, lh * 0.42, sz * 0.036));
  return {};
};

/** 儿童椅：加高座 + 踏板 + 护栏 + 四条腿 */
const high_chair: Builder = (c) => {
  const { W, D, H, g } = c;
  const wood = M.wood(mainOf(c, "#c9a77a"));
  const seatY = 0.6;
  // 四条外撇腿
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = B(c, 0.04, seatY, 0.04, wood, sx * (W / 2 - 0.05), 0, sz * (D / 2 - 0.05));
      leg.rotation.z = -sx * 0.08;
      leg.rotation.x = sz * 0.08;
      g.add(leg);
    }
  }
  // 踏板横档
  g.add(B(c, W - 0.1, 0.03, 0.06, wood, 0, 0.24, D / 2 - 0.08));
  g.add(B(c, 0.03, 0.03, D - 0.14, wood, -W / 2 + 0.08, 0.24, 0));
  g.add(B(c, 0.03, 0.03, D - 0.14, wood, W / 2 - 0.08, 0.24, 0));
  // 座 + 靠背 + 护栏
  g.add(B(c, W * 0.8, 0.04, D * 0.72, wood, 0, seatY, 0));
  g.add(B(c, W * 0.8, H - seatY - 0.04, 0.04, wood, 0, seatY + 0.04, -D * 0.34));
  g.add(B(c, W * 0.84, 0.035, 0.035, wood, 0, seatY + 0.16, D * 0.34));
  for (const sx of [-1, 1]) g.add(B(c, 0.035, 0.035, D * 0.7, wood, sx * W * 0.4, seatY + 0.16, 0));
  // 坐垫
  g.add(B(c, W * 0.66, 0.03, D * 0.56, mat(pick(["#e86a8a", "#7ad0ff", "#f2c94c", "#9be7a8"], c.v), { roughness: 0.9 }), 0, seatY + 0.04, 0.02));
  return {};
};

/** 餐厅隔断屏风：木框 + 格栅 + 半透明面板 */
const partition: Builder = (c) => {
  const { W, D, H, g } = c;
  const wood = M.wood(mainOf(c, "#6b4a2e"));
  const n = 3;
  const pw = W / n;
  const base = 0.12;
  // 底座 + 顶框
  g.add(B(c, W, base, D + 0.06, wood));
  g.add(B(c, W, 0.06, D, wood, 0, H - 0.06, 0));
  for (let i = 0; i <= n; i++) {
    const x = -W / 2 + pw * i;
    g.add(B(c, 0.06, H - base - 0.06, D, wood, Math.max(-W / 2 + 0.03, Math.min(W / 2 - 0.03, x)), base, 0));
  }
  // 半透明面板 + 格栅
  const panelM = mat(pick(["#e8d9b8", "#bfe3f2", "#d8c8ae", "#c8e6c9"], c.v), { transparent: true, opacity: 0.55, roughness: 0.8, side: THREE.DoubleSide, depthWrite: false });
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + pw * (i + 0.5);
    const pane = B(c, pw - 0.08, H - base - 0.1, 0.015, panelM, x, base + 0.02, 0);
    pane.castShadow = false;
    pane.renderOrder = 2;
    g.add(pane);
    g.add(B(c, pw - 0.08, 0.04, D * 0.8, wood, x, H * 0.36, 0));
    g.add(B(c, pw - 0.08, 0.04, D * 0.8, wood, x, H * 0.68, 0));
  }
  return {};
};

/** 餐车：车架 + 两层托盘 + 轮子 + 推把 + 餐具 */
const service_cart: Builder = (c) => {
  const { W, D, H, g } = c;
  const steel = M.metal(mainOf(c, "#b9c0c9"));
  const wood = M.wood("#a5713f");
  const trayY = [0.28, 0.68];
  // 立柱
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(B(c, 0.03, H - 0.08, 0.03, steel, sx * (W / 2 - 0.04), 0.06, sz * (D / 2 - 0.04)));
  // 两层托盘
  for (const y of trayY) {
    g.add(B(c, W, 0.03, D, steel, 0, y, 0));
    g.add(B(c, W, 0.04, 0.02, steel, 0, y + 0.03, D / 2 - 0.01));
    g.add(B(c, W, 0.04, 0.02, steel, 0, y + 0.03, -D / 2 + 0.01));
  }
  // 推把
  g.add(B(c, 0.03, 0.03, D - 0.06, steel, W / 2 + 0.02, H - 0.03, 0));
  for (const sz of [-1, 1]) g.add(B(c, 0.08, 0.03, 0.03, steel, W / 2 - 0.02, H - 0.03, sz * (D / 2 - 0.06)));
  // 轮子
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(S(c, 0.05, M.rubber(), sx * (W / 2 - 0.08), 0.05, sz * (D / 2 - 0.08)));
  // 餐具：盘子 + 杯子 + 茶壶
  for (let i = 0; i < 3; i++) g.add(C(c, 0.1, 0.08, 0.02, M.white(), -W * 0.25 + i * 0.14, trayY[1] + 0.03, 0.02, 12));
  g.add(C(c, 0.035, 0.03, 0.09, M.white(), W * 0.22, trayY[1] + 0.03, -0.08, 8));
  g.add(C(c, 0.07, 0.06, 0.12, mat(pick(["#c0392b", "#2e7d4f", "#1f6fb2", "#d8a31c"], c.v), { roughness: 0.5 }), W * 0.05, trayY[0] + 0.03, 0, 12));
  g.add(B(c, W * 0.4, 0.08, D * 0.5, wood, -W * 0.15, trayY[0] + 0.03, 0));
  return {};
};

const RESTAURANT: Reg<
  | "table_round"
  | "table_long"
  | "dining_chair"
  | "booth"
  | "counter"
  | "bar_stool"
  | "menu_board"
  | "pendant_lamp"
  | "kitchen_door"
  | "high_chair"
  | "partition"
  | "service_cart"
> = {
  table_round,
  table_long,
  dining_chair,
  booth,
  counter,
  bar_stool,
  menu_board,
  pendant_lamp,
  kitchen_door,
  high_chair,
  partition,
  service_cart,
};

/* ===========================================================
   总注册表：PropKind 全覆盖（漏 kind 会在类型检查时报错）
   =========================================================== */

const BUILDERS: Record<PropKind, Builder> = {
  ...GENERIC,
  ...STREET,
  ...OFFICE,
  ...STATION,
  ...RESTAURANT,
};

