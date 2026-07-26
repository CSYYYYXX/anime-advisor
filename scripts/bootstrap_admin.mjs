import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";

const root = path.resolve(import.meta.dirname, "..");
const envFile = path.join(root, "data", "app-service.env");
const config = Object.fromEntries(fs.readFileSync(envFile, "utf8").split(/\r?\n/).flatMap((line) => {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  return match ? [[match[1], match[2]]] : [];
}));
const database = new Database(path.join(root, "data", "app.db"));
database.pragma("journal_mode = WAL");

const email = "admin@nst00.com";
const existing = database.prepare("SELECT id FROM user WHERE email = ?").get(email);
if (existing) {
  database.prepare("UPDATE user SET role = 'admin', name = 'N老师', updatedAt = ? WHERE id = ?")
    .run(new Date().toISOString(), existing.id);
  console.log("Existing site-owner account has the admin role");
  process.exit(0);
}

const password = `${crypto.randomBytes(18).toString("base64url")}!A7`;
const auth = betterAuth({
  baseURL: config.BETTER_AUTH_URL,
  secret: config.BETTER_AUTH_SECRET,
  database,
  emailAndPassword: { enabled: true, minPasswordLength: 10 },
  plugins: [admin({ defaultRole: "user", adminRoles: ["admin"] })],
});
const result = await auth.api.signUpEmail({
  headers: new Headers({ host: "anime.nst00.com", origin: config.BETTER_AUTH_URL }),
  body: { email, password, name: "N老师" },
});
database.prepare("UPDATE user SET role = 'admin', updatedAt = ? WHERE id = ?")
  .run(new Date().toISOString(), result.user.id);

const credentials = path.join(root, "data", "admin-credentials.md");
fs.writeFileSync(credentials, `ADMIN_EMAIL=${email}\nADMIN_PASSWORD=${password}\n`, { mode: 0o600 });
fs.chmodSync(credentials, 0o600);
console.log("Site-owner account created; credentials are stored in data/admin-credentials.md");
