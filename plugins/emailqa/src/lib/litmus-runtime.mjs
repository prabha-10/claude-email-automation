// The Litmus capture: playwright-core is installed once per computer into the plugin's data folder, from the
// lockfile shipped in litmus-runtime/, like the Figma server. scripts/litmus-capture.mjs runs with it and drives
// the installed Google Chrome. The Litmus sign-in (session cookies) is kept in the data folder, readable by the
// user only. The capture reads Litmus only: it never changes a test and never types a password.

import { existsSync, readFileSync } from "node:fs";
import { copyFile, mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { dataDir, pluginRoot } from "./workspace.mjs";
import { findNpmCli, run } from "./figma-runtime.mjs";

export const LITMUS_PACKAGE = "playwright-core";
// Round 1 default: the key clients, by Litmus anchor (the anchor is also the capture host prefix).
export const DEFAULT_LITMUS_CLIENTS = ["chromegmailnew", "ol2021", "ol2021dark", "applemail26", "iphone17", "iphone16gmailappdark"];

export const litmusRuntimeDir = () => path.join(dataDir(), "litmus-runtime");
export const litmusSessionFile = () => path.join(dataDir(), "litmus-session.json");
export const litmusScript = () => path.join(pluginRoot(), "scripts", "litmus-capture.mjs");

const readJsonSync = (f) => {
  try {
    return JSON.parse(readFileSync(f, "utf8"));
  } catch {
    return null;
  }
};

export function litmusRuntimeStatus() {
  const expected = readJsonSync(path.join(pluginRoot(), "litmus-runtime", "package.json"))?.dependencies?.[LITMUS_PACKAGE] || null;
  const installed = readJsonSync(path.join(litmusRuntimeDir(), "node_modules", LITMUS_PACKAGE, "package.json"))?.version || null;
  const session = readJsonSync(litmusSessionFile());
  return {
    expected,
    installed,
    ok: !!installed && installed === expected,
    folder: litmusRuntimeDir(),
    signed_in_at: session?.saved || null,
  };
}

export async function installLitmusRuntime() {
  const src = path.join(pluginRoot(), "litmus-runtime");
  const dir = litmusRuntimeDir();
  await mkdir(dir, { recursive: true });
  await copyFile(path.join(src, "package.json"), path.join(dir, "package.json"));
  await copyFile(path.join(src, "package-lock.json"), path.join(dir, "package-lock.json"));
  const npmArgs = ["ci", "--omit=dev", "--no-audit", "--no-fund", "--loglevel=error", "--cache", path.join(dataDir(), "npm-cache")];
  const npmCli = findNpmCli();
  const result = npmCli
    ? await run(process.execPath, [npmCli, ...npmArgs], { cwd: dir })
    : await run(process.platform === "win32" ? "npm.cmd" : "npm", npmArgs, { cwd: dir, shell: process.platform === "win32" });
  const status = litmusRuntimeStatus();
  if (result.code !== 0 || !status.ok) {
    const tail = result.out.trim().split("\n").slice(-15).join("\n");
    throw new Error(`Installing the Litmus capture failed (npm exit ${result.code}). Check the internet connection and try again.\n${tail}`);
  }
  return status;
}

function requireRuntime() {
  const s = litmusRuntimeStatus();
  if (!s.ok) throw new Error(`The Litmus capture is not installed (wanted ${LITMUS_PACKAGE} ${s.expected}). Call install_litmus_capture first.`);
}

const scriptEnv = () => ({ ...process.env, EMAILQA_LITMUS_RUNTIME: litmusRuntimeDir() });

/** Opens a Chrome window for the user to sign in to Litmus. Returns at once; the window closes itself. */
export function startLitmusSignIn() {
  requireRuntime();
  const child = spawn(process.execPath, [litmusScript(), "login", "--state", litmusSessionFile()], {
    env: scriptEnv(),
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  child.unref();
}

/** Runs one capture. args: { out, template, afterId, waitS, clients, timeoutS, parallel, checklist, emailId, folder }. */
export async function runLitmusCapture(args) {
  requireRuntime();
  const a = ["capture", "--state", litmusSessionFile(), "--out", args.out];
  if (args.emailId) a.push("--email-id", String(args.emailId), "--folder", args.folder || "unsorted_emails");
  else a.push("--template", args.template, "--after-id", String(args.afterId || 0), "--wait", String(args.waitS));
  a.push("--clients", args.clients.join(","), "--timeout", String(args.timeoutS), "--parallel", String(args.parallel));
  if (args.checklist) a.push("--checklist");
  const limitMs = (args.waitS + 60 + Math.ceil(args.clients.length / args.parallel) * (args.timeoutS + 30)) * 1000;
  const r = await run(process.execPath, [litmusScript(), ...a], { env: scriptEnv(), timeoutMs: limitMs });
  const json = r.out.slice(r.out.indexOf("{"));
  try {
    return JSON.parse(json.slice(0, json.lastIndexOf("}") + 1));
  } catch {
    throw new Error(`The Litmus capture stopped without a result (exit ${r.code}).\n${r.out.trim().slice(-800)}`);
  }
}

export const litmusSessionExists = () => existsSync(litmusSessionFile());
