/**
 * 验证移动方向：A/D 与鼠标视角方向是否正确。
 * 用法：npm run build && node scripts/verify-move.mjs
 */
import { chromium } from "playwright-core";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = pathToFileURL(path.join(root, "dist", "index.html")).href + "?debug=1";
const chromePath = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
].find((p) => fs.existsSync(p));

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(url);
await page.waitForTimeout(1200);
await page.evaluate(() => window.__game.handleAction({ type: "start_level", index: 0 }));
await page.waitForTimeout(500);
await page.keyboard.press("Enter");
await page.waitForTimeout(1200);

const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`${ok ? "✅" : "❌"} ${name}${detail ? " — " + detail : ""}`);
};

// 找一个真正空旷的起点：四个方向 1.6 米内都没有 solid 道具、没有 NPC
const openSpot = await page.evaluate(() => {
  const snap = window.__game.snapshot();
  const def = snap.def;
  let best = null;
  for (let x = -def.bounds.w / 2 + 2; x <= def.bounds.w / 2 - 2; x += 0.5) {
    for (let z = -def.bounds.d / 2 + 2; z <= def.bounds.d / 2 - 2; z += 0.5) {
      const nearNpc = snap.npcs.some((n) => !n.gone && Math.hypot(n.pos.x - x, n.pos.z - z) < 2.2);
      if (nearNpc) continue;
      const nearProp = def.props.some((p) => Math.hypot(p.x - x, p.z - z) < 3.2);
      if (nearProp) continue;
      const score = Math.hypot(x, z);
      if (!best || score < best.score) best = { x, z, score };
    }
  }
  return best ?? { x: 0, z: 0 };
});
console.log("空旷测试点：", JSON.stringify(openSpot));

/** 把玩家放到空旷处并摆正朝向（清零速度，等惯性衰减完） */
async function reset(yaw) {
  await page.evaluate(
    ({ y, s }) => {
      const p = window.__game.snapshot().player;
      p.pos.x = s.x;
      p.pos.z = s.z;
      p.yaw = y;
      p.pitch = 0;
      p.vel.x = 0;
      p.vel.z = 0;
      window.__input.setTouchMove(0, 0);
    },
    { y: yaw, s: openSpot }
  );
  await page.keyboard.up("KeyW");
  await page.keyboard.up("KeyA");
  await page.keyboard.up("KeyS");
  await page.keyboard.up("KeyD");
  await page.waitForTimeout(400);
  return page.evaluate(() => {
    const p = window.__game.snapshot().player;
    return { x: p.pos.x, z: p.pos.z, yaw: p.yaw };
  });
}

/** 按住一个键，期间采样位置（玩家可能撞到道具停下，所以取位移方向而非绝对量） */
async function hold(code, ms = 700) {
  const start = await page.evaluate(() => {
    const p = window.__game.snapshot().player;
    return { x: p.pos.x, z: p.pos.z };
  });
  await page.keyboard.down(code);
  let peak = { dx: 0, dz: 0 };
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(ms / 10);
    const cur = await page.evaluate(() => {
      const p = window.__game.snapshot().player;
      return { x: p.pos.x, z: p.pos.z };
    });
    const dx = cur.x - start.x;
    const dz = cur.z - start.z;
    if (Math.hypot(dx, dz) > Math.hypot(peak.dx, peak.dz)) peak = { dx, dz };
  }
  await page.keyboard.up(code);
  await page.waitForTimeout(300);
  return peak;
}

// 相机朝向：yaw=0 朝 +Z。屏幕右侧应为 -X 方向（Three.js 中朝 +Z 看时右手是 -X）
{
  await reset(0);
  const a = await hold("KeyD");
  check("D 键：向屏幕右侧移动（yaw=0 时右侧为 -X）", a.dx < -0.4, `Δ=(${a.dx.toFixed(2)}, ${a.dz.toFixed(2)})`);
  await reset(0);
  const b = await hold("KeyA");
  check("A 键：向屏幕左侧移动（yaw=0 时左侧为 +X）", b.dx > 0.4, `Δ=(${b.dx.toFixed(2)}, ${b.dz.toFixed(2)})`);
  await reset(0);
  const c = await hold("KeyW");
  check("W 键：向前移动（+Z）", c.dz > 0.4, `Δ=(${c.dx.toFixed(2)}, ${c.dz.toFixed(2)})`);
  await reset(0);
  const d = await hold("KeyS");
  check("S 键：向后移动（-Z）", d.dz < -0.4, `Δ=(${d.dx.toFixed(2)}, ${d.dz.toFixed(2)})`);
}

// 换一个朝向再验证一次（yaw=π/2 面朝 +X，右侧应为 +Z）
{
  await reset(Math.PI / 2);
  const a = await hold("KeyD");
  check("D 键：面朝 +X 时向右侧（+Z）移动", a.dz > 0.4, `Δ=(${a.dx.toFixed(2)}, ${a.dz.toFixed(2)})`);
  await reset(Math.PI / 2);
  const b = await hold("KeyA");
  check("A 键：面朝 +X 时向左侧（-Z）移动", b.dz < -0.4, `Δ=(${b.dx.toFixed(2)}, ${b.dz.toFixed(2)})`);
  await reset(Math.PI / 2);
  const c = await hold("KeyW");
  check("W 键：面朝 +X 时向前（+X）移动", c.dx > 0.4, `Δ=(${c.dx.toFixed(2)}, ${c.dz.toFixed(2)})`);
}

// 鼠标视角：向右拖 → 视角右转
{
  await reset(0);
  const before = await page.evaluate(() => window.__game.snapshot().player.yaw);
  // 直接注入鼠标位移（等价于鼠标右移）
  await page.evaluate(() => window.__input.addTouchLook(150, 0));
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => window.__game.snapshot().player.yaw);
  // 视角右转：yaw=0（朝 +Z）右转应朝 -X，即 yaw 减小
  check("鼠标右移：视角右转（yaw 减小）", after < before, `Δyaw=${(after - before).toFixed(2)}`);
  // 鼠标上移 → 抬头
  await page.evaluate(() => window.__input.addTouchLook(0, -120));
  await page.waitForTimeout(300);
  const pitch = await page.evaluate(() => window.__game.snapshot().player.pitch);
  check("鼠标上移：抬头（pitch 增大）", pitch > 0.1, `pitch=${pitch.toFixed(2)}`);
}

await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} 通过`);
if (errors.length) {
  console.log("控制台错误：", [...new Set(errors)].slice(0, 10));
}
if (failed || errors.length) process.exitCode = 1;
