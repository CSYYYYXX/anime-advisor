import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";

function envFromFile(key: string): string {
  const file = path.join(/* turbopackIgnore: true */ process.cwd(), "data", "app-service.env");
  if (!fs.existsSync(file)) return "";
  const match = fs.readFileSync(file, "utf8").match(new RegExp(`^${key}=(.*)$`, "m"));
  return match?.[1]?.trim().replace(/^['"]|['"]$/g, "") || "";
}

const databasePath = path.join(/* turbopackIgnore: true */ process.cwd(), "data", "app.db");
fs.mkdirSync(path.dirname(databasePath), { recursive: true });
const database = new Database(databasePath);
database.pragma("journal_mode = WAL");
database.pragma("busy_timeout = 5000");
fs.chmodSync(databasePath, 0o600);

export const auth = betterAuth({
  appName: "Anime Advisor",
  baseURL: process.env.BETTER_AUTH_URL || envFromFile("BETTER_AUTH_URL") || "https://anime.nst00.com",
  secret: process.env.BETTER_AUTH_SECRET || envFromFile("BETTER_AUTH_SECRET"),
  database,
  trustedOrigins: ["https://anime.nst00.com", "http://127.0.0.1:3001", "http://localhost:3001"],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  plugins: [admin({ defaultRole: "user", adminRoles: ["admin"] })],
});

export type AuthSession = typeof auth.$Infer.Session;
