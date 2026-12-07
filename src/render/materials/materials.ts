import * as THREE from "three";

/** 画质档位 */
export type RenderQuality = "low" | "medium" | "high";

export interface MatOptions {
  roughness?: number;
  metalness?: number;
  emissive?: string | number;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  /** 纹理（颜色贴图） */
  map?: THREE.Texture;
  /** 是否用更便宜的 Lambert 材质（默认 true） */
  cheap?: boolean;
  /** 是否受雾影响（默认 true） */
  fog?: boolean;
  /** 深度写入（透明物体可关） */
  depthWrite?: boolean;
  /** 平面着色 */
  flatShading?: boolean;
}

const cache = new Map<string, THREE.Material>();

/**
 * 取材质（按参数缓存复用，减少 draw call 与内存）。
 * 默认使用 MeshLambertMaterial；需要高光/金属感时传 cheap:false。
 */
export function mat(color: string | number, opts: MatOptions = {}): THREE.Material {
  const key = JSON.stringify({ c: color, o: opts });
  const hit = cache.get(key);
  if (hit) return hit;
  const params: THREE.MeshLambertMaterialParameters & THREE.MeshStandardMaterialParameters = {
    color: new THREE.Color(color),
    side: opts.side ?? THREE.FrontSide,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    fog: opts.fog ?? true,
    depthWrite: opts.depthWrite ?? true,
    flatShading: opts.flatShading ?? false,
  };
  if (opts.map) params.map = opts.map;
  if (opts.emissive !== undefined) {
    params.emissive = new THREE.Color(opts.emissive);
    params.emissiveIntensity = opts.emissiveIntensity ?? 1;
  }
  let m: THREE.Material;
  if (opts.cheap === false) {
    params.roughness = opts.roughness ?? 0.7;
    params.metalness = opts.metalness ?? 0;
    m = new THREE.MeshStandardMaterial(params);
  } else {
    m = new THREE.MeshLambertMaterial(params);
  }
  cache.set(key, m);
  return m;
}

/** 发光材质（灯箱、屏幕、指示灯），不受光照影响 */
export function glowMat(color: string | number, intensity = 1, opts: { transparent?: boolean; opacity?: number; side?: THREE.Side } = {}): THREE.Material {
  const key = JSON.stringify({ g: color, i: intensity, o: opts });
  const hit = cache.get(key);
  if (hit) return hit;
  const c = new THREE.Color(color).multiplyScalar(intensity);
  const m = new THREE.MeshBasicMaterial({
    color: c,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    fog: false,
  });
  cache.set(key, m);
  return m;
}

const texCache = new Map<string, THREE.CanvasTexture>();

/**
 * 用 Canvas 2D 画一张贴图（文字招牌、条纹、屏幕内容等），按 key 缓存。
 * draw 收到 ctx 与画布宽高。文字统一用系统中文字体栈。
 */
export const FONT_STACK =
  '"PingFang SC","Microsoft YaHei","Noto Sans SC","Source Han Sans SC","WenQuanYi Micro Hei",sans-serif';

export function canvasTexture(
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  opts: { repeat?: [number, number]; srgb?: boolean } = {}
): THREE.CanvasTexture {
  const ck = `${key}|${w}x${h}|${opts.repeat?.join(",") ?? ""}`;
  const hit = texCache.get(ck);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.textBaseline = "middle";
    draw(ctx, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (opts.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  texCache.set(ck, tex);
  return tex;
}

/** 常用：纯色底 + 居中文字的招牌贴图 */
export function textTexture(
  key: string,
  text: string,
  opts: { w?: number; h?: number; bg?: string; fg?: string; font?: number; weight?: string; border?: string } = {}
): THREE.CanvasTexture {
  const w = opts.w ?? 512;
  const h = opts.h ?? 128;
  return canvasTexture(key, w, h, (ctx) => {
    ctx.fillStyle = opts.bg ?? "#1c1f24";
    ctx.fillRect(0, 0, w, h);
    if (opts.border) {
      ctx.strokeStyle = opts.border;
      ctx.lineWidth = Math.max(4, h * 0.06);
      ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth);
    }
    ctx.fillStyle = opts.fg ?? "#ffffff";
    let size = opts.font ?? Math.floor(h * 0.55);
    ctx.font = `${opts.weight ?? "700"} ${size}px ${FONT_STACK}`;
    const m = ctx.measureText(text);
    if (m.width > w * 0.9) {
      size = Math.floor((size * w * 0.9) / m.width);
      ctx.font = `${opts.weight ?? "700"} ${size}px ${FONT_STACK}`;
    }
    ctx.textAlign = "center";
    ctx.fillText(text, w / 2, h / 2 + size * 0.04);
  });
}

/** 几何体缓存（按参数复用） */
const geoCache = new Map<string, THREE.BufferGeometry>();

export function boxGeo(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = `b|${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    geoCache.set(key, g);
  }
  return g;
}

export function cylGeo(rTop: number, rBottom: number, h: number, seg = 12, open = false): THREE.BufferGeometry {
  const key = `c|${rTop.toFixed(3)}|${rBottom.toFixed(3)}|${h.toFixed(3)}|${seg}|${open}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(rTop, rBottom, h, seg, 1, open);
    geoCache.set(key, g);
  }
  return g;
}

export function sphereGeo(r: number, ws = 12, hs = 8): THREE.BufferGeometry {
  const key = `s|${r.toFixed(3)}|${ws}|${hs}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.SphereGeometry(r, ws, hs);
    geoCache.set(key, g);
  }
  return g;
}

/** 便捷：创建盒子网格，y 为底面高度（默认落在地面） */
export function box(
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  opts: { cast?: boolean; receive?: boolean } = {}
): THREE.Mesh {
  const m = new THREE.Mesh(boxGeo(w, h, d), material);
  m.position.set(x, y + h / 2, z);
  m.castShadow = opts.cast ?? false;
  m.receiveShadow = opts.receive ?? false;
  return m;
}

/** 便捷：创建圆柱网格，y 为底面高度 */
export function cyl(
  rTop: number,
  rBottom: number,
  h: number,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  seg = 12,
  opts: { cast?: boolean; receive?: boolean } = {}
): THREE.Mesh {
  const m = new THREE.Mesh(cylGeo(rTop, rBottom, h, seg), material);
  m.position.set(x, y + h / 2, z);
  m.castShadow = opts.cast ?? false;
  m.receiveShadow = opts.receive ?? false;
  return m;
}

/** 释放全部缓存的材质/贴图/几何体（切换关卡或退出时调用） */
export function disposeShared(): void {
  for (const m of cache.values()) m.dispose();
  cache.clear();
  for (const t of texCache.values()) t.dispose();
  texCache.clear();
  for (const g of geoCache.values()) g.dispose();
  geoCache.clear();
}

export const SHADOW_QUALITY: Record<RenderQuality, { mapSize: number; enabled: boolean }> = {
  low: { mapSize: 1024, enabled: false },
  medium: { mapSize: 2048, enabled: true },
  high: { mapSize: 4096, enabled: true },
};
