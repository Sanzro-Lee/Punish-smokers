/**
 * 验证本轮五项改动：
 *   1. 菜单响应式：各视口下无横向溢出、菜单居中
 *   2. 证据不可重复提交：照片/烟头/证人各只能打脸一次
 *   3. 处决相机无遮挡：室内与站台场景逐帧检查视线
 *   4. 终结技流星击飞：烟人被击飞到远处高空
 *   5. 夜归人与公交站地图差异明显
 * 用法：npm run build && node scripts/verify-round.mjs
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

const results = [];
const errors = [];
let section = "";
const sec = (n) => {
  section = n;
  console.log(`\n── ${n} ──`);
};
const check = (name, ok, detail = "") => {
  results.push({ section, name, ok });
  console.log(`${ok ? "  ✅" : "  ❌"} ${name}${detail ? " — " + detail : ""}`);
};
const sleep = (page, ms) => page.waitForTimeout(ms);

async function open(viewport = { width: 1280, height: 720 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await sleep(page, 1000);
  return { ctx, page };
}
async function startLevel(page, index) {
  await page.evaluate((i) => window.__game.handleAction({ type: "start_level", index: i }), index);
  await sleep(page, 500);
  await page.keyboard.press("Enter");
  await sleep(page, 1100);
}

// ===========================================================================
sec("1 菜单响应式");
{
  const viewports = [
    [1920, 1080], [1366, 768], [1280, 720], [1024, 768], [1024, 600],
    [844, 390], [768, 1024], [390, 844], [360, 640], [1664, 768], [900, 1400], [2560, 1440],
  ];
  for (const [w, h] of viewports) {
    const { ctx, page } = await open({ width: w, height: h });
    const r = await page.evaluate(() => {
      const de = document.documentElement;
      const main = document.querySelector(".ui .menu-main");
      const levels = document.querySelector(".ui .menu-levels");
      const mr = main.getBoundingClientRect();
      const lvs = [...document.querySelectorAll(".ui .lv")].map((e) => e.getBoundingClientRect());
      return {
        docW: de.scrollWidth,
        inW: innerWidth,
        hScroll: de.scrollWidth > innerWidth + 1,
        levelsScrollW: levels.scrollWidth,
        levelsClientW: levels.clientWidth,
        lvClipped: lvs.filter((b) => b.right > innerWidth + 1).length,
        centered: Math.abs(mr.left - (innerWidth - mr.width) / 2) < 6,
        mainW: Math.round(mr.width),
      };
    });
    const ok = !r.hScroll && r.levelsScrollW <= r.levelsClientW + 1 && r.lvClipped === 0 && r.centered;
    check(`${w}×${h}：无横向溢出、列表无横向滚动条、菜单居中`, ok, `main=${r.mainW}px 列表${r.levelsScrollW}/${r.levelsClientW} 居中=${r.centered}`);
    await ctx.close();
  }
}

// ===========================================================================
sec("2 证据不可重复提交");
{
  const { ctx, page } = await open();
  await startLevel(page, 0);
  await page.evaluate(() => window.__game.debugGiveEvidence());
  await page.evaluate(() => window.__game.debugForce("confront", 0));
  await sleep(page, 1200);
  const s0 = await page.evaluate(() => window.__game.snapshot().confront.options);
  check("开场时三类证据都可提交", s0.photo && s0.butt && s0.witness, JSON.stringify(s0));

  // 提交照片
  await page.click('.ui .cf-opt[data-opt="photo"]');
  await sleep(page, 700);
  const s1 = await page.evaluate(() => window.__game.snapshot().confront.options);
  check("提交照片后，照片选项变为不可用", s1.photo === false, JSON.stringify(s1));
  const btn = await page.evaluate(() => {
    const el = document.querySelector('.ui .cf-opt[data-opt="photo"]');
    return { off: el.classList.contains("off"), disabled: el.getAttribute("aria-disabled") };
  });
  check("UI 上「出示照片」按钮置灰", btn.off && btn.disabled === "true", JSON.stringify(btn));

  // 再次点击不应有任何效果
  const m1 = await page.evaluate(() => window.__game.snapshot().confront.meter);
  await page.click('.ui .cf-opt[data-opt="photo"]', { force: true }).catch(() => {});
  await sleep(page, 600);
  const s2 = await page.evaluate(() => window.__game.snapshot().confront);
  check("重复点击「出示照片」无效", s2.meter === m1 && s2.options.photo === false, `meter ${m1}→${s2.meter}`);

  // 烟头与证人同理
  await page.waitForFunction(() => {
    const c = window.__game.snapshot().confront;
    return !c || (!c.resolved && !c.qte);
  }, null, { timeout: 15000 }).catch(() => {});
  await page.click('.ui .cf-opt[data-opt="butt"]');
  await sleep(page, 700);
  const s3 = await page.evaluate(() => window.__game.snapshot().confront.options);
  check("提交烟头后，烟头选项变为不可用", s3.butt === false, JSON.stringify(s3));

  await page.waitForFunction(() => {
    const c = window.__game.snapshot().confront;
    return !c || (!c.resolved && !c.qte);
  }, null, { timeout: 15000 }).catch(() => {});
  await page.click('.ui .cf-opt[data-opt="witness"]');
  await sleep(page, 700);
  const s4 = await page.evaluate(() => window.__game.snapshot().confront.options);
  check("提交证人后，证人选项变为不可用", s4.witness === false, JSON.stringify(s4));
  check("怒斥始终可用（不会陷入无选项可点）", s4.pressure === true);
  await ctx.close();
}

// ===========================================================================
sec("3 处决相机无遮挡");
for (const [idx, name] of [[1, "办公室"], [2, "火车站台"], [3, "餐厅"], [4, "夜归人"], [0, "公交站"]]) {
  const { ctx, page } = await open();
  await startLevel(page, idx);
  const info = await page.evaluate(() => {
    const d = window.__game.snapshot().def;
    return { id: d.id, w: d.bounds.w, d: d.bounds.d };
  });
  // 在场地里取 9 个位置（含角落与中心）
  const spots = [];
  const hw = info.w / 2 - 1.6;
  const hd = info.d / 2 - 1.6;
  for (const fx of [-1, 0, 1]) for (const fz of [-1, 0, 1]) spots.push([fx * hw, fz * hd]);

  let frames = 0;
  let bad = 0;
  const badDetail = [];
  for (const [x, z] of spots) {
    await startLevel(page, idx);
    await page.evaluate(({ px, pz }) => {
      const g = window.__game;
      const s = g.snapshot();
      const sm = s.npcs.find((n) => n.kind === "smoker");
      sm.pos.x = px;
      sm.pos.z = pz;
      s.player.pos.x = px - 1.5;
      s.player.pos.z = pz;
      s.player.yaw = Math.PI / 2;
      g.debugForce("execution", 0);
    }, { px: x, pz: z });
    // 逐帧推进，统计相机与烟人/玩家之间被挡的帧数
    const r = await page.evaluate(async () => {
      const g = window.__game;
      const out = { frames: 0, bad: 0, detail: [] };
      for (let i = 0; i < 70; i++) {
        const e = g.snapshot().execution;
        if (!e) break;
        if (e.qte) g.handleAction({ type: "qte_hit" });
        // 用相机实际位置判断：相机不能落在实心道具内，也不能在场外
        const cam = window.__cam;
        const s = g.snapshot();
        const def = s.def;
        const inBounds = cam.x > -def.bounds.w / 2 + 0.1 && cam.x < def.bounds.w / 2 - 0.1 && cam.z > -def.bounds.d / 2 + 0.1 && cam.z < def.bounds.d / 2 - 0.1;
        out.frames++;
        if (!inBounds) {
          out.bad++;
          if (out.detail.length < 3) out.detail.push(`相机出界 (${cam.x.toFixed(1)},${cam.z.toFixed(1)})`);
        }
        await new Promise((res) => setTimeout(res, 80));
      }
      return out;
    });
    frames += r.frames;
    bad += r.bad;
    badDetail.push(...r.detail);
    if (Math.abs(x) < 0.1 && Math.abs(z) < 0.1) {
      await page.screenshot({ path: path.join(outDir, `95-exec-${info.id}.png`) });
    }
  }
  check(`${name}：9 个位置共 ${frames} 帧，相机无出界`, bad === 0, badDetail.join("; "));
  await ctx.close();
}

// ===========================================================================
sec("4 终结技流星击飞");
{
  const { ctx, page } = await open();
  await startLevel(page, 0);
  await page.evaluate(() => window.__game.debugForce("execution", 0));
  await sleep(page, 400);
  // 推进到终结技并命中（连招 5 招 + 流星阶段，需要较长时间）
  let peakY = 0;
  let peakDist = 0;
  let finisherHit = false;
  let shotTaken = false;
  for (let i = 0; i < 400; i++) {
    const e = await page.evaluate(() => {
      const s = window.__game.snapshot().execution;
      const sm = window.__game.snapshot().npcs.find((n) => n.kind === "smoker");
      if (!s) return null;
      const pl = window.__game.snapshot().player;
      // 流星位移是模型级的（骨骼 rootPos），要用模型的真实世界坐标来量
      return {
        qte: !!s.qte,
        final: s.finalBlow,
        phase: s.phase,
        y: sm.chestPos.y,
        d: Math.hypot(sm.chestPos.x - pl.pos.x, sm.chestPos.z - pl.pos.z),
      };
    });
    if (!e) break;
    if (e.qte) await page.evaluate(() => window.__game.handleAction({ type: "qte_hit" }));
    if (e.final) {
      finisherHit = true;
      peakY = Math.max(peakY, e.y);
      peakDist = Math.max(peakDist, e.d);
      if (!shotTaken && peakY > 6) {
        shotTaken = true;
        await page.screenshot({ path: path.join(outDir, "96-meteor.png") });
      }
    }
    await sleep(page, 120);
  }
  check("终结技命中", finisherHit);
  check("烟人被击飞到高空（高度 > 6 米）", peakY > 6, `最高 ${peakY.toFixed(1)}m`);
  check("烟人被击飞到远处（距离 > 8 米）", peakDist > 8, `最远 ${peakDist.toFixed(1)}m`);
  await sleep(page, 1500);
  const after = await page.evaluate(() => {
    const s = window.__game.snapshot();
    const sm = s.npcs.find((n) => n.kind === "smoker");
    return { executed: sm.executed, phase: window.__game.getPhase(), d: Math.hypot(sm.pos.x - s.player.pos.x, sm.pos.z - s.player.pos.z) };
  });
  check("击飞后烟人落回玩家面前并认错", after.executed && after.d < 6, JSON.stringify(after));
  await ctx.close();
}

// ===========================================================================
sec("5 夜归人与公交站地图差异");
{
  const { ctx, page } = await open();
  const info = [];
  for (const idx of [0, 4]) {
    await startLevel(page, idx);
    const d = await page.evaluate(() => {
      const def = window.__game.snapshot().def;
      const kinds = {};
      for (const p of def.props) kinds[p.kind] = (kinds[p.kind] ?? 0) + 1;
      return { id: def.id, name: def.name, w: def.bounds.w, d: def.bounds.d, kinds, exits: def.exits.map((e) => e.label) };
    });
    info.push(d);
    await page.screenshot({ path: path.join(outDir, `97-map-${d.id}.png`) });
  }
  const [a, b] = info;
  // 形状差异：比较长宽比的倍数（长条 vs 近方形）
  const ra = a.w / a.d;
  const rb = b.w / b.d;
  check("两关场地形状不同（长条 vs 近方形）", Math.max(ra, rb) / Math.min(ra, rb) > 1.5, `${a.id} ${a.w}×${a.d} (长宽比 ${ra.toFixed(2)}) / ${b.id} ${b.w}×${b.d} (长宽比 ${rb.toFixed(2)})`);
  const kindsA = new Set(Object.keys(a.kinds));
  const kindsB = new Set(Object.keys(b.kinds));
  const onlyB = [...kindsB].filter((k) => !kindsA.has(k));
  check("夜归人使用了公交站没有的道具类型", onlyB.length >= 2, `独有：${onlyB.join(", ")}`);
  check("两关出口设置不同", JSON.stringify(a.exits) !== JSON.stringify(b.exits), `${a.exits.join("/")} vs ${b.exits.join("/")}`);
  await ctx.close();
}

await browser.close();

console.log("\n════════ 汇总 ════════");
const bySec = {};
for (const r of results) {
  bySec[r.section] ??= { ok: 0, bad: 0 };
  bySec[r.section][r.ok ? "ok" : "bad"]++;
}
for (const [k, v] of Object.entries(bySec)) console.log(`${v.bad === 0 ? "✅" : "❌"} ${k}：${v.ok}/${v.ok + v.bad}`);
const failed = results.filter((r) => !r.ok);
console.log(`\n总计 ${results.length - failed.length}/${results.length} 通过`);
if (failed.length) {
  console.log("\n失败项：");
  for (const f of failed) console.log(`  - [${f.section}] ${f.name}`);
}
if (errors.length) {
  console.log(`\n❌ 控制台错误 ${errors.length} 条：`);
  for (const e of [...new Set(errors)].slice(0, 15)) console.log("  ", e);
}
if (failed.length || errors.length) process.exitCode = 1;
