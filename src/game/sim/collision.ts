import type { Collider, Vec2 } from "../content/levelTypes";

/**
 * 2D（XZ 平面）碰撞与视线工具。
 * 角色是半径 r 的圆；道具是带旋转的有向包围盒（圆形的用 radius）。
 */

/** 把点转到盒子的局部坐标 */
function toLocal(c: Collider, x: number, z: number): [number, number] {
  const dx = x - c.x;
  const dz = z - c.z;
  const s = Math.sin(c.rot);
  const co = Math.cos(c.rot);
  // 盒子局部 +X = (cos, -sin)，局部 +Z = (sin, cos)（与 Three.js 绕 Y 轴旋转 rot 一致）
  return [dx * co - dz * s, dx * s + dz * co];
}

/**
 * 把圆（x,z,r）推出所有固体碰撞体。迭代 3 次以处理夹角。
 * 返回是否发生了碰撞。
 */
export function resolveCircle(colliders: Collider[], pos: Vec2, r: number): boolean {
  let hit = false;
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    for (const c of colliders) {
      if (!c.solid) continue;
      const [lx, lz] = toLocal(c, pos.x, pos.z);
      const isCircle = c.hw === c.hd && Math.abs(c.rot) < 1e-6 && c.hw <= 0.6 && (c as Collider & { round?: boolean }).round === true;
      if (isCircle) {
        const d = Math.hypot(lx, lz);
        const min = c.hw + r;
        if (d < min) {
          if (d < 1e-5) {
            pos.x += min;
          } else {
            const k = (min - d) / d;
            pos.x += lx * k * Math.cos(c.rot) + lz * k * Math.sin(c.rot);
            pos.z += -lx * k * Math.sin(c.rot) + lz * k * Math.cos(c.rot);
          }
          moved = true;
        }
        continue;
      }
      // 矩形：最近点
      const cx = Math.max(-c.hw, Math.min(c.hw, lx));
      const cz = Math.max(-c.hd, Math.min(c.hd, lz));
      let ox = lx - cx;
      let oz = lz - cz;
      let d = Math.hypot(ox, oz);
      if (d >= r) continue;
      if (d < 1e-5) {
        // 圆心在盒内：沿最短穿透轴推出
        const px = c.hw - Math.abs(lx);
        const pz = c.hd - Math.abs(lz);
        if (px < pz) {
          ox = Math.sign(lx) || 1;
          oz = 0;
          d = -px;
        } else {
          ox = 0;
          oz = Math.sign(lz) || 1;
          d = -pz;
        }
        const push = r - d;
        pos.x += ox * push * Math.cos(c.rot) + oz * push * Math.sin(c.rot);
        pos.z += -ox * push * Math.sin(c.rot) + oz * push * Math.cos(c.rot);
      } else {
        const push = (r - d) / d;
        pos.x += ox * push * Math.cos(c.rot) + oz * push * Math.sin(c.rot);
        pos.z += -ox * push * Math.sin(c.rot) + oz * push * Math.cos(c.rot);
      }
      moved = true;
    }
    if (!moved) break;
    hit = true;
  }
  return hit;
}

/** 点是否在任一固体碰撞体内 */
export function pointBlocked(colliders: Collider[], x: number, z: number, pad = 0): boolean {
  for (const c of colliders) {
    if (!c.solid) continue;
    const [lx, lz] = toLocal(c, x, z);
    if (Math.abs(lx) < c.hw + pad && Math.abs(lz) < c.hd + pad) return true;
  }
  return false;
}

/**
 * 线段是否被挡视线物体挡住（2D）。
 * eyeH 为观察者眼睛高度：比 eyeH 矮的道具（长椅、桌子）不算遮挡。
 */
