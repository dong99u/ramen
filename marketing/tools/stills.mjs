// Takes clean 9:16 stills (HUD hidden, speech bubbles kept) of the takoyaki stall for image-to-video
// references: node marketing/tools/stills.mjs <outdir>. A buys a tray and feeds B; C watches.
import { chromium } from "@playwright/test";
import contract from "../../shared/contract.json" with { type: "json" };
const outDir = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const code = "promo-" + Math.random().toString(36).slice(2, 8);
async function join(name, body) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  await page.goto(`https://bambiramen.com/?room=${code}&weather=rain&team=1`);
  for (let i = 0; i < 900 && !(await page.evaluate(() => window.__game?.boot.stage === "start")); i++) await sleep(200);
  await page.locator("#name").fill(name);
  if (body) await page.locator(`#bodies input[value="${body}"]`).check({ force: true });
  await page.getByRole("button", { name: "골목으로 들어가기" }).click();
  for (let i = 0; i < 300 && !(await page.evaluate(() => window.__game.state?.status === "online")); i++) await sleep(200);
  await page.addStyleTag({ content: "#top,#bar,#stick,#side,#shoot,#ring,#ask,#talk,#stamps,#toast,.toast{display:none!important}" });
  return page;
}
const toward = (fx, fz, tx, tz) => Math.atan2(tx - fx, tz - fz);
const place = (page, x, z, yaw) => page.evaluate(([px, pz, y]) => { window.__game.teleport(px, pz, y); window.__game.game.director.faceAlong(y); }, [x, z, yaw]);
const look = (page, yaw) => page.evaluate((y) => window.__game.game.director.faceAlong(y), yaw);
const snap = (page, name) => page.screenshot({ path: `${outDir}/${name}.jpg`, type: "jpeg", quality: 92 });
const [ax, , az] = contract.world.festival.takoyaki.customer.at;
const a = await join("하루", "a");
const b = await join("밤비", "c");
const c = await join("구경꾼", "d");
const bx = ax + 0.75, bz = az + 0.25;
const cx = ax + 2.8, cz = az + 0.4;
await place(a, ax, az, Math.PI);
await place(b, bx, bz, toward(bx, bz, ax, az));
await place(c, cx, cz, toward(cx, cz, ax + 0.35, az - 0.3));
await sleep(2500);
await look(c, toward(cx, cz, ax + 0.35, az - 0.3));
await snap(c, "tako-wide");
await snap(a, "tako-stall-own");
await a.evaluate(() => [...document.querySelectorAll("#bar-actions button")].find((x) => x.innerText.includes("타코야키 사기"))?.click());
await sleep(1500);
await look(c, toward(cx, cz, ax + 0.35, az - 0.3));
await snap(c, "tako-cooking-wide");
await snap(a, "tako-cooking-own");
const aid = await a.evaluate(() => window.__game.state.me.id);
for (let i = 0; i < 100 && !(await a.evaluate((id) => window.__game.state.play.takoyaki.trays[id]?.where === "hand", aid)); i++) await sleep(200);
await sleep(600);
await look(c, toward(cx, cz, ax + 0.35, az - 0.3));
await snap(c, "tako-tray-wide");
await look(a, toward(ax, az, bx, bz));
await sleep(900);
await snap(a, "tako-tray-own");
const bid = await b.evaluate(() => window.__game.state.me.id);
const at = await a.evaluate((id) => window.__game.locate("body", id), bid);
await a.mouse.click(at.x, at.y);
await sleep(400);
await a.evaluate(() => [...document.querySelectorAll("#ring-actions button")].find((x) => x.innerText.trim().startsWith("나눠 주기"))?.click());
for (let i = 0; i < 50 && (await b.evaluate(() => document.getElementById("ask").hidden)); i++) await sleep(200);
await b.evaluate(() => [...document.querySelectorAll("#ask button")].find((x) => x.innerText.includes("받기"))?.click());
for (const ms of [500, 500, 400, 400, 400, 400]) {
  await sleep(ms);
  await look(c, toward(cx, cz, ax + 0.35, az - 0.3));
  await Promise.all([snap(c, `tako-feed-wide-${Date.now() % 100000}`), snap(a, `tako-feed-own-${Date.now() % 100000}`), snap(b, `tako-feed-b-${Date.now() % 100000}`)]);
}
await browser.close();
