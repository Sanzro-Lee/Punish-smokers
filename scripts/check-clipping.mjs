/**
 * 穿模检测：静态分析关卡数据，找出道具之间的摆放重叠与嵌墙问题。
 * 用法：node scripts/check-clipping.mjs
 *
 * 源码用了无扩展名的 TS 导入，所以先用 esbuild 打包成临时 mjs 再执行。
 *
 * 判定规则：
 *   - 用 props.ts 的 SPECS 尺寸（含 def.w/d/h 覆盖与 rot），计算每个道具的占地与高度区间
 *   - 两个实心道具占地重叠、且高度区间也重叠 → 「互相穿插」
 *   - 道具与墙体重叠（除门/窗等本就嵌墙的装饰）→ 「嵌墙」
 *   - 组合件白名单：设计上就是成套的（如 工位隔板+椅子）
 */
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clipcheck-"));
const entry = path.join(tmpDir, "entry.mjs");
const bundle = path.join(tmpDir, "bundle.mjs");

fs.writeFileSync(
  entry,
  `export { getPropSpec } from ${JSON.stringify(path.join(root, "src/render/objects/props.ts"))};
export { LEVELS } from ${JSON.stringify(path.join(root, "src/game/content/levels.ts"))};
`
);

const esbuild = path.join(root, "node_modules", "esbuild", "bin", "esbuild");
execFileSync(process.execPath, [esbuild, entry, "--bundle", "--format=esm", "--platform=node", `--outfile=${bundle}`], { stdio: "inherit" });
const mod = await import(pathToFileURL(bundle).href);
const { getPropSpec, LEVELS } = mod;