export function sightBlocked(colliders: Collider[], ax: number, az: number, bx: number, bz: number, eyeH = 1.6): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  for (const c of colliders) {
    if (!c.blocksSight || c.h < eyeH) continue;
    const [lax, laz] = toLocal(c, ax, az);
    const [lbx, lbz] = toLocal(c, bx, bz);
    // slab 裁剪
    let t0 = 0;
    let t1 = 1;
    const ddx = lbx - lax;
    const ddz = lbz - laz;
    let ok = true;
    for (const [o, d, h] of [
      [lax, ddx, c.hw],
      [laz, ddz, c.hd],
    ] as [number, number, number][]) {
      if (Math.abs(d) < 1e-8) {
        if (Math.abs(o) > h) {
          ok = false;
          break;
        }
      } else {
        let ta = (-h - o) / d;
        let tb = (h - o) / d;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta);
        t1 = Math.min(t1, tb);
        if (t0 > t1) {
          ok = false;
          break;
        }
      }
    }
    if (ok) return true;
  }
  return false;
}

/**
 * 相机遮挡检测（3D 视线近似）：
 * 从 (ax, eyeH, az) 看向 (bx, targetH, bz)，连线上的高度线性变化；
 * 只要连线穿过某个实心道具、且穿过处的高度低于道具高度，就判为遮挡。
 * ignoreSight=true 的道具（玻璃）也算——它有金属框且会反光，挡镜头一样看不清。
 */
export function cameraBlocked(
  colliders: Collider[],
  ax: number,
  az: number,
  eyeH: number,
  bx: number,
  bz: number,
  targetH: number
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  for (const c of colliders) {
    if (!c.solid) continue;
    if (c.h < 0.3) continue; // 贴地装饰不算
    const [lax, laz] = toLocal(c, ax, az);
    const [lbx, lbz] = toLocal(c, bx, bz);
    let t0 = 0;
    let t1 = 1;
    const ddx = lbx - lax;
    const ddz = lbz - laz;
    let ok = true;
    for (const [o, d, h] of [
      [lax, ddx, c.hw + 0.15],
      [laz, ddz, c.hd + 0.15],
    ] as [number, number, number][]) {
      if (Math.abs(d) < 1e-8) {
        if (Math.abs(o) > h) {
          ok = false;
          break;
        }
      } else {
        let ta = (-h - o) / d;
        let tb = (h - o) / d;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta);
        t1 = Math.min(t1, tb);
        if (t0 > t1) {
          ok = false;
          break;
        }
      }
    }
    if (!ok) continue;
    // 连线在进入/离开处的高度都低于道具顶部才算被挡
    const hIn = eyeH + (targetH - eyeH) * t0;
    const hOut = eyeH + (targetH - eyeH) * t1;
    if (Math.min(hIn, hOut) < c.h) return true;
  }
  return false;
}

/** 相机位置是否落在某个实心道具内部（会穿模） */
export function insideSolid(colliders: Collider[], x: number, z: number, pad = 0.2): boolean {
  for (const c of colliders) {
    if (!c.solid) continue;
    const [lx, lz] = toLocal(c, x, z);
    if (Math.abs(lx) < c.hw + pad && Math.abs(lz) < c.hd + pad) return true;
  }
  return false;
}

/** 线段是否被任何固体挡住（用于寻路简化与射线拾取） */
export function segmentBlocked(colliders: Collider[], ax: number, az: number, bx: number, bz: number, pad = 0.25): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  for (const c of colliders) {
    if (!c.solid) continue;
    const [lax, laz] = toLocal(c, ax, az);
    const [lbx, lbz] = toLocal(c, bx, bz);
    const hw = c.hw + pad;
    const hd = c.hd + pad;
    let t0 = 0;
    let t1 = 1;
    const ddx = lbx - lax;
    const ddz = lbz - laz;
    let ok = true;
    for (const [o, d, h] of [
      [lax, ddx, hw],
      [laz, ddz, hd],
    ] as [number, number, number][]) {
      if (Math.abs(d) < 1e-8) {
        if (Math.abs(o) > h) {
          ok = false;
          break;
        }
      } else {
        let ta = (-h - o) / d;
        let tb = (h - o) / d;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta);
        t1 = Math.min(t1, tb);
        if (t0 > t1) {
          ok = false;
          break;
        }
      }
    }
    if (ok) return true;
  }
  return false;
}

