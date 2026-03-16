import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";

const projectRoot = process.cwd();
const devDistDir = ".next-dev";
const serverRoot = path.join(projectRoot, devDistDir, "server");
const chunkDir = path.join(serverRoot, "chunks");
const vendorDir = path.join(serverRoot, "vendor-chunks");
const chunkVendorDir = path.join(chunkDir, "vendor-chunks");
const scanIntervalMs = 300;

async function pathExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function syncServerChunks() {
  const hasChunkDir = await pathExists(chunkDir);
  if (!hasChunkDir) return;

  const entries = await fs.readdir(chunkDir, { withFileTypes: true });
  const chunkFiles = entries
    .filter((entry) => entry.isFile() && /^\d+\.js$/.test(entry.name))
    .map((entry) => entry.name);

  await Promise.all(
    chunkFiles.map(async (fileName) => {
      const from = path.join(chunkDir, fileName);
      const to = path.join(serverRoot, fileName);
      const targetExists = await pathExists(to);
      if (targetExists) return;

      try {
        await fs.copyFile(from, to);
      } catch {
        // Best-effort sync; Next may still be writing chunk.
      }
    })
  );

  await syncVendorChunks();
}

async function listJavaScriptFiles(dirPath) {
  const exists = await pathExists(dirPath);
  if (!exists) return [];
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".js"))
    .map((entry) => entry.name);
}

async function copyMissingFiles(input) {
  const names = await listJavaScriptFiles(input.fromDir);
  if (names.length === 0) return;

  await fs.mkdir(input.toDir, { recursive: true });

  await Promise.all(
    names.map(async (fileName) => {
      const from = path.join(input.fromDir, fileName);
      const to = path.join(input.toDir, fileName);
      const exists = await pathExists(to);
      if (exists) return;

      try {
        await fs.copyFile(from, to);
      } catch {
        // Best-effort sync; Next may still be writing chunk.
      }
    })
  );
}

async function syncVendorChunks() {
  await copyMissingFiles({
    fromDir: vendorDir,
    toDir: chunkVendorDir
  });
  await copyMissingFiles({
    fromDir: chunkVendorDir,
    toDir: vendorDir
  });
}

function startChunkSyncLoop() {
  const timer = setInterval(() => {
    syncServerChunks().catch(() => {
      // Best-effort background sync only.
    });
  }, scanIntervalMs);

  timer.unref();
  return timer;
}

function run() {
  fs.mkdir(path.join(projectRoot, devDistDir), { recursive: true }).catch(() => {});

  const child = spawn("node_modules/.bin/next", ["dev"], {
    stdio: "inherit",
    cwd: projectRoot,
    env: {
      ...process.env,
      NEXT_DIST_DIR: devDistDir
    }
  });

  const syncTimer = startChunkSyncLoop();

  const shutdown = () => {
    clearInterval(syncTimer);
    if (!child.killed) child.kill("SIGINT");
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  child.on("exit", (code, signal) => {
    clearInterval(syncTimer);
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 0);
  });
}

run();
