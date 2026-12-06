#!/usr/bin/env node
// EmailQA Litmus capture. Read only: it opens Litmus pages, reads text and image links, and downloads the
// full-length client screenshots that Litmus already made. It never changes a test, never makes a share link,
// and never types a password (the user signs in once with `login`).
//
// The capture_litmus and litmus_sign_in tools start this script. playwright-core comes from the runtime
// folder in EMAILQA_LITMUS_RUNTIME (install_litmus_capture installs it) and drives the installed Google Chrome.
//
//   login   --state <file>
//   capture --state <file> --out <dir> (--test-id <id> | --email-id <id> [--folder <f>] | --template <name> [--after-id <id>] [--wait <s>])
//           [--clients a,b] [--timeout <s>] [--parallel <n>] [--checklist] [--headed]
//
// Prints one JSON object on stdout.

import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const BASE = "https://litmus.com";
export const DEFAULT_CLIENTS = ["chromegmailnew", "ol2021", "ol2021dark", "applemail26", "iphone17", "iphone16gmailappdark"];

function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const opts = { cmd };
  for (let i = 0; i < rest.length; i++) {
    if (!rest[i].startsWith("--")) continue;
    const key = rest[i].slice(2);
    const next = rest[i + 1];
    if (next === undefined || next.startsWith("--")) opts[key] = true;
    else {
      opts[key] = next;
      i++;
    }
  }
  return opts;
}

const print = (obj) => process.stdout.write(JSON.stringify(obj, null, 2) + "\n");
const firstLine = (e) => String(e?.message || e).split("\n")[0];

async function loadChromium() {
  const dir = process.env.EMAILQA_LITMUS_RUNTIME;
  if (!dir) throw new Error("EMAILQA_LITMUS_RUNTIME is not set.");
  const mod = await import(pathToFileURL(path.join(dir, "node_modules", "playwright-core", "index.mjs")).href);
  return mod.chromium;
}

async function openBrowser(chromium, { headless, state }) {
  const browser = await chromium.launch({ channel: "chrome", headless });
  const saved = state ? await readFile(state, "utf8").then(JSON.parse, () => null) : null;
  const ctx = await browser.newContext({ viewport: { width: 1470, height: 900 } });
  if (saved?.cookies?.length) await ctx.addCookies(saved.cookies);
  return { browser, ctx };
}

