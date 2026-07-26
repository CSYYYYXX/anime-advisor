import Database from "better-sqlite3";
import { execFileSync } from "node:child_process";

const baseURL = (process.env.BASE_URL || "http://127.0.0.1:3001").replace(/\/$/, "");
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const email = `tracking-check-${suffix}@example.invalid`;
const password = `Tracking-${suffix}-A7!`;
let userId = null;
const testOfferSource = `tracking_notification_${suffix}`;
const archive = new Database("data/bangumi.db", { readonly: true });
const today = new Date().toISOString().slice(0, 10);
const earliest = new Date(Date.now() - 21 * 86_400_000).toISOString().slice(0, 10);
const weekStartDate = new Date();
weekStartDate.setUTCHours(0, 0, 0, 0);
weekStartDate.setUTCDate(weekStartDate.getUTCDate() - ((weekStartDate.getUTCDay() || 7) - 1));
const weekEndDate = new Date(weekStartDate);
weekEndDate.setUTCDate(weekEndDate.getUTCDate() + 6);
const weekFrom = weekStartDate.toISOString().slice(0, 10);
const weekTo = weekEndDate.toISOString().slice(0, 10);
const completedCandidate = archive.prepare(
  `SELECT id, end_date FROM subjects
   WHERE end_date BETWEEN ? AND ? AND id NOT IN (400602, 253, 10380)
   ORDER BY votes DESC LIMIT 1`,
).get(earliest, today);
const scheduledCandidate = archive.prepare(
  `SELECT s.id, min(e.airdate) AS next_airdate
   FROM subjects s JOIN episodes e ON e.subject_id = s.id
   WHERE e.episode_type = 0 AND e.airdate > ?
   GROUP BY s.id ORDER BY s.votes DESC, next_airdate LIMIT 1`,
).get(today);
archive.close();
if (!completedCandidate) throw new Error("No recently completed subject is available for notification verification");
if (!scheduledCandidate) throw new Error("No future episode is available for schedule verification");

function cookieFrom(response) {
  return response.headers.getSetCookie().map((value) => value.split(";", 1)[0]).join("; ");
}

async function jsonRequest(path, options = {}) {
  const response = await fetch(`${baseURL}${path}`, options);
  let body = null;
  try { body = await response.json(); } catch { body = null; }
  return { response, body };
}

function authHeaders(cookie, json = false) {
  return { Cookie: cookie, Origin: baseURL, ...(json ? { "Content-Type": "application/json" } : {}) };
}

