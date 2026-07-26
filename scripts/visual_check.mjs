import { chromium } from "playwright-core";
import fs from "node:fs";

const baseURL = process.env.BASE_URL || "http://127.0.0.1:3001";
const rootURL = baseURL.replace(/\/$/, "");
const deskURL = `${rootURL}/desk`;
const credentials = Object.fromEntries(fs.readFileSync("data/admin-credentials.md", "utf8").split(/\r?\n/).flatMap((line) => {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  return match ? [[match[1], match[2]]] : [];
}));
const rawProxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
const proxyURL = rawProxy ? new URL(rawProxy) : null;
const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  proxy: proxyURL ? {
    server: `${proxyURL.protocol}//${proxyURL.host}`,
    bypass: "127.0.0.1,localhost",
    username: decodeURIComponent(proxyURL.username),
    password: decodeURIComponent(proxyURL.password),
  } : undefined,
});
const context = await browser.newContext({ deviceScaleFactor: 1 });
const issues = [];

async function trackPage(page, label) {
  page.on("request", (request) => {
    if (new URL(request.url()).hostname === "lain.bgm.tv") {
      issues.push(`${label} requested Bangumi cover directly: ${request.url()}`);
    }
  });
  page.on("console", (message) => {
    if (message.type() === "error") issues.push(`${label} console: ${message.text()}`);
  });
  page.on("pageerror", (error) => issues.push(`${label} page: ${error.message}`));
}

