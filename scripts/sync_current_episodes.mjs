#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import Database from "better-sqlite3";
import { EnvHttpProxyAgent, setGlobalDispatcher } from "undici";

const ROOT = path.resolve(import.meta.dirname, "..");
const USER_AGENT = process.env.BANGUMI_USER_AGENT || "csy/comic-recommender/0.1 (https://anime.nst00.com)";
if (process.env.http_proxy || process.env.https_proxy || process.env.HTTP_PROXY || process.env.HTTPS_PROXY) {
  setGlobalDispatcher(new EnvHttpProxyAgent());
}

async function requestJson(url) {
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new Error(`Bangumi API ${response.status}: ${url}`);
  return response.json();
}

function episodeDuration(item) {
  if (Number.isFinite(item.duration_seconds) && item.duration_seconds > 0) return Math.max(1, Math.round(item.duration_seconds / 60));
  return null;
}

const bangumiPath = path.join(ROOT, "data", "bangumi.db");
const appPath = path.join(ROOT, "data", "app.db");
const availabilityPath = path.join(ROOT, "data", "availability.db");
const startedAt = new Date().toISOString();
const bangumi = new Database(bangumiPath);
bangumi.pragma("journal_mode = WAL");
bangumi.pragma("busy_timeout = 5000");
const subjectExists = bangumi.prepare("SELECT 1 FROM subjects WHERE id = ?");
const updateImage = bangumi.prepare("UPDATE subjects SET image = ?, updated_at = ? WHERE id = ?");
const ids = new Set();
let processed = 0;
let changed = 0;

try {
  const calendar = await requestJson("https://api.bgm.tv/calendar");
  for (const day of Array.isArray(calendar) ? calendar : []) {
    for (const item of day.items || []) {
      if (item.type !== 2 || !subjectExists.get(item.id)) continue;
      ids.add(item.id);
      const rawImage = item.images?.common || item.images?.large || item.images?.medium || "";
      if (rawImage) {
        try {
          const image = new URL(String(rawImage).replace(/^http:/, "https:"));
          if (image.protocol === "https:" && image.hostname === "lain.bgm.tv") updateImage.run(image.toString(), new Date().toISOString(), item.id);
        } catch {
          // Invalid remote image data is ignored without affecting episode updates.
        }
      }
    }
  }
  if (fs.existsSync(appPath)) {
    const app = new Database(appPath, { readonly: true });
    if (app.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'user_subject_state'").get()) {
      for (const row of app.prepare(
        "SELECT DISTINCT subject_id FROM user_subject_state WHERE status IN ('watching', 'wish')",
      ).all()) if (subjectExists.get(row.subject_id)) ids.add(row.subject_id);
    }
    app.close();
  }

  const upsert = bangumi.prepare(
    `INSERT INTO episodes(
       id, subject_id, episode_type, sort, name, name_cn, airdate,
       duration_minutes, description, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       subject_id = excluded.subject_id, episode_type = excluded.episode_type,
       sort = excluded.sort, name = excluded.name, name_cn = excluded.name_cn,
       airdate = excluded.airdate, duration_minutes = excluded.duration_minutes,
       description = excluded.description, updated_at = excluded.updated_at`,
  );
  const updateCount = bangumi.prepare(
    `UPDATE subjects SET episode_count = (
       SELECT count(*) FROM episodes WHERE subject_id = ? AND episode_type = 0
     ), updated_at = ? WHERE id = ?`,
  );

  for (const subjectId of ids) {
    const episodes = [];
    let offset = 0;
    while (offset < 1000) {
      const page = await requestJson(`https://api.bgm.tv/v0/episodes?subject_id=${subjectId}&limit=100&offset=${offset}`);
      const pageItems = Array.isArray(page.data) ? page.data : [];
      episodes.push(...pageItems);
      if (pageItems.length < 100 || offset + pageItems.length >= Number(page.total || 0)) break;
      offset += pageItems.length;
    }
    const now = new Date().toISOString();
    bangumi.transaction(() => {
      for (const item of episodes) {
        const before = bangumi.prepare(
          "SELECT airdate, name, name_cn, duration_minutes, description FROM episodes WHERE id = ?",
        ).get(item.id);
        const values = {
          airdate: /^\d{4}-\d{2}-\d{2}$/.test(item.airdate || "") ? item.airdate : null,
          name: String(item.name || ""),
          nameCn: String(item.name_cn || ""),
          duration: episodeDuration(item),
          description: String(item.desc || ""),
        };
        upsert.run(item.id, subjectId, Number(item.type || 0), Number(item.sort || item.ep || 0), values.name, values.nameCn, values.airdate, values.duration, values.description, now);
        if (!before || before.airdate !== values.airdate || before.name !== values.name || before.name_cn !== values.nameCn || before.duration_minutes !== values.duration || before.description !== values.description) changed += 1;
      }
      updateCount.run(subjectId, now, subjectId);
    })();
    processed += 1;
  }

  console.log(JSON.stringify({ status: "success", subjects: processed, episodesChanged: changed, generatedAt: new Date().toISOString() }, null, 2));
} catch (error) {
  const cause = error instanceof Error && error.cause instanceof Error ? `: ${error.cause.message}` : "";
  const message = `${error instanceof Error ? error.message : String(error)}${cause}`;
  console.error(message);
  process.exitCode = 1;
} finally {
  if (fs.existsSync(availabilityPath)) {
    const logDb = new Database(availabilityPath);
    logDb.exec(fs.readFileSync(path.join(ROOT, "src", "lib", "availability-schema.sql"), "utf8"));
    logDb.prepare(
      `INSERT INTO availability_sync_log(source, task, status, processed_count, changed_count, error, started_at, finished_at)
       VALUES ('bangumi-api', 'episode-sync', ?, ?, ?, ?, ?, ?)`,
    ).run(process.exitCode ? "failed" : "success", processed, changed, process.exitCode ? "Episode sync failed; see service log" : null, startedAt, new Date().toISOString());
    logDb.close();
  }
  bangumi.close();
}
