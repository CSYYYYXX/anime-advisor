#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const root = path.resolve(import.meta.dirname, "..");
const dataDir = path.join(root, "data");
const backupRoot = path.join(dataDir, "backups");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const destination = path.join(backupRoot, `backup-${stamp}`);
fs.mkdirSync(destination, { recursive: true, mode: 0o700 });

const summary = {};
for (const name of ["app.db", "availability.db"]) {
  const sourcePath = path.join(dataDir, name);
  if (!fs.existsSync(sourcePath)) continue;
  const destinationPath = path.join(destination, name);
  const source = new Database(sourcePath, { readonly: true });
  await source.backup(destinationPath);
  source.close();
  fs.chmodSync(destinationPath, 0o600);
  const backup = new Database(destinationPath, { readonly: true });
  const integrity = backup.pragma("integrity_check", { simple: true });
  const tables = Number(backup.prepare("SELECT count(*) AS count FROM sqlite_master WHERE type = 'table'").get().count);
  backup.close();
  if (integrity !== "ok") throw new Error(`${name} backup integrity check failed: ${integrity}`);
  summary[name] = { integrity, tables, bytes: fs.statSync(destinationPath).size };
}

fs.writeFileSync(path.join(destination, "manifest.json"), `${JSON.stringify({ createdAt: new Date().toISOString(), databases: summary }, null, 2)}\n`, { mode: 0o600 });
const backups = fs.readdirSync(backupRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name.startsWith("backup-"))
  .map((entry) => entry.name)
  .sort()
  .reverse();
for (const expired of backups.slice(14)) fs.rmSync(path.join(backupRoot, expired), { recursive: true, force: true });
console.log(JSON.stringify({ status: "success", destination, databases: summary, retained: Math.min(backups.length, 14) }, null, 2));
