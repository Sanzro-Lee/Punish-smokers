import * as THREE from "three";
import type { Collider, LevelDef, LevelTheme } from "../../game/content/levelTypes";
import { canvasTexture, glowMat, mat, SHADOW_QUALITY, type RenderQuality } from "../materials/materials";
import { buildColliders, buildProp } from "./props";
import type { PropEnv } from "./propsContract";

/**
 * 关卡场景组装：地面、天空穹顶、灯光 + 全部道具 + 碰撞体。
 * 渲染层只负责「长什么样」，规则数据（LevelDef）由游戏层持有。
 */

export interface LevelScene {
  /** 要挂到 scene 里的根节点 */
  root: THREE.Group;
  /** 所有道具的 Collider */
  colliders: Collider[];
  /** 每帧调用，推进道具动画 */
  update(dt: number, t: number, eventProgress: number, eventFired: boolean): void;
  /** 灯光配置（供外部设置阴影） */
  sun: THREE.DirectionalLight;
  dispose(): void;
}

interface ThemeConfig {
  skyTop: string;
  skyBottom: string;
  horizon: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  ground: string;
  groundAlt: string;
  groundPattern: "tiles" | "carpet" | "platform" | "wood" | "asphalt";
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sunColor: string;
  sunIntensity: number;
  sunDir: [number, number, number];
  interior: boolean;
  /** 室内天花板高度；室外为 0 */
  ceiling: number;
  /** 额外的点光源（路灯/吊灯），数量有限 */
  lamps: { color: string; intensity: number; distance: number }[];
  exposure: number;
}

const THEMES: Record<LevelTheme, ThemeConfig> = {
  bus_stop_day: {
    skyTop: "#4a90d9",
    skyBottom: "#cfe6f5",
    horizon: "#e8f1f5",
    fogColor: "#dfe9f0",
    fogNear: 40,
    fogFar: 140,
    ground: "#b9b4aa",
    groundAlt: "#a9a398",
    groundPattern: "tiles",
    hemiSky: "#dbeeff",
    hemiGround: "#8a8478",
    hemiIntensity: 1.05,
    sunColor: "#fff3d6",
    sunIntensity: 2.1,
    sunDir: [0.45, 0.8, 0.35],
    interior: false,
    ceiling: 0,
    lamps: [],
    exposure: 1.0,
  },
  office: {
    skyTop: "#9fc7e8",
    skyBottom: "#e6f0f6",
    horizon: "#ffffff",
    fogColor: "#e9edf0",
    fogNear: 30,
    fogFar: 90,
    ground: "#6f7f8f",
    groundAlt: "#66768a",
    groundPattern: "carpet",
    hemiSky: "#ffffff",
    hemiGround: "#8b8f96",
    hemiIntensity: 1.25,
    sunColor: "#fff6e0",
    sunIntensity: 1.5,
    sunDir: [0.3, 0.9, 0.2],
    interior: true,
    ceiling: 3.2,
    lamps: [
      { color: "#ffffff", intensity: 14, distance: 12 },
      { color: "#ffffff", intensity: 14, distance: 12 },
      { color: "#fff4e0", intensity: 12, distance: 12 },
    ],
    exposure: 1.05,
  },
  station_platform: {
    skyTop: "#3b3a6b",
    skyBottom: "#f2a65a",
    horizon: "#ffd9a0",
    fogColor: "#c9a184",
    fogNear: 30,
    fogFar: 120,
    ground: "#8f8a84",
    groundAlt: "#7d7872",
    groundPattern: "platform",
    hemiSky: "#ffc9a0",
    hemiGround: "#5b5560",
    hemiIntensity: 0.95,
    sunColor: "#ffb070",
    sunIntensity: 1.7,
    sunDir: [-0.6, 0.35, 0.5],
    interior: false,
    ceiling: 0,
    lamps: [{ color: "#ffe2b0", intensity: 18, distance: 14 }],
    exposure: 1.0,
  },
  restaurant: {
    skyTop: "#1a1420",
    skyBottom: "#3a2a2a",
    horizon: "#4a3030",
    fogColor: "#2a1f1f",
    fogNear: 18,
    fogFar: 60,
    ground: "#7a5236",
    groundAlt: "#6a452c",
    groundPattern: "wood",
    hemiSky: "#ffd9b0",
    hemiGround: "#5a4234",
    hemiIntensity: 1.15,
    sunColor: "#ffcf9a",
    sunIntensity: 1.0,
    sunDir: [0.2, 0.9, 0.3],
    interior: true,
    ceiling: 3.4,
    lamps: [
      { color: "#ffb866", intensity: 30, distance: 11 },
      { color: "#ffb866", intensity: 30, distance: 11 },
      { color: "#ff9a4a", intensity: 26, distance: 11 },
      { color: "#ffb866", intensity: 26, distance: 11 },
    ],
    exposure: 1.1,
  },
  sidewalk_night: {
    skyTop: "#070b1a",
    skyBottom: "#1a2140",
    horizon: "#2a2f55",
    fogColor: "#141a30",
    fogNear: 22,
    fogFar: 95,
    ground: "#4a4c52",
    groundAlt: "#3f4147",
    groundPattern: "asphalt",
    hemiSky: "#6a7ac0",
    hemiGround: "#2a2a36",
    hemiIntensity: 1.15,
    sunColor: "#9fb4ff",
    sunIntensity: 0.9,
    sunDir: [-0.3, 0.8, -0.4],
    interior: false,
    ceiling: 0,
    lamps: [
      { color: "#ffcf8a", intensity: 42, distance: 16 },
      { color: "#ffcf8a", intensity: 42, distance: 16 },
      { color: "#ff8ab0", intensity: 34, distance: 14 },
      { color: "#7ad0ff", intensity: 34, distance: 14 },
      { color: "#ffcf8a", intensity: 40, distance: 16 },
    ],
    exposure: 1.15,
  },
};

