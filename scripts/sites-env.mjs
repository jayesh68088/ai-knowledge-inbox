import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const scriptPath = fileURLToPath(import.meta.url);
const scriptDir = path.dirname(scriptPath);
export const projectRoot = path.resolve(scriptDir, "..");

function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
}

export function sitesEnv() {
  const runtimeRoot = process.env.SITES_RUNTIME_ROOT
    ? path.resolve(process.env.SITES_RUNTIME_ROOT)
    : path.join(projectRoot, ".sites-runtime");

  const dirs = {
    home: path.join(runtimeRoot, "home"),
    cache: path.join(runtimeRoot, "npm-cache"),
    xdg: path.join(runtimeRoot, "xdg-config"),
    tmp: path.join(runtimeRoot, "tmp"),
    wranglerLogs: path.join(runtimeRoot, "wrangler", "logs"),
    wranglerRegistry: path.join(runtimeRoot, "wrangler", "registry"),
  };

  Object.values(dirs).forEach(ensureDir);

  const envFiles = [".env", ".env.local"];
  const fileEnv = {};
  for (const file of envFiles) {
    const envPath = path.join(projectRoot, file);
    if (!existsSync(envPath)) continue;
    for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(trimmed);
      if (!match) continue;
      const [, key, rawValue] = match;
      if (process.env[key] !== undefined || fileEnv[key] !== undefined) continue;
      fileEnv[key] = rawValue.replace(/^(['"])(.*)\1$/, "$2");
    }
  }

  return {
    ...process.env,
    ...fileEnv,
    SITES_ENV_READY: "1",
    SITES_PROJECT_ROOT: projectRoot,
    HOME: dirs.home,
    XDG_CONFIG_HOME: dirs.xdg,
    TMPDIR: dirs.tmp,
    WRANGLER_WRITE_LOGS: "false",
    WRANGLER_LOG_PATH: dirs.wranglerLogs,
    MINIFLARE_REGISTRY_PATH: dirs.wranglerRegistry,
    npm_config_cache: dirs.cache,
    npm_config_audit: "false",
    npm_config_fund: "false",
    npm_config_update_notifier: "false",
  };
}

function resolveBin(command) {
  const extension = process.platform === "win32" ? ".cmd" : "";
  const localBin = path.join(projectRoot, "node_modules", ".bin", `${command}${extension}`);
  return existsSync(localBin) ? localBin : command;
}

export function run(command, args = [], options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(resolveBin(command), args, {
      cwd: projectRoot,
      env: sitesEnv(),
      stdio: "inherit",
      shell: process.platform === "win32",
    });

    const timeoutMs = options.timeoutMs ?? 0;
    const timer = timeoutMs > 0
      ? setTimeout(() => child.kill("SIGTERM"), timeoutMs)
      : null;

    child.on("error", (error) => {
      if (timer) clearTimeout(timer);
      reject(error);
    });
    child.on("exit", (code, signal) => {
      if (timer) clearTimeout(timer);
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${command} exited with ${signal ?? code}`));
      }
    });
  });
}

if (scriptPath === path.resolve(process.argv[1] ?? "")) {
  const [, , command, ...args] = process.argv;
  if (!command) {
    console.error("usage: node scripts/sites-env.mjs command [args...]");
    process.exit(64);
  }

  run(command, args).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
