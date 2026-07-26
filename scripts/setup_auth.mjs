import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const file = path.join(root, "data", "app-service.env");
fs.mkdirSync(path.dirname(file), { recursive: true });
const original = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
const values = new Map();
for (const line of original.split(/\r?\n/)) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match) values.set(match[1], match[2]);
}
if (!values.has("BETTER_AUTH_SECRET")) {
  values.set("BETTER_AUTH_SECRET", crypto.randomBytes(48).toString("base64url"));
}
if (!values.has("BETTER_AUTH_URL")) values.set("BETTER_AUTH_URL", "https://anime.nst00.com");

const managed = new Set(["BETTER_AUTH_SECRET", "BETTER_AUTH_URL"]);
const preserved = original.split(/\r?\n/).filter((line) => {
  const key = line.match(/^([A-Z0-9_]+)=/)?.[1];
  return line && (!key || !managed.has(key));
});
const output = [
  ...preserved,
  `BETTER_AUTH_SECRET=${values.get("BETTER_AUTH_SECRET")}`,
  `BETTER_AUTH_URL=${values.get("BETTER_AUTH_URL")}`,
  "",
].join("\n");
fs.writeFileSync(file, output, { mode: 0o600 });
fs.chmodSync(file, 0o600);
console.log("Auth environment is configured in data/app-service.env");
