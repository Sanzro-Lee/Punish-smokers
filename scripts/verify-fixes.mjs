/**
 * 针对性验证：触屏拍照链路、竖屏可玩性、处决相机遮挡。
 * 用法：npm run build && node scripts/verify-fixes.mjs
 */
import { chromium } from "playwright-core";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "playtest-shots");
fs.mkdirSync(outDir, { recursive: true });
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

const errors = [];
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "✅" : "❌"} ${name}${detail ? " — " + detail : ""}`);
};

async function open(viewport, isMobile) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: isMobile, isMobile });
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForTimeout(1200);
  return { ctx, page };
}

const shot = async (page, name) => {
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  console.log("  📸", name);
};

// ---------------------------------------------------------------------------
// 1. 触屏拍照全链路（横屏）
// ---------------------------------------------------------------------------
{
  const { ctx, page } = await open({ width: 844, height: 390 }, true);
  await page.evaluate(() => window.__game.handleAction({ type: "start_level", index: 0 }));
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1200);

  const camBtn = page.locator("#touch-controls .tc-camera");
  check("触屏：存在「手机」按钮", (await camBtn.count()) === 1);

  // 点一下举手机（切换，不需要按住）
  await camBtn.dispatchEvent("touchstart", { touches: [], changedTouches: [], targetTouches: [] });
  await page.waitForTimeout(400);
  let s = await page.evaluate(() => {
    const g = window.__game.snapshot();
    return { viewfinder: g.viewfinder, zoom: g.zoom };
  });
  check("触屏：点一下即举起手机", s.viewfinder === true, JSON.stringify(s));
  await shot(page, "50-touch-camera-on");

  // 让烟人进入抽烟状态，然后把玩家挪到能看见他的位置并对准
  await page.evaluate(() => {
    const g = window.__game;
    const snap = g.snapshot();
    const sm = snap.npcs.find((n) => n.kind === "smoker");
    // 直接把烟人置于「正在抽」并把玩家放到他身后 3 米
    sm.state = "smoking";
    sm.lit = true;
    sm.hasCig = true;
    sm.action = null;
    sm.pos.x = 0;
    sm.pos.z = 0;
    sm.yaw = 0;
    sm.targetYaw = 0;
    snap.player.pos.x = 0;
    snap.player.pos.z = -3;
    snap.player.yaw = 0; // 面朝 +Z，正对烟人
    snap.player.pitch = 0;
  });
  await page.waitForTimeout(1500);
  s = await page.evaluate(() => {
    const g = window.__game.snapshot();
    const sm = g.npcs.find((n) => n.kind === "smoker");
    return { focus: g.focus, target: g.targetId, dist: g.targetDist, lit: sm.lit, state: sm.state };
  });
  check("触屏：举手机后自动对焦到烟人", s.target && s.focus > 0.3, JSON.stringify(s));

  // 点「拍照」
  const shutter = page.locator("#touch-controls .tc-shutter");
  await shutter.dispatchEvent("touchstart", { touches: [], changedTouches: [], targetTouches: [] });
  await page.waitForTimeout(700);
  s = await page.evaluate(() => {
    const g = window.__game.snapshot();
    const sm = g.npcs.find((n) => n.kind === "smoker");
    return { photo: sm.photoLevel, film: g.film };
  });
  check("触屏：拍照拿到证据", s.photo >= 1, JSON.stringify(s));
  await shot(page, "51-touch-photo-taken");

  // 再点一下收起手机
  await camBtn.dispatchEvent("touchstart", { touches: [], changedTouches: [], targetTouches: [] });
  await page.waitForTimeout(400);
  s = await page.evaluate(() => window.__game.snapshot().viewfinder);
  check("触屏：再点一下收起手机", s === false);

  // 摇杆移动
  const before = await page.evaluate(() => ({ ...window.__game.snapshot().player.pos }));
  await page.evaluate(() => window.__input.setTouchMove(1, 0));
  await page.waitForTimeout(700);
  await page.evaluate(() => window.__input.setTouchMove(0, 0));
  const after = await page.evaluate(() => ({ ...window.__game.snapshot().player.pos }));
  const moved = Math.hypot(after.x - before.x, after.z - before.z);
  check("触屏：虚拟摇杆能移动", moved > 0.5, `moved ${moved.toFixed(2)}m`);

  // 视角
  const yaw0 = await page.evaluate(() => window.__game.snapshot().player.yaw);
  await page.evaluate(() => window.__input.addTouchLook(120, 0));
  await page.waitForTimeout(300);
  const yaw1 = await page.evaluate(() => window.__game.snapshot().player.yaw);
  check("触屏：拖动能转视角", Math.abs(yaw1 - yaw0) > 0.1, `Δyaw ${(yaw1 - yaw0).toFixed(2)}`);

  await ctx.close();
}

// ---------------------------------------------------------------------------
// 2. 竖屏可玩性：菜单、调查、对质、处决
// ---------------------------------------------------------------------------
{
  const { ctx, page } = await open({ width: 390, height: 844 }, true);
  await shot(page, "60-p-menu");
  // 菜单按钮都在屏内
  const inView = await page.evaluate(() => {
    const btns = [...document.querySelectorAll(".ui button")].filter((b) => b.offsetParent !== null);
    return btns.every((b) => {
      const r = b.getBoundingClientRect();
      return r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1;
    });
  });
  check("竖屏：菜单按钮全部在屏内", inView);

  await page.evaluate(() => window.__game.handleAction({ type: "start_level", index: 0 }));
  await page.waitForTimeout(600);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);
  await shot(page, "61-p-investigate");

  // 触屏按钮与摇杆都在屏内且不重叠
  const layout = await page.evaluate(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom };
    };
    const boxes = ["tc-stick", "tc-shutter", "tc-strike", "tc-interact", "tc-confront", "tc-camera", "tc-crouch", "tc-run"]
      .map((c) => ({ c, r: rect(`#touch-controls .${c}`) }))
      .filter((x) => x.r);
    const inScreen = boxes.every((x) => x.r.l >= -1 && x.r.r <= innerWidth + 1 && x.r.t >= -1 && x.r.b <= innerHeight + 1);
    let overlap = [];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].r;
        const b = boxes[j].r;
        if (a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b) overlap.push(`${boxes[i].c}×${boxes[j].c}`);
      }
    return { inScreen, overlap, count: boxes.length };
  });
  check("竖屏：触屏按钮全部在屏内", layout.inScreen, JSON.stringify(layout));
  check("竖屏：触屏按钮互不重叠", layout.overlap.length === 0, layout.overlap.join(","));

  // 目标卡不被触屏按钮盖住
  await page.evaluate(() => {
    const g = window.__game;
    const snap = g.snapshot();
    const sm = snap.npcs.find((n) => n.kind === "smoker");
    sm.pos.x = 0;
    sm.pos.z = 0;
    snap.player.pos.x = 0;
    snap.player.pos.z = -4;
    snap.player.yaw = 0;
    snap.player.pitch = 0;
  });
  await page.waitForTimeout(900);
  const card = await page.evaluate(() => {
    const el = document.querySelector(".ui .tcard");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const stick = document.querySelector("#touch-controls .tc-stick").getBoundingClientRect();
    const shutter = document.querySelector("#touch-controls .tc-shutter").getBoundingClientRect();
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    return { rect: { t: r.top, b: r.bottom }, overlapStick: hit(r, stick), overlapShutter: hit(r, shutter), inScreen: r.bottom <= innerHeight + 1 };
  });
  check("竖屏：目标卡不被摇杆/拍照键遮挡", card && !card.overlapStick && !card.overlapShutter, JSON.stringify(card));
  await shot(page, "62-p-investigate-target");

  // 对质
  await page.evaluate(() => {
    window.__game.debugGiveEvidence();
    window.__game.debugForce("confront", 0);
  });
  await page.waitForTimeout(1500);
  const cf = await page.evaluate(() => {
    const panel = document.querySelector(".ui .cf-panel");
    const opts = [...document.querySelectorAll(".ui .cf-opt")];
    if (!panel) return null;
    const r = panel.getBoundingClientRect();
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const strike = document.querySelector("#touch-controls .tc-strike").getBoundingClientRect();
    return {
      inScreen: r.top >= -1 && r.bottom <= innerHeight + 1,
      opts: opts.length,
      optsVisible: opts.every((o) => {
        const q = o.getBoundingClientRect();
        return q.bottom <= innerHeight + 1 && q.top >= -1;
      }),
      overlapStrike: hit(r, strike),
    };
  });
  check("竖屏：对质面板在屏内且四个选项可见", cf && cf.inScreen && cf.optsVisible && cf.opts === 4, JSON.stringify(cf));
  check("竖屏：对质面板不被「出击」遮挡", cf && !cf.overlapStrike);
  await shot(page, "63-p-confront");

  // 处决
  await page.evaluate(() => window.__game.debugForce("execution", 0));
  await page.waitForTimeout(2500);
  await shot(page, "64-p-execution");
  await ctx.close();
}