/** 设计上允许重叠的组合（低 → 高）：前者是后者的组成部分或贴身摆放 */
const ALLOWED_PAIRS = new Set([
  // —— 工位组合 ——
  "cubicle|office_chair",
  "cubicle|desk",
  "cubicle|bin",
  "desk|office_chair",
  // —— 墙体与其上的装饰（门、灯箱、白板、雨棚等本就贴墙或嵌墙）——
  "wall|door",
  "wall|kitchen_door",
  "wall|whiteboard",
  "wall|menu_board",
  "wall|ceiling_light",
  "wall|pendant_lamp",
  "wall|awning",
  "wall|departure_board",
  "wall|station_clock",
  "wall|shop_front",
  "wall|partition",
  "wall|pillar",
  "wall|cabinet",
  "wall|vending",
  "wall|dumpster",
  "wall|planter",
  "wall|tree",
  "wall|lamp",
  "wall|rail",
  "wall|fence",
  "wall|glass_wall",
  "wall|plant",
  "wall|sofa",
  "wall|coffee_table",
  "wall|water_cooler",
  "wall|booth",
  "wall|counter",
  "wall|bar_stool",
  "wall|table_long",
  "wall|table_round",
  "wall|dining_chair",
  "wall|service_cart",
  "wall|high_chair",
  "wall|luggage",
  "wall|ticket_machine",
  "wall|vending_station",
  "wall|platform_bench",
  "wall|bin",
  "wall|bench",
  "wall|sign",
  "wall|hydrant",
  "wall|mailbox",
  "wall|bike",
  "wall|bollard",
  "wall|manhole",
  "wall|crosswalk",
  "wall|track",
  "wall|train",
  "wall|bus",
  "wall|parked_car",
  "wall|shelter",
  "wall|stop_sign",
  "wall|platform_canopy",
  // —— 墙体之间在转角相接 ——
  "wall|wall",
  // —— 雨棚挂在店铺上 ——
  "shop_front|awning",
  // —— 站台雨棚与其下的设施 ——
  "platform_canopy|pillar",
  "platform_canopy|platform_bench",
  "platform_canopy|departure_board",
  "platform_canopy|station_clock",
  "platform_canopy|lamp",
  "platform_canopy|ticket_machine",
  "platform_canopy|vending_station",
  "platform_canopy|luggage",
  "platform_canopy|bin",
  "platform_canopy|rail",
  "platform_canopy|track",
  "platform_canopy|train",
  "platform_canopy|sign",
  "platform_canopy|hydrant",
  "platform_canopy|mailbox",
  // —— 候车亭与其下设施 ——
  "shelter|bench",
  "shelter|stop_sign",
  "shelter|bin",
  "shelter|lamp",
  "shelter|tree",
  "shelter|rail",
  // —— 餐桌椅组合 ——
  "table_round|dining_chair",
  "table_long|dining_chair",
  "booth|dining_chair",
  "counter|bar_stool",
  "sofa|coffee_table",
  "high_chair|dining_chair",
  "high_chair|table_round",
  "service_cart|dining_chair",
  "service_cart|table_round",
  "partition|dining_chair",
  "partition|table_round",
  "partition|table_long",
  "partition|booth",
  "partition|plant",
  "partition|service_cart",
  "glass_wall|table_long",
  "glass_wall|office_chair",
  "table_long|office_chair",
  // —— 护栏/路桩与其后的车道设施 ——
  "rail|bollard",
  "rail|tree",
  "rail|lamp",
  "rail|bench",
  "rail|bus",
  "rail|stop_sign",
  "rail|shelter",
  "rail|bin",
  "rail|vending",
  "rail|parked_car",
  "rail|crosswalk",
  "rail|manhole",
  "rail|sign",
  "rail|hydrant",
  "rail|mailbox",
  "rail|track",
  "rail|train",
  "bollard|crosswalk",
  "bollard|manhole",
  "bollard|bus",
  "bollard|parked_car",
  "bus|parked_car",
  "bus|crosswalk",
  "bus|track",
  "parked_car|crosswalk",
  "train|track",
  "train|platform_canopy",
  "track|platform_canopy",
  // —— 行道树与街道家具（树冠会罩住下面的小物件）——
  "tree|bench",
  "tree|lamp",
  "tree|bin",
  "tree|vending",
  "tree|planter",
  "tree|sign",
  "tree|hydrant",
  "tree|mailbox",
  "tree|bollard",
  "tree|rail",
  "tree|manhole",
  "tree|crosswalk",
  "tree|bike",
  "bench|bin",
  "bench|vending",
  "bench|stop_sign",
  "bench|shelter",
  "bench|lamp",
  "bench|planter",
  "bench|sign",
  "bench|tree",
  "bin|vending",
  "bin|stop_sign",
  "bin|lamp",
  "bin|sign",
  "bin|bike",
  "bin|dumpster",
  "bin|planter",
  "lamp|bench",
  "lamp|bin",
  "lamp|vending",
  "lamp|shelter",
  "lamp|stop_sign",
  "lamp|sign",
  "lamp|hydrant",
  "lamp|mailbox",
  "lamp|bollard",
  "lamp|manhole",
  "lamp|crosswalk",
  "lamp|parked_car",
  "lamp|bus",
  "lamp|rail",
  "lamp|tree",
  "lamp|planter",
  "lamp|bike",
  "manhole|crosswalk",
  "manhole|rail",
  "manhole|bollard",
  "manhole|planter",
  "sign|hydrant",
  "sign|mailbox",
  "sign|bin",
  "sign|bench",
  "sign|tree",
  "sign|rail",
  "sign|bollard",
  "sign|planter",
  "hydrant|mailbox",
  "hydrant|bike",
  "hydrant|bin",
  "mailbox|bike",
  "bike|bike",
  "bike|dumpster",
  "bike|vending",
  "dumpster|vending",
  "dumpster|planter",
  "planter|bench",
  "planter|tree",
  "planter|lamp",
  "planter|bin",
  // —— 办公室靠墙家具 ——
  "cabinet|printer",
  "cabinet|cabinet",
  "cabinet|plant",
  "printer|plant",
  "plant|sofa",
  "plant|water_cooler",
  "plant|plant",
  "water_cooler|sofa",
  "sofa|sofa",
  // —— 站台设施 ——
  "luggage|platform_bench",
  "luggage|pillar",
  "luggage|bin",
  "ticket_machine|pillar",
  "vending_station|pillar",
  "station_clock|pillar",
  "station_clock|departure_board",
  "departure_board|pillar",
  "pillar|pillar",
  "pillar|platform_bench",
  "pillar|bin",
  "pillar|lamp",
  "pillar|sign",
]);

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
/** 白名单条目统一成排序后的键，避免手写顺序不一致导致失效 */
const ALLOWED = new Set([...ALLOWED_PAIRS].map((p) => { const [a, b] = p.split("|"); return pairKey(a, b); }));

