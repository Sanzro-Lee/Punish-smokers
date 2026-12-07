/**
 * 自动化试玩：用本机 Chrome 打开构建产物，走一遍主要流程并截图。
 * 用法：npm run build && npm run playtest
 * 截图输出到 <项目>/playtest-shots/
 */
import { chromium } from "playwright-core";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "playtest-shots");
fs.mkdirSync(outDir, { recursive: true });

const html = path.join(root, "dist", "index.html");
if (!fs.existsSync(html)) {
  console.error("找不到 dist/index.html，请先运行 npm run build");
  process.exit(1);
}
const url = pathToFileURL(html).href + "?debug=1";

const chromePath = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].find((p) => fs.existsSync(p));
if (!chromePath) {
  console.error("找不到 Chrome/Edge");
  process.exit(1);
}

const errors = [];
const shots = [];

async function shot(page, name) {
  const file = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: file });
  shots.push(file);
  console.log("  📸", name);
}

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"],
});

async function session(name, viewport, isMobile, fn) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: isMobile, isMobile });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`[${name}] ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`[${name}] ${e.message}`));
  await page.goto(url);
  await page.waitForTimeout(1500);
  console.log(`\n== ${name} (${viewport.width}x${viewport.height}) ==`);
  await fn(page);
  await ctx.close();
}

const wait = (page, ms) => page.waitForTimeout(ms);

async function startLevel(page, index) {
  await page.evaluate((i) => {
    window.__game.handleAction({ type: "start_level", index: i });
  }, index);
  await wait(page, 600);
}

async function skipIntro(page) {
  await page.evaluate(() => {
    window.__game.handleAction({ type: "resume" });
  });
  // 模拟按键跳过开场
  await page.keyboard.press("Enter");
  await wait(page, 900);
}

async function runDesktop() {
  await session("desktop", { width: 1920, height: 1080 }, false, async (page) => {
    await shot(page, "01-menu");
    await startLevel(page, 0);
    await shot(page, "02-intro");
    await skipIntro(page);
    await wait(page, 2500);
    await shot(page, "03-investigate");

    // 走一段路 + 举手机
    await page.keyboard.down("KeyW");
    await wait(page, 1500);
    await page.keyboard.up("KeyW");
    await page.mouse.down({ button: "right" });
    await wait(page, 1200);
    await shot(page, "04-viewfinder");
    await page.mouse.up({ button: "right" });

    // 调试：给证据 → 对质
    await page.evaluate(() => window.__game.debugGiveEvidence());
    await page.evaluate(() => window.__game.debugForce("confront", 0));
    await wait(page, 1500);
    await shot(page, "05-confront");
    // 连续怒斥直到破防
    for (let i = 0; i < 16; i++) {
      const phase = await page.evaluate(() => window.__game.getPhase());
      if (phase !== "confront") break;
      const qte = await page.evaluate(() => !!window.__game.snapshot().confront?.qte);
      if (qte) {
        // 等 QTE 进入完美区间再按（无头环境帧率低，给足超时）
        await page
          .waitForFunction(
            () => {
              const q = window.__game.snapshot().confront?.qte;
              return !q || q.t >= 0.76;
            },
            null,
            { timeout: 20000 }
          )
          .catch(() => {});
        if (i === 1) await shot(page, "06-confront-qte");
        await page.evaluate(() => window.__game.handleAction({ type: "qte_hit" }));
      } else {
        await page.evaluate(() => window.__game.handleAction({ type: "confront_option", option: "pressure" }));
      }
      await wait(page, 600);
    }
    await wait(page, 500);
    await shot(page, "07-confront-broken");

    // 进入处决：逐招截图（QTE 出现在 windup / finisher_windup 阶段）
    await page.waitForFunction(() => window.__game.getPhase() === "execution", null, { timeout: 20000 }).catch(() => {});
    let execShot = 0;
    for (let i = 0; i < 160; i++) {
      const phase = await page.evaluate(() => window.__game.getPhase());
      if (phase !== "execution") break;
      const e = await page.evaluate(() => {
        const s = window.__game.snapshot().execution;
        return s ? { qte: !!s.qte, phase: s.phase, move: s.move.id, idx: s.move.index, final: s.finalBlow } : null;
      });
      if (e?.qte) {
        await page
          .waitForFunction(
            () => {
              const q = window.__game.snapshot().execution?.qte;
              return !q || q.t >= 0.76;
            },
            null,
            { timeout: 20000 }
          )
          .catch(() => {});
        await shot(page, `08-exec-${e.move}-qte`);
        await page.evaluate(() => window.__game.handleAction({ type: "qte_hit" }));
        await wait(page, 320);
        await shot(page, `09-exec-${e.move}-hit`);
        execShot++;
      } else if (e?.final) {
        await shot(page, `09-exec-finisher-blow-${execShot++}`);
      }
      await wait(page, 300);
    }
    await wait(page, 1200);
    await shot(page, "10-after-exec");
    await page.waitForFunction(() => window.__game.getPhase() === "result", null, { timeout: 30000 }).catch(() => {});
    await wait(page, 1200);
    await shot(page, "11-result");

    // 其他关卡各截一张
    for (const idx of [1, 2, 3, 4]) {
      await startLevel(page, idx);
      await skipIntro(page);
      await wait(page, 2500);
      await shot(page, `20-level-${idx + 1}`);
    }
  });
}

async function runMobile() {
  await session("mobile-landscape", { width: 844, height: 390 }, true, async (page) => {
    await shot(page, "30-m-menu");
    await startLevel(page, 0);
    await wait(page, 500);
    await shot(page, "31-m-intro");
    await skipIntro(page);
    await wait(page, 2500);
    await shot(page, "32-m-investigate");
    await page.evaluate(() => window.__game.debugGiveEvidence());
    await page.evaluate(() => window.__game.debugForce("confront", 0));
    await wait(page, 1500);
    await shot(page, "33-m-confront");
    await page.evaluate(() => window.__game.debugForce("execution", 0));
    await wait(page, 2500);
    await shot(page, "34-m-execution");
  });
  await session("mobile-portrait", { width: 390, height: 844 }, true, async (page) => {
    await shot(page, "40-p-menu");
    await startLevel(page, 0);
    await skipIntro(page);
    await wait(page, 2500);
    await shot(page, "41-p-investigate");
  });
}

try {
  await runDesktop();
  await runMobile();
} finally {
  await browser.close();
}

console.log("\n== 结果 ==");
console.log(`截图 ${shots.length} 张 → ${outDir}`);
if (errors.length) {
  console.log(`\n❌ 控制台错误 ${errors.length} 条：`);
  for (const e of [...new Set(errors)].slice(0, 30)) console.log("  ", e);
  process.exitCode = 1;
} else {
  console.log("✅ 无控制台错误");
}
