#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import Database from "better-sqlite3";
import { EnvHttpProxyAgent, setGlobalDispatcher } from "undici";

const ROOT = path.resolve(import.meta.dirname, "..");
const DEFAULT_COUNTRIES = ["CN", "JP", "US", "HK", "TW"];
let observedRemainingQuota = null;
let tmdbRequestCount = 0;
if (process.env.http_proxy || process.env.https_proxy || process.env.HTTP_PROXY || process.env.HTTPS_PROXY) {
  setGlobalDispatcher(new EnvHttpProxyAgent());
}
const KNOWN_PROVIDERS = new Map([
  ["netflix", ["netflix", "https://www.netflix.com/"]],
  ["amazon prime video", ["amazon-prime-video", "https://www.primevideo.com/"]],
  ["amazon video", ["amazon-prime-video", "https://www.primevideo.com/"]],
  ["disney plus", ["disney-plus", "https://www.disneyplus.com/"]],
  ["crunchyroll", ["crunchyroll", "https://www.crunchyroll.com/"]],
  ["hidive", ["hidive", "https://www.hidive.com/"]],
  ["hulu", ["hulu", "https://www.hulu.com/"]],
  ["u next", ["unext", "https://video.unext.jp/"]],
  ["d anime store", ["danime", "https://animestore.docomo.ne.jp/"]],
  ["abema", ["abema", "https://abema.tv/"]],
  ["bilibili", ["bilibili-global", "https://www.bilibili.tv/"]],
  ["bahamut anime crazy", ["bahamut-anime", "https://ani.gamer.com.tw/"]],
]);

function parseArgs(argv) {
  const parsed = { limit: 200, countries: DEFAULT_COUNTRIES, extractOnly: false, sampleOnly: false };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--extract-only") parsed.extractOnly = true;
    if (argv[index] === "--sample-only") parsed.sampleOnly = true;
    if (argv[index] === "--limit") parsed.limit = Math.max(1, Math.min(5000, Number(argv[++index]) || 200));
    if (argv[index] === "--countries") {
      const values = String(argv[++index] || "").toUpperCase().split(",").map((item) => item.trim()).filter((item) => /^[A-Z]{2}$/.test(item));
      if (values.length) parsed.countries = [...new Set(values)];
    }
  }
  return parsed;
}