function drawGroundPattern(cfg: ThemeConfig, size = 512): THREE.CanvasTexture {
  return canvasTexture(
    `ground:${cfg.groundPattern}:${cfg.ground}:${cfg.groundAlt}`,
    size,
    size,
    (ctx, w, h) => {
      ctx.fillStyle = cfg.ground;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = cfg.groundAlt;
      ctx.fillStyle = cfg.groundAlt;
      switch (cfg.groundPattern) {
        case "tiles": {
          ctx.lineWidth = 3;
          const n = 4;
          for (let i = 0; i <= n; i++) {
            ctx.beginPath();
            ctx.moveTo((i * w) / n, 0);
            ctx.lineTo((i * w) / n, h);
            ctx.moveTo(0, (i * h) / n);
            ctx.lineTo(w, (i * h) / n);
            ctx.stroke();
          }
          // 砖块明暗变化
          for (let i = 0; i < n; i++) {
            for (let j = 0; j < n; j++) {
              if ((i + j) % 2 === 0) {
                ctx.globalAlpha = 0.12;
                ctx.fillRect((i * w) / n, (j * h) / n, w / n, h / n);
              }
            }
          }
          ctx.globalAlpha = 1;
          break;
        }
        case "carpet": {
          // 细密噪点
          for (let i = 0; i < 2600; i++) {
            ctx.globalAlpha = 0.18;
            ctx.fillRect((i * 73) % w, (i * 137) % h, 2, 2);
          }
          ctx.globalAlpha = 1;
          break;
        }
        case "platform": {
          ctx.lineWidth = 2;
          const n = 8;
          for (let i = 0; i <= n; i++) {
            ctx.beginPath();
            ctx.moveTo((i * w) / n, 0);
            ctx.lineTo((i * w) / n, h);
            ctx.stroke();
          }
          // 黄色盲道条
          ctx.fillStyle = "#d9b23a";
          ctx.fillRect(0, h * 0.46, w, h * 0.08);
          ctx.fillStyle = cfg.groundAlt;
          for (let i = 0; i < 16; i++) ctx.fillRect((i * w) / 16 + 4, h * 0.47, 6, h * 0.06);
          break;
        }
        case "wood": {
          ctx.lineWidth = 2;
          const n = 8;
          for (let i = 0; i < n; i++) {
            ctx.globalAlpha = 0.25 + ((i * 7) % 5) * 0.05;
            ctx.fillRect(0, (i * h) / n, w, h / n);
          }
          ctx.globalAlpha = 1;
          for (let i = 0; i <= n; i++) {
            ctx.beginPath();
            ctx.moveTo(0, (i * h) / n);
            ctx.lineTo(w, (i * h) / n);
            ctx.stroke();
          }
          break;
        }
        case "asphalt": {
          for (let i = 0; i < 3200; i++) {
            ctx.globalAlpha = 0.22;
            ctx.fillRect((i * 97) % w, (i * 53) % h, 2, 2);
          }
          ctx.globalAlpha = 1;
          break;
        }
      }
    },
    { repeat: [1, 1] }
  );
}

function buildSky(cfg: ThemeConfig): THREE.Mesh {
  const tex = canvasTexture(`sky:${cfg.skyTop}:${cfg.skyBottom}:${cfg.horizon}`, 16, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, cfg.skyTop);
    g.addColorStop(0.55, cfg.skyBottom);
    g.addColorStop(0.75, cfg.horizon);
    g.addColorStop(1, cfg.horizon);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(180, 24, 16),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false })
  );
  m.renderOrder = -10;
  m.name = "sky";
  return m;
}

