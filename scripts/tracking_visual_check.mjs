import Database from "better-sqlite3";
import { chromium } from "playwright-core";

const baseURL = (process.env.BASE_URL || "http://127.0.0.1:3001").replace(/\/$/, "");
const browserBaseURL = (process.env.BROWSER_BASE_URL || "https://anime.nst00.com").replace(/\/$/, "");
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const email = `tracking-visual-${suffix}@example.invalid`;
const password = `Visual-${suffix}-A7!`;
let userId = null;
const testOfferSource = `tmdb-justwatch:test:${suffix}`;
const unavailableProviderId = `visual-unavailable-${suffix}`;

function cookieFrom(response) {
  return response.headers.getSetCookie().map((value) => value.split(";", 1)[0]).join("; ");
}

async function api(path, cookie, method = "GET", body) {
  const response = await fetch(`${baseURL}${path}`, {
    method,
    headers: { Cookie: cookie, Origin: baseURL, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(`${method} ${path} failed: ${response.status} ${await response.text()}`);
  return response.json();
}

const archive = new Database("data/bangumi.db", { readonly: true });
const weekStartDate = new Date();
weekStartDate.setUTCHours(0, 0, 0, 0);
weekStartDate.setUTCDate(weekStartDate.getUTCDate() - ((weekStartDate.getUTCDay() || 7) - 1));
const weekEndDate = new Date(weekStartDate);
weekEndDate.setUTCDate(weekEndDate.getUTCDate() + 6);
const current = archive.prepare(
  `SELECT s.id, s.name, s.name_cn, s.episode_count, max(e.sort) AS latest
   FROM episodes e JOIN subjects s ON s.id = e.subject_id
   WHERE e.episode_type = 0 AND e.airdate BETWEEN ? AND ?
     AND s.image IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM episodes future
       WHERE future.subject_id = s.id AND future.episode_type = 0 AND future.airdate > date('now')
     )
   GROUP BY s.id ORDER BY s.votes DESC LIMIT 2`,
).all(weekStartDate.toISOString().slice(0, 10), weekEndDate.toISOString().slice(0, 10));
archive.close();
if (!current.length) throw new Error("No current-week subjects for visual check");

const signup = await fetch(`${baseURL}/api/auth/sign-up/email`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: baseURL },
  body: JSON.stringify({ name: "Tracking Visual", email, password }),
});
const signupBody = await signup.json();
if (!signup.ok) throw new Error(`Signup failed: ${JSON.stringify(signupBody)}`);
userId = signupBody.user.id;
const cookie = cookieFrom(signup);

try {
  await api(`/api/library/${current[0].id}`, cookie, "PUT", { status: "watching", episodeProgress: Math.max(0, Number(current[0].latest) - 1) });
  if (current[1]) await api(`/api/library/${current[1].id}`, cookie, "PUT", { status: "wish" });
  await api("/api/library/400602", cookie, "PUT", { status: "wish" });
  await api("/api/viewing-preferences", cookie, "PUT", { homeCountry: "JP", temporaryCountry: null, preferredProviders: ["netflix", "danime"], hiddenProviders: [], availabilityMode: "prefer", preferredOfferTypes: ["flatrate", "free"], episodeNotificationsEnabled: true, availabilityNotificationsEnabled: true });
  const availability = new Database("data/availability.db");
  const checkedAt = new Date().toISOString();
  availability.prepare(
    `INSERT INTO streaming_offer(
       subject_id, country_code, provider_id, offer_type, source, source_offer_id,
       source_url, checked_at, expires_at, updated_at
     ) VALUES (?, 'JP', 'netflix', 'flatrate', ?, ?, 'https://www.netflix.com/', ?, ?, ?)`,
  ).run(current[0].id, testOfferSource, suffix, checkedAt, new Date(Date.now() + 86_400_000).toISOString(), checkedAt);
  availability.prepare(
    `INSERT INTO streaming_provider(id, name, short_name, homepage_url, countries_json, active, updated_at)
     VALUES (?, '視覚確認サービス', '確認不可', 'https://example.invalid/visual-unavailable', '["JP"]', 1, ?)`,
  ).run(unavailableProviderId, checkedAt);
  availability.prepare(
    `INSERT INTO availability_override(
       subject_id, country_code, provider_id, status, offer_type, source_url, note,
       actor_user_id, checked_at, expires_at, updated_at
     ) VALUES (400602, 'JP', ?, 'unavailable', NULL, 'https://example.invalid/visual-unavailable',
       'Visual confirmed-unavailable state', ?, ?, NULL, ?)`,
  ).run(unavailableProviderId, userId, checkedAt, checkedAt);
  availability.close();

  const rawProxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
  const proxyURL = rawProxy ? new URL(rawProxy) : null;
  const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    proxy: proxyURL ? { server: `${proxyURL.protocol}//${proxyURL.host}`, bypass: "127.0.0.1,localhost", username: decodeURIComponent(proxyURL.username), password: decodeURIComponent(proxyURL.password) } : undefined,
  });
  const issues = [];
  try {
    const context = await browser.newContext({ deviceScaleFactor: 1 });

    async function inspect(page, path, selector, screenshot, label) {
      page.on("console", (message) => { if (message.type() === "error") issues.push(`${label} console: ${message.text()}`); });
      page.on("pageerror", (error) => issues.push(`${label} page: ${error.message}`));
      page.on("request", (request) => { if (new URL(request.url()).hostname === "lain.bgm.tv") issues.push(`${label} requested cover origin directly`); });
      await page.goto(`${browserBaseURL}${path}`, { waitUntil: "domcontentloaded" });
      await page.locator(selector).first().waitFor({ timeout: 30_000 });
      try {
        await page.waitForFunction(
          () => [...document.images].every((image) => image.complete && image.naturalWidth > 0),
          undefined,
          { timeout: 30_000 },
        );
      } catch {
        const failedImages = await page.evaluate(() => [...document.images]
          .filter((image) => !image.complete || image.naturalWidth <= 0)
          .map((image) => ({ src: image.currentSrc || image.src, complete: image.complete, naturalWidth: image.naturalWidth })));
        throw new Error(`${label} images did not load: ${JSON.stringify(failedImages)}`);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) issues.push(`${label} horizontal overflow: ${overflow}px`);
      await page.screenshot({ path: screenshot, fullPage: true });
    }

    const desktop = await context.newPage();
    await desktop.setViewportSize({ width: 1440, height: 1000 });
    await desktop.addInitScript(() => localStorage.setItem("anime-advisor-locale", "zh"));
    await desktop.goto(`${browserBaseURL}/?auth=login`, { waitUntil: "domcontentloaded" });
    await desktop.locator(".account-dialog").waitFor({ timeout: 15_000 });
    await desktop.locator('.account-dialog input[type="email"]').fill(email);
    await desktop.locator('.account-dialog input[type="password"]').fill(password);
    await desktop.locator(".account-submit").click();
    await desktop.waitForURL(/\/desk$/i, { timeout: 15_000 });
    await desktop.locator(".entrance-sequence").waitFor({ state: "hidden", timeout: 6_000 });
    const directWatch = desktop.locator('.discover-grid .subject-card .card-actions button[aria-pressed="false"]').first();
    await directWatch.waitFor({ timeout: 30_000 });
    await directWatch.click();
    await desktop.locator('.discover-grid .subject-card .card-actions button[aria-pressed="true"]').first().waitFor({ timeout: 10_000 });
    await inspect(desktop, "/library", ".library-row", "data/tracking-library-desktop.png", "library desktop");
    if (!(await desktop.locator(".library-sort select").count()) || await desktop.locator(".library-sort option").count() < 6) issues.push("library sort control is incomplete");
    const coverCount = await desktop.locator(".library-row img").count();
    const loadedCovers = await desktop.locator(".library-row img").evaluateAll((images) => images.filter((image) => image.complete && image.naturalWidth > 0).length);
    if (!coverCount || loadedCovers !== coverCount) issues.push(`library covers: ${loadedCovers}/${coverCount}`);
    await desktop.locator(".library-heading-actions > button").first().click();
    await desktop.locator(".library-import-band").waitFor();
    await desktop.screenshot({ path: "data/tracking-library-import-desktop.png", fullPage: false });
    await desktop.locator(".library-import-band header button").click();
    await desktop.locator(".library-row", { hasText: "葬送" }).locator(".library-cover").click();
    await desktop.locator(".subject-drawer").waitFor();
    await desktop.locator(".drawer-series-section").first().waitFor({ timeout: 20_000 });
    await desktop.locator(".drawer-unavailable-row", { hasText: "視覚確認サービス" }).waitFor({ timeout: 20_000 });
    await desktop.screenshot({ path: "data/tracking-detail-desktop.png", fullPage: false });
    await desktop.locator(".close-button").click();
    await inspect(desktop, "/calendar", ".calendar-days", "data/tracking-calendar-desktop.png", "calendar desktop");
    await inspect(desktop, "/providers", ".provider-row", "data/tracking-providers-desktop.png", "providers desktop");
    if (await desktop.locator(".provider-check-grid input").count() !== 7) issues.push("provider viewing and notification controls are incomplete");
    if (!(await desktop.locator(".provider-covered-titles button").count())) issues.push("providers desktop did not list covered titles");
    const providerResponse = await api("/api/providers?country=JP", cookie);
    if (!providerResponse.attributionSources?.includes("tmdb-justwatch")) issues.push("provider API omitted automatic-data attribution source");
    if (!(await desktop.locator(".provider-attribution").count())) issues.push("providers desktop omitted TMDB/JustWatch attribution");
    if (await desktop.locator(".provider-tmdb-logo img").evaluate((image) => !image.complete || !image.naturalWidth)) issues.push("providers desktop TMDB logo did not load");

    const mobile = await context.newPage();
    await mobile.setViewportSize({ width: 390, height: 844 });
    await mobile.addInitScript(() => localStorage.setItem("anime-advisor-locale", "ja"));
    await inspect(mobile, "/library", ".library-row", "data/tracking-library-mobile.png", "library mobile");
    await mobile.locator(".library-row", { hasText: "葬送" }).locator(".library-cover").click();
    await mobile.locator(".drawer-unavailable-row", { hasText: "視覚確認サービス" }).waitFor({ timeout: 20_000 });
    await mobile.screenshot({ path: "data/tracking-detail-mobile.png", fullPage: false });
    await mobile.locator(".close-button").click();
    await mobile.locator(".library-row", { hasText: current[0].name }).locator(".library-cover").click();
    await mobile.locator(".drawer-next-episode").waitFor({ timeout: 20_000 });
    await mobile.screenshot({ path: "data/tracking-next-episode-mobile.png", fullPage: false });
    await mobile.locator(".close-button").click();
    await inspect(mobile, "/calendar", ".calendar-days", "data/tracking-calendar-mobile.png", "calendar mobile");
    await inspect(mobile, "/providers", ".provider-row", "data/tracking-providers-mobile.png", "providers mobile");
    if (!(await mobile.locator(".provider-attribution").count())) issues.push("providers mobile omitted TMDB/JustWatch attribution");
  } finally {
    await browser.close();
  }
  if (issues.length) throw new Error(issues.join("\n"));
  console.log(JSON.stringify({ status: "passed", currentSubjects: current.map((item) => item.id), screenshots: 10 }, null, 2));
} finally {
  const availability = new Database("data/availability.db");
  availability.prepare("DELETE FROM streaming_offer WHERE source = ?").run(testOfferSource);
  availability.prepare("DELETE FROM availability_override WHERE provider_id = ?").run(unavailableProviderId);
  availability.prepare("DELETE FROM streaming_provider WHERE id = ?").run(unavailableProviderId);
  availability.close();
  if (userId) {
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