function readServiceEnvironment() {
  const file = path.join(ROOT, "data", "app-service.env");
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(fs.readFileSync(file, "utf8").split(/\r?\n/).flatMap((line) => {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    return match ? [[match[1], match[2].replace(/^['"]|['"]$/g, "")]] : [];
  }));
}

function extractImdb(infobox) {
  return infobox.match(/imdb[^\r\n]{0,160}?(tt\d{5,12})/i)?.[1] || null;
}

function normalizeProviderName(name) {
  return String(name || "").toLowerCase().replace(/\+/g, " plus ").replace(/[^a-z0-9]+/g, " ").trim();
}

function providerIdentity(provider) {
  const known = KNOWN_PROVIDERS.get(normalizeProviderName(provider.provider_name));
  return known
    ? { id: known[0], homepageUrl: known[1] }
    : { id: `tmdb-${provider.provider_id}`, homepageUrl: "https://www.themoviedb.org/" };
}

function mergeCountries(raw, country) {
  let countries = [];
  try { countries = JSON.parse(raw || "[]"); } catch { countries = []; }
  return JSON.stringify([...new Set([...countries.filter((item) => typeof item === "string"), country])]);
}

function chooseTmdbResult(found, platform) {
  const movies = Array.isArray(found.movie_results) ? found.movie_results : [];
  const shows = Array.isArray(found.tv_results) ? found.tv_results : [];
  if (platform === "剧场版" && movies.length) return { type: "movie", item: movies[0] };
  if ((platform === "TV" || platform === "WEB") && shows.length) return { type: "tv", item: shows[0] };
  if (shows.length === 1 && !movies.length) return { type: "tv", item: shows[0] };
  if (movies.length === 1 && !shows.length) return { type: "movie", item: movies[0] };
  return null;
}

function normalizeTitle(value) {
  return String(value || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function bigrams(value) {
  const normalized = normalizeTitle(value);
  if (normalized.length < 2) return normalized ? [normalized] : [];
  return Array.from({ length: normalized.length - 1 }, (_, index) => normalized.slice(index, index + 2));
}

function titleSimilarity(left, right) {
  const a = normalizeTitle(left);
  const b = normalizeTitle(right);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const leftBigrams = bigrams(a);
  const rightBigrams = bigrams(b);
  const counts = new Map();
  for (const item of leftBigrams) counts.set(item, (counts.get(item) || 0) + 1);
  let overlap = 0;
  for (const item of rightBigrams) {
    const remaining = counts.get(item) || 0;
    if (!remaining) continue;
    overlap += 1;
    counts.set(item, remaining - 1);
  }
  return (2 * overlap) / Math.max(1, leftBigrams.length + rightBigrams.length);
}

function mediaTitle(item) {
  return item.name || item.title || "";
}

function mediaOriginalTitle(item) {
  return item.original_name || item.original_title || "";
}

function mediaYear(item) {
  const value = item.first_air_date || item.release_date || "";
  return /^\d{4}/.test(value) ? Number(value.slice(0, 4)) : null;
}

function scoreTitleResult(subject, item) {
  const subjectTitles = [subject.name, subject.name_cn].filter(Boolean);
  const externalTitles = [mediaTitle(item), mediaOriginalTitle(item)].filter(Boolean);
  const similarity = Math.max(...subjectTitles.flatMap((left) => externalTitles.map((right) => titleSimilarity(left, right))), 0);
  const externalYear = mediaYear(item);
  let yearScore = 0;
  if (subject.year && externalYear) {
    const difference = Math.abs(subject.year - externalYear);
    yearScore = difference === 0 ? 0.2 : difference === 1 ? 0.1 : difference <= 2 ? 0.03 : -0.12;
  }
  return Math.max(0, Math.min(1, similarity * 0.75 + yearScore + 0.05));
}

function expectedTmdbType(platform) {
  return platform === "剧场版" ? "movie" : "tv";
}

function currentQuarterRange(now = new Date()) {
  const quarterMonth = Math.floor(now.getUTCMonth() / 3) * 3;
  const from = new Date(Date.UTC(now.getUTCFullYear(), quarterMonth, 1)).toISOString().slice(0, 10);
  const to = new Date(Date.UTC(now.getUTCFullYear(), quarterMonth + 3, 0)).toISOString().slice(0, 10);
  return { from, to };
}

function collectPriorityIds(appPath) {
  const ids = new Set();
  if (!fs.existsSync(appPath)) return ids;
  const app = new Database(appPath, { readonly: true });
  try {
    if (app.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'user_subject_state'").get()) {
      for (const row of app.prepare("SELECT DISTINCT subject_id FROM user_subject_state WHERE status IN ('watching', 'wish')").all()) ids.add(row.subject_id);
    }
    if (app.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'recommendation_events'").get()) {
      for (const row of app.prepare("SELECT result_ids FROM recommendation_events WHERE created_at >= datetime('now', '-30 days') ORDER BY created_at DESC LIMIT 500").all()) {
        try {
          for (const id of JSON.parse(row.result_ids || "[]")) if (Number.isInteger(id) && id > 0) ids.add(id);
        } catch {
          // Invalid historical event payloads are ignored.
        }
      }
    }
  } finally {
    app.close();
  }
  return ids;
}

function selectStratifiedSample(pool, limit, priorityIds) {
  const { from, to } = currentQuarterRange();
  const byRefreshPriority = (left, right) => {
    if (!left.last_checked_at && right.last_checked_at) return -1;
    if (left.last_checked_at && !right.last_checked_at) return 1;
    if (left.last_checked_at !== right.last_checked_at) return String(left.last_checked_at || "").localeCompare(String(right.last_checked_at || ""));
    return right.votes - left.votes;
  };
  const selected = [];
  const seen = new Set();
  const take = (rows, count) => {
    for (const row of [...rows].sort(byRefreshPriority)) {
      if (selected.length >= limit || count <= 0) break;
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      selected.push(row);
      count -= 1;
    }
  };
  const quota = Math.max(1, Math.floor(limit * 0.16));
  take(pool.filter((row) => priorityIds.has(row.id)), Math.max(quota, Math.floor(limit * 0.2)));
  const nonPriority = pool.filter((row) => !priorityIds.has(row.id));
  take(nonPriority.filter((row) => row.date >= from && row.date <= to), quota);
  take(nonPriority.filter((row) => row.platform === "剧场版"), quota);
  take(nonPriority.filter((row) => row.is_sequel), quota);
  take(nonPriority.filter((row) => row.votes >= 10 && row.votes <= 300), quota);
  take([...nonPriority].sort((left, right) => right.votes - left.votes), quota);
  take(pool, limit - selected.length);
  return selected;
}

function describeSample(rows, priorityIds) {
  const { from, to } = currentQuarterRange();
  return {
    priority: rows.filter((row) => priorityIds.has(row.id)).length,
    currentQuarter: rows.filter((row) => row.date >= from && row.date <= to).length,
    movies: rows.filter((row) => row.platform === "剧场版").length,
    sequels: rows.filter((row) => row.is_sequel).length,
    lowerVisibility: rows.filter((row) => row.votes >= 10 && row.votes <= 300).length,
    popular: rows.filter((row) => row.votes >= 3000).length,
    withImdbId: rows.filter((row) => row.imdb_id).length,
  };
}

async function tmdbRequest(pathname, token, apiKey, query = {}) {
  tmdbRequestCount += 1;
  const url = new URL(`https://api.themoviedb.org/3${pathname}`);
  Object.entries(query).forEach(([key, value]) => url.searchParams.set(key, String(value)));
  if (!token) url.searchParams.set("api_key", apiKey);
  const response = await fetch(url, {
    headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    signal: AbortSignal.timeout(20_000),
  });
  const remainingHeader = response.headers.get("x-ratelimit-remaining");
  const remaining = remainingHeader === null ? Number.NaN : Number(remainingHeader);
  if (Number.isFinite(remaining)) observedRemainingQuota = remaining;
  if (!response.ok) throw new Error(`TMDB ${response.status} for ${pathname}`);
  return response.json();
}

const options = parseArgs(process.argv.slice(2));
const serviceEnvironment = readServiceEnvironment();
const token = process.env.TMDB_API_TOKEN || serviceEnvironment.TMDB_API_TOKEN || "";
const apiKey = process.env.TMDB_API_KEY || serviceEnvironment.TMDB_API_KEY || "";
const startedAt = new Date().toISOString();
const bangumi = new Database(path.join(ROOT, "data", "bangumi.db"), { readonly: true });
const availability = new Database(path.join(ROOT, "data", "availability.db"));
availability.pragma("journal_mode = WAL");
availability.pragma("busy_timeout = 5000");
availability.pragma("foreign_keys = ON");
availability.exec(fs.readFileSync(path.join(ROOT, "src", "lib", "availability-schema.sql"), "utf8"));
const syncLogColumns = new Set(availability.prepare("PRAGMA table_info(availability_sync_log)").all().map((column) => column.name));
if (!syncLogColumns.has("request_count")) availability.exec("ALTER TABLE availability_sync_log ADD COLUMN request_count INTEGER NOT NULL DEFAULT 0");

const saveExternal = availability.prepare(
  `INSERT INTO subject_external_id(
     subject_id, source, external_id, source_url, mapping_confidence, review_status, updated_at
   ) VALUES (?, ?, ?, ?, ?, ?, ?)
   ON CONFLICT(subject_id, source) DO UPDATE SET
     external_id = CASE WHEN locked = 1 THEN external_id ELSE excluded.external_id END,
     source_url = CASE WHEN locked = 1 THEN source_url ELSE excluded.source_url END,
     mapping_confidence = CASE WHEN locked = 1 THEN mapping_confidence ELSE excluded.mapping_confidence END,
     review_status = CASE WHEN locked = 1 THEN review_status ELSE excluded.review_status END,
     updated_at = excluded.updated_at`,
);
const writeLog = availability.prepare(
  `INSERT INTO availability_sync_log(source, task, status, processed_count, changed_count, request_count, remaining_quota, error, started_at, finished_at)
   VALUES ('tmdb-justwatch', 'availability-sync', ?, ?, ?, ?, ?, ?, ?, ?)`,
);

let extracted = 0;
availability.transaction(() => {
  for (const row of bangumi.prepare("SELECT id, infobox FROM subjects WHERE infobox LIKE '%IMDb%' OR infobox LIKE '%imdb_%'").iterate()) {
    const imdb = extractImdb(row.infobox);
    if (!imdb) continue;
    saveExternal.run(row.id, "imdb", imdb, `https://www.imdb.com/title/${imdb}/`, 1, "accepted", startedAt);
    extracted += 1;
  }
})();

const imdbBySubject = new Map(availability.prepare(
  "SELECT subject_id, external_id FROM subject_external_id WHERE source = 'imdb' AND review_status = 'accepted'",
).all().map((mapping) => [mapping.subject_id, mapping.external_id]));
const tmdbMappingBySubjectAndType = new Map(availability.prepare(
  `SELECT subject_id, source, external_id, source_url, mapping_confidence,
          review_status, locked, updated_at
   FROM subject_external_id WHERE source IN ('tmdb_movie', 'tmdb_tv')`,
).all().map((mapping) => [`${mapping.subject_id}:${mapping.source.slice(5)}`, mapping]));
const lastCheckedBySubject = new Map(availability.prepare(
  "SELECT subject_id, max(checked_at) AS checked_at FROM streaming_offer WHERE source = 'tmdb-justwatch' GROUP BY subject_id",
).all().map((row) => [row.subject_id, row.checked_at]));
const pool = bangumi.prepare(
  `SELECT s.id, s.name, s.name_cn, s.date, s.year, s.platform, s.votes,
          EXISTS(
            SELECT 1 FROM subject_relations r
            WHERE r.subject_id = s.id AND r.relation_type IN ('2', '3')
          ) AS is_sequel
   FROM subjects s
   WHERE s.nsfw = 0 AND s.score > 0 AND s.votes > 0
     AND s.platform IN ('TV', 'WEB', 'OVA', '剧场版')`,
).all().map((subject) => ({
  ...subject,
  imdb_id: imdbBySubject.get(subject.id) || null,
  last_checked_at: lastCheckedBySubject.get(subject.id) || null,
  existing_tmdb_status: tmdbMappingBySubjectAndType.get(`${subject.id}:${expectedTmdbType(subject.platform)}`)?.review_status || null,
}));
const priorityIds = collectPriorityIds(path.join(ROOT, "data", "app.db"));
const rows = selectStratifiedSample(
  pool.filter((row) => row.existing_tmdb_status !== "pending" && row.existing_tmdb_status !== "rejected"),
  options.limit,
  priorityIds,
);
const sampleComposition = describeSample(rows, priorityIds);

if (options.sampleOnly || options.extractOnly || (!token && !apiKey)) {
  const reason = options.sampleOnly
    ? "TMDB lookup disabled by --sample-only"
    : options.extractOnly
      ? "TMDB lookup disabled by --extract-only"
      : "TMDB_API_TOKEN or TMDB_API_KEY is not configured";
  const sample = {
    status: "skipped",
    extractedImdbMappings: extracted,
    sampleSize: rows.length,
    sampleComposition,
    sampleSubjects: rows.map((row) => ({ id: row.id, name: row.name, year: row.year, platform: row.platform, votes: row.votes })),
    reason,
  };
  if (options.sampleOnly) {
    fs.writeFileSync(path.join(ROOT, "data", "availability-sample.json"), `${JSON.stringify(sample, null, 2)}\n`, { mode: 0o600 });
  }
  writeLog.run("skipped", rows.length, extracted, tmdbRequestCount, observedRemainingQuota, reason, startedAt, new Date().toISOString());
  console.log(JSON.stringify(sample, null, 2));
  availability.close();
  bangumi.close();
  process.exit(0);
}

const upsertProvider = availability.prepare(
  `INSERT INTO streaming_provider(id, name, short_name, homepage_url, countries_json, updated_at)
   VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
   ON CONFLICT(id) DO UPDATE SET
     name = excluded.name, short_name = excluded.short_name,
     homepage_url = CASE WHEN streaming_provider.homepage_url = '' THEN excluded.homepage_url ELSE streaming_provider.homepage_url END,
     countries_json = excluded.countries_json, updated_at = excluded.updated_at`,
);
const upsertOffer = availability.prepare(
  `INSERT INTO streaming_offer(
     subject_id, country_code, provider_id, offer_type, source, source_offer_id,
     source_url, checked_at, expires_at, updated_at
   ) VALUES (?, ?, ?, ?, 'tmdb-justwatch', ?, ?, ?, ?, ?)
   ON CONFLICT(subject_id, country_code, provider_id, offer_type, source) DO UPDATE SET
     source_offer_id = excluded.source_offer_id, source_url = excluded.source_url,
     checked_at = excluded.checked_at, expires_at = excluded.expires_at,
     updated_at = excluded.updated_at`,
);
const deleteOffers = availability.prepare(
  "DELETE FROM streaming_offer WHERE subject_id = ? AND country_code = ? AND source = 'tmdb-justwatch'",
);
const getProvider = availability.prepare("SELECT countries_json FROM streaming_provider WHERE id = ?");
let processed = 0;
let changed = 0;
const mapped = { movie: 0, tv: 0 };
const mappingStats = { existing: 0, imdbExact: 0, titleAutoAccepted: 0, titlePending: 0, rejectedOrPendingExisting: 0, unmatched: 0 };
const mappingReview = [];
const countryKnown = Object.fromEntries(options.countries.map((country) => [country, 0]));

async function resolveTmdbMapping(row) {
  const expectedType = expectedTmdbType(row.platform);
  const alternateType = expectedType === "movie" ? "tv" : "movie";
  const expectedMapping = tmdbMappingBySubjectAndType.get(`${row.id}:${expectedType}`);
  const alternateMapping = tmdbMappingBySubjectAndType.get(`${row.id}:${alternateType}`);
  const existing = expectedMapping?.review_status === "accepted"
    ? expectedMapping
    : alternateMapping?.review_status === "accepted"
      ? alternateMapping
      : expectedMapping;
  if (existing?.review_status === "accepted") {
    mappingStats.existing += 1;
    return { type: existing.source.slice(5), externalId: existing.external_id, confidence: existing.mapping_confidence, method: "existing", status: "accepted" };
  }
  if (existing && (existing.locked || existing.review_status === "rejected" || existing.review_status === "pending")) {
    mappingStats.rejectedOrPendingExisting += 1;
    return null;
  }
  if (row.imdb_id) {
    const found = await tmdbRequest(`/find/${row.imdb_id}`, token, apiKey, { external_source: "imdb_id" });
    const selection = chooseTmdbResult(found, row.platform);
    if (selection) {
      const externalId = String(selection.item.id);
      saveExternal.run(row.id, `tmdb_${selection.type}`, externalId, `https://www.themoviedb.org/${selection.type}/${externalId}`, 1, "accepted", new Date().toISOString());
      mappingStats.imdbExact += 1;
      return { type: selection.type, externalId, confidence: 1, method: "imdb", status: "accepted" };
    }
  }

  let best = null;
  for (const query of [...new Set([row.name, row.name_cn].filter(Boolean))].slice(0, 2)) {
    const yearKey = expectedType === "movie" ? "primary_release_year" : "first_air_date_year";
    const found = await tmdbRequest(`/search/${expectedType}`, token, apiKey, {
      query,
      include_adult: "false",
      ...(row.year ? { [yearKey]: row.year } : {}),
    });
    for (const item of (Array.isArray(found.results) ? found.results : []).slice(0, 10)) {
      const confidence = scoreTitleResult(row, item);
      if (!best || confidence > best.confidence) best = { item, confidence };
    }
    if (best?.confidence >= 0.92) break;
  }
  if (!best || best.confidence < 0.72) {
    mappingStats.unmatched += 1;
    return null;
  }
  const externalId = String(best.item.id);
  const status = best.confidence >= 0.92 ? "accepted" : "pending";
  saveExternal.run(row.id, `tmdb_${expectedType}`, externalId, `https://www.themoviedb.org/${expectedType}/${externalId}`, best.confidence, status, new Date().toISOString());
  mappingReview.push({
    subjectId: row.id,
    bangumiTitle: row.name,
    bangumiTitleCn: row.name_cn,
    bangumiYear: row.year,
    bangumiPlatform: row.platform,
    tmdbType: expectedType,
    tmdbId: externalId,
    tmdbTitle: mediaTitle(best.item),
    tmdbOriginalTitle: mediaOriginalTitle(best.item),
    tmdbYear: mediaYear(best.item),
    confidence: Number(best.confidence.toFixed(4)),
    reviewStatus: status,
    tmdbUrl: `https://www.themoviedb.org/${expectedType}/${externalId}`,
  });
  if (status === "pending") {
    mappingStats.titlePending += 1;
    return null;
  }
  mappingStats.titleAutoAccepted += 1;
  return { type: expectedType, externalId, confidence: best.confidence, method: "title", status };
}

try {
  for (const row of rows) {
    processed += 1;
    const selection = await resolveTmdbMapping(row);
    if (!selection) continue;
    mapped[selection.type] += 1;
    const providerData = await tmdbRequest(`/${selection.type}/${selection.externalId}/watch/providers`, token, apiKey);
    for (const country of options.countries) {
      const region = providerData.results?.[country];
      const offers = [];
      if (region?.link) {
        for (const offerType of ["flatrate", "free", "ads", "rent", "buy"]) {
          for (const provider of region[offerType] || []) offers.push({ offerType, provider });
        }
      }
      availability.transaction(() => {
        deleteOffers.run(row.id, country);
        for (const offer of offers) {
          const identity = providerIdentity(offer.provider);
          const existing = getProvider.get(identity.id);
          upsertProvider.run(identity.id, offer.provider.provider_name, offer.provider.provider_name, identity.homepageUrl, mergeCountries(existing?.countries_json, country));
          const checkedAt = new Date().toISOString();
          const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
          upsertOffer.run(row.id, country, identity.id, offer.offerType, String(offer.provider.provider_id), region.link, checkedAt, expiresAt, checkedAt);
        }
      })();
      if (offers.length) {
        countryKnown[country] += 1;
        changed += offers.length;
      }
    }
  }
  const totalMapped = mapped.movie + mapped.tv;
  const generatedAt = new Date().toISOString();
  const countryReport = Object.fromEntries(options.countries.map((country) => [country, {
    subjectsWithOffers: countryKnown[country],
    coverageOfSample: processed ? Number((countryKnown[country] / processed).toFixed(4)) : 0,
    coverageOfAcceptedMappings: totalMapped ? Number((countryKnown[country] / totalMapped).toFixed(4)) : 0,
  }]));
  const launchCandidate = Object.entries(countryReport)
    .sort(([, left], [, right]) => right.coverageOfSample - left.coverageOfSample)[0] || null;
  const report = {
    status: "success", generatedAt, sampleSize: rows.length, processed,
    mapped: totalMapped, mappingRate: processed ? Number((totalMapped / processed).toFixed(4)) : 0,
    mappingByType: mapped, mappingMethods: mappingStats, sampleComposition, offersChanged: changed,
    tmdbRequestCount,
    remainingQuota: observedRemainingQuota,
    automaticAcceptanceAccuracy: null,
    automaticAcceptanceTarget: 0.95,
    accuracyNote: "Review title-based mappings in availability-mapping-review.json or the admin queue before approving the experiment.",
    countries: countryReport,
    launchRegionCandidate: launchCandidate && launchCandidate[1].coverageOfSample > 0 ? { countryCode: launchCandidate[0], ...launchCandidate[1] } : null,
    attribution: {
      availability: "JustWatch via TMDB Watch Providers",
      tmdb: "https://www.themoviedb.org/",
      justwatch: "https://www.justwatch.com/",
    },
  };
  fs.writeFileSync(path.join(ROOT, "data", "availability-feasibility-report.json"), `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
  fs.writeFileSync(path.join(ROOT, "data", "availability-mapping-review.json"), `${JSON.stringify({ generatedAt, mappings: mappingReview }, null, 2)}\n`, { mode: 0o600 });
  writeLog.run("success", processed, changed, tmdbRequestCount, observedRemainingQuota, null, startedAt, generatedAt);
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  writeLog.run("failed", processed, changed, tmdbRequestCount, observedRemainingQuota, message.slice(0, 1000), startedAt, new Date().toISOString());
  console.error(message);
  process.exitCode = 1;
} finally {
  availability.close();
  bangumi.close();
}