const desktop = await context.newPage();
await desktop.setViewportSize({ width: 1440, height: 1000 });
await trackPage(desktop, "desktop");
await desktop.addInitScript(() => localStorage.setItem("anime-advisor-locale", "zh"));
if (process.env.VISUAL_RESPONSE_FILE) {
  const response = fs.readFileSync(process.env.VISUAL_RESPONSE_FILE, "utf8");
  await desktop.route("**/api/recommend", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 9_000));
    await route.fulfill({ status: 200, contentType: "application/json", body: response });
  });
}
await desktop.goto(rootURL, { waitUntil: "domcontentloaded" });
await desktop.locator(".landing-hero").waitFor();
await desktop.locator(".landing-cover-wall img").first().waitFor({ timeout: 30_000 });
await desktop.waitForFunction(
  () => [...document.querySelectorAll(".landing-cover-wall img")].every(
    (image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
  ),
  undefined,
  { timeout: 30_000 },
);
const landingCoverCount = await desktop.locator(".landing-cover-wall img").count();
if (landingCoverCount !== 12) issues.push(`landing covers: ${landingCoverCount}/12`);
const landingOverflow = await desktop.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
if (landingOverflow > 1) issues.push(`landing desktop horizontal overflow: ${landingOverflow}px`);
await desktop.screenshot({ path: "data/landing-desktop.png", fullPage: true });

const publicMobile = await context.newPage();
await publicMobile.setViewportSize({ width: 390, height: 844 });
await trackPage(publicMobile, "public mobile");
await publicMobile.addInitScript(() => localStorage.setItem("anime-advisor-locale", "zh"));
await publicMobile.goto(rootURL, { waitUntil: "domcontentloaded" });
await publicMobile.locator(".landing-hero").waitFor();
await publicMobile.locator(".landing-cover-wall img").first().waitFor({ timeout: 30_000 });
await publicMobile.locator(".landing-preview-band").scrollIntoViewIfNeeded();
await publicMobile.waitForFunction(
  () => [...document.querySelectorAll(".landing-demo-results img")].every(
    (image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
  ),
  undefined,
  { timeout: 30_000 },
);
const mobileDemoCoverCount = await publicMobile.locator(".landing-demo-results img").count();
if (mobileDemoCoverCount !== 3) issues.push(`landing mobile demo covers: ${mobileDemoCoverCount}/3`);
const publicMobileOverflow = await publicMobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
if (publicMobileOverflow > 1) issues.push(`landing mobile horizontal overflow: ${publicMobileOverflow}px`);
await publicMobile.screenshot({ path: "data/landing-mobile.png", fullPage: true });

if (process.env.LANDING_ONLY === "1") {
  await browser.close();
  if (issues.length) {
    console.error(issues.join("\n"));
    process.exit(1);
  }
  console.log(`Landing visual check passed: ${landingCoverCount} hero covers and ${mobileDemoCoverCount} mobile recommendation covers loaded.`);
  process.exit(0);
}

await desktop.goto(`${rootURL}/?auth=login`, { waitUntil: "domcontentloaded" });
await desktop.locator(".account-dialog").waitFor({ timeout: 10_000 });
await desktop.locator('.account-dialog input[type="email"]').fill(credentials.ADMIN_EMAIL);
await desktop.locator('.account-dialog input[type="password"]').fill(credentials.ADMIN_PASSWORD);
await desktop.locator(".account-submit").click();
await desktop.waitForURL(/\/desk$/i, { timeout: 10_000 });
await desktop.locator(".entrance-sequence").waitFor({ state: "visible", timeout: 2_000 });
await desktop.waitForTimeout(950);
await desktop.screenshot({ path: "data/entrance-desktop.png", fullPage: false });
await desktop.locator(".entrance-sequence").waitFor({ state: "hidden", timeout: 5_000 });
await desktop.locator(".discover-grid .subject-card").first().waitFor({ timeout: 60_000 });
await desktop.locator(".season-review").first().waitFor({ timeout: 60_000 });
await desktop.waitForFunction(
  () => [...document.querySelectorAll(".discover-grid img, .season-review img")].every(
    (image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
  ),
  undefined,
  { timeout: 60_000 },
);

const coverCount = await desktop.locator(".discover-grid img").count();
const loadedCovers = await desktop.locator(".discover-grid img").evaluateAll((images) =>
  images.filter((image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0).length,
);
if (coverCount < 6 || loadedCovers < 6) issues.push(`desktop covers: ${loadedCovers}/${coverCount}`);
await desktop.screenshot({ path: "data/home-desktop.png", fullPage: true });
await desktop.locator(".account-trigger").click();
await desktop.locator(".account-dialog").waitFor();
await desktop.screenshot({ path: "data/account-session-desktop.png", fullPage: false });
await desktop.locator(".account-dialog header > button").click();

await desktop.locator(".filter-trigger").click();
await desktop.locator(".filter-panel").waitFor();
await desktop.locator(".filter-panel select").nth(1).selectOption("short");
await desktop.locator(".query-form textarea").fill("节奏紧凑的悬疑动画，不要恋爱主线");
await desktop.locator(".submit-button").click();
await desktop.getByText("知識ベクトルを探索中…").waitFor({ timeout: 20_000 });
await desktop.screenshot({ path: "data/loading-desktop.png", fullPage: false });
await desktop.locator(".recommendation-grid .subject-card").first().waitFor({ timeout: 150_000 });
const recommendationCount = await desktop.locator(".recommendation-grid .subject-card").count();
if (recommendationCount < 9) issues.push(`desktop recommendations: ${recommendationCount}`);
if (!(await desktop.locator('.recommendation-grid .subject-card button[title="开始追番"]').count())) issues.push("recommendation cards cannot start watching directly");
const recommendationImages = desktop.locator(".recommendation-grid img");
const recommendationImageCount = await recommendationImages.count();
if (recommendationImageCount > 0) {
  await desktop.waitForFunction(
    () => [...document.querySelectorAll(".recommendation-grid img")].every(
      (image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
    ),
    undefined,
    { timeout: 30_000 },
  );
}
await desktop.screenshot({ path: "data/results-desktop.png", fullPage: true });

await desktop.locator(".recommendation-grid .subject-card .cover-button").first().click();
await desktop.locator(".subject-drawer").waitFor();
await desktop.screenshot({ path: "data/detail-desktop.png", fullPage: false });
await desktop.locator(".close-button").click();

const mobile = await context.newPage();
await mobile.setViewportSize({ width: 390, height: 844 });
await trackPage(mobile, "mobile");
await mobile.addInitScript(() => localStorage.setItem("anime-advisor-locale", "zh"));
await mobile.goto(deskURL, { waitUntil: "domcontentloaded" });
await mobile.locator(".entrance-sequence").waitFor({ state: "visible", timeout: 2_000 });
await mobile.waitForTimeout(950);
await mobile.screenshot({ path: "data/entrance-mobile.png", fullPage: false });
await mobile.locator(".entrance-sequence").waitFor({ state: "hidden", timeout: 5_000 });
await mobile.locator(".discover-grid .subject-card").first().waitFor({ timeout: 60_000 });
await mobile.locator(".season-review").first().waitFor({ timeout: 60_000 });
await mobile.waitForFunction(
  () => [...document.querySelectorAll(".discover-grid img, .season-review img")].every(
    (image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
  ),
  undefined,
  { timeout: 60_000 },
);
const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
if (overflow > 1) issues.push(`mobile horizontal overflow: ${overflow}px`);
await mobile.screenshot({ path: "data/home-mobile.png", fullPage: true });
await mobile.locator(".discover-grid .subject-card .cover-button").first().click();
await mobile.locator(".subject-drawer").waitFor();
await mobile.screenshot({ path: "data/detail-mobile.png", fullPage: false });

const japanese = await context.newPage();
await japanese.setViewportSize({ width: 1280, height: 900 });
await trackPage(japanese, "japanese");
await japanese.addInitScript(() => localStorage.setItem("anime-advisor-locale", "ja"));
await japanese.goto(deskURL, { waitUntil: "domcontentloaded" });
await japanese.locator(".entrance-sequence").waitFor({ state: "hidden", timeout: 5_000 });
await japanese.getByRole("heading", { name: "アニメ推薦デスク" }).waitFor();
await japanese.locator('.language-switcher button[title="日本語"][aria-pressed="true"]').waitFor();
await japanese.locator(".discover-grid .subject-card").first().waitFor({ timeout: 60_000 });
await japanese.screenshot({ path: "data/home-ja-desktop.png", fullPage: true });

const english = await context.newPage();
await english.setViewportSize({ width: 390, height: 844 });
await trackPage(english, "english");
await english.addInitScript(() => localStorage.setItem("anime-advisor-locale", "en"));
await english.goto(deskURL, { waitUntil: "domcontentloaded" });
await english.locator(".entrance-sequence").waitFor({ state: "visible", timeout: 2_000 });
await english.waitForTimeout(950);
await english.screenshot({ path: "data/entrance-en-mobile.png", fullPage: false });
await english.locator(".entrance-sequence").waitFor({ state: "hidden", timeout: 5_000 });
await english.getByRole("heading", { name: "Anime Recommendation Desk" }).waitFor();
await english.locator('.language-switcher button[title="English"][aria-pressed="true"]').waitFor();
await english.locator(".discover-grid .subject-card").first().waitFor({ timeout: 60_000 });
const englishOverflow = await english.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
if (englishOverflow > 1) issues.push(`english mobile horizontal overflow: ${englishOverflow}px`);
await english.screenshot({ path: "data/home-en-mobile.png", fullPage: true });

await desktop.bringToFront();
await desktop.locator(".account-trigger").click();
await desktop.locator(".account-session > button").click();
await desktop.waitForURL((url) => url.pathname === "/", { timeout: 10_000 });

await browser.close();
if (issues.length) {
  console.error(issues.join("\n"));
  process.exit(1);
}
console.log(`Visual check passed: ${landingCoverCount} landing covers, ${loadedCovers} discovery covers, ${recommendationImageCount} recommendation covers, ${recommendationCount} recommendations, no overflow or console errors.`);
