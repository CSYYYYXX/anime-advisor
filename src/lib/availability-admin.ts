import "server-only";

import { getAppDb } from "./app-db";
import { getAvailabilityDb } from "./availability-db";
import { getDb, getSubject, getSubjects } from "./db";
import type { AvailabilityAdminData, OfferType } from "./types";

function value(row: unknown, key: string): number {
  return Number((row as Record<string, unknown> | undefined)?.[key] || 0);
}

export function getAvailabilityAdminData(): AvailabilityAdminData {
  const db = getAvailabilityDb();
  const now = new Date();
  const month = now.getMonth() + 1;
  const seasonMonth = (month >= 10 ? 10 : month >= 7 ? 7 : month >= 4 ? 4 : 1) as 1 | 4 | 7 | 10;
  const seasonYear = now.getFullYear();
  const seasonStart = `${seasonYear}-${String(seasonMonth).padStart(2, "0")}-01`;
  const nextSeasonYear = seasonMonth === 10 ? seasonYear + 1 : seasonYear;
  const nextSeasonMonth = seasonMonth === 10 ? 1 : seasonMonth + 3;
  const seasonEnd = `${nextSeasonYear}-${String(nextSeasonMonth).padStart(2, "0")}-01`;
  const seasonRows = (getDb()?.prepare(
    `SELECT id FROM subjects
     WHERE nsfw = 0 AND date >= ? AND date < ? AND platform IN ('TV', 'WEB')
     ORDER BY votes DESC`,
  ).all(seasonStart, seasonEnd) || []) as Array<{ id: number }>;
  const seasonIds = seasonRows.map((row) => row.id);
  const seasonPlaceholders = seasonIds.map(() => "?").join(",");
  const mappedSeasonIds = new Set<number>();
  const offeredSeasonIds = new Set<number>();
  if (seasonIds.length) {
    for (const row of db.prepare(
      `SELECT DISTINCT subject_id FROM subject_external_id
       WHERE review_status = 'accepted' AND source IN ('tmdb_tv', 'tmdb_movie')
         AND subject_id IN (${seasonPlaceholders})`,
    ).all(...seasonIds) as Array<{ subject_id: number }>) mappedSeasonIds.add(row.subject_id);
    for (const row of db.prepare(
      `SELECT DISTINCT subject_id FROM streaming_offer WHERE subject_id IN (${seasonPlaceholders})
       UNION
       SELECT DISTINCT subject_id FROM availability_override
       WHERE active = 1 AND status = 'available' AND subject_id IN (${seasonPlaceholders})`,
    ).all(...seasonIds, ...seasonIds) as Array<{ subject_id: number }>) offeredSeasonIds.add(row.subject_id);
  }
  const summary = db.prepare(
    `SELECT count(*) AS mappings,
            sum(CASE WHEN review_status = 'accepted' THEN 1 ELSE 0 END) AS accepted,
            sum(CASE WHEN review_status = 'pending' THEN 1 ELSE 0 END) AS pending
     FROM subject_external_id`,
  ).get();
  const offerSummary = db.prepare(
    `SELECT count(*) AS offers,
            sum(CASE WHEN expires_at IS NOT NULL AND datetime(expires_at) <= datetime('now') THEN 1 ELSE 0 END) AS stale
     FROM streaming_offer`,
  ).get();
  const overrideSummary = db.prepare("SELECT count(*) AS count FROM availability_override WHERE active = 1").get();
  const reportSummary = db.prepare("SELECT count(*) AS count FROM availability_report WHERE status = 'pending'").get();
  const trackingSummary = getAppDb().prepare(
    `SELECT count(DISTINCT user_id) AS users,
            sum(CASE WHEN status = 'watching' THEN 1 ELSE 0 END) AS watching
     FROM user_subject_state`,
  ).get();
  const clickSummary = getAppDb().prepare(
    `WITH telemetry_boundary AS (
       SELECT min(created_at) AS started_at FROM product_event
       WHERE event_type = 'recommendation_request' AND json_valid(details_json)
         AND json_extract(details_json, '$.telemetryVersion') = 1
         AND datetime(created_at) >= datetime('now', '-7 days')
     )
     SELECT count(*) AS count,
            sum(CASE WHEN json_extract(event.details_json, '$.surface') = 'recommendation'
              AND boundary.started_at IS NOT NULL
              AND datetime(event.created_at) >= datetime(boundary.started_at)
              THEN 1 ELSE 0 END) AS recommendation_clicks
     FROM product_event event CROSS JOIN telemetry_boundary boundary
     WHERE event.event_type = 'provider_click' AND json_valid(event.details_json)
       AND datetime(event.created_at) >= datetime('now', '-7 days')`,
  ).get();
  const libraryActivity = getAppDb().prepare(
    `SELECT
       sum(CASE WHEN next_status = 'wish' THEN 1 ELSE 0 END) AS wishes,
       sum(CASE WHEN next_status = 'watching' AND COALESCE(previous_status, '') <> 'watching' THEN 1 ELSE 0 END) AS watching_starts,
       count(DISTINCT CASE WHEN action = 'update' AND episode_progress > 0 THEN user_id END) AS progress_users
     FROM user_subject_event WHERE datetime(created_at) >= datetime('now', '-7 days')`,
  ).get();
  const calendarActivity = getAppDb().prepare(
    `SELECT count(*) AS users,
            sum(CASE WHEN views >= 2 THEN 1 ELSE 0 END) AS returning_users
     FROM (
       SELECT user_id, count(*) AS views FROM product_event
       WHERE event_type = 'calendar_view' AND datetime(created_at) >= datetime('now', '-7 days')
       GROUP BY user_id
     )`,
  ).get();
  const recommendationRequestSummary = getAppDb().prepare(
    `SELECT count(*) AS requests,
            sum(CASE WHEN json_extract(details_json, '$.telemetryVersion') = 1 THEN 1 ELSE 0 END) AS telemetry_requests,
            sum(CASE WHEN json_extract(details_json, '$.status') = 'success' THEN 1 ELSE 0 END) AS successes,
            sum(CASE WHEN json_extract(details_json, '$.status') = 'no_result' THEN 1 ELSE 0 END) AS no_result,
            sum(CASE WHEN json_extract(details_json, '$.platformFilteredNoResult') = 1 THEN 1 ELSE 0 END) AS platform_no_result,
            sum(CASE WHEN json_extract(details_json, '$.status') = 'success' AND json_extract(details_json, '$.availabilityMode') = 'require' THEN 1 ELSE 0 END) AS require_requests,
            sum(COALESCE(json_extract(details_json, '$.providerImpressions'), 0)) AS provider_impressions,
            sum(COALESCE(json_extract(details_json, '$.hardConditionCheckedResults'), 0)) AS hard_checked,
            sum(COALESCE(json_extract(details_json, '$.hardConditionViolationCount'), 0)) AS hard_violations,
            sum(CASE WHEN json_extract(details_json, '$.telemetryVersion') = 1 THEN COALESCE(json_extract(details_json, '$.resultCount'), 0) ELSE 0 END) AS audited_result_count,
            sum(COALESCE(json_extract(details_json, '$.excludedRecommendationViolationCount'), 0)) AS excluded_violations,
            sum(COALESCE(json_extract(details_json, '$.modelCalls'), 0)) AS model_calls,
            sum(COALESCE(json_extract(details_json, '$.modelInputTokens'), 0)) AS model_input_tokens,
            sum(COALESCE(json_extract(details_json, '$.modelOutputTokens'), 0)) AS model_output_tokens,
            sum(COALESCE(json_extract(details_json, '$.tmdbRequests'), 0)) AS tmdb_requests
     FROM product_event
     WHERE event_type = 'recommendation_request'
       AND json_valid(details_json)
       AND datetime(created_at) >= datetime('now', '-7 days')`,
  ).get();
  const wishConversionRows = getAppDb().prepare(
    `WITH requests AS (
       SELECT user_id, created_at,
              CASE WHEN json_extract(details_json, '$.availabilityMode') = 'ignore' THEN 0 ELSE 1 END AS availability_enabled
       FROM product_event
       WHERE event_type = 'recommendation_request' AND json_valid(details_json)
         AND json_extract(details_json, '$.status') = 'success'
         AND datetime(created_at) >= datetime('now', '-7 days')
     )
     SELECT availability_enabled, count(*) AS requests,
            sum(CASE WHEN EXISTS (
              SELECT 1 FROM user_subject_event event
              WHERE event.user_id = requests.user_id AND event.next_status = 'wish'
                AND datetime(event.created_at) >= datetime(requests.created_at)
                AND datetime(event.created_at) <= datetime(requests.created_at, '+24 hours')
            ) THEN 1 ELSE 0 END) AS wish_conversions,
            sum(CASE WHEN EXISTS (
              SELECT 1 FROM user_subject_event event
              WHERE event.user_id = requests.user_id AND event.next_status = 'watching'
                AND datetime(event.created_at) >= datetime(requests.created_at)
                AND datetime(event.created_at) <= datetime(requests.created_at, '+24 hours')
            ) THEN 1 ELSE 0 END) AS watching_conversions
     FROM requests GROUP BY availability_enabled`,
  ).all() as Array<{ availability_enabled: number; requests: number; wish_conversions: number; watching_conversions: number }>;
  const recommendationDurations = (getAppDb().prepare(
    `SELECT CAST(json_extract(details_json, '$.durationMs') AS INTEGER) AS duration
     FROM product_event
     WHERE event_type = 'recommendation_request'
       AND json_extract(details_json, '$.status') = 'success'
       AND datetime(created_at) >= datetime('now', '-7 days')
     ORDER BY duration`,
  ).all() as Array<{ duration: number }>).map((row) => Number(row.duration)).filter(Number.isFinite);
  const percentile = (values: number[], fraction: number): number | null => values.length
    ? values[Math.min(values.length - 1, Math.max(0, Math.ceil(values.length * fraction) - 1))]
    : null;
  const mappingReviewSummary = db.prepare(
    `SELECT count(*) AS sample,
            sum(CASE WHEN review_status = 'accepted' THEN 1 ELSE 0 END) AS accepted
     FROM subject_external_id
     WHERE source IN ('tmdb_tv', 'tmdb_movie') AND reviewed_by IS NOT NULL`,
  ).get();
  const reportActivity = db.prepare(
    "SELECT count(*) AS count FROM availability_report WHERE datetime(created_at) >= datetime('now', '-7 days')",
  ).get();
  const syncSummary = db.prepare(
    `SELECT count(*) AS attempts,
            sum(CASE WHEN status = 'success' THEN 1 ELSE 0 END) AS successes,
            sum(request_count) AS requests
     FROM availability_sync_log
     WHERE datetime(started_at) >= datetime('now', '-30 days') AND status IN ('success', 'failed')`,
  ).get();
  const coverage = db.prepare(
    `SELECT country_code, count(DISTINCT subject_id) AS subjects, count(*) AS offers
     FROM streaming_offer GROUP BY country_code ORDER BY subjects DESC, country_code`,
  ).all() as Array<{ country_code: string; subjects: number; offers: number }>;
  const totalOffers = value(offerSummary, "offers");
  const reviewedMappings = value(mappingReviewSummary, "sample");
  const syncAttempts = value(syncSummary, "attempts");
  const recommendationRequests = value(recommendationRequestSummary, "requests");
  const telemetryRequests = value(recommendationRequestSummary, "telemetry_requests");
  const successfulRecommendationRequests = value(recommendationRequestSummary, "successes");
  const percent = (numerator: number, denominator: number): number | null => denominator
    ? Math.round((numerator / denominator) * 100)
    : null;
  const average = (numerator: number, denominator: number): number | null => denominator
    ? Math.round(numerator / denominator)
    : null;
  const conversionRate = (availabilityEnabled: number, field: "wish_conversions" | "watching_conversions" = "wish_conversions"): number | null => {
    const row = wishConversionRows.find((item) => item.availability_enabled === availabilityEnabled);
    return row ? percent(Number(row[field]), Number(row.requests)) : null;
  };
  const ignoreWishConversion7d = conversionRate(0);
  const availabilityWishConversion7d = conversionRate(1);
  const conversionRequests = wishConversionRows.reduce((total, row) => total + Number(row.requests), 0);
  const wishConversions = wishConversionRows.reduce((total, row) => total + Number(row.wish_conversions), 0);
  const watchingConversions = wishConversionRows.reduce((total, row) => total + Number(row.watching_conversions), 0);
  const mappingRows = db.prepare(
    `SELECT subject_id, source, external_id, source_url, mapping_confidence,
            review_status, locked, updated_at
     FROM subject_external_id
     ORDER BY CASE review_status WHEN 'pending' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END,
              updated_at DESC LIMIT 80`,
  ).all() as Array<{
    subject_id: number; source: string; external_id: string; source_url: string;
    mapping_confidence: number; review_status: "accepted" | "pending" | "rejected";
    locked: number; updated_at: string;
  }>;
  const reportRows = db.prepare(
    `SELECT r.id, r.subject_id, r.country_code, r.provider_id, p.name AS provider_name,
            r.report_type, r.message, r.source_url, r.status, r.created_at
     FROM availability_report r
     LEFT JOIN streaming_provider p ON p.id = r.provider_id
     ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC LIMIT 80`,
  ).all() as Array<{
    id: number; subject_id: number; country_code: string; provider_id: string | null;
    provider_name: string | null; report_type: "missing" | "incorrect" | "expired" | "other";
    message: string; source_url: string; status: "pending" | "accepted" | "rejected"; created_at: string;
  }>;
  const subjects = getSubjects([...mappingRows.map((row) => row.subject_id), ...reportRows.map((row) => row.subject_id)]);
  const byId = new Map(subjects.map((subject) => [subject.id, subject]));
  const syncRows = db.prepare(
    `SELECT id, source, task, status, processed_count, changed_count, request_count, remaining_quota, error, started_at, finished_at
     FROM availability_sync_log ORDER BY id DESC LIMIT 20`,
  ).all() as Array<{
    id: number; source: string; task: string; status: "running" | "success" | "failed" | "skipped";
    processed_count: number; changed_count: number; request_count: number; remaining_quota: number | null; error: string | null; started_at: string; finished_at: string | null;
  }>;
  const providerRows = db.prepare(
    "SELECT id, name, short_name, homepage_url, countries_json FROM streaming_provider WHERE active = 1 ORDER BY name COLLATE NOCASE",
  ).all() as Array<{ id: string; name: string; short_name: string; homepage_url: string; countries_json: string }>;
  return {
    generatedAt: new Date().toISOString(),
    metrics: {
      mappings: value(summary, "mappings"),
      acceptedMappings: value(summary, "accepted"),
      pendingMappings: value(summary, "pending"),
      offers: value(offerSummary, "offers"),
      staleOffers: value(offerSummary, "stale"),
      manualOverrides: value(overrideSummary, "count"),
      pendingReports: value(reportSummary, "count"),
      trackingUsers: value(trackingSummary, "users"),
      watchingItems: value(trackingSummary, "watching"),
      providerClicks7d: value(clickSummary, "count"),
      providerRecommendationClicks7d: value(clickSummary, "recommendation_clicks"),
      providerClickRate7d: percent(value(clickSummary, "recommendation_clicks"), value(recommendationRequestSummary, "provider_impressions")),
      requireMode7d: value(recommendationRequestSummary, "require_requests"),
      requireModeRate7d: percent(value(recommendationRequestSummary, "require_requests"), successfulRecommendationRequests),
      wishAdds7d: value(libraryActivity, "wishes"),
      wishAddRate7d: percent(wishConversions, conversionRequests),
      watchingStarts7d: value(libraryActivity, "watching_starts"),
      watchingStartRate7d: percent(watchingConversions, conversionRequests),
      progressUsers7d: value(libraryActivity, "progress_users"),
      progressUserRate7d: percent(value(libraryActivity, "progress_users"), value(trackingSummary, "users")),
      calendarUsers7d: value(calendarActivity, "users"),
      calendarReturnRate7d: percent(value(calendarActivity, "returning_users"), value(calendarActivity, "users")),
      reports7d: value(reportActivity, "count"),
      reportRate7d: percent(value(reportActivity, "count"), value(clickSummary, "count")),
      mappingReviewAccuracy: reviewedMappings ? Math.round((value(mappingReviewSummary, "accepted") / reviewedMappings) * 100) : null,
      mappingReviewSample: reviewedMappings,
      staleRate: totalOffers ? Math.round((value(offerSummary, "stale") / totalOffers) * 100) : 0,
      manualShare: totalOffers + value(overrideSummary, "count") ? Math.round((value(overrideSummary, "count") / (totalOffers + value(overrideSummary, "count"))) * 100) : 0,
      syncSuccessRate30d: syncAttempts ? Math.round((value(syncSummary, "successes") / syncAttempts) * 100) : 100,
      tmdbRequests30d: value(syncSummary, "requests"),
      recommendationNoResultRate7d: recommendationRequests ? Math.round((value(recommendationRequestSummary, "no_result") / recommendationRequests) * 100) : 0,
      platformNoResultRate7d: percent(value(recommendationRequestSummary, "platform_no_result"), telemetryRequests),
      hardConditionViolationRate7d: percent(value(recommendationRequestSummary, "hard_violations"), value(recommendationRequestSummary, "hard_checked")),
      excludedRecommendationViolationRate7d: percent(value(recommendationRequestSummary, "excluded_violations"), value(recommendationRequestSummary, "audited_result_count")),
      availabilityWishConversion7d,
      ignoreWishConversion7d,
      availabilityWishLift7d: availabilityWishConversion7d === null || ignoreWishConversion7d === null ? null : availabilityWishConversion7d - ignoreWishConversion7d,
      recommendationP50Ms: percentile(recommendationDurations, 0.5),
      recommendationP95Ms: percentile(recommendationDurations, 0.95),
      averageModelCalls: average(value(recommendationRequestSummary, "model_calls"), telemetryRequests),
      averageModelInputTokens: average(value(recommendationRequestSummary, "model_input_tokens"), telemetryRequests),
      averageModelOutputTokens: average(value(recommendationRequestSummary, "model_output_tokens"), telemetryRequests),
      averageTmdbRequests: average(value(recommendationRequestSummary, "tmdb_requests"), telemetryRequests) || 0,
    },
    countryCoverage: coverage.map((row) => ({ countryCode: row.country_code, subjects: Number(row.subjects), offers: Number(row.offers) })),
    currentSeason: {
      year: seasonYear,
      month: seasonMonth,
      totalSubjects: seasonIds.length,
      mappedSubjects: mappedSeasonIds.size,
      subjectsWithOffers: offeredSeasonIds.size,
      missingSubjects: getSubjects(seasonIds.filter((id) => !offeredSeasonIds.has(id)).slice(0, 20)),
    },
    mappings: mappingRows.map((row) => ({
      subjectId: row.subject_id,
      subject: byId.get(row.subject_id) || null,
      source: row.source,
      externalId: row.external_id,
      sourceUrl: row.source_url,
      confidence: Number(row.mapping_confidence),
      status: row.review_status,
      locked: Boolean(row.locked),
      updatedAt: row.updated_at,
    })),
    reports: reportRows.map((row) => ({
      id: row.id,
      subjectId: row.subject_id,
      subject: byId.get(row.subject_id) || null,
      countryCode: row.country_code,
      providerId: row.provider_id,
      providerName: row.provider_name,
      reportType: row.report_type,
      message: row.message,
      sourceUrl: row.source_url,
      status: row.status,
      createdAt: row.created_at,
    })),
    syncLogs: syncRows.map((row) => ({
      id: row.id,
      source: row.source,
      task: row.task,
      status: row.status,
      processedCount: Number(row.processed_count),
      changedCount: Number(row.changed_count),
      requestCount: Number(row.request_count),
      remainingQuota: row.remaining_quota === null ? null : Number(row.remaining_quota),
      error: row.error,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
    })),
    providers: providerRows.map((row) => {
      let countries: string[] = [];
      try {
        const parsed = JSON.parse(row.countries_json) as unknown;
        if (Array.isArray(parsed)) countries = parsed.filter((item): item is string => typeof item === "string");
      } catch {
        countries = [];
      }
      return { id: row.id, name: row.name, shortName: row.short_name, homepageUrl: row.homepage_url, countries };
    }),
  };
}