/** 道具的占地盒（中心、半宽、半深、旋转）与高度 */
function boxOf(def, idx) {
  const spec = getPropSpec(def.kind);
  const w = def.w ?? spec.w;
  const d = def.d ?? spec.d;
  const h = def.h ?? spec.h;
  const rot = def.rot ?? 0;
  return {
    hw: w / 2,
    hd: d / 2,
    h,
    rot,
    x: def.x,
    z: def.z,
    radius: spec.radius && def.w === undefined && def.d === undefined ? spec.radius : null,
    solid: spec.solid,
    kind: def.kind,
    idx,
  };
}

/** 两个有向矩形是否重叠（分离轴定理），返回重叠深度（>0 表示重叠） */
function overlapDepth(a, b) {
  if (a.radius && b.radius) {
    const dist = Math.hypot(a.x - b.x, a.z - b.z);
    return a.radius + b.radius - dist;
  }
  const axes = [];
  for (const r of [a, b]) {
    const c = Math.cos(r.rot);
    const s = Math.sin(r.rot);
    axes.push([c, -s], [s, c]);
  }
  let minOverlap = Infinity;
  const corners = (r) => {
    const c = Math.cos(r.rot);
    const s = Math.sin(r.rot);
    const pts = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const lx = sx * r.hw;
      const lz = sz * r.hd;
      pts.push([r.x + lx * c + lz * s, r.z - lx * s + lz * c]);
    }
    return pts;
  };
  const ca = corners(a);
  const cb = corners(b);
  for (const [ax, az] of axes) {
    let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity;
    for (const [px, pz] of ca) {
      const p = px * ax + pz * az;
      aMin = Math.min(aMin, p);
      aMax = Math.max(aMax, p);
    }
    for (const [px, pz] of cb) {
      const p = px * ax + pz * az;
      bMin = Math.min(bMin, p);
      bMax = Math.max(bMax, p);
    }
    const ov = Math.min(aMax, bMax) - Math.max(aMin, bMin);
    if (ov <= 0) return 0;
    minOverlap = Math.min(minOverlap, ov);
  }
  return minOverlap;
}

let total = 0;
for (const lv of LEVELS) {
  const boxes = lv.props.map((p, i) => boxOf(p, i));
  const issues = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      // 纯装饰（不占地面）与贴地装饰不算
      if (!a.solid || !b.solid) continue;
      if (a.h < 0.05 || b.h < 0.05) continue;
      if (ALLOWED.has(pairKey(a.kind, b.kind))) continue;
      const ov = overlapDepth(a, b);
      if (ov > 0.02) {
        issues.push({
          type: "互相穿插",
          a: `${a.kind}@(${a.x},${a.z})`,
          b: `${b.kind}@(${b.x},${b.z})`,
          depth: +ov.toFixed(2),
        });
      }
    }
  }
  // 嵌墙：道具落在墙体范围内
  const walls = boxes.filter((b) => b.kind === "wall");
  for (const b of boxes) {
    if (b.kind === "wall") continue;
    if (ALLOWED.has(pairKey("wall", b.kind))) continue;
    for (const w of walls) {
      const ov = overlapDepth(b, w);
      if (ov > 0.05) {
        issues.push({ type: "嵌墙", a: `${b.kind}@(${b.x},${b.z})`, b: `wall@(${w.x},${w.z})`, depth: +ov.toFixed(2) });
      }
    }
  }
  // 场地外：只看中心点是否落在场地内（边界装饰本就该压在边界上）
  const hw = lv.bounds.w / 2;
  const hd = lv.bounds.d / 2;
  for (const b of boxes) {
    if (b.x < -hw - 0.05 || b.x > hw + 0.05 || b.z < -hd - 0.05 || b.z > hd + 0.05) {
      issues.push({ type: "超出场地", a: `${b.kind}@(${b.x},${b.z})`, b: `bounds ${lv.bounds.w}×${lv.bounds.d}`, depth: 0 });
    }
  }
  total += issues.length;
  console.log(`\n== ${lv.id} 「${lv.name}」 道具 ${lv.props.length} 个 ==`);
  if (issues.length === 0) {
    console.log("  ✅ 无穿模");
  } else {
    for (const it of issues) console.log(`  ❌ ${it.type}：${it.a} × ${it.b}（重叠 ${it.depth}m）`);
  }
}
console.log(`\n总计 ${total} 处问题`);
if (total > 0) process.exitCode = 1;