/**
 * 简易寻路：把可行走区域栅格化后做 A*，返回路径点（世界坐标）。
 * 格子边长 cell（默认 0.5m）。找不到路时返回 null。
 */
export interface NavGrid {
  cell: number;
  minX: number;
  minZ: number;
  cols: number;
  rows: number;
  blocked: Uint8Array;
}

export function buildNavGrid(colliders: Collider[], bounds: { w: number; d: number }, cell = 0.5, agentR = 0.3): NavGrid {
  const minX = -bounds.w / 2;
  const minZ = -bounds.d / 2;
  const cols = Math.max(1, Math.ceil(bounds.w / cell));
  const rows = Math.max(1, Math.ceil(bounds.d / cell));
  const blocked = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = minX + (c + 0.5) * cell;
      const z = minZ + (r + 0.5) * cell;
      if (pointBlocked(colliders, x, z, agentR)) blocked[r * cols + c] = 1;
    }
  }
  return { cell, minX, minZ, cols, rows, blocked };
}

const DIRS: [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.414],
  [1, -1, 1.414],
  [-1, 1, 1.414],
  [-1, -1, 1.414],
];

export function findPath(grid: NavGrid, from: Vec2, to: Vec2, maxNodes = 6000): Vec2[] | null {
  const { cell, minX, minZ, cols, rows, blocked } = grid;
  const toCell = (x: number, z: number): [number, number] => [
    Math.max(0, Math.min(cols - 1, Math.floor((x - minX) / cell))),
    Math.max(0, Math.min(rows - 1, Math.floor((z - minZ) / cell))),
  ];
  const [sc, sr] = toCell(from.x, from.z);
  const [gc, gr] = toCell(to.x, to.z);
  const start = sr * cols + sc;
  const goal = gr * cols + gc;
  if (blocked[goal]) {
    // 目标格被挡：找最近的空格
    let best = -1;
    let bestD = Infinity;
    for (let r = Math.max(0, gr - 3); r <= Math.min(rows - 1, gr + 3); r++) {
      for (let c = Math.max(0, gc - 3); c <= Math.min(cols - 1, gc + 3); c++) {
        if (blocked[r * cols + c]) continue;
        const d = (r - gr) * (r - gr) + (c - gc) * (c - gc);
        if (d < bestD) {
          bestD = d;
          best = r * cols + c;
        }
      }
    }
    if (best < 0) return null;
    return findPath(grid, from, { x: minX + ((best % cols) + 0.5) * cell, z: minZ + (Math.floor(best / cols) + 0.5) * cell }, maxNodes);
  }
  if (start === goal) return [{ x: to.x, z: to.z }];

  const g = new Map<number, number>();
  const came = new Map<number, number>();
  const open: number[] = [start];
  const f = new Map<number, number>();
  const closed = new Set<number>();
  g.set(start, 0);
  f.set(start, Math.hypot(gc - sc, gr - sr));
  let nodes = 0;

  while (open.length > 0 && nodes++ < maxNodes) {
    // 取 f 最小
    let bi = 0;
    let bf = Infinity;
    for (let i = 0; i < open.length; i++) {
      const v = f.get(open[i]) ?? Infinity;
      if (v < bf) {
        bf = v;
        bi = i;
      }
    }
    const cur = open[bi];
    open[bi] = open[open.length - 1];
    open.pop();
    if (cur === goal) {
      const path: Vec2[] = [];
      let n = cur;
      while (n !== start) {
        const c = n % cols;
        const r = Math.floor(n / cols);
        path.push({ x: minX + (c + 0.5) * cell, z: minZ + (r + 0.5) * cell });
        n = came.get(n)!;
      }
      path.reverse();
      path[path.length - 1] = { x: to.x, z: to.z };
      return simplifyPath(grid, from, path);
    }
    closed.add(cur);
    const cc = cur % cols;
    const cr = Math.floor(cur / cols);
    for (const [dc, dr, cost] of DIRS) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const ni = nr * cols + nc;
      if (blocked[ni] || closed.has(ni)) continue;
      // 斜向移动不允许切角
      if (dc !== 0 && dr !== 0) {
        if (blocked[cr * cols + nc] || blocked[nr * cols + cc]) continue;
      }
      const ng = (g.get(cur) ?? Infinity) + cost;
      if (ng < (g.get(ni) ?? Infinity)) {
        g.set(ni, ng);
        came.set(ni, cur);
        f.set(ni, ng + Math.hypot(gc - nc, gr - nr));
        if (!open.includes(ni)) open.push(ni);
      }
    }
  }
  return null;
}

