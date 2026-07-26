import fs from "node:fs";
import Database from "better-sqlite3";

const baseURL = (process.env.BASE_URL || "http://127.0.0.1:3001").replace(/\/$/, "");
const credentials = Object.fromEntries(fs.readFileSync("data/admin-credentials.md", "utf8").split(/\r?\n/).flatMap((line) => {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  return match ? [[match[1], match[2]]] : [];
}));
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const email = `availability-check-${suffix}@example.invalid`;
const password = `Availability-${suffix}-A7!`;
const subjectId = 400602;
const testSource = `test_mapping_${Date.now()}`;
let userId = null;
let reportId = null;
let maxAuditId = 0;
let previousOverride = null;

function cookieFrom(response) {
  return response.headers.getSetCookie().map((value) => value.split(";", 1)[0]).join("; ");
}

async function jsonRequest(path, options = {}) {
  const response = await fetch(`${baseURL}${path}`, options);
  let body = null;
  try { body = await response.json(); } catch { body = null; }
  return { response, body };
}

function headers(cookie) {
  return { Cookie: cookie, Origin: baseURL, "Content-Type": "application/json" };
}

try {
  const signup = await jsonRequest("/api/auth/sign-up/email", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: baseURL },
    body: JSON.stringify({ name: "Availability Check", email, password }),
  });
  if (!signup.response.ok) throw new Error(`Signup failed: ${JSON.stringify(signup.body)}`);
  userId = signup.body.user.id;
  const memberCookie = cookieFrom(signup.response);
  const library = await jsonRequest(`/api/library/${subjectId}`, {
    method: "PUT", headers: headers(memberCookie), body: JSON.stringify({ status: "wish" }),
  });
  if (!library.response.ok) throw new Error(`Library setup failed: ${JSON.stringify(library.body)}`);

  const login = await jsonRequest("/api/auth/sign-in/email", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: baseURL },
    body: JSON.stringify({ email: credentials.ADMIN_EMAIL, password: credentials.ADMIN_PASSWORD }),
  });
  if (!login.response.ok) throw new Error(`Admin login failed: ${login.response.status}`);
  const adminCookie = cookieFrom(login.response);

  const appDb = new Database("data/app.db");
  maxAuditId = Number(appDb.prepare("SELECT COALESCE(max(id), 0) AS id FROM admin_audit_log").get().id);
  appDb.close();
  const availabilityDb = new Database("data/availability.db");
  previousOverride = availabilityDb.prepare(
    "SELECT * FROM availability_override WHERE subject_id = ? AND country_code = 'JP' AND provider_id = 'danime'",
  ).get(subjectId) || null;
  availabilityDb.close();

  const dashboard = await jsonRequest("/api/admin/availability/coverage", { headers: { Cookie: adminCookie } });
  if (!dashboard.response.ok || dashboard.body.metrics.mappings < 2000 || !dashboard.body.providers.length || dashboard.body.currentSeason.totalSubjects < 1 || !Array.isArray(dashboard.body.currentSeason.missingSubjects) || !dashboard.body.syncLogs.every((log) => Object.hasOwn(log, "remainingQuota") && Object.hasOwn(log, "requestCount"))) throw new Error(`Availability dashboard failed: ${JSON.stringify(dashboard.body)}`);

  const mapping = await jsonRequest(`/api/admin/availability/mappings/${subjectId}`, {
    method: "POST", headers: headers(adminCookie),
    body: JSON.stringify({ source: testSource, externalId: suffix, sourceUrl: "https://www.themoviedb.org/", confidence: 0.8, status: "pending", locked: false }),
  });
  if (!mapping.response.ok) throw new Error(`Mapping write failed: ${JSON.stringify(mapping.body)}`);
  const rejectedMapping = await jsonRequest(`/api/admin/availability/mappings/${subjectId}`, {
    method: "POST", headers: headers(adminCookie),
    body: JSON.stringify({ source: testSource, externalId: suffix, sourceUrl: "https://www.themoviedb.org/", confidence: 0.8, status: "rejected", locked: true }),
  });
  if (!rejectedMapping.response.ok) throw new Error(`Mapping rejection failed: ${JSON.stringify(rejectedMapping.body)}`);
  const acceptedMapping = await jsonRequest(`/api/admin/availability/mappings/${subjectId}`, {
    method: "POST", headers: headers(adminCookie),
    body: JSON.stringify({ source: testSource, externalId: suffix, sourceUrl: "https://www.themoviedb.org/", confidence: 1, status: "accepted", locked: true }),
  });
  if (!acceptedMapping.response.ok) throw new Error(`Mapping acceptance failed: ${JSON.stringify(acceptedMapping.body)}`);

  const override = await jsonRequest("/api/admin/availability/overrides", {
    method: "POST", headers: headers(adminCookie),
    body: JSON.stringify({ subjectId, countryCode: "JP", providerId: "danime", status: "available", offerType: "flatrate", sourceUrl: "https://animestore.docomo.ne.jp/", note: "Automated availability check", expiresAt: null }),
  });
  if (!override.response.ok) throw new Error(`Override write failed: ${JSON.stringify(override.body)}`);

  const availability = await jsonRequest(`/api/availability/${subjectId}?country=JP`, { headers: { Cookie: memberCookie } });
  if (!availability.response.ok || availability.body.state !== "available" || availability.body.offers[0]?.provider.id !== "danime" || !availability.body.offers[0]?.manual) {
    throw new Error(`Manual precedence failed: ${JSON.stringify(availability.body)}`);
  }

  const preferences = await jsonRequest("/api/viewing-preferences", {
    method: "PUT", headers: headers(memberCookie),
    body: JSON.stringify({ homeCountry: "JP", temporaryCountry: null, preferredProviders: ["danime"], hiddenProviders: [], availabilityMode: "require", preferredOfferTypes: ["flatrate"], episodeNotificationsEnabled: true, availabilityNotificationsEnabled: true }),
  });
  if (!preferences.response.ok) throw new Error(`Preference setup failed: ${JSON.stringify(preferences.body)}`);

  const recommendation = await jsonRequest("/api/recommend", {
    method: "POST", headers: headers(memberCookie),
    body: JSON.stringify({ query: "想看一部治愈系奇幻公路片，只推荐我在日本能看的", locale: "zh", filters: {}, excludedIds: [] }),
  });
  if (!recommendation.response.ok || !recommendation.body.recommendations.length || recommendation.body.recommendations.some((item) => item.id !== subjectId || item.availability?.state !== "available")) {
    throw new Error(`Required availability filtering failed (${recommendation.response.status}): ${JSON.stringify(recommendation.body)}`);
  }
  const providerClick = await jsonRequest("/api/events", {
    method: "POST", headers: headers(memberCookie),
    body: JSON.stringify({ eventType: "provider_click", subjectId, providerId: "danime", countryCode: "JP", surface: "recommendation" }),
  });
  if (providerClick.response.status !== 201) throw new Error(`Provider click event failed: ${JSON.stringify(providerClick.body)}`);

  const wrongProviderRecommendation = await jsonRequest("/api/recommend", {
    method: "POST", headers: headers(memberCookie),
    body: JSON.stringify({ query: "想看一部治愈系奇幻公路片，只看 Netflix 上有的", locale: "zh", filters: {}, excludedIds: [] }),
  });
  if (wrongProviderRecommendation.response.ok && wrongProviderRecommendation.body.recommendations?.length) {
    throw new Error(`Required provider was treated as a preference: ${JSON.stringify(wrongProviderRecommendation.body)}`);
  }

  const buyOnlyOverride = await jsonRequest("/api/admin/availability/overrides", {
    method: "POST", headers: headers(adminCookie),
    body: JSON.stringify({ subjectId, countryCode: "JP", providerId: "danime", status: "available", offerType: "buy", sourceUrl: "https://animestore.docomo.ne.jp/", note: "Automated required offer-type check", expiresAt: null }),
  });
  if (!buyOnlyOverride.response.ok) throw new Error(`Buy-only override write failed: ${JSON.stringify(buyOnlyOverride.body)}`);
  const buyOnlyRecommendation = await jsonRequest("/api/recommend", {
    method: "POST", headers: headers(memberCookie),
    body: JSON.stringify({ query: "想看一部治愈系奇幻公路片，不要只能单独购买", locale: "zh", filters: {}, excludedIds: [] }),
  });
  if (buyOnlyRecommendation.response.ok && buyOnlyRecommendation.body.recommendations?.length) {
    throw new Error(`Required offer type admitted a buy-only offer: ${JSON.stringify(buyOnlyRecommendation.body)}`);
  }
  const restoredOverride = await jsonRequest("/api/admin/availability/overrides", {
    method: "POST", headers: headers(adminCookie),
    body: JSON.stringify({ subjectId, countryCode: "JP", providerId: "danime", status: "available", offerType: "flatrate", sourceUrl: "https://animestore.docomo.ne.jp/", note: "Automated availability check", expiresAt: null }),
  });
  if (!restoredOverride.response.ok) throw new Error(`Override restore failed: ${JSON.stringify(restoredOverride.body)}`);

  const expiredOverride = await jsonRequest("/api/admin/availability/overrides", {
    method: "POST", headers: headers(adminCookie),
    body: JSON.stringify({ subjectId, countryCode: "JP", providerId: "danime", status: "available", offerType: "flatrate", sourceUrl: "https://animestore.docomo.ne.jp/", note: "Automated expired availability check", expiresAt: "2025-01-01T00:00:00.000Z" }),
  });
  if (!expiredOverride.response.ok) throw new Error(`Expired override write failed: ${JSON.stringify(expiredOverride.body)}`);
  const expiredRecommendation = await jsonRequest("/api/recommend", {
    method: "POST", headers: headers(memberCookie),
    body: JSON.stringify({ query: "想看一部治愈系奇幻公路片，只推荐我在日本当前确认能看的，过期记录不能算", locale: "zh", filters: {}, excludedIds: [] }),
  });
  if (expiredRecommendation.response.ok && expiredRecommendation.body.recommendations?.some((item) => item.id === subjectId)) {
    throw new Error(`Expired offer passed require-mode filtering: ${JSON.stringify(expiredRecommendation.body)}`);
  }

  const report = await jsonRequest(`/api/availability/${subjectId}/report`, {
    method: "POST", headers: headers(memberCookie),
    body: JSON.stringify({ countryCode: "JP", providerId: "danime", reportType: "incorrect", message: "Automated review check", sourceUrl: "" }),
  });
  if (report.response.status !== 201) throw new Error(`Report creation failed: ${JSON.stringify(report.body)}`);
  reportId = report.body.id;
  const review = await jsonRequest(`/api/admin/availability/reports/${reportId}`, {
    method: "POST", headers: headers(adminCookie), body: JSON.stringify({ status: "accepted" }),
  });
  if (!review.response.ok) throw new Error(`Report review failed: ${JSON.stringify(review.body)}`);

  const unavailableOverride = await jsonRequest("/api/admin/availability/overrides", {
    method: "POST", headers: headers(adminCookie),
    body: JSON.stringify({ subjectId, countryCode: "JP", providerId: "danime", status: "unavailable", offerType: null, sourceUrl: "https://animestore.docomo.ne.jp/", note: "Automated unavailable notification check", expiresAt: null }),
  });
  if (!unavailableOverride.response.ok) throw new Error(`Unavailable override failed: ${JSON.stringify(unavailableOverride.body)}`);
  const confirmedUnavailable = await jsonRequest(`/api/availability/${subjectId}?country=JP`, { headers: { Cookie: memberCookie } });
  const unavailableRecord = confirmedUnavailable.body?.unavailableProviders?.find((item) => item.provider?.id === "danime");
  if (
    !confirmedUnavailable.response.ok || confirmedUnavailable.body.knownUnavailableProviderIds?.[0] !== "danime" ||
    unavailableRecord?.source !== "admin" || unavailableRecord?.stale || !unavailableRecord?.checkedAt || !unavailableRecord?.sourceUrl
  ) {
    throw new Error(`Confirmed-unavailable metadata failed: ${JSON.stringify(confirmedUnavailable.body)}`);
  }
  const notifications = await jsonRequest("/api/notifications", { headers: { Cookie: memberCookie } });
  if (!notifications.response.ok || !notifications.body.items.some((item) => item.type === "availability_unavailable" && item.subjectId === subjectId)) {
    throw new Error(`Unavailable notification failed: ${JSON.stringify(notifications.body)}`);
  }
  const expiredUnavailableOverride = await jsonRequest("/api/admin/availability/overrides", {
    method: "POST", headers: headers(adminCookie),
    body: JSON.stringify({ subjectId, countryCode: "JP", providerId: "danime", status: "unavailable", offerType: null, sourceUrl: "https://animestore.docomo.ne.jp/", note: "Automated stale unavailable check", expiresAt: "2025-01-01T00:00:00.000Z" }),
  });
  const staleUnavailable = await jsonRequest(`/api/availability/${subjectId}?country=JP`, { headers: { Cookie: memberCookie } });
  if (
    !expiredUnavailableOverride.response.ok || !staleUnavailable.response.ok || staleUnavailable.body.knownUnavailableProviderIds?.length ||
    staleUnavailable.body.unavailableProviders?.[0]?.stale !== true
  ) {
    throw new Error(`Stale unavailable metadata failed: ${JSON.stringify(staleUnavailable.body)}`);
  }
  const pausedAfterRecommendation = await jsonRequest(`/api/library/${subjectId}`, {
    method: "PUT", headers: headers(memberCookie), body: JSON.stringify({ status: "paused" }),
  });
  const wishedAfterRecommendation = await jsonRequest(`/api/library/${subjectId}`, {
    method: "PUT", headers: headers(memberCookie), body: JSON.stringify({ status: "wish" }),
  });
  if (!pausedAfterRecommendation.response.ok || !wishedAfterRecommendation.response.ok) throw new Error("Recommendation conversion event setup failed");
  const monitoredDashboard = await jsonRequest("/api/admin/availability/coverage", { headers: { Cookie: adminCookie } });
  const monitored = monitoredDashboard.body?.metrics;
  if (
    !monitoredDashboard.response.ok || monitored.recommendationP50Ms === null || monitored.recommendationNoResultRate7d < 1 ||
    monitored.platformNoResultRate7d < 1 || monitored.providerRecommendationClicks7d < 1 || monitored.providerClickRate7d === null || monitored.requireModeRate7d === null ||
    monitored.hardConditionViolationRate7d !== 0 || monitored.excludedRecommendationViolationRate7d !== 0 ||
    monitored.availabilityWishConversion7d === null || monitored.reportRate7d === null ||
    typeof monitored.averageModelCalls !== "number" || monitored.averageTmdbRequests !== 0
  ) {
    throw new Error(`Recommendation monitoring failed: ${JSON.stringify(monitoredDashboard.body)}`);
  }

  console.log(JSON.stringify({ status: "passed", checks: ["admin dashboard", "mapping accept, reject, and lock", "manual override precedence", "require-mode recommendation filter", "required provider filter", "required offer-type filter", "expired offer rejection", "confirmed-unavailable source and freshness metadata", "report review", "important availability change notification", "provider click-through and conversion monitoring", "runtime hard-condition and excluded-title violation rates", "model usage and recommendation latency monitoring"] }, null, 2));
} finally {
  const availability = new Database("data/availability.db");
  availability.prepare("DELETE FROM subject_external_id WHERE subject_id = ? AND source = ?").run(subjectId, testSource);
  if (previousOverride) {
    availability.prepare(
      `INSERT OR REPLACE INTO availability_override(
         id, subject_id, country_code, provider_id, status, offer_type, source_url, note,
         active, actor_user_id, checked_at, expires_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(previousOverride.id, previousOverride.subject_id, previousOverride.country_code, previousOverride.provider_id, previousOverride.status, previousOverride.offer_type, previousOverride.source_url, previousOverride.note, previousOverride.active, previousOverride.actor_user_id, previousOverride.checked_at, previousOverride.expires_at, previousOverride.created_at, previousOverride.updated_at);
  } else {
    availability.prepare(
      "DELETE FROM availability_override WHERE subject_id = ? AND country_code = 'JP' AND provider_id = 'danime'",
    ).run(subjectId);
  }
  if (reportId) availability.prepare("DELETE FROM availability_report WHERE id = ?").run(reportId);
  if (userId) availability.prepare("DELETE FROM availability_report WHERE reporter_user_id = ?").run(userId);
  availability.close();

  if (userId) {
    const db = new Database("data/app.db");
    db.pragma("foreign_keys = ON");
    db.prepare("DELETE FROM product_event WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM admin_audit_log WHERE id > ? AND action LIKE 'availability.%'").run(maxAuditId);
    db.prepare("DELETE FROM recommendation_events WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM in_app_notification WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM user_subject_event WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM user_subject_state WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM user_viewing_preference WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM session WHERE userId = ?").run(userId);
    db.prepare("DELETE FROM account WHERE userId = ?").run(userId);
    db.prepare("DELETE FROM user WHERE id = ?").run(userId);
    db.close();
  }
}