try {
  for (const path of ["/api/library", "/api/calendar", "/api/providers?country=JP", "/api/viewing-preferences", "/api/notifications"]) {
    const response = await fetch(`${baseURL}${path}`);
    if (response.status !== 401) throw new Error(`Anonymous ${path} returned ${response.status}`);
  }

  const signup = await jsonRequest("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseURL },
    body: JSON.stringify({ name: "Tracking Check", email, password }),
  });
  if (!signup.response.ok) throw new Error(`Signup failed: ${JSON.stringify(signup.body)}`);
  userId = signup.body.user.id;
  const cookie = cookieFrom(signup.response);

  for (const path of ["/library", "/calendar", "/providers"]) {
    const page = await fetch(`${baseURL}${path}`, { headers: { Cookie: cookie }, redirect: "manual" });
    if (!page.ok) throw new Error(`Member page ${path} returned ${page.status}`);
  }

  const wish = await jsonRequest("/api/library/400602", {
    method: "PUT",
    headers: authHeaders(cookie, true),
    body: JSON.stringify({ status: "wish" }),
  });
  if (!wish.response.ok || wish.body.state.status !== "wish") throw new Error(`Wish save failed: ${JSON.stringify(wish.body)}`);

  const watching = await jsonRequest("/api/library/400602", {
    method: "PUT",
    headers: authHeaders(cookie, true),
    body: JSON.stringify({ status: "watching", episodeProgress: 1 }),
  });
  if (!watching.response.ok || watching.body.state.episodeProgress !== 1) throw new Error(`Progress save failed: ${JSON.stringify(watching.body)}`);

  const progress = await jsonRequest("/api/library/400602/progress", {
    method: "POST",
    headers: authHeaders(cookie, true),
    body: JSON.stringify({ episodeProgress: 2 }),
  });
  if (!progress.response.ok || progress.body.state.episodeProgress !== 2) throw new Error(`Progress endpoint failed: ${JSON.stringify(progress.body)}`);

  const tooFar = await jsonRequest("/api/library/400602", {
    method: "PUT",
    headers: authHeaders(cookie, true),
    body: JSON.stringify({ status: "watching", episodeProgress: 1000 }),
  });
  if (tooFar.response.status !== 400 || tooFar.body.code !== "PROGRESS_EXCEEDS_TOTAL") throw new Error(`Progress limit returned ${tooFar.response.status}: ${JSON.stringify(tooFar.body)}`);

  const bulk = await jsonRequest("/api/library/bulk", {
    method: "POST",
    headers: authHeaders(cookie, true),
    body: JSON.stringify({ items: [
      { subjectId: 253, status: "completed" },
      { subjectId: 10380, status: "not_interested" },
    ] }),
  });
  if (!bulk.response.ok || bulk.body.states.length !== 2) throw new Error(`Bulk save failed: ${JSON.stringify(bulk.body)}`);

  const library = await jsonRequest("/api/library", { headers: { Cookie: cookie } });
  if (!library.response.ok || library.body.items.length !== 3 || library.body.counts.completed !== 1) throw new Error(`Library read failed: ${JSON.stringify(library.body)}`);

  const preferences = {
    homeCountry: "JP", temporaryCountry: null,
    preferredProviders: ["netflix", "danime"], hiddenProviders: ["hulu"], availabilityMode: "prefer",
    preferredOfferTypes: ["flatrate", "free"], episodeNotificationsEnabled: false, availabilityNotificationsEnabled: true,
  };
  const savedPreferences = await jsonRequest("/api/viewing-preferences", {
    method: "PUT", headers: authHeaders(cookie, true), body: JSON.stringify(preferences),
  });
  if (!savedPreferences.response.ok || savedPreferences.body.preferences.homeCountry !== "JP" || savedPreferences.body.preferences.preferredOfferTypes.length !== 2 || savedPreferences.body.preferences.episodeNotificationsEnabled !== false) throw new Error(`Preference save failed: ${JSON.stringify(savedPreferences.body)}`);

  const completedWish = await jsonRequest(`/api/library/${completedCandidate.id}`, {
    method: "PUT", headers: authHeaders(cookie, true), body: JSON.stringify({ status: "wish" }),
  });
  if (!completedWish.response.ok) throw new Error(`Completed-title setup failed: ${JSON.stringify(completedWish.body)}`);
  const completionDate = new Date(`${completedCandidate.end_date}T00:00:00.000Z`);
  completionDate.setUTCDate(completionDate.getUTCDate() - 1);
  const appDb = new Database("data/app.db");
  appDb.prepare("UPDATE user_subject_state SET created_at = ? WHERE user_id = ? AND subject_id = ?").run(completionDate.toISOString(), userId, completedCandidate.id);
  appDb.close();
  const enabledPreferences = await jsonRequest("/api/viewing-preferences", {
    method: "PUT", headers: authHeaders(cookie, true), body: JSON.stringify({ ...preferences, episodeNotificationsEnabled: true }),
  });
  if (!enabledPreferences.response.ok) throw new Error(`Notification enable failed: ${JSON.stringify(enabledPreferences.body)}`);

  const overlap = await jsonRequest("/api/viewing-preferences", {
    method: "PUT", headers: authHeaders(cookie, true),
    body: JSON.stringify({ ...preferences, hiddenProviders: ["netflix"] }),
  });
  if (overlap.response.status !== 400) throw new Error(`Provider overlap returned ${overlap.response.status}`);

  const providers = await jsonRequest("/api/providers?country=JP", { headers: { Cookie: cookie } });
  if (!providers.response.ok || !providers.body.providers.length || providers.body.trackedSubjectCount !== 2 || providers.body.unknownSubjectCount !== 2) {
    throw new Error(`Provider overview failed: ${JSON.stringify(providers.body)}`);
  }

  const availability = await jsonRequest("/api/availability/400602?country=JP", { headers: { Cookie: cookie } });
  if (!availability.response.ok || availability.body.state !== "unknown" || availability.body.offers.length !== 0) throw new Error(`Unknown availability failed: ${JSON.stringify(availability.body)}`);

  const episodes = await jsonRequest("/api/episodes/400602", { headers: { Cookie: cookie } });
  if (!episodes.response.ok || !episodes.body.episodes?.length || !Object.hasOwn(episodes.body, "nextEpisode") || episodes.body.nextEpisode !== null) throw new Error(`Episode API failed: ${JSON.stringify(episodes.body)}`);
  const scheduledEpisodes = await jsonRequest(`/api/episodes/${scheduledCandidate.id}`, { headers: { Cookie: cookie } });
  if (
    !scheduledEpisodes.response.ok || scheduledEpisodes.body.nextEpisode?.airdate !== scheduledCandidate.next_airdate ||
    scheduledEpisodes.body.nextEpisode.airdate <= today ||
    (scheduledEpisodes.body.latestAiredEpisode?.airdate && scheduledEpisodes.body.latestAiredEpisode.airdate > today)
  ) throw new Error(`Next episode schedule failed: ${JSON.stringify(scheduledEpisodes.body)}`);

  const calendar = await jsonRequest(`/api/calendar?from=${weekFrom}&to=${weekTo}`, { headers: { Cookie: cookie } });
  if (!calendar.response.ok || calendar.body.watchingCount !== 1) throw new Error(`Calendar API failed: ${JSON.stringify(calendar.body)}`);
  const eventDb = new Database("data/app.db", { readonly: true });
  const calendarEvents = Number(eventDb.prepare("SELECT count(*) AS count FROM product_event WHERE user_id = ? AND event_type = 'calendar_view'").get(userId).count);
  eventDb.close();
  if (calendarEvents < 1) throw new Error("Calendar activity event was not recorded");

  const report = await jsonRequest("/api/availability/400602/report", {
    method: "POST", headers: authHeaders(cookie, true),
    body: JSON.stringify({ countryCode: "JP", providerId: null, reportType: "missing", message: "Automated tracking check", sourceUrl: "" }),
  });
  if (report.response.status !== 201 || !report.body.id) throw new Error(`Availability report failed: ${JSON.stringify(report.body)}`);

  const availabilityDb = new Database("data/availability.db");
  const checkedAt = new Date(Date.now() + 1000).toISOString();
  availabilityDb.prepare(
    `INSERT INTO streaming_offer(
       subject_id, country_code, provider_id, offer_type, source, source_offer_id,
       source_url, checked_at, expires_at, updated_at
     ) VALUES (400602, 'JP', 'netflix', 'flatrate', ?, ?, 'https://www.netflix.com/', ?, ?, ?)`,
  ).run(testOfferSource, suffix, checkedAt, new Date(Date.now() + 86_400_000).toISOString(), checkedAt);
  availabilityDb.close();
  execFileSync(process.execPath, ["scripts/build_notifications.mjs"], { stdio: "pipe" });

  const notifications = await jsonRequest("/api/notifications", { headers: { Cookie: cookie } });
  if (!notifications.response.ok || !notifications.body.items.some((item) => item.type === "availability_added") || !notifications.body.items.some((item) => item.type === "series_completed") || notifications.body.items.some((item) => item.type === "episode_aired")) throw new Error(`Notification preferences or builder failed: ${JSON.stringify(notifications.body)}`);

  const event = await jsonRequest("/api/events", {
    method: "POST", headers: authHeaders(cookie, true),
    body: JSON.stringify({ eventType: "provider_click", subjectId: null, providerId: "netflix", countryCode: "JP", surface: "providers" }),
  });
  if (event.response.status !== 201) throw new Error(`Product event failed: ${JSON.stringify(event.body)}`);

  const removed = await jsonRequest("/api/library/10380", { method: "DELETE", headers: authHeaders(cookie) });
  if (!removed.response.ok || !removed.body.deleted) throw new Error(`Delete failed: ${JSON.stringify(removed.body)}`);
  const removedCompleted = await jsonRequest(`/api/library/${completedCandidate.id}`, { method: "DELETE", headers: authHeaders(cookie) });
  if (!removedCompleted.response.ok || !removedCompleted.body.deleted) throw new Error(`Completed-title cleanup failed: ${JSON.stringify(removedCompleted.body)}`);

  const exported = await jsonRequest("/api/library/export", { headers: { Cookie: cookie } });
  if (!exported.response.ok || exported.body.version !== 1 || exported.body.library.length !== 2) throw new Error(`Export failed: ${JSON.stringify(exported.body)}`);

  const cleared = await jsonRequest("/api/library", { method: "DELETE", headers: authHeaders(cookie) });
  if (!cleared.response.ok || cleared.body.deleted !== 2) throw new Error(`Clear failed: ${JSON.stringify(cleared.body)}`);

  console.log(JSON.stringify({
    status: "passed",
    checks: ["anonymous isolation", "member pages", "library CRUD", "progress endpoint and bound", "bulk import", "viewing and notification preferences", "provider unknown state", "episodes and next-airdate summary", "calendar and activity event", "reports", "background availability and completion notifications", "provider event", "export and clear"],
  }, null, 2));
} finally {
  if (userId) {
    const availability = new Database("data/availability.db");
    availability.prepare("DELETE FROM streaming_offer WHERE source = ?").run(testOfferSource);
    availability.prepare("DELETE FROM availability_report WHERE reporter_user_id = ?").run(userId);
    availability.close();
    const db = new Database("data/app.db");
    db.pragma("foreign_keys = ON");
    db.prepare("DELETE FROM product_event WHERE user_id = ?").run(userId);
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
