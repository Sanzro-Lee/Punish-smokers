/**
 * 调试：打开页面，打印控制台错误与页面状态。
 * 用法：node scripts/debug.mjs [levelIndex]
 */
import { chromium } from "playwright-core";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = path.join(root, "dist", "index.html");
const url = pathToFileURL(html).href + "?debug=1";
const level = Number(process.argv[2] ?? 0);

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
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") console.log(`[${m.type()}]`, m.text().slice(0, 600));
});
page.on("pageerror", (e) => console.log("[pageerror]", e.message, "\n", (e.stack ?? "").split("\n").slice(0, 6).join("\n")));

await page.goto(url);
await page.waitForTimeout(1200);
console.log("menu phase:", await page.evaluate(() => window.__game?.getPhase()));
await page.evaluate((i) => window.__game.handleAction({ type: "start_level", index: i }), level);
await page.waitForTimeout(800);
console.log("after start:", await page.evaluate(() => window.__game.getPhase()));
await page.keyboard.press("Enter");
await page.waitForTimeout(1500);
const info = await page.evaluate(() => {
  const g = window.__game;
  const s = g.snapshot();
  return {
    phase: s.phase,
    npcs: s.npcs.length,
    smokers: s.npcs.filter((n) => n.kind === "smoker").length,
    player: s.player ? { x: s.player.pos.x, z: s.player.pos.z, yaw: s.player.yaw } : null,
    hudText: document.body.innerText.slice(0, 300),
    canvas: (() => {
      const c = document.querySelector("canvas");
      return c ? { w: c.width, h: c.height } : null;
    })(),
  };
});
console.log(JSON.stringify(info, null, 2));
await page.screenshot({ path: path.join(root, "playtest-shots", "debug.png") });
await browser.close();
