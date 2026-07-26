import fs from "node:fs";
import { chromium } from "playwright-core";

const credentials = Object.fromEntries(fs.readFileSync("data/admin-credentials.md", "utf8").split(/\r?\n/).flatMap((line) => {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  return match ? [[match[1], match[2]]] : [];
}));
const baseURL = process.env.BASE_URL || "https://anime.nst00.com";
const rawProxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
const proxyURL = rawProxy ? new URL(rawProxy) : null;
const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  proxy: proxyURL ? {
    server: `${proxyURL.protocol}//${proxyURL.host}`,
    username: decodeURIComponent(proxyURL.username),
    password: decodeURIComponent(proxyURL.password),
  } : undefined,
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
try {
  await page.addInitScript(() => localStorage.setItem("anime-advisor-locale", "zh"));
  await page.goto(`${baseURL}/?auth=login`, { waitUntil: "domcontentloaded" });
  await page.locator(".landing-hero").waitFor();
  await page.locator(".account-dialog").waitFor();
  await page.locator('.account-dialog input[type="email"]').fill(credentials.ADMIN_EMAIL);
  await page.locator('.account-dialog input[type="password"]').fill(credentials.ADMIN_PASSWORD);
  await page.locator(".account-submit").click();
  await page.waitForURL(/\/desk$/i, { timeout: 10_000 });
  await page.locator(".entrance-sequence").waitFor({ state: "hidden", timeout: 5_000 });
  await page.locator(".seasonal-zone").scrollIntoViewIfNeeded();
  await page.locator(".critic-tabs > button").nth(1).click();
  await page.locator(".critic-admin-action").first().waitFor();
  await page.locator(".critic-admin-action").first().click();
  await page.locator(".critic-editor").waitFor();
  await page.screenshot({ path: "data/admin-editor-desktop.png", fullPage: false });
  await page.locator(".critic-editor header > button").click();
  await page.locator(".admin-console-trigger").click();
  await page.waitForURL(/\/admin$/i, { timeout: 15_000 });
  await page.locator("#overview .admin-metric-grid").waitFor({ timeout: 30_000 });
  await page.locator("#availability .admin-availability-metrics").waitFor({ timeout: 30_000 });
  await page.locator(".admin-review-grid article").first().waitFor({ timeout: 30_000 });
  if (await page.locator(".admin-availability-monitor-grid > div").count() !== 12) throw new Error("Availability monitoring grid is incomplete");
  await page.getByText("硬条件 / 已看误推荐", { exact: true }).waitFor();
  await page.getByText("单次推荐模型用量", { exact: true }).waitFor();
  await page.screenshot({ path: "data/admin-console-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (mobileOverflow > 1) throw new Error(`Admin mobile horizontal overflow: ${mobileOverflow}px`);
  await page.screenshot({ path: "data/admin-console-mobile.png", fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator(".admin-review-grid article > a").first().click();
  await page.waitForURL(/\/desk\?/i, { timeout: 15_000 });
  await page.locator(".entrance-sequence").waitFor({ state: "hidden", timeout: 5_000 });
  await page.locator(".critic-editor").waitFor({ timeout: 30_000 });
  await page.locator(".critic-editor header > button").click();
  await page.locator(".account-trigger").click();
  await page.locator(".account-session > button").click();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 10_000 });
  await page.locator(".landing-hero").waitFor();
  console.log("Admin UI check passed: public login, protected desk, desktop/mobile console metrics, review deep link, role-gated editor, and sign out");
} finally {
  await browser.close();
}
