#!/usr/bin/env bash
# Queues one image-to-video shot on the Higgsfield web creator in ego-browser task space $SPACE.
#   SPACE=15 marketing/tools/hf-shot.sh <ref.jpg> "<prompt>"
# Expects the creator already set to 5s, 9:16, 720p with Unlimited mode on; refuses to press
# generate unless the button reads 무제한 and those settings are shown. Unlimited mode runs one
# generation at a time, so this waits for the running one to finish and then checks that the
# press really started a new one.
set -euo pipefail
ref=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
prompt=$2
space=${SPACE:?set SPACE to the ego-browser task space id}
refJ=$(python3 -c 'import json,sys; print(json.dumps(sys.argv[1]))' "$ref")
promptJ=$(python3 -c 'import json,sys; print(json.dumps(sys.argv[1]))' "$prompt")
ego-browser nodejs <<EOF
const task = await taskSpace($space);
const page = task.page("p1");
const sleep = (ms) => page.waitForTimeout(ms);
await page.waitForFunction(() => !document.body.innerText.includes("생성 중"), undefined, { timeout: 1200000 });
await sleep(1500);
if (await page.evaluate(() => !!document.querySelector('button[aria-label="미디어 제거"]'))) {
  await page.mouse.move(176, 378, { label: "hover old reference" });
  await sleep(400);
  await page.click('loc=css:button[aria-label="미디어 제거"]', { label: "remove old reference" });
  await sleep(800);
}
const addSel = (await page.evaluate(() => !!document.querySelector('button[aria-label="미디어 추가하기"]')))
  ? 'loc=css:button[aria-label="미디어 추가하기"]' : 'loc=css:button[aria-label="레퍼런스 추가하기"]';
await page.click(addSel, { label: "open media picker" });
await page.waitForSelector("text=파일 업로드", { timeout: 15000 });
const chooserPromise = page.waitForFileChooser({ timeout: 15000 });
await page.click("text=파일 업로드", { label: "upload reference" });
await (await chooserPromise).setFiles($refJ);
await sleep(7000);
await page.mouse.click(567, 215, { label: "pick uploaded reference" });
await sleep(1500);
await page.mouse.click(906, 77, { label: "close media picker" });
await sleep(800);
await page.click('loc=role:textbox[name="프롬프트"]', { label: "focus prompt" });
await page.keyboard.press("ControlOrMeta+a");
await page.keyboard.press("Backspace");
await page.keyboard.insertText($promptJ);
await sleep(800);
const panel = await page.evaluate(() => {
  const side = document.body.innerText;
  const btn = [...document.querySelectorAll("button")].map((b) => b.innerText.replace(/\s+/g, " ").trim()).find((t) => t.startsWith("생성하기"));
  return { btn, ok5: /길이\s*5s/.test(side), ok916: /종횡비\s*9:16/.test(side), ok720: /품질\s*720p/.test(side), refs: document.querySelectorAll('button[aria-label="미디어 제거"]').length };
});
console.log(JSON.stringify(panel));
if (panel.btn !== "생성하기 무제한" || !panel.ok5 || !panel.ok916 || !panel.ok720 || panel.refs !== 1) throw new Error("settings not as expected; not generating");
await page.click('loc=css:button:has-text("생성하기")', { label: "generate" });
const started = await page.waitForFunction(() => document.body.innerText.includes("생성 중"), undefined, { timeout: 20000 }).catch(() => false);
if (!started) throw new Error("generate was pressed but no generation started");
console.log("queued", $refJ);
EOF