/** 去掉直线可达的中间点 */
function simplifyPath(grid: NavGrid, from: Vec2, path: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  let last = from;
  let i = 0;
  while (i < path.length) {
    let j = path.length - 1;
    for (; j > i; j--) {
      if (gridLineClear(grid, last, path[j])) break;
    }
    out.push(path[j]);
    last = path[j];
    i = j + 1;
  }
  return out;
}

function gridLineClear(grid: NavGrid, a: Vec2, b: Vec2): boolean {
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(1, Math.ceil(dist / (grid.cell * 0.5)));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    const c = Math.floor((x - grid.minX) / grid.cell);
    const r = Math.floor((z - grid.minZ) / grid.cell);
    if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return false;
    if (grid.blocked[r * grid.cols + c]) return false;
  }
  return true;
}

/** 射线与圆的最近交点参数 t（0..1），无交点返回 -1 */
export function rayCircle(ox: number, oz: number, dx: number, dz: number, cx: number, cz: number, r: number): number {
  const fx = cx - ox;
  const fz = cz - oz;
  const a = dx * dx + dz * dz;
  const b = -2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0 || a < 1e-9) return -1;
  const s = Math.sqrt(disc);
  const t1 = (-b - s) / (2 * a);
  const t2 = (-b + s) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  if (t2 >= 0 && t2 <= 1) return 0;
  return -1;
}

/** 射线是否先被固体挡住（返回挡住的 t，否则 1） */
export function raySolidT(colliders: Collider[], ox: number, oz: number, dx: number, dz: number): number {
  let best = 1;
  for (const c of colliders) {
    if (!c.solid) continue;
    const s = Math.sin(c.rot);
    const co = Math.cos(c.rot);
    const lox = (ox - c.x) * co - (oz - c.z) * s;
    const loz = (ox - c.x) * s + (oz - c.z) * co;
    const ldx = dx * co - dz * s;
    const ldz = dx * s + dz * co;
    let t0 = 0;
    let t1 = best;
    let ok = true;
    for (const [o, d, h] of [
      [lox, ldx, c.hw],
      [loz, ldz, c.hd],
    ] as [number, number, number][]) {
      if (Math.abs(d) < 1e-9) {
        if (Math.abs(o) > h) {
          ok = false;
          break;
        }
      } else {
        let ta = (-h - o) / d;
        let tb = (h - o) / d;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta);
        t1 = Math.min(t1, tb);
        if (t0 > t1) {
          ok = false;
          break;
        }
      }
    }
    if (ok && t0 < best) best = t0;
  }
  return best;
}

export function clampToBounds(pos: Vec2, bounds: { w: number; d: number }, r = 0.3): void {
  const hw = bounds.w / 2 - r;
  const hd = bounds.d / 2 - r;
  if (pos.x < -hw) pos.x = -hw;
  if (pos.x > hw) pos.x = hw;
  if (pos.z < -hd) pos.z = -hd;
  if (pos.z > hd) pos.z = hd;
}

export function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function lerpAngle(a: number, b: number, t: number): number {
  return a + angleDiff(b, a) * t;
}
