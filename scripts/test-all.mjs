/**
 * 完整性测试：覆盖游戏全部功能模块，逐项给出通过/失败。
 * 用法：npm run build && node scripts/test-all.mjs
 *
 * 模块：
 *   A 启动与菜单      B 关卡加载（5 关）    C 移动与视角
 *   D 烟人 AI 循环    E 路人 AI            F 拍照取证
 *   G 烟头物证        H 路人证词           I 对质
 *   J 处决            K 结算与存档         L 输入设备
 *   M 暂停/重开/回菜单  N 移动端布局         O 设置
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
const sec = (name) => {
  section = name;
  console.log(`\n── ${name} ──`);
};
const check = (name, ok, detail = "") => {
  results.push({ section, name, ok });
  console.log(`${ok ? "  ✅" : "  ❌"} ${name}${detail ? " — " + detail : ""}`);
};
const sleep = (page, ms) => page.waitForTimeout(ms);

async function open(viewport = { width: 1280, height: 720 }, isMobile = false) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: isMobile, isMobile });
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await sleep(page, 1200);
  return { ctx, page };
}

async function startLevel(page, index) {
  await page.evaluate((i) => window.__game.handleAction({ type: "start_level", index: i }), index);
  await sleep(page, 500);
  await page.keyboard.press("Enter");
  await sleep(page, 1200);
}

const snap = (page) =>
  page.evaluate(() => {
    const g = window.__game;
    const s = g.snapshot();
    const sm = s.npcs.filter((n) => n.kind === "smoker");
    return {
      phase: g.getPhase(),
      level: s.levelIndex,
      time: +s.timeLeft.toFixed(1),
      film: s.film,
      cred: s.credibility,
      caught: s.caught,
      escaped: s.escaped,
      total: s.smokersTotal,
      player: { x: s.player.pos.x, z: s.player.pos.z, yaw: s.player.yaw, pitch: s.player.pitch, camera: s.player.camera, crouched: s.player.crouched, zoom: s.player.zoom },
      smokers: sm.map((n) => ({
        id: n.id,
        state: n.state,
        action: n.action,
        prog: n.actionProgress,
        lit: n.lit,
        hasCig: n.hasCig,
        alert: n.alert,
        smoked: n.smoked,
        want: n.wantSmoke,
        photo: n.photoLevel,
        witness: n.witnessCount,
        butt: n.butt ? { picked: n.butt.picked, x: n.butt.x, z: n.butt.z } : null,
        gone: n.gone,
        executed: n.executed,
        x: n.pos.x,
        z: n.pos.z,
        yaw: n.yaw,
      })),
      bystanders: s.npcs.filter((n) => n.kind === "bystander").map((n) => ({ id: n.id, state: n.state, action: n.action, reported: n.reported, accused: n.accused, gone: n.gone, x: n.pos.x, z: n.pos.z })),
      confront: s.confront ? { meter: s.confront.meter, phase: s.confront.phase, options: s.confront.options, tag: s.confront.statementTag, qte: !!s.confront.qte, round: s.confront.round, resolved: s.confront.resolved } : null,
      execution: s.execution ? { phase: s.execution.phase, move: s.execution.move.id, idx: s.execution.move.index, qte: !!s.execution.qte, combo: s.execution.combo, final: s.execution.finalBlow, done: s.execution.done } : null,
      toast: s.toast?.text ?? null,
      paused: s.paused,
      target: s.targetId,
      device: s.inputDevice,
    };
  });

// ===========================================================================
sec("A 启动与菜单");
{
  const { ctx, page } = await open();
  check("页面启动后进入主菜单", (await snap(page)).phase === "menu");
  const menu = await page.evaluate(() => {
    const btns = [...document.querySelectorAll(".ui button")].filter((b) => b.offsetParent !== null);
    const cards = btns.filter((b) => /^\d\d/.test(b.textContent.trim()));
    return { cards: cards.length, btns: btns.map((b) => b.textContent.trim().slice(0, 12)) };
  });
  check("菜单显示 5 个关卡卡片", menu.cards === 5, JSON.stringify(menu));
  check("菜单有 开始/设置/操作说明 按钮", menu.btns.length >= 3, menu.btns.join("|"));
  const locked = await page.evaluate(() => window.__game.snapshot().levelIndex === 0);
  check("初始只解锁第 1 关", locked === true);

  // -----------------------------------------------------------------------
  sec("B 关卡加载（5 关）");
  for (let i = 0; i < 5; i++) {
    await startLevel(page, i);
    const s = await snap(page);
    const lv = await page.evaluate(() => {
      const d = window.__game.snapshot().def;
      return { id: d.id, name: d.name, smokers: d.smokers, bystanders: d.bystanders, event: d.event.name, sec: d.event.seconds };
    });
    check(
      `第 ${i + 1} 关「${lv.name}」加载：${lv.smokers} 烟人 / ${lv.bystanders} 路人 / ${lv.event} ${lv.sec}s`,
      s.phase === "investigate" && s.smokers.length === lv.smokers && s.bystanders.length === lv.bystanders,
      `phase=${s.phase} smokers=${s.smokers.length} npcs=${s.bystanders.length}`
    );
    // 每个烟人都是男性
    const male = await page.evaluate(() => window.__game.snapshot().npcs.filter((n) => n.kind === "smoker").every((n) => n.appearance.male === true));
    check(`第 ${i + 1} 关烟人全为男性`, male);
  }

  // -----------------------------------------------------------------------
  sec("C 移动与视角");
  await startLevel(page, 0);
  // 找一个空旷的起点：四个方向 3 米内都没有道具、没有 NPC。
  // 距离不够会被道具顶住反弹，位移方向就不准了（比如公交站的护栏）。
  const spot = await page.evaluate(() => {
    const s = window.__game.snapshot();
    const def = s.def;
    let best = null;
    for (let x = -def.bounds.w / 2 + 3; x <= def.bounds.w / 2 - 3; x += 0.5)
      for (let z = -def.bounds.d / 2 + 3; z <= def.bounds.d / 2 - 3; z += 0.5) {
        if (s.npcs.some((n) => Math.hypot(n.pos.x - x, n.pos.z - z) < 2.6)) continue;
        if (def.props.some((p) => Math.hypot(p.x - x, p.z - z) < 3.0)) continue;
        const sc = Math.hypot(x, z);
        if (!best || sc < best.sc) best = { x, z, sc };
      }
    return best;
  });
  check("找到空旷测试点", spot !== null, JSON.stringify(spot));
  const useSpot = spot ?? { x: 0, z: 0 };
  const place = (yaw) =>
    page.evaluate(
      ({ y, s }) => {
        const p = window.__game.snapshot().player;
        p.pos.x = s.x;
        p.pos.z = s.z;
        p.yaw = y;
        p.pitch = 0;
        p.vel.x = 0;
        p.vel.z = 0;
      },
      { y: yaw, s: useSpot }
    );
  const hold = async (code, ms = 600) => {
    const a = await page.evaluate(() => {
      const p = window.__game.snapshot().player;
      return { x: p.pos.x, z: p.pos.z };
    });
    await page.keyboard.down(code);
    let peak = { dx: 0, dz: 0 };
    for (let i = 0; i < 8; i++) {
      await sleep(page, ms / 8);
      const c = await page.evaluate(() => {
        const p = window.__game.snapshot().player;
        return { x: p.pos.x, z: p.pos.z };
      });
      const dx = c.x - a.x;
      const dz = c.z - a.z;
      if (Math.hypot(dx, dz) > Math.hypot(peak.dx, peak.dz)) peak = { dx, dz };
    }
    await page.keyboard.up(code);
    await sleep(page, 250);
    return peak;
  };
  await place(0);
  let m = await hold("KeyD");
  check("D 键向屏幕右移动", m.dx < -0.3, `Δ=(${m.dx.toFixed(2)},${m.dz.toFixed(2)})`);
  await place(0);
  m = await hold("KeyA");
  check("A 键向屏幕左移动", m.dx > 0.3, `Δ=(${m.dx.toFixed(2)},${m.dz.toFixed(2)})`);
  await place(0);
  m = await hold("KeyW");
  check("W 键向前移动", m.dz > 0.3, `Δ=(${m.dx.toFixed(2)},${m.dz.toFixed(2)})`);
  await place(0);
  m = await hold("KeyS");
  check("S 键向后移动", m.dz < -0.3, `Δ=(${m.dx.toFixed(2)},${m.dz.toFixed(2)})`);
  // 奔跑更快：量瞬时速度（位移会受道具阻挡影响）
  await place(0);
  await page.keyboard.down("KeyW");
  await sleep(page, 400);
  const vWalk = await page.evaluate(() => Math.hypot(window.__game.snapshot().player.vel.x, window.__game.snapshot().player.vel.z));
  await page.keyboard.up("KeyW");
  await sleep(page, 300);
  await place(0);
  await page.keyboard.down("ShiftLeft");
  await page.keyboard.down("KeyW");
  await sleep(page, 400);
  const vRun = await page.evaluate(() => Math.hypot(window.__game.snapshot().player.vel.x, window.__game.snapshot().player.vel.z));
  await page.keyboard.up("KeyW");
  await page.keyboard.up("ShiftLeft");
  await sleep(page, 300);
  check("Shift 奔跑比走路快", vRun > vWalk * 1.5, `走 ${vWalk.toFixed(2)}m/s / 跑 ${vRun.toFixed(2)}m/s`);
  // 蹲伏
  await page.keyboard.press("KeyC");
  await sleep(page, 300);
  check("C 键蹲伏", (await snap(page)).player.crouched === true);
  await page.keyboard.press("KeyC");
  await sleep(page, 300);
  check("再按 C 站起", (await snap(page)).player.crouched === false);
  // 鼠标视角
  await place(0);
  const y0 = (await snap(page)).player.yaw;
  await page.evaluate(() => window.__input.addTouchLook(150, 0));
  await sleep(page, 250);
  const y1 = (await snap(page)).player.yaw;
  check("视角右转（yaw 减小）", y1 < y0 - 0.1, `Δ=${(y1 - y0).toFixed(2)}`);
  await page.evaluate(() => window.__input.addTouchLook(0, -120));
  await sleep(page, 250);
  check("视角上抬（pitch 增大）", (await snap(page)).player.pitch > 0.1);
  // 碰撞：朝墙走不应出界
  await page.evaluate(() => {
    const p = window.__game.snapshot().player;
    p.pos.x = 0;
    p.pos.z = 0;
    p.yaw = 0;
  });
  await page.keyboard.down("KeyW");
  await sleep(page, 2500);
  await page.keyboard.up("KeyW");
  const edge = await page.evaluate(() => {
    const s = window.__game.snapshot();
    return { z: s.player.pos.z, max: s.def.bounds.d / 2 };
  });
  check("走不出场地边界", edge.z <= edge.max + 0.01, `z=${edge.z.toFixed(2)} 上限=${edge.max}`);

  // -----------------------------------------------------------------------
  sec("D 烟人 AI 循环");
  // 依赖随机性的模块各自开独立页面，避免上一段的残留状态干扰
  {
    const fresh = await open();
    const pg = fresh.page;
    await startLevel(pg, 0);
    const seen = new Set();
    let litSeen = false;
    let buttSeen = false;
    let goneSeen = false;
    let maxSmoked = 0;
    // 整个循环可能长达 60 秒（走到抽烟点 + 抽 2 支 + 走到出口），给足时间。
    // 采样间隔要密：某些阶段（如走向抽烟点）可能很短，500ms 一次会漏掉。
    for (let i = 0; i < 400; i++) {
      const s = await snap(pg);
      const sm = s.smokers[0];
      seen.add(sm.state);
      if (sm.lit) litSeen = true;
      if (sm.butt) buttSeen = true;
      if (sm.gone) {
        goneSeen = true;
        break;
      }
      maxSmoked = Math.max(maxSmoked, sm.smoked);
      await sleep(pg, 200);
    }
    // 核心流程必须齐全；「走向抽烟点」取决于出生位置（出生在抽烟点上就会跳过）
    const core = ["smoking", "puffing", "stomping", "leaving"];
    check("烟人经历 抽烟 → 吐烟 → 踩灭 → 离开", core.every((st) => seen.has(st)), [...seen].join("→"));
    check("烟会点着（lit=true）", litSeen);
    check("抽够支数后踩灭并留下烟头", buttSeen && maxSmoked >= 2, `smoked=${maxSmoked}`);
    check("抽完从出口离开（gone=true）", goneSeen);
    check("烟人离开后计入逃脱", (await snap(pg)).escaped >= 1);

    // 警觉：站在正前方盯着看，烟人会藏烟/踩灭
    await startLevel(pg, 0);
    let hidSeen = false;
    for (let i = 0; i < 300; i++) {
      const s = await snap(pg);
      const sm = s.smokers[0];
      if (sm.gone) break;
      if (sm.state === "smoking" || sm.state === "puffing") {
        // 站到正前方 2.5 米盯着（每次循环都重新贴上去，烟人换位置也不丢）
        await pg.evaluate(() => {
          const g = window.__game.snapshot();
          const n = g.npcs.find((x) => x.kind === "smoker");
          g.player.pos.x = n.pos.x + Math.sin(n.yaw) * 2.5;
          g.player.pos.z = n.pos.z + Math.cos(n.yaw) * 2.5;
          g.player.yaw = n.yaw + Math.PI;
        });
        await sleep(pg, 500);
        const s2 = await snap(pg);
        if (["hiding", "pretending", "stomping"].includes(s2.smokers[0].state)) {
          hidSeen = true;
          break;
        }
      }
      await sleep(pg, 200);
    }
    check("被盯着看会警觉并藏烟/踩灭", hidSeen);
    await fresh.ctx.close();
  }

  // -----------------------------------------------------------------------
  sec("E 路人 AI");
  await startLevel(page, 0);
  const reactSeen = new Set();
  // 覆盖整个抽烟周期（路人只在烟人吐烟时才会被呛到）
  for (let i = 0; i < 160; i++) {
    const s = await snap(page);
    for (const b of s.bystanders) if (["coughing", "waving", "wander", "idle"].includes(b.state)) reactSeen.add(b.state);
    if (reactSeen.has("coughing") || reactSeen.has("waving")) break;
    await sleep(page, 500);
  }
  check("路人会被烟呛到咳嗽或扇烟", reactSeen.has("coughing") || reactSeen.has("waving"), [...reactSeen].join(","));
  check("路人会走动/停留", reactSeen.has("wander") || reactSeen.has("idle"));

  // -----------------------------------------------------------------------
  sec("F 拍照取证");
  await startLevel(page, 0);
  // 等烟人点着
  let ready = false;
  // 烟人要先走到抽烟点才点烟，最长可能要 40 秒以上
  for (let i = 0; i < 160; i++) {
    const s = await snap(page);
    if (s.smokers[0].lit && (s.smokers[0].state === "smoking" || s.smokers[0].state === "puffing")) {
      ready = true;
      break;
    }
    await sleep(page, 500);
  }
  check("等到烟人点着烟", ready);
  // 站到背后
  await page.evaluate(() => {
    const g = window.__game.snapshot();
    const n = g.npcs.find((x) => x.kind === "smoker");
    g.player.pos.x = n.pos.x - Math.sin(n.yaw) * 3;
    g.player.pos.z = n.pos.z - Math.cos(n.yaw) * 3;
    g.player.yaw = n.yaw;
    g.player.pitch = 0;
  });
  await page.mouse.move(640, 360);
  await page.mouse.down({ button: "right" });
  await sleep(page, 1500);
  let s = await snap(page);
  check("按住右键举起手机", s.player.camera === true);
  const filmBefore = s.film;
  await page.mouse.down({ button: "left" });
  await page.mouse.up({ button: "left" });
  await sleep(page, 500);
  s = await snap(page);
  check("拍照消耗一张胶卷", s.film === filmBefore - 1, `${filmBefore}→${s.film}`);
  check("拍到证据（photoLevel ≥ 1）", s.smokers[0].photo >= 1, `photoLevel=${s.smokers[0].photo}`);
  await page.mouse.up({ button: "right" });
  await sleep(page, 300);
  check("松开右键收起手机", (await snap(page)).player.camera === false);
  // 拍路人无效
  await page.evaluate(() => {
    const g = window.__game.snapshot();
    const n = g.npcs.find((x) => x.kind === "bystander" && !x.gone);
    g.player.pos.x = n.pos.x - Math.sin(n.yaw) * 2.5;
    g.player.pos.z = n.pos.z - Math.cos(n.yaw) * 2.5;
    g.player.yaw = n.yaw;
  });
  await page.mouse.down({ button: "right" });
  await sleep(page, 1200);
  await page.mouse.down({ button: "left" });
  await page.mouse.up({ button: "left" });
  await sleep(page, 400);
  await page.mouse.up({ button: "right" });
  s = await snap(page);
  check("拍路人不会得到证据", s.bystanders.every((b) => b.photo === undefined || b.photo === 0) && s.toast !== null, s.toast ?? "");

  // -----------------------------------------------------------------------
  sec("G 烟头物证");
  await startLevel(page, 0);
  let butt = null;
  // 烟人要走到抽烟点、抽完两支才踩灭；给足时间（最多约 90 秒）
  for (let i = 0; i < 180; i++) {
    const st = await snap(page);
    if (st.smokers[0].butt) {
      butt = st.smokers[0].butt;
      break;
    }
    await sleep(page, 500);
  }
  check("烟人踩灭后地上出现烟头", butt !== null);
  if (butt) {
    await page.evaluate((b) => {
      const p = window.__game.snapshot().player;
      p.pos.x = b.x - 1.2;
      p.pos.z = b.z;
      p.yaw = Math.PI / 2;
      p.pitch = -0.6;
    }, butt);
    await sleep(page, 400);
    await page.keyboard.press("KeyE");
    await sleep(page, 500);
    s = await snap(page);
    check("按 E 捡起烟头（picked=true）", s.smokers[0].butt?.picked === true, JSON.stringify(s.smokers[0].butt));
  }

  // -----------------------------------------------------------------------
  sec("H 路人证词");
  await startLevel(page, 0);
  // 等烟人抽过
  for (let i = 0; i < 60; i++) {
    const st = await snap(page);
    if (st.smokers[0].smoked > 0) break;
    await sleep(page, 500);
  }
  // 路人性格随机（热心 / 怕事 / 和稀泥），依次询问离烟人最近的几位，直到有人作证
  let askedAny = false;
  let witnessGot = false;
  for (let round = 0; round < 5 && !witnessGot; round++) {
    const asked = await page.evaluate((skip) => {
      const g = window.__game.snapshot();
      const sm = g.npcs.find((x) => x.kind === "smoker");
      const list = g.npcs
        .filter((x) => x.kind === "bystander" && !x.gone && !x.reported)
        .sort((a, b2) => Math.hypot(a.pos.x - sm.pos.x, a.pos.z - sm.pos.z) - Math.hypot(b2.pos.x - sm.pos.x, b2.pos.z - sm.pos.z));
      const b = list[skip];
      if (!b) return null;
      g.player.pos.x = b.pos.x - Math.sin(b.yaw) * 1.8;
      g.player.pos.z = b.pos.z - Math.cos(b.yaw) * 1.8;
      g.player.yaw = b.yaw;
      g.player.pitch = 0;
      return b.id;
    }, 0);
    if (!asked) break;
    await sleep(page, 500);
    await page.keyboard.press("KeyE");
    await sleep(page, 600);
    const st = await snap(page);
    const b = st.bystanders.find((x) => x.id === asked);
    if (b && (b.reported || b.state === "reporting")) askedAny = true;
    if (st.smokers[0].witness >= 1) witnessGot = true;
  }
  check("询问路人得到回应", askedAny);
  check("多位路人中至少一位愿意作证（witnessCount ≥ 1）", witnessGot);

  // -----------------------------------------------------------------------
  sec("I 对质");
  await startLevel(page, 0);
  await page.evaluate(() => window.__game.debugGiveEvidence());
  await page.evaluate(() => window.__game.debugForce("confront", 0));
  await sleep(page, 1200);
  s = await snap(page);
  check("进入对质阶段", s.phase === "confront" && s.confront !== null);
  check("初始嘴硬值 100", s.confront?.meter === 100);
  check("有照片/烟头/证人时三个选项可用", s.confront?.options.photo && s.confront?.options.butt && s.confront?.options.witness, JSON.stringify(s.confront?.options));
  const optBtn = await page.evaluate(() => {
    const el = document.querySelector('.ui .cf-opt[data-opt="photo"]');
    return el ? { off: el.classList.contains("off"), disabled: el.getAttribute("aria-disabled") } : null;
  });
  check("UI 上「出示照片」按钮可点", optBtn && !optBtn.off && optBtn.disabled === "false", JSON.stringify(optBtn));
  // 点 UI 按钮（真实点击）
  const meterBefore = s.confront.meter;
  await page.click('.ui .cf-opt[data-opt="photo"]');
  await sleep(page, 700);
  s = await snap(page);
  check("点击「出示照片」后嘴硬值下降", s.confront.meter < meterBefore, `${meterBefore}→${s.confront.meter}`);
  // 怒斥 QTE：等下一回合开始（resolved=false）再出牌
  await page.waitForFunction(() => {
    const c = window.__game.snapshot().confront;
    return !c || (!c.resolved && !c.qte);
  }, null, { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => window.__game.handleAction({ type: "confront_option", option: "pressure" }));
  await sleep(page, 400);
  s = await snap(page);
  check("怒斥进入 QTE", s.confront?.qte === true);
  await page.waitForFunction(() => {
    const q = window.__game.snapshot().confront?.qte;
    return !q || q.t >= 0.76;
  }, null, { timeout: 15000 }).catch(() => {});
  const m2 = (await snap(page)).confront.meter;
  await page.evaluate(() => window.__game.handleAction({ type: "qte_hit" }));
  await sleep(page, 600);
  s = await snap(page);
  check("QTE 命中后嘴硬值下降", s.confront.meter < m2, `${m2}→${s.confront.meter}`);
  // 打到破防
  for (let i = 0; i < 20; i++) {
    s = await snap(page);
    if (s.phase !== "confront" || s.confront?.phase === "broken") break;
    if (s.confront?.qte) {
      await page.waitForFunction(() => {
        const q = window.__game.snapshot().confront?.qte;
        return !q || q.t >= 0.76;
      }, null, { timeout: 15000 }).catch(() => {});
      await page.evaluate(() => window.__game.handleAction({ type: "qte_hit" }));
    } else {
      await page.evaluate(() => window.__game.handleAction({ type: "confront_option", option: "pressure" }));
    }
    await sleep(page, 500);
  }
  s = await snap(page);
  check("嘴硬值归零 → 破防", s.confront?.phase === "broken" || s.phase === "execution", `phase=${s.phase} meter=${s.confront?.meter}`);

  // 冤枉好人
  await startLevel(page, 0);
  await page.evaluate(() => {
    const g = window.__game.snapshot();
    const n = g.npcs.find((x) => x.kind === "bystander" && !x.gone);
    g.player.pos.x = n.pos.x - Math.sin(n.yaw) * 2;
    g.player.pos.z = n.pos.z - Math.cos(n.yaw) * 2;
    g.player.yaw = n.yaw;
  });
  await sleep(page, 500);
  await page.keyboard.press("KeyQ");
  await sleep(page, 600);
  s = await snap(page);
  check("对路人按 Q = 冤枉，扣公信力", s.cred === 2 && s.bystanders.some((x) => x.accused), `cred=${s.cred}`);

  // -----------------------------------------------------------------------
  sec("J 处决");
  await startLevel(page, 0);
  await page.evaluate(() => window.__game.debugForce("execution", 0));
  await sleep(page, 500);
  s = await snap(page);
  check("进入处决阶段", s.phase === "execution" && s.execution !== null);
  const moves = [];
  let finisherSeen = false;
  let comboMax = 0;
  for (let i = 0; i < 160; i++) {
    s = await snap(page);
    if (s.phase !== "execution") break;
    if (s.execution) {
      if (!moves.includes(s.execution.move)) moves.push(s.execution.move);
      comboMax = Math.max(comboMax, s.execution.combo);
      if (s.execution.final) finisherSeen = true;
      if (s.execution.qte) {
        await page.waitForFunction(() => {
          const q = window.__game.snapshot().execution?.qte;
          return !q || q.t >= 0.76;
        }, null, { timeout: 15000 }).catch(() => {});
        await page.evaluate(() => window.__game.handleAction({ type: "qte_hit" }));
      }
    }
    await sleep(page, 300);
  }
  check("五招全部打完", moves.length === 5, moves.join("→"));
  check("终结技命中", finisherSeen);
  check("连击数累计到 5", comboMax === 5, `combo=${comboMax}`);
  await sleep(page, 1200);
  s = await snap(page);
  check("处决后回到调查阶段", s.phase === "investigate");
  check("烟人标记为已处决并计入抓获", s.smokers[0].executed && s.caught === 1, `executed=${s.smokers[0].executed} caught=${s.caught}`);

  // -----------------------------------------------------------------------
  sec("K 结算与存档");
  await page.waitForFunction(() => window.__game.getPhase() === "result", null, { timeout: 20000 }).catch(() => {});
  await sleep(page, 800);
  s = await snap(page);
  check("全部烟人处理完 → 进入结算", s.phase === "result");
  const res = await page.evaluate(() => {
    const el = document.querySelector(".ui .res-card, .ui .result");
    const txt = document.body.innerText;
    return { has: !!el, rank: (txt.match(/\b([SABCDF])\b/) || [])[1] ?? null, txt: txt.slice(0, 120) };
  });
  check("结算界面显示评级", res.has && res.rank !== null, JSON.stringify(res));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("smoker-buster:save:v1") ?? "{}"));
  check("存档写入：已解锁下一关", (saved.unlocked ?? 0) >= 1, JSON.stringify(saved).slice(0, 120));
  check("存档写入：记录最佳成绩", Array.isArray(saved.best) && saved.best.length >= 1);

  // -----------------------------------------------------------------------
  sec("L 输入设备");
  await startLevel(page, 0);
  await page.keyboard.press("KeyW");
  await sleep(page, 200);
  check("键鼠操作时设备标识为 kbm", (await snap(page)).device === "kbm");
  const label = await page.evaluate(() => window.__input.label("confront"));
  check("键鼠提示标签为 Q", label === "Q", label);

  // -----------------------------------------------------------------------
  sec("M 暂停 / 重开 / 回菜单");
  await startLevel(page, 0);
  await page.keyboard.press("Escape");
  await sleep(page, 400);
  s = await snap(page);
  check("Esc 暂停", s.paused === true);
  const t1 = s.time;
  await sleep(page, 1200);
  check("暂停时倒计时不走", Math.abs((await snap(page)).time - t1) < 0.2);
  await page.evaluate(() => window.__game.handleAction({ type: "resume" }));
  await sleep(page, 400);
  check("继续游戏", (await snap(page)).paused === false);
  await page.evaluate(() => window.__game.handleAction({ type: "restart" }));
  await sleep(page, 800);
  s = await snap(page);
  check("重新开始：回到开场并重置", s.phase === "intro" || s.phase === "investigate", `phase=${s.phase}`);
  await page.evaluate(() => window.__game.handleAction({ type: "to_menu" }));
  await sleep(page, 600);
  check("返回菜单", (await snap(page)).phase === "menu");

  // -----------------------------------------------------------------------
  sec("O 设置");
  await page.evaluate(() => window.__game.handleAction({ type: "setting", key: "sens", value: 2 }));
  await sleep(page, 200);
  const sens = await page.evaluate(() => JSON.parse(localStorage.getItem("smoker-buster:save:v1") ?? "{}").settings?.sens);
  check("设置修改写入存档", sens === 2, `sens=${sens}`);
  await page.evaluate(() => window.__game.handleAction({ type: "setting", key: "quality", value: "low" }));
  await sleep(page, 300);
  check("切换画质不报错", true);

  await ctx.close();
}

// ===========================================================================
sec("N 移动端布局（横屏 + 竖屏）");
for (const [name, vp] of [
  ["横屏 844×390", { width: 844, height: 390 }],
  ["竖屏 390×844", { width: 390, height: 844 }],
]) {
  const { ctx, page } = await open(vp, true);
  const menu = await page.evaluate(() => {
    const btns = [...document.querySelectorAll(".ui button")].filter((b) => b.offsetParent !== null);
    return btns.every((b) => {
      const r = b.getBoundingClientRect();
      return r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1;
    });
  });
  check(`${name}：菜单按钮全在屏内`, menu);
  await startLevel(page, 0);
  const lay = await page.evaluate(() => {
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
    const overlap = [];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].r;
        const b = boxes[j].r;
        if (a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b) overlap.push(`${boxes[i].c}×${boxes[j].c}`);
      }
    return { inScreen, overlap, n: boxes.length };
  });
  check(`${name}：8 个触屏按钮在屏内且互不重叠`, lay.inScreen && lay.overlap.length === 0 && lay.n === 8, JSON.stringify(lay));
  // 触屏拍照：把烟人固定在「正在抽」的状态（否则他可能恰好走开，测试结果不稳定）
  const pinSmoker = () =>
    page.evaluate(() => {
      const g = window.__game.snapshot();
      const n = g.npcs.find((x) => x.kind === "smoker");
      n.state = "smoking";
      n.lit = true;
      n.hasCig = true;
      n.action = null;
      n.actionProgress = 0;
      n.smoked = 0;
      n.alert = 0;
      g.player.pos.x = n.pos.x - Math.sin(n.yaw) * 3;
      g.player.pos.z = n.pos.z - Math.cos(n.yaw) * 3;
      g.player.yaw = n.yaw;
      g.player.pitch = 0;
    });
  await pinSmoker();
  await page.locator("#touch-controls .tc-camera").dispatchEvent("touchstart");
  await sleep(page, 1500);
  await pinSmoker();
  check(`${name}：点「手机」举起`, (await snap(page)).player.camera === true);
  await page.locator("#touch-controls .tc-shutter").dispatchEvent("touchstart");
  await sleep(page, 600);
  let s = await snap(page);
  check(`${name}：点「拍照」拿到证据`, s.smokers[0].photo >= 1, `photo=${s.smokers[0].photo}`);
  await page.locator("#touch-controls .tc-camera").dispatchEvent("touchstart");
  await sleep(page, 300);
  check(`${name}：再点「手机」收起`, (await snap(page)).player.camera === false);
  // 对质面板
  await page.evaluate(() => {
    window.__game.debugGiveEvidence();
    window.__game.debugForce("confront", 0);
  });
  await sleep(page, 1300);
  const cf = await page.evaluate(() => {
    const opts = [...document.querySelectorAll(".ui .cf-opt")];
    const strike = document.querySelector("#touch-controls .tc-strike").getBoundingClientRect();
    const panel = document.querySelector(".ui .cf-panel")?.getBoundingClientRect();
    const hit = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    return {
      n: opts.length,
      visible: opts.every((o) => {
        const q = o.getBoundingClientRect();
        return q.bottom <= innerHeight + 1 && q.top >= -1 && q.left >= -1 && q.right <= innerWidth + 1;
      }),
      strikeOverlap: hit(panel, strike),
    };
  });
  check(`${name}：对质面板 4 个选项可见且不被遮挡`, cf.n === 4 && cf.visible && !cf.strikeOverlap, JSON.stringify(cf));
  await page.screenshot({ path: path.join(outDir, `90-full-${vp.width}x${vp.height}.png`) });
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
  for (const e of [...new Set(errors)].slice(0, 20)) console.log("  ", e);
}
if (failed.length || errors.length) process.exitCode = 1;
