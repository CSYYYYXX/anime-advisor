import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { execFileSync } from "node:child_process";
import Database from "better-sqlite3";

const root = path.resolve(import.meta.dirname, "..");
const data = path.join(root, "data");
const staged = path.join(data, "bangumi.next.db");
const live = path.join(data, "bangumi.db");
const stale = path.join(data, "stale");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");

if (!fs.existsSync(staged)) throw new Error("Staged database data/bangumi.next.db does not exist");

function verifyDatabase(file) {
  const db = new Database(file, { readonly: true });
  const integrity = db.pragma("integrity_check", { simple: true });
  const episodes = db.prepare("SELECT count(*) AS count FROM episodes").get().count;
  const subjects = db.prepare("SELECT count(*) AS count FROM subjects").get().count;
  const archiveDate = db.prepare("SELECT value FROM metadata WHERE key = 'archive_date'").get()?.value;
  db.close();
  if (integrity !== "ok") throw new Error(`Database integrity check failed: ${integrity}`);
  if (subjects < 20_000 || episodes < 100_000 || !archiveDate) {
    throw new Error(`Staged database is incomplete: ${subjects} subjects, ${episodes} episodes, archive ${archiveDate || "unknown"}`);
  }
  return { subjects, episodes, archiveDate };
}

function systemctl(action, unit) {
  execFileSync("systemctl", ["--user", action, unit], { stdio: "inherit" });
}

function optionalSystemctl(action, unit) {
  try {
    execFileSync("systemctl", ["--user", action, unit], { stdio: "ignore" });
  } catch {
    // Older deployments may not have the background units installed yet.
  }
}

const backgroundTimers = [
  "anime-episode-sync.timer",
  "anime-availability-sync.timer",
  "anime-notification-builder.timer",
];
const backgroundServices = [
  "anime-episode-sync.service",
  "anime-availability-sync.service",
  "anime-notification-builder.service",
];

function stopBackgroundJobs() {
  backgroundTimers.forEach((unit) => optionalSystemctl("stop", unit));
  backgroundServices.forEach((unit) => optionalSystemctl("stop", unit));
}

function startBackgroundJobs() {
  backgroundTimers.forEach((unit) => optionalSystemctl("start", unit));
}

function moveIfPresent(source, destination) {
  if (fs.existsSync(source)) fs.renameSync(source, destination);
}

function localHealth() {
  return new Promise((resolve) => {
    const request = http.get("http://127.0.0.1:3001/api/health", { timeout: 2_000 }, (response) => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.on("timeout", () => { request.destroy(); resolve(false); });
    request.on("error", () => resolve(false));
  });
}

async function waitForHealth() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (await localHealth()) return true;
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  return false;
}

const summary = verifyDatabase(staged);
fs.mkdirSync(stale, { recursive: true });
const backup = path.join(stale, `bangumi.db.${stamp}`);
const walBackup = path.join(stale, `bangumi.db-wal.${stamp}`);
const shmBackup = path.join(stale, `bangumi.db-shm.${stamp}`);

stopBackgroundJobs();
systemctl("stop", "anime-advisor.service");
try {
  moveIfPresent(`${live}-wal`, walBackup);
  moveIfPresent(`${live}-shm`, shmBackup);
  moveIfPresent(live, backup);
  fs.renameSync(staged, live);
  fs.chmodSync(live, 0o644);
  systemctl("start", "anime-advisor.service");
  systemctl("start", "anime-advisor-tunnel.service");
  if (!await waitForHealth()) throw new Error("Application did not become healthy after database deployment");
  startBackgroundJobs();
  console.log(`Deployed Archive ${summary.archiveDate}: ${summary.subjects} subjects, ${summary.episodes} episodes`);
} catch (error) {
  try { systemctl("stop", "anime-advisor.service"); } catch {}
  moveIfPresent(`${live}-wal`, path.join(stale, `failed-bangumi.db-wal.${stamp}`));
  moveIfPresent(`${live}-shm`, path.join(stale, `failed-bangumi.db-shm.${stamp}`));
  moveIfPresent(live, path.join(stale, `failed-bangumi.db.${stamp}`));
  moveIfPresent(backup, live);
  systemctl("start", "anime-advisor.service");
  systemctl("start", "anime-advisor-tunnel.service");
  startBackgroundJobs();
  throw error;
}
