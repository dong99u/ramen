import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "@playwright/test";
import { menu } from "../src/visit.js";

const server = spawn(process.execPath, ["server.js"], {
  env: { ...process.env, HOST: "127.0.0.1", PORT: "0" },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  const [line] = await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(([code]) => {
      throw Error("먼저 npm run build를 실행해 주세요. 서버 종료 " + code);
    }),
  ]);
  const url = String(line)
    .match(/http:\/\/localhost:\d+/)?.[0]
    ?.replace("localhost", "127.0.0.1");
  assert.ok(url);
  browser = await chromium.launch({
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });
  const player = await browser.newPage({
    viewport: { width: 1366, height: 850 },
  });
  const errors = [];
  player.on("pageerror", (error) => errors.push(error.message));
  await player.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (destination, ...ports) {
      if (destination instanceof AudioDestinationNode) {
        const meter = this.context.createAnalyser();
        connect.call(this, meter);
        window.outputSignal = () => {
          const samples = new Float32Array(meter.fftSize);
          meter.getFloatTimeDomainData(samples);
          return samples.some((value) => Math.abs(value) > 0.0001);
        };
      }
      return connect.call(this, destination, ...ports);
    };
  });
  await player.goto(url);
  await player.locator("#game[data-renderer=webgl]").waitFor();
  await player.getByText("골목 손님 1명").waitFor();
  await player.getByRole("button", { name: "조작법" }).click();
  await player.getByRole("dialog").waitFor();
  await player.keyboard.press("Escape");
  await player.getByRole("button", { name: "소리 켜기" }).click();
  await player.waitForFunction(() => window.outputSignal?.());
  await player.getByRole("button", { name: "소리 끄기" }).click();
  await player.waitForFunction(() => !window.outputSignal());
  await player.getByRole("button", { name: "소리 켜기" }).click();
  console.log("PASS 빗소리 출력과 음소거");
  await player.keyboard.down("ArrowUp");
  try {
    await player.locator("#game[data-phase=menu]").waitFor({ timeout: 20000 });
  } finally {
    await player.keyboard.up("ArrowUp");
  }
  await player.getByRole("button", { name: "골목으로", exact: true }).click();
  console.log("PASS 걸어서 포장마차 입장");
  for (const { id, name } of menu) {
    await player.locator("[data-dish=" + id + "]").click();
    await player.locator("#game[data-phase=menu]").waitFor();
    await player
      .locator("#counter h1")
      .getByText(name, { exact: true })
      .waitFor();
    await player.getByRole("button", { name: "이 라멘 주문하기" }).click();
    await player.getByRole("button", { name: "한입 먹기" }).waitFor();
    for (let i = 0; i < 3; i++)
      await player.getByRole("button", { name: "한입 먹기" }).click();
    await player.getByText("잘 먹었어요.", { exact: true }).waitFor();
    await player.getByRole("button", { name: "골목으로 나가기" }).click();
    console.log("PASS " + name + " · 3D 주문, 세 입 식사, 골목 복귀");
  }
  const guest = await browser.newPage({
    viewport: { width: 390, height: 780 },
    isMobile: true,
    hasTouch: true,
  });
  guest.on("pageerror", (error) => errors.push(error.message));
  await guest.route("**/audio/rain.mp3", () => {});
  await guest.goto(url);
  await guest.locator("#game[data-renderer=webgl]").waitFor();
  await guest.getByText("골목 손님 2명").waitFor();
  await player.getByText("골목 손님 2명").click();
  await player.getByRole("button", { name: "맛있게 드세요!" }).click();
  await guest
    .locator("#toast.show")
    .filter({ hasText: "맛있게 드세요!" })
    .waitFor();
  await guest.getByRole("button", { name: "포장마차 들어가기" }).click();
  await guest.getByRole("button", { name: "이 라멘 주문하기" }).click();
  await guest.getByRole("button", { name: "한입 먹기" }).click();
  await guest.getByText("남은 2입", { exact: true }).waitFor({ timeout: 7000 });
  console.log("PASS 음원 다운로드가 멈춰도 식사 진행");
  assert.ok(
    await guest.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await guest.close();
  await player.getByText("골목 손님 1명").waitFor();
  assert.deepEqual(errors, []);
  console.log("PASS 모바일 주문·식사, 두 브라우저 인사·퇴장, 페이지 오류 0건");
} finally {
  await browser?.close();
  server.kill();
}