async function isSignInPage(page) {
  const url = page.url();
  if (/\/(sign_in|login|users\/sign)/i.test(url) || !/^https:\/\/([a-z0-9-]+\.)?litmus\.com\//.test(url)) return true;
  return (await page.locator('input[type="password"]').count()) > 0;
}

// ---------- login ----------

async function login(opts) {
  if (!opts.state) return print({ ok: false, error: "Give --state <file>." });
  const chromium = await loadChromium();
  const { browser, ctx } = await openBrowser(chromium, { headless: false });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/home`);
  const end = Date.now() + 5 * 60_000;
  while (Date.now() < end) {
    if (page.isClosed()) {
      await browser.close().catch(() => {});
      return print({ ok: false, error: "The sign-in window was closed before the Litmus home page showed." });
    }
    if (/^https:\/\/litmus\.com\/home/.test(page.url())) {
      const listed = await page.locator('a[href*="/emails/"]').first().waitFor({ timeout: 15_000 }).then(() => true, () => false);
      if (listed && !(await isSignInPage(page))) {
        const { cookies } = await ctx.storageState();
        await mkdir(path.dirname(opts.state), { recursive: true });
        await writeFile(opts.state, JSON.stringify({ saved: new Date().toISOString(), cookies }), { mode: 0o600 });
        await chmod(opts.state, 0o600).catch(() => {});
        await browser.close();
        return print({ ok: true, signed_in: true });
      }
    }
    await page.waitForTimeout(2000).catch(() => {});
  }
  await browser.close().catch(() => {});
  print({ ok: false, error: "Sign-in was not finished within 5 minutes." });
}

// ---------- find the test ----------

// Newest Litmus email whose title is "<template> Preview" and whose id is above afterId. Polls the home page.
async function findEmailByTemplate(ctx, { template, afterId, waitMs }) {
  const page = await ctx.newPage();
  const end = Date.now() + waitMs;
  try {
    for (;;) {
      await page.goto(`${BASE}/home`, { waitUntil: "domcontentloaded" });
      await page.locator('a[href*="/emails/"]').first().waitFor({ timeout: 20_000 }).catch(() => {});
      if (await isSignInPage(page)) return { blocked: "litmus_login" };
      const links = await page.evaluate(() =>
        [...document.querySelectorAll('a[href*="/emails/"]')].map((a) => ({ text: a.innerText.trim(), href: a.getAttribute("href") }))
      );
      const hits = links
        .map((l) => ({ ...l, m: (l.href || "").match(/^\/folders\/([^/]+)\/emails\/(\d+)$/) }))
        .filter((l) => l.m && l.text.split("\n")[0].trim().endsWith(`${template} Preview`))
        .map((l) => ({ folder: l.m[1], emailId: Number(l.m[2]) }))
        .filter((l) => l.emailId > afterId)
        .sort((a, b) => b.emailId - a.emailId);
      if (hits.length) return hits[0];
      if (Date.now() + 15_000 > end) return { error: `No Litmus email "${template} Preview" newer than ${afterId || "the last recorded test"} arrived in ${Math.round(waitMs / 1000)} s.` };
      await page.waitForTimeout(15_000);
    }
  } finally {
    await page.close().catch(() => {});
  }
}

// Opens the email's checklist page, finds the test id, and (optionally) reads the checklist sections as text.
async function readChecklistPage(ctx, { folder, emailId, checklist }) {
  const page = await ctx.newPage();
  try {
    await page.goto(`${BASE}/folders/${folder}/emails/${emailId}/checklist`, { waitUntil: "domcontentloaded" });
    const link = page.locator('a[href*="/checklist/tests/"]').first();
    const found = await link.waitFor({ timeout: 30_000 }).then(() => true, () => false);
    if (!found) return (await isSignInPage(page)) ? { blocked: "litmus_login" } : { error: "No test link on the checklist page. Litmus may still be processing the email." };
    const testId = ((await link.getAttribute("href")) || "").match(/\/checklist\/tests\/(\d+)/)?.[1];
    if (!testId) return { error: "Could not read the test id." };
    if (!checklist) return { testId };

    // Each section is the element after its "<name>-anchor". Sections draw when they scroll into view.
    const sections = {};
    for (const name of ["first-impressions", "compliance", "accessibility", "links"]) {
      await page.evaluate((id) => document.getElementById(id)?.scrollIntoView({ block: "start" }), `${name}-anchor`);
      await page.waitForTimeout(2500);
      sections[name] = await page.evaluate(
        (id) => document.getElementById(id)?.nextElementSibling?.innerText.replace(/[ \t]*\n\s*/g, "\n").trim().slice(0, 4000) ?? null,
        `${name}-anchor`
      );
    }
    const readiness = await page.evaluate(() => {
      const t = document.getElementById("send-readiness")?.innerText || "";
      return (t.match(/Send Readiness\s*\n\s*([^\n]+)/) || [])[1]?.trim() || null;
    });
    return { testId, checklist: { send_readiness: readiness, ...sections } };
  } finally {
    await page.close().catch(() => {});
  }
}

// ---------- capture one client ----------

async function readCaptureImages(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("img")]
      .filter((i) => /\.capture\.litmus\.com$/.test(new URL(i.src, location.href).host))
      .map((i) => {
        const u = new URL(i.src, location.href);
        const tok = u.pathname.split("/").find((s) => s.startsWith("eyJ")) || "";
        let p = {};
        try {
          p = JSON.parse(atob(tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
        } catch {}
        return { src: u.href, host: u.host, alt: i.alt, scalewidth: p.scalewidth ?? null, images: p.images ?? null };
      })
  );
}

async function captureClient(ctx, { testId, client, outDir, timeoutMs }) {
  const started = Date.now();
  const sec = () => +((Date.now() - started) / 1000).toFixed(1);
  const page = await ctx.newPage();
  try {
    // The anchor opens the client's detail view: load the test first, then the anchor.
    await page.goto(`${BASE}/checklist/tests/${testId}`, { waitUntil: "domcontentloaded" });
    if (await isSignInPage(page)) return { client, status: "blocked", detail: "litmus_login", sec: sec() };
    await page.goto(`${page.url().split("#")[0]}#${client}`, { waitUntil: "domcontentloaded" });

    // The full-size image of this client: its own capture host and no scalewidth.
    const end = started + timeoutMs;
    let img = null;
    while (Date.now() < end) {
      img = (await readCaptureImages(page)).find((i) => i.host === `${client}.capture.litmus.com` && i.scalewidth === null && i.images !== "Blocked");
      if (img) break;
      await page.waitForTimeout(1000);
    }
    if (!img) return { client, status: "not_rendered", detail: "The detail view showed no full-size image. Check the anchor.", sec: sec() };

    // A client that never renders keeps this request open until the time limit.
    const res = await ctx.request.get(img.src, { timeout: Math.max(1000, end - Date.now()) }).catch((e) => ({ error: e }));
    if (res.error) return { client, status: "not_rendered", detail: `No image within the time limit (${firstLine(res.error)})`, sec: sec() };
    if (!res.ok()) return { client, status: "error", detail: `HTTP ${res.status()}`, sec: sec() };
    const type = res.headers()["content-type"] || "";
    if (!type.startsWith("image/")) return { client, status: "not_rendered", detail: `Not an image (${type || "no type"})`, sec: sec() };
    const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
    const body = await res.body();
    const file = path.join(outDir, `${client}.${ext}`);
    await writeFile(file, body);
    return { client, name: img.alt || client, status: "ok", file, kb: Math.round(body.length / 1024), sec: sec() };
  } catch (e) {
    return { client, status: "error", detail: firstLine(e), sec: sec() };
  } finally {
    await page.close().catch(() => {});
  }
}

