import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const credentials = Object.fromEntries(fs.readFileSync(path.join(root, "data", "admin-credentials.md"), "utf8")
  .split(/\r?\n/)
  .flatMap((line) => {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    return match ? [[match[1], match[2]]] : [];
  }));
const baseURL = process.env.BASE_URL || "http://127.0.0.1:3001";
const login = await fetch(`${baseURL}/api/auth/sign-in/email`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: baseURL },
  body: JSON.stringify({ email: credentials.ADMIN_EMAIL, password: credentials.ADMIN_PASSWORD }),
});
if (!login.ok) throw new Error(`Admin login failed (${login.status}): ${await login.text()}`);
const cookie = login.headers.getSetCookie().map((value) => value.split(";", 1)[0]).join("; ");
const seasonResponse = await fetch(`${baseURL}/api/seasonal?locale=zh`, { headers: { Cookie: cookie } });
if (!seasonResponse.ok) throw new Error(`Season load failed (${seasonResponse.status}): ${await seasonResponse.text()}`);
const season = await seasonResponse.json();

for (const subject of season.items.slice(0, 6)) {
  if (subject.gReview && process.env.FORCE !== "1") {
    console.log(`skip ${subject.id} ${subject.nameCn || subject.name}`);
    continue;
  }
  const response = await fetch(`${baseURL}/api/seasonal/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseURL, Cookie: cookie },
    body: JSON.stringify({ subjectId: subject.id, year: season.year, month: season.month }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(`Generation failed for ${subject.id}: ${body.error || response.status}`);
  console.log(`generated ${subject.id} ${subject.nameCn || subject.name}`);
}
