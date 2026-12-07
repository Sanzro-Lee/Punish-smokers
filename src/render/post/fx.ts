/**
 * 粒子特效层：全部程序化（Canvas 贴图 + 着色器），无外部资源。
 *
 * 结构：
 *  - 2 个粒子池（THREE.Points + 自定义着色器，支持逐粒子大小/透明度）：
 *      smoke 池（普通混合，柔和灰白烟/尘）、spark 池（additive，星形火花）。
 *      粒子数据全部放在 Float32Array 里，存活粒子始终紧凑排在 [0, count)，
 *      死亡时用「末尾交换」删除，drawRange 直接等于 count，运行时零分配。
 *  - 环形特效池（冲击环 / 地面冲击波），固定 6 个 Mesh 复用。
 *  - 屏幕空间速度线：一个全屏四边形 + 片元着色器画放射线（中心透明），不依赖相机矩阵。
 *  - 震屏：只把强度写进 camera.userData.shake，由 cameraRig 读取。
 */
import * as THREE from "three";
import { canvasTexture } from "../materials/materials";
import type { FxApi } from "./fxContract";

type Quality = "low" | "medium" | "high";

const MAX_PARTICLES: Record<Quality, number> = { low: 300, medium: 700, high: 1400 };
const RING_MAX = 6;
const EMBER_INTERVAL = 0.05;

const POINT_VERT = /* glsl */ `
attribute float aSize;
attribute vec4 aColor;
uniform float uScale;
varying vec4 vColor;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / max(0.05, -mv.z);
}`;