export function buildLevelScene(level: LevelDef, quality: RenderQuality): LevelScene {
  const cfg = THEMES[level.theme];
  const root = new THREE.Group();
  root.name = `level:${level.id}`;
  const disposables: { dispose(): void }[] = [];
  const updaters: ((env: PropEnv) => void)[] = [];

  // ---- 天空 ----
  const sky = buildSky(cfg);
  root.add(sky);
  disposables.push(sky.geometry, sky.material as THREE.Material);

  // ---- 地面 ----
  const gw = level.bounds.w + 4;
  const gd = level.bounds.d + 4;
  const groundTex = drawGroundPattern(cfg);
  const rep = cfg.groundPattern === "tiles" ? 1.5 : cfg.groundPattern === "wood" ? 2.5 : 1.2;
  const tex = groundTex.clone();
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(gw / rep, gd / rep);
  tex.needsUpdate = true;
  disposables.push(tex);
  const groundMat = new THREE.MeshLambertMaterial({ map: tex });
  disposables.push(groundMat);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(gw, gd), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = "ground";
  root.add(ground);
  disposables.push(ground.geometry);

  // 外圈延伸地面（避免露空）
  const outer = new THREE.Mesh(
    new THREE.PlaneGeometry(320, 320),
    new THREE.MeshLambertMaterial({ color: cfg.interior ? cfg.ground : cfg.fogColor })
  );
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.03;
  outer.name = "outer-ground";
  root.add(outer);
  disposables.push(outer.geometry, outer.material as THREE.Material);

  // ---- 室内：天花板 ----
  if (cfg.interior && cfg.ceiling > 0) {
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(gw, gd),
      new THREE.MeshLambertMaterial({ color: level.theme === "restaurant" ? "#3a2a22" : "#f2f2ee" })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = cfg.ceiling;
    ceil.name = "ceiling";
    root.add(ceil);
    disposables.push(ceil.geometry, ceil.material as THREE.Material);
  }

  // ---- 灯光 ----
  const hemi = new THREE.HemisphereLight(cfg.hemiSky, cfg.hemiGround, cfg.hemiIntensity);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(cfg.sunColor, cfg.sunIntensity);
  const d = cfg.sunDir;
  sun.position.set(d[0] * 30, d[1] * 30, d[2] * 30);
  sun.target.position.set(0, 0, 0);
  root.add(sun);
  root.add(sun.target);
  const sq = SHADOW_QUALITY[quality];
  sun.castShadow = sq.enabled;
  if (sq.enabled) {
    sun.shadow.mapSize.set(sq.mapSize, sq.mapSize);
    const ext = Math.max(level.bounds.w, level.bounds.d) * 0.62;
    const cam = sun.shadow.camera;
    cam.left = -ext;
    cam.right = ext;
    cam.top = ext;
    cam.bottom = -ext;
    cam.near = 1;
    cam.far = 80;
    cam.updateProjectionMatrix();
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
  }

  // 主题点光源（室内灯/路灯），均匀分布在场地
  const lampCount = cfg.lamps.length;
  for (let i = 0; i < lampCount; i++) {
    const l = cfg.lamps[i];
    const pl = new THREE.PointLight(l.color, l.intensity, l.distance, 1.6);
    const fx = lampCount === 1 ? 0 : (i / (lampCount - 1) - 0.5) * level.bounds.w * 0.8;
    const fz = ((i % 2) - 0.5) * level.bounds.d * 0.5;
    pl.position.set(fx, cfg.interior ? cfg.ceiling - 0.4 : 4.2, fz);
    root.add(pl);
  }

  // ---- 道具 ----
  const propsRoot = new THREE.Group();
  propsRoot.name = "props";
  root.add(propsRoot);
  level.props.forEach((def, i) => {
    let built: ReturnType<typeof buildProp>;
    try {
      built = buildProp(def, quality);
    } catch (err) {
      console.error("[scene] buildProp failed", def.kind, err);
      return;
    }
    built.object.position.set(def.x, 0, def.z);
    built.object.rotation.y = def.rot ?? 0;
    built.object.name = `prop:${def.kind}:${i}`;
    propsRoot.add(built.object);
    if (built.update) updaters.push(built.update);
  });

  const colliders = buildColliders(level);

  // 雾与曝光（由引擎读取后设置到 scene / renderer）
  root.userData.fog = { color: cfg.fogColor, near: cfg.fogNear, far: cfg.fogFar };
  root.userData.background = cfg.fogColor;
  root.userData.exposure = cfg.exposure;
  root.userData.interior = cfg.interior;

  const env: PropEnv = { t: 0, dt: 0, eventProgress: 0, eventFired: false };

  return {
    root,
    colliders,
    sun,
    update(dt, t, eventProgress, eventFired) {
      env.t = t;
      env.dt = dt;
      env.eventProgress = eventProgress;
      env.eventFired = eventFired;
      for (const u of updaters) u(env);
    },
    dispose() {
      for (const d2 of disposables) d2.dispose();
      sun.shadow.map?.dispose();
      root.removeFromParent();
    },
  };
}

export { glowMat, mat };
