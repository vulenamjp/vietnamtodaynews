// Minimal Chrome DevTools Protocol driver for the browser smoke suites.
// No dependencies: Node ≥ 22 (global fetch + WebSocket) and a local Chrome.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch({ base, shots }) {
  const chrome = CHROME_CANDIDATES.find((p) => existsSync(p));
  if (!chrome) throw new Error("Chrome not found; set CHROME_PATH");
  mkdirSync(shots, { recursive: true });
  const port = 9400 + Math.floor(Math.random() * 500);
  const profile = mkdtempSync(join(tmpdir(), "vtn-e2e-"));
  const args = ["--headless=new", "--disable-gpu", "--no-first-run", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`];
  if (process.env.CI) args.push("--no-sandbox");
  const proc = spawn(chrome, [...args, "about:blank"], { stdio: "ignore" });

  let target;
  for (let i = 0; i < 80 && !target; i++) {
    try {
      target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page");
    } catch {}
    if (!target) await sleep(250);
  }
  if (!target) throw new Error("no devtools target");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let seq = 0;
  const pending = new Map();
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
  });
  const send = (method, params = {}) =>
    new Promise((res) => {
      const id = ++seq;
      pending.set(id, res);
      ws.send(JSON.stringify({ id, method, params }));
    });
  const viewport = (height = 900) => send("Emulation.setDeviceMetricsOverride", { width: 1280, height, deviceScaleFactor: 1, mobile: false });
  await send("Page.enable");
  await send("Network.enable");
  await viewport();

  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? "eval error");
    return r.result?.result?.value;
  };
  const url = () => evaluate("location.pathname + location.search");
  const bodyText = () => evaluate("document.body.innerText");
  async function waitFor(predicate, label, timeout = 30000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try {
        if (await predicate()) return;
      } catch {}
      await sleep(300);
    }
    throw new Error(`timeout waiting for ${label}; url=${await url()}`);
  }
  async function goto(path) {
    await send("Page.navigate", { url: base + path });
    await waitFor(async () => (await evaluate("document.readyState")) === "complete", `load ${path}`);
    await sleep(600);
  }
  const fill = (selector, value) =>
    evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error("missing ${selector}"); el.value = ${JSON.stringify(value)}; return true; })()`);
  const submit = (selector) =>
    evaluate(`(() => { const f = document.querySelector(${JSON.stringify(selector)}); if (!f) throw new Error("missing form ${selector}"); f.requestSubmit(); return true; })()`);
  const clickText = (text, tag = "button") =>
    evaluate(
      `(() => { const el = [...document.querySelectorAll(${JSON.stringify(tag)})].find(e => e.innerText.trim().includes(${JSON.stringify(text)})); if (!el) throw new Error("no ${tag} with text ${text}"); el.click(); return true; })()`
    );
  async function shot(name) {
    await viewport(Math.min(await evaluate("document.documentElement.scrollHeight"), 3000));
    const s = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(shots, `${name}.png`), Buffer.from(s.result.data, "base64"));
    await viewport();
  }
  const resetBrowser = () => send("Network.clearBrowserCookies");
  async function login(email, password, next = "") {
    await goto(`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
    await fill("#login-email", email);
    await fill("#login-password", password);
    await submit("form");
  }

  const results = [];
  async function scenario(name, fn) {
    try {
      await fn();
      results.push(`PASS  ${name}`);
    } catch (e) {
      results.push(`FAIL  ${name}: ${e.message}`);
      try {
        await shot(`fail-${name.replace(/\W+/g, "_")}`);
      } catch {}
    }
    await resetBrowser();
  }
  const expect = (cond, msg) => {
    if (!cond) throw new Error(msg);
  };

  // A real 1×1 PNG for the cover-image upload in the editor suites.
  const coverImage = join(profile, "e2e-cover.png");
  writeFileSync(coverImage, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));

  /** Slug of the published demo article whose slug contains `fragment` (via the public API). */
  async function articleSlug(fragment, q = "") {
    const res = await fetch(`${base}/api/v1/articles?pageSize=50${q ? `&q=${encodeURIComponent(q)}` : ""}`);
    const items = (await res.json()).items ?? [];
    const found = items.find((item) => item.slug.includes(fragment));
    if (!found) throw new Error(`no published article with "${fragment}" in its slug (run npm run db:seed:demo)`);
    return found.slug;
  }

  const close = async () => {
    ws.close();
    proc.kill();
    await sleep(300);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {}
  };

  return { base, shots, sleep, send, evaluate, url, bodyText, waitFor, goto, fill, submit, clickText, shot, resetBrowser, login, scenario, expect, results, close, coverImage, articleSlug };
}