export function saveExternalMapping(input: {
  actorUserId: string;
  subjectId: number;
  source: string;
  externalId: string;
  sourceUrl: string;
  confidence: number;
  status: "accepted" | "pending" | "rejected";
  locked: boolean;
}): void {
  if (!getSubject(input.subjectId)) throw new Error("SUBJECT_NOT_FOUND");
  const now = new Date().toISOString();
  getAvailabilityDb().prepare(
    `INSERT INTO subject_external_id(
       subject_id, source, external_id, source_url, mapping_confidence, review_status,
       locked, reviewed_by, reviewed_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(subject_id, source) DO UPDATE SET
       external_id = excluded.external_id, source_url = excluded.source_url,
       mapping_confidence = excluded.mapping_confidence, review_status = excluded.review_status,
       locked = excluded.locked, reviewed_by = excluded.reviewed_by,
       reviewed_at = excluded.reviewed_at, updated_at = excluded.updated_at`,
  ).run(input.subjectId, input.source, input.externalId, input.sourceUrl, input.confidence, input.status, input.locked ? 1 : 0, input.actorUserId, now, now);
  audit(input.actorUserId, "availability.mapping", { subjectId: input.subjectId, source: input.source, externalId: input.externalId, status: input.status, locked: input.locked });
}

export function saveAvailabilityOverride(input: {
  actorUserId: string;
  subjectId: number;
  countryCode: string;
  providerId: string;
  status: "available" | "unavailable";
  offerType: OfferType | null;
  sourceUrl: string;
  note: string;
  expiresAt: string | null;
}): void {
  if (!getSubject(input.subjectId)) throw new Error("SUBJECT_NOT_FOUND");
  const db = getAvailabilityDb();
  const provider = db.prepare("SELECT name, homepage_url FROM streaming_provider WHERE id = ? AND active = 1").get(input.providerId) as { name: string; homepage_url: string } | undefined;
  if (!provider) throw new Error("PROVIDER_NOT_FOUND");
  const previous = db.prepare(
    "SELECT status FROM availability_override WHERE subject_id = ? AND country_code = ? AND provider_id = ? AND active = 1",
  ).get(input.subjectId, input.countryCode, input.providerId) as { status: "available" | "unavailable" } | undefined;
  const hadAutomaticOffer = Boolean(db.prepare(
    "SELECT 1 FROM streaming_offer WHERE subject_id = ? AND country_code = ? AND provider_id = ? LIMIT 1",
  ).get(input.subjectId, input.countryCode, input.providerId));
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO availability_override(
       subject_id, country_code, provider_id, status, offer_type, source_url, note,
       actor_user_id, checked_at, expires_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(subject_id, country_code, provider_id) DO UPDATE SET
       status = excluded.status, offer_type = excluded.offer_type,
       source_url = excluded.source_url, note = excluded.note, active = 1,
       actor_user_id = excluded.actor_user_id, checked_at = excluded.checked_at,
       expires_at = excluded.expires_at, updated_at = excluded.updated_at`,
  ).run(input.subjectId, input.countryCode, input.providerId, input.status, input.status === "available" ? input.offerType || "flatrate" : null, input.sourceUrl, input.note, input.actorUserId, now, input.expiresAt, now);
  if (input.status === "unavailable" && previous?.status !== "unavailable" && (previous?.status === "available" || hadAutomaticOffer)) {
    const app = getAppDb();
    const recipients = app.prepare(
      `SELECT s.user_id, COALESCE(p.hidden_providers_json, '[]') AS hidden_providers_json
       FROM user_subject_state s
       JOIN user_viewing_preference p ON p.user_id = s.user_id
       WHERE s.subject_id = ? AND s.status IN ('watching', 'wish')
         AND p.availability_notifications_enabled = 1
         AND COALESCE(p.temporary_country, p.home_country) = ?`,
    ).all(input.subjectId, input.countryCode) as Array<{ user_id: string; hidden_providers_json: string }>;
    const insert = app.prepare(
      `INSERT OR IGNORE INTO in_app_notification(
         user_id, type, subject_id, episode_id, dedupe_key, payload_json, created_at
       ) VALUES (?, 'availability_unavailable', ?, NULL, ?, ?, ?)`,
    );
    app.transaction(() => {
      for (const recipient of recipients) {
        let hiddenProviders: string[] = [];
        try {
          const parsed = JSON.parse(recipient.hidden_providers_json) as unknown;
          if (Array.isArray(parsed)) hiddenProviders = parsed.filter((item): item is string => typeof item === "string");
        } catch {
          hiddenProviders = [];
        }
        if (hiddenProviders.includes(input.providerId)) continue;
        insert.run(
          recipient.user_id,
          input.subjectId,
          `availability-unavailable:${input.subjectId}:${input.countryCode}:${input.providerId}:${now}`,
          JSON.stringify({ countryCode: input.countryCode, providerId: input.providerId, providerName: provider.name, sourceUrl: input.sourceUrl || provider.homepage_url }),
          now,
        );
      }
    })();
  }
  audit(input.actorUserId, "availability.override", { subjectId: input.subjectId, countryCode: input.countryCode, providerId: input.providerId, status: input.status, offerType: input.offerType });
}

export function reviewAvailabilityReport(actorUserId: string, reportId: number, status: "accepted" | "rejected"): void {
  const now = new Date().toISOString();
  const result = getAvailabilityDb().prepare(
    `UPDATE availability_report SET status = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
     WHERE id = ? AND status = 'pending'`,
  ).run(status, actorUserId, now, now, reportId);
  if (!result.changes) throw new Error("REPORT_NOT_FOUND");
  audit(actorUserId, "availability.report", { reportId, status });
}

function audit(actorUserId: string, action: string, details: Record<string, unknown>): void {
  getAppDb().prepare(
    "INSERT INTO admin_audit_log(actor_user_id, action, details_json) VALUES (?, ?, ?)",
  ).run(actorUserId, action, JSON.stringify(details));
}
