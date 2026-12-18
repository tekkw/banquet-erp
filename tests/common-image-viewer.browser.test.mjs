import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const chrome = "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe";
const profile = await mkdtemp(join(tmpdir(), "venezia-image-viewer-"));
const port = 9337;
const processHandle = spawn(chrome, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
let socket; let sequence = 0; const pending = new Map();
try {
  let target;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json())[0]; if (target) break; } catch {}
    await delay(100);
  }
  assert.ok(target?.webSocketDebuggerUrl, "Chrome DevTools target was not created");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolveOpen, reject) => { socket.onopen = resolveOpen; socket.onerror = reject; });
  socket.onmessage = ({ data }) => { const message = JSON.parse(data); if (!message.id || !pending.has(message.id)) return; const { resolve: done, reject } = pending.get(message.id); pending.delete(message.id); message.error ? reject(new Error(message.error.message)) : done(message.result); };
  const send = (method, params = {}) => new Promise((done, reject) => { const id = ++sequence; pending.set(id, { resolve: done, reject }); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result.value;

  const source = await readFile(resolve("outputs/src/commonImageViewer.js"), "utf8");
  const svgA = "data:image/svg+xml;charset=utf-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><text x="40" y="80">A</text></svg>');
  const svgB = "data:image/svg+xml;charset=utf-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><text x="40" y="80">B</text></svg>');
  await evaluate(`document.body.innerHTML='<section class="ai-live-layout-cards" data-image-viewer-group="live"><button id="a" class="ai-layout-image-button" data-common-image-viewer=${JSON.stringify(svgA)} data-viewer-label="A안" data-viewer-title="A 배치" data-viewer-venue="부라노1" data-viewer-layout-type="스쿨식" data-viewer-tables="21" data-viewer-seats="50"><img src=${JSON.stringify(svgA)}></button><button id="b" class="ai-layout-image-button" data-common-image-viewer=${JSON.stringify(svgB)} data-viewer-label="B안" data-viewer-title="B 배치"><img src=${JSON.stringify(svgB)}></button></section>'; (0,eval)(${JSON.stringify(source)}); true`);
  await evaluate(`document.querySelector('#a').click(); true`);
  assert.equal(await evaluate(`document.querySelector('.common-image-viewer').hidden`), false);
  assert.equal(await evaluate(`document.querySelectorAll('[data-viewer-tabs] button').length`), 2);
  assert.equal(await evaluate(`document.querySelector('[data-viewer-details]').textContent`), "부라노1 · 스쿨식 · 21T · 50석");
  await evaluate(`document.querySelector('[data-viewer-stage]').dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX:300,clientY:250})); true`);
  assert.match(await evaluate(`document.querySelector('[data-viewer-image]').style.transform`), /scale\(2\.5\)/);
  await evaluate(`document.querySelector('[data-viewer-rotate]').click(); true`);
  assert.match(await evaluate(`document.querySelector('[data-viewer-image]').style.transform`), /rotate\(90deg\)/);
  await evaluate(`document.querySelectorAll('[data-viewer-tabs] button')[1].click(); true`);
  assert.equal(await evaluate(`document.querySelector('.common-image-viewer [data-viewer-title]').textContent`), "B 배치");
  await evaluate(`document.querySelector('[data-viewer-close]').click(); new Promise(r=>setTimeout(()=>r(true),100))`);
  assert.equal(await evaluate(`document.querySelector('.common-image-viewer').hidden`), true);
  console.log("common image viewer browser checks passed");
} finally {
  try { socket?.close(); } catch {}
  processHandle.kill();
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
