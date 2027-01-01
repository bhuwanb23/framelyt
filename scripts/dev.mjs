#!/usr/bin/env node
/**
 * Framelyt one-command dev bootstrap (`pnpm dev`).
 *
 * Prepares everything the servers need, then starts web + api via Turbo:
 *   1. Materializes the root `.env` from `.env.example` (with a generated
 *      BETTER_AUTH_SECRET) when missing; shell env always wins over file.
 *   2. Installs workspace dependencies when node_modules is absent.
 *   3. Generates the Prisma client and applies migrations (`migrate deploy`,
 *      a no-op when the local SQLite DB is already current).
 *   4. Runs the idempotent seed (upserts demo workspace/project; safe daily).
 *   5. Warns when ports 3000/4000 are already taken, then runs `turbo run dev`.
 *
 * Env values are exported into this process so Turbo children (Nest API,
 * Next web, Prisma) inherit them — no per-package .env files to drift.
 */
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const isWin = process.platform === "win32";
const pnpmCmd = isWin ? "pnpm.cmd" : "pnpm";

function log(msg) {
  console.log(`[dev] ${msg}`);
}

function parseEnvFile(file) {
  const out = {};
  for (const rawLine of readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function ensureEnvFile() {
  const envPath = path.join(root, ".env");
  const examplePath = path.join(root, ".env.example");
  if (!existsSync(envPath)) {
    if (!existsSync(examplePath)) {
      log("No .env.example found; continuing with code defaults.");
      return;
    }
    let content = readFileSync(examplePath, "utf8");
    if (content.includes("BETTER_AUTH_SECRET=change-me-in-real-env")) {
      const secret = randomBytes(32).toString("hex");
      content = content.replace(
        "BETTER_AUTH_SECRET=change-me-in-real-env",
        `BETTER_AUTH_SECRET=${secret}`,
      );
    }
    writeFileSync(envPath, content);
    log("Created .env from .env.example (generated BETTER_AUTH_SECRET).");
  }
  // Shell env wins; file fills the gaps for this process's children.
  for (const [key, value] of Object.entries(parseEnvFile(envPath))) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
  process.env.DATABASE_URL ??= "file:./dev.db";
  process.env.API_PORT ??= "4000";
}

function runSync(args, { required = true } = {}) {
  const res = spawnSync(pnpmCmd, args, {
    cwd: root,
    stdio: "inherit",
    shell: isWin,
    env: process.env,
  });
  if (res.status !== 0) {
    if (required) {
      console.error(`[dev] Command failed (exit ${res.status ?? "?"}): pnpm ${args.join(" ")}`);
      process.exit(res.status ?? 1);
    }
    log(`Warning: command failed (exit ${res.status ?? "?"}): pnpm ${args.join(" ")}`);
    return false;
  }
  return true;
}

function portInUse(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port, timeout: 400 });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(false));
  });
}

async function main() {
  ensureEnvFile();

  if (!existsSync(path.join(root, "node_modules"))) {
    log("node_modules missing — running pnpm install (first run only)…");
    runSync(["install"]);
  }

  for (const port of [4000, 3000]) {
    if (await portInUse(port)) {
      console.warn(
        `[dev] Warning: port ${port} is already in use — the dev server for it may fail to start. ` +
          `Stop the other process first (e.g. an earlier pnpm dev).`,
      );
    }
  }

  log("Generating Prisma client…");
  runSync(["--filter", "@onesource/database", "exec", "prisma", "generate"]);

  log("Applying database migrations (migrate deploy)…");
  runSync(["--filter", "@onesource/database", "exec", "prisma", "migrate", "deploy"]);

  log("Seeding demo data (idempotent upserts)…");
  runSync(["--filter", "@onesource/database", "run", "db:seed"], { required: false });

  const apiPort = process.env.API_PORT ?? "4000";
  console.log("");
  console.log("[dev] Ready. Starting servers via Turbo…");
  console.log(`[dev]   Web:  http://localhost:3000`);
  console.log(`[dev]   API:  http://localhost:${apiPort}/api/v1  (docs: /api/docs)`);
  console.log("[dev] Press Ctrl+C to stop everything.");
  console.log("");

  const child = spawn(pnpmCmd, ["exec", "turbo", "run", "dev"], {
    cwd: root,
    stdio: "inherit",
    shell: isWin,
    env: process.env,
  });

  const forward = (signal) => () => {
    if (!child.killed) child.kill(signal);
  };
  process.on("SIGINT", forward("SIGINT"));
  process.on("SIGTERM", forward("SIGTERM"));

  child.on("close", (code, signal) => {
    process.exit(code ?? (signal ? 130 : 0));
  });
  child.on("error", (err) => {
    console.error(`[dev] Failed to start Turbo: ${err.message}`);
    process.exit(1);
  });
}

void main();