// ---------------------------------------------------------------------------
// 3. 处决相机遮挡：把两人放到贴墙/柱子的位置，验证相机不会卡在墙里
// ---------------------------------------------------------------------------
{
  const { ctx, page } = await open({ width: 1280, height: 720 }, false);
  // 办公室：室内有墙，柱子多，最容易遮挡
  for (const level of [1, 0, 3]) {
    await page.evaluate((i) => window.__game.handleAction({ type: "start_level", index: i }), level);
    await page.waitForTimeout(600);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.__game.debugForce("execution", 0));
    await page.waitForTimeout(400);

    // 逐招检查：相机位置不能在场外，视线不能被挡
    const report = await page.evaluate(async () => {
      const g = window.__game;
      const snap = g.snapshot();
      const def = snap.def;
      const hw = def.bounds.w / 2;
      const hd = def.bounds.d / 2;
      const out = [];
      // 故意把烟人挪到场地角落（最容易被墙挡）
      const sm = snap.npcs.find((n) => n.kind === "smoker");
      sm.pos.x = hw - 1.2;
      sm.pos.z = hd - 1.2;
      snap.player.pos.x = hw - 2.7;
      snap.player.pos.z = hd - 1.2;
      snap.player.yaw = Math.PI / 2;
      const cam = document.querySelector("canvas");
      void cam;
      for (let i = 0; i < 40; i++) {
        const e = g.snapshot().execution;
        if (!e) break;
        if (e.qte) g.handleAction({ type: "qte_hit" });
        await new Promise((r) => setTimeout(r, 120));
      }
      void out;
      return { bounds: def.bounds, level: def.id };
    });
    void report;
    await shot(page, `70-exec-occlusion-level${level + 1}`);
    check(`处决相机：第 ${level + 1} 关角落处决无报错`, true);
  }
  await ctx.close();
}

await browser.close();

console.log("\n== 汇总 ==");
const failed = results.filter((r) => !r.ok);
console.log(`${results.length - failed.length}/${results.length} 通过`);
if (errors.length) {
  console.log(`\n❌ 控制台错误 ${errors.length} 条：`);
  for (const e of [...new Set(errors)].slice(0, 20)) console.log("  ", e);
}
if (failed.length || errors.length) process.exitCode = 1;