const POINT_FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec4 vColor;
void main() {
  vec4 t = texture2D(uMap, gl_PointCoord);
  gl_FragColor = vec4(vColor.rgb * t.rgb, vColor.a * t.a);
}`;

const LINE_VERT = /* glsl */ `
varying vec2 vPos;
void main() {
  vPos = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const LINE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vPos;
uniform float uTime;
uniform float uIntensity;
uniform float uAspect;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
  vec2 p = vPos;
  p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x) / 6.2831853 + 0.5;
  float seg = 96.0;
  float id = floor(a * seg);
  float f = fract(a * seg);
  float rnd = hash(id + 1.0);
  float rnd2 = hash(id + 37.0);
  float halfW = 0.10 + 0.22 * rnd2;
  float line = smoothstep(halfW, 0.0, abs(f - 0.5));
  float start = 0.62 + 0.34 * rnd;
  float flow = fract(uTime * (0.55 + 0.9 * rnd2) + rnd * 9.0);
  float r0 = start + flow * 0.22;
  float radial = smoothstep(r0, r0 + 0.32, r);
  float centerClear = smoothstep(0.42, 0.95, r);
  float on = step(0.58, rnd);
  float alpha = line * radial * centerClear * on * uIntensity * 0.85;
  gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * alpha, alpha);
}`;

/** 粒子池：紧凑数组 + 末尾交换删除 */
class Pool {
  count = 0;
  readonly max: number;
  readonly pos: Float32Array;
  readonly size: Float32Array;
  readonly col: Float32Array;
  private readonly vel: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly s0: Float32Array;
  private readonly s1: Float32Array;
  private readonly a0: Float32Array;
  private readonly grav: Float32Array;
  private readonly drag: Float32Array;
  private readonly all: Float32Array[];
  readonly geo: THREE.BufferGeometry;
  readonly mat: THREE.ShaderMaterial;
  readonly points: THREE.Points;

  constructor(max: number, map: THREE.Texture, blending: THREE.Blending) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.col = new Float32Array(max * 4);
    this.vel = new Float32Array(max * 3);
    this.age = new Float32Array(max);
    this.life = new Float32Array(max);
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.a0 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.all = [this.pos, this.size, this.col, this.vel, this.age, this.life, this.s0, this.s1, this.a0, this.grav, this.drag];

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    this.geo = geo;

    this.mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: map }, uScale: { value: 400 } },
      vertexShader: POINT_VERT,
      fragmentShader: POINT_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending,
    });

    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }

  /** 池满时直接丢弃（不扩容、不分配） */
  spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    life: number, s0: number, s1: number, alpha: number,
    r: number, g: number, b: number,
    grav: number, drag: number
  ): void {
    if (this.count >= this.max) return;
    const i = this.count++;
    const i3 = i * 3;
    const i4 = i * 4;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.age[i] = 0;
    this.life[i] = life;
    this.s0[i] = s0;
    this.s1[i] = s1;
    this.a0[i] = alpha;
    this.col[i4] = r; this.col[i4 + 1] = g; this.col[i4 + 2] = b; this.col[i4 + 3] = 0;
    this.grav[i] = grav;
    this.drag[i] = drag;
    this.size[i] = s0;
  }

  update(dt: number): void {
    let i = 0;
    while (i < this.count) {
      const age = (this.age[i] += dt);
      const life = this.life[i];
      if (age >= life) {
        const last = --this.count;
        if (i !== last) {
          for (const arr of this.all) {
            if (arr === this.pos || arr === this.vel) {
              arr[i * 3] = arr[last * 3]; arr[i * 3 + 1] = arr[last * 3 + 1]; arr[i * 3 + 2] = arr[last * 3 + 2];
            } else if (arr === this.col) {
              arr[i * 4] = arr[last * 4]; arr[i * 4 + 1] = arr[last * 4 + 1];
              arr[i * 4 + 2] = arr[last * 4 + 2]; arr[i * 4 + 3] = arr[last * 4 + 3];
            } else {
              arr[i] = arr[last];
            }
          }
        }
        continue;
      }
      const i3 = i * 3;
      const damp = Math.max(0, 1 - this.drag[i] * dt);
      const v = this.vel;
      v[i3] *= damp;
      v[i3 + 1] = v[i3 + 1] * damp + this.grav[i] * dt;
      v[i3 + 2] *= damp;
      const p = this.pos;
      p[i3] += v[i3] * dt;
      p[i3 + 1] += v[i3 + 1] * dt;
      p[i3 + 2] += v[i3 + 2] * dt;
      const t = age / life;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      // 快速淡入 + 缓出
      const fadeIn = t < 0.12 ? t / 0.12 : 1;
      const fadeOut = (1 - t) * (1 - t);
      this.col[i * 4 + 3] = this.a0[i] * fadeIn * fadeOut;
      i++;
    }
    this.geo.setDrawRange(0, this.count);
    if (this.count > 0) {
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.aSize.needsUpdate = true;
      this.geo.attributes.aColor.needsUpdate = true;
    }
  }

  clear(): void {
    this.count = 0;
    this.geo.setDrawRange(0, 0);
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

interface Ring {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  billboard: boolean;
  age: number;
  life: number;
  r0: number;
  r1: number;
  a0: number;
}

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

export function createFx(scene: THREE.Scene, quality: Quality): FxApi {
  const max = MAX_PARTICLES[quality] ?? MAX_PARTICLES.medium;
  const smokeMax = Math.floor(max * 0.7);
  const sparkMax = max - smokeMax;

  // ---- 程序化贴图 -------------------------------------------------------
  const dotTex = canvasTexture("fx_soft_dot", 64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.62)");
    g.addColorStop(0.7, "rgba(255,255,255,0.2)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  const starTex = canvasTexture("fx_star", 64, 64, (ctx, w, h) => {
    const c = w / 2;
    ctx.translate(c, c);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, c);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, c, 0, Math.PI * 2);
    ctx.fill();
    // 四角星芒
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    for (let k = 0; k < 4; k++) {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.moveTo(0, -c);
      ctx.lineTo(c * 0.09, 0);
      ctx.lineTo(0, c);
      ctx.lineTo(-c * 0.09, 0);
      ctx.closePath();
      ctx.fill();
    }
  });

  const ringTex = canvasTexture("fx_ring", 256, 256, (ctx, w, h) => {
    const c = w / 2;
    const g = ctx.createRadialGradient(c, c, c * 0.55, c, c, c);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.62, "rgba(255,255,255,0.28)");
    g.addColorStop(0.86, "rgba(255,255,255,1)");
    g.addColorStop(0.95, "rgba(255,255,255,0.35)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  // ---- 粒子池 -----------------------------------------------------------
  const smoke = new Pool(smokeMax, dotTex, THREE.NormalBlending);
  const sparks = new Pool(sparkMax, starTex, THREE.AdditiveBlending);
  smoke.points.renderOrder = 9;
  sparks.points.renderOrder = 11;
  scene.add(smoke.points, sparks.points);

  // ---- 环池 -------------------------------------------------------------
  const ringGeo = new THREE.PlaneGeometry(1, 1);
  const rings: Ring[] = [];
  for (let i = 0; i < RING_MAX; i++) {
    const m = new THREE.MeshBasicMaterial({
      map: ringTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const mesh = new THREE.Mesh(ringGeo, m);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 12;
    scene.add(mesh);
    rings.push({ mesh, mat: m, active: false, billboard: true, age: 0, life: 1, r0: 0, r1: 1, a0: 1 });
  }

  function spawnRing(x: number, y: number, z: number, r0: number, r1: number, life: number, a0: number, billboard: boolean): void {
    let slot = rings[0];
    for (const r of rings) {
      if (!r.active) { slot = r; break; }
      if (r.age / r.life > slot.age / slot.life) slot = r;
    }
    slot.active = true;
    slot.billboard = billboard;
    slot.age = 0;
    slot.life = life;
    slot.r0 = r0;
    slot.r1 = r1;
    slot.a0 = a0;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.setScalar(r0 * 2);
    slot.mat.opacity = a0;
    if (!billboard) slot.mesh.rotation.set(-Math.PI / 2, 0, 0);
  }

  // ---- 速度线（屏幕空间） ------------------------------------------------
  const lineGeo = new THREE.PlaneGeometry(2, 2);
  const lineMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uIntensity: { value: 0 }, uAspect: { value: 1 } },
    vertexShader: LINE_VERT,
    fragmentShader: LINE_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const lines = new THREE.Mesh(lineGeo, lineMat);
  lines.frustumCulled = false;
  lines.renderOrder = 999;
  lines.visible = false;
  scene.add(lines);

  let speedLines = 0;
  let shakeAmt = 0;
  let emberAcc = 0;
  let trailAcc = 0;

  function smokePuff(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, alpha: number, tone: number): void {
    smoke.spawn(x, y, z, vx, vy, vz, life, s0, s1, alpha, tone, tone, tone * 1.03, 0.12, 1.4);
  }

  return {
    emberSmoke(x, y, z, dt) {
      emberAcc += dt;
      if (emberAcc < EMBER_INTERVAL) return;
      emberAcc = Math.min(emberAcc - EMBER_INTERVAL, EMBER_INTERVAL);
      smokePuff(
        x + rand(-0.01, 0.01), y, z + rand(-0.01, 0.01),
        rand(-0.05, 0.05), rand(0.28, 0.42), rand(-0.05, 0.05),
        rand(1.5, 2.2), 0.05, rand(0.3, 0.42), 0.2, rand(0.84, 0.92)
      );
    },

    puff(x, y, z, dirX, dirZ, amount = 1) {
      const n = Math.max(6, Math.min(14, Math.round(6 + 8 * Math.min(1, Math.max(0, amount)))));
      for (let i = 0; i < n; i++) {
        smokePuff(
          x + rand(-0.04, 0.04), y + rand(-0.03, 0.03), z + rand(-0.04, 0.04),
          dirX * rand(0.7, 1.5) + rand(-0.35, 0.35), rand(0.1, 0.55), dirZ * rand(0.7, 1.5) + rand(-0.35, 0.35),
          rand(1.1, 2.0), rand(0.2, 0.3), rand(0.9, 1.3), rand(0.24, 0.34), rand(0.86, 0.95)
        );
      }
    },

    stompPuff(x, y, z) {
      for (let i = 0; i < 5; i++) {
        const a = rand(0, Math.PI * 2);
        const sp = rand(0.35, 0.8);
        smokePuff(x, y + 0.03, z, Math.cos(a) * sp, rand(0.15, 0.4), Math.sin(a) * sp, rand(0.55, 0.9), 0.1, rand(0.38, 0.55), 0.26, rand(0.8, 0.9));
      }
    },

    /** 流星尾焰：每帧在被击飞者位置调用，拖出火星 + 浓烟 */
    meteorTrail(x, y, z, dt) {
      // 按时间累加，避免慢镜头下粒子过密
      trailAcc += dt;
      const step = 0.012;
      let guard = 0;
      while (trailAcc >= step && guard++ < 12) {
        trailAcc -= step;
        sparks.spawn(
          x + rand(-0.25, 0.25), y + rand(-0.3, 0.3), z + rand(-0.25, 0.25),
          rand(-1.2, 1.2), rand(-1.0, 1.6), rand(-1.2, 1.2),
          rand(0.35, 0.7), rand(0.3, 0.55), 0.05, 1,
          1, rand(0.82, 0.96), rand(0.35, 0.7), -2.5, 1.2
        );
        if (Math.random() < 0.55) {
          smokePuff(
            x + rand(-0.2, 0.2), y + rand(-0.2, 0.2), z + rand(-0.2, 0.2),
            rand(-0.4, 0.4), rand(-0.2, 0.6), rand(-0.4, 0.4),
            rand(0.7, 1.2), 0.22, rand(0.7, 1.1), 0.34, rand(0.82, 0.92)
          );
        }
      }
    },

    impact(x, y, z, power, dirX, dirZ) {
      const p = Math.max(1, Math.min(3, power));
      const nSpark = Math.round(8 + 5 * p);
      // dir 的垂直方向（水平面内）
      const len = Math.hypot(dirX, dirZ) || 1;
      const dx = dirX / len;
      const dz = dirZ / len;
      const px = -dz;
      const pz = dx;
      for (let i = 0; i < nSpark; i++) {
        const fwd = rand(2.5, 6.5) * (0.7 + 0.3 * p);
        const side = rand(-2.2, 2.2);
        sparks.spawn(
          x, y, z,
          dx * fwd + px * side, rand(0.5, 4.2), dz * fwd + pz * side,
          0.25, rand(0.22, 0.34) * (0.8 + 0.2 * p), 0.04, 1,
          1, rand(0.86, 0.98), rand(0.45, 0.75), -9, 2.5
        );
      }
      const nDust = Math.round(3 + 2 * p);
      for (let i = 0; i < nDust; i++) {
        smokePuff(
          x + rand(-0.05, 0.05), y + rand(-0.05, 0.05), z + rand(-0.05, 0.05),
          dx * rand(0.5, 1.8) + rand(-0.6, 0.6), rand(0.2, 1.0), dz * rand(0.5, 1.8) + rand(-0.6, 0.6),
          rand(0.45, 0.85), 0.16, rand(0.55, 0.85) * (0.8 + 0.2 * p), 0.3, rand(0.8, 0.9)
        );
      }
      spawnRing(x, y, z, 0.14, 0.85 + 0.35 * p, 0.26, 0.95, true);
    },

    shockwave(x, z, power) {
      const p = Math.max(1, Math.min(3, power));
      spawnRing(x, 0.03, z, 0.3, 6 + (p - 1) * 1.5, 0.5 + 0.1 * p, 0.9, false);
      const n = Math.round(16 + 6 * p);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rand(-0.15, 0.15);
        const sp = rand(2.6, 5.2) * (0.75 + 0.25 * p);
        smoke.spawn(
          x + Math.cos(a) * 0.45, 0.08, z + Math.sin(a) * 0.45,
          Math.cos(a) * sp, rand(0.5, 1.7), Math.sin(a) * sp,
          rand(0.75, 1.35), rand(0.3, 0.45), rand(1.1, 1.7), rand(0.24, 0.34),
          0.8, 0.76, 0.7, -0.4, 2.2
        );
      }
      for (let i = 0; i < 6 + 3 * p; i++) {
        const a = rand(0, Math.PI * 2);
        const sp = rand(3, 7);
        sparks.spawn(x, 0.1, z, Math.cos(a) * sp, rand(1.5, 4.5), Math.sin(a) * sp, 0.25, rand(0.2, 0.3), 0.04, 1, 1, 0.92, 0.6, -9, 2.5);
      }
    },

    setSpeedLines(v) {
      speedLines = Math.max(0, Math.min(1, v));
      lines.visible = speedLines > 0.001;
      lineMat.uniforms.uIntensity.value = speedLines;
    },

    shake(amount) {
      shakeAmt = Math.min(1, shakeAmt + Math.max(0, amount));
    },

    update(dt, rawDt, camera) {
      smoke.update(dt);
      sparks.update(dt);

      for (const r of rings) {
        if (!r.active) continue;
        r.age += dt;
        if (r.age >= r.life) {
          r.active = false;
          r.mesh.visible = false;
          continue;
        }
        const t = r.age / r.life;
        const ease = 1 - (1 - t) * (1 - t);
        r.mesh.scale.setScalar((r.r0 + (r.r1 - r.r0) * ease) * 2);
        r.mat.opacity = r.a0 * (1 - t) * (1 - t);
        if (r.billboard) r.mesh.quaternion.copy(camera.quaternion);
      }

      const persp = camera as THREE.PerspectiveCamera;
      if (persp.projectionMatrix) {
        const h = (camera.userData.pixelHeight as number | undefined)
          ?? (typeof window !== "undefined" ? window.innerHeight : 800);
        const scale = h * 0.5 * persp.projectionMatrix.elements[5];
        smoke.mat.uniforms.uScale.value = scale;
        sparks.mat.uniforms.uScale.value = scale;
        lineMat.uniforms.uAspect.value = persp.aspect ?? 1;
      }
      if (lines.visible) lineMat.uniforms.uTime.value += rawDt;

      // 震屏强度：指数衰减（真实时间），交给相机 rig
      shakeAmt *= Math.exp(-12 * Math.max(0, rawDt));
      if (shakeAmt < 0.001) shakeAmt = 0;
      camera.userData.shake = shakeAmt;
    },

    clear() {
      smoke.clear();
      sparks.clear();
      for (const r of rings) {
        r.active = false;
        r.mesh.visible = false;
      }
    },

    count() {
      let n = smoke.count + sparks.count;
      for (const r of rings) if (r.active) n++;
      return n;
    },

    dispose() {
      scene.remove(smoke.points, sparks.points, lines);
      for (const r of rings) {
        scene.remove(r.mesh);
        r.mat.dispose();
      }
      smoke.dispose();
      sparks.dispose();
      ringGeo.dispose();
      lineGeo.dispose();
      lineMat.dispose();
      dotTex.dispose();
      starTex.dispose();
      ringTex.dispose();
    },
  };
}