// ---------- capture ----------

async function capture(opts) {
  if (!opts.out) return print({ ok: false, error: "Give --out <folder>." });
  if (!opts.state) return print({ ok: false, error: "Give --state <file>." });
  const clients = opts.clients ? String(opts.clients).split(",").map((s) => s.trim()).filter(Boolean) : DEFAULT_CLIENTS;
  const timeoutMs = (Number(opts.timeout) || 30) * 1000;
  const parallel = Math.max(1, Number(opts.parallel) || 6);
  const outDir = path.resolve(opts.out);
  await mkdir(outDir, { recursive: true });

  const t0 = Date.now();
  const timing = {};
  const chromium = await loadChromium();
  const { browser, ctx } = await openBrowser(chromium, { headless: !opts.headed, state: opts.state });
  try {
    let emailId = opts["email-id"] ? Number(opts["email-id"]) : null;
    let folder = opts.folder || "unsorted_emails";
    let testId = opts["test-id"] ? String(opts["test-id"]) : null;
    let checklist = null;

    if (!testId && !emailId) {
      if (!opts.template) return print({ ok: false, error: "Give --test-id, --email-id or --template." });
      const f = await findEmailByTemplate(ctx, { template: String(opts.template), afterId: Number(opts["after-id"]) || 0, waitMs: (Number(opts.wait) || 180) * 1000 });
      if (f.blocked) return print({ ok: false, blocked: f.blocked, error: "Litmus is not signed in." });
      if (f.error) return print({ ok: false, error: f.error });
      ({ emailId, folder } = f);
      timing.find_test = +((Date.now() - t0) / 1000).toFixed(1);
    }
    if (!testId) {
      const t = Date.now();
      const c = await readChecklistPage(ctx, { folder, emailId, checklist: !!opts.checklist });
      if (c.blocked) return print({ ok: false, blocked: c.blocked, error: "Litmus is not signed in." });
      if (c.error) return print({ ok: false, error: c.error, litmus_email_id: String(emailId) });
      testId = c.testId;
      checklist = c.checklist || null;
      timing.checklist = +((Date.now() - t) / 1000).toFixed(1);
    }

    const t = Date.now();
    const results = [];
    const queue = [...clients];
    await Promise.all(
      Array.from({ length: Math.min(parallel, queue.length) }, async () => {
        while (queue.length) results.push(await captureClient(ctx, { testId, client: queue.shift(), outDir, timeoutMs }));
      })
    );
    timing.clients = +((Date.now() - t) / 1000).toFixed(1);
    results.sort((a, b) => clients.indexOf(a.client) - clients.indexOf(b.client));
    if (results.some((r) => r.detail === "litmus_login")) return print({ ok: false, blocked: "litmus_login", error: "Litmus is not signed in." });

    print({
      ok: true,
      litmus_email_id: emailId ? String(emailId) : null,
      litmus_folder: emailId ? folder : null,
      litmus_test_id: testId,
      checklist,
      captured: results.filter((r) => r.status === "ok").length,
      not_rendered: results.filter((r) => r.status === "not_rendered").map((r) => r.client),
      results,
      timing: { ...timing, total: +((Date.now() - t0) / 1000).toFixed(1) },
    });
  } finally {
    await browser.close().catch(() => {});
  }
}

const opts = parseArgs(process.argv.slice(2));
try {
  if (opts.cmd === "login") await login(opts);
  else if (opts.cmd === "capture") await capture(opts);
  else print({ ok: false, error: "Use: login --state <file> | capture --state <file> --out <dir> ..." });
} catch (e) {
  print({ ok: false, error: firstLine(e) });
}
