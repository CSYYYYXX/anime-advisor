import fs from "node:fs";
import Database from "better-sqlite3";

const baseURL = (process.env.BASE_URL || "http://127.0.0.1:3001").replace(/\/$/, "");
const credentials = Object.fromEntries(fs.readFileSync("data/admin-credentials.md", "utf8").split(/\r?\n/).flatMap((line) => {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  return match ? [[match[1], match[2]]] : [];
}));
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const email = `admin-console-check-${suffix}@example.invalid`;
const password = `Console-${suffix}-A7!`;
let userId = null;
let adminCookie = null;

function cookieFrom(response) {
  return response.headers.getSetCookie().map((value) => value.split(";", 1)[0]).join("; ");
}

async function action(adminCookie, id, body) {
  const response = await fetch(`${baseURL}/api/admin/users/${id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseURL, Cookie: adminCookie },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(`${body.action} failed (${response.status}): ${JSON.stringify(result)}`);
}

try {
  const signup = await fetch(`${baseURL}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseURL },
    body: JSON.stringify({ name: "Console Check", email, password }),
  });
  const signupBody = await signup.json();
  if (!signup.ok) throw new Error(`Signup failed: ${JSON.stringify(signupBody)}`);
  userId = signupBody.user.id;
  const memberCookie = cookieFrom(signup);

  const forbidden = await fetch(`${baseURL}/api/admin/dashboard`, { headers: { Cookie: memberCookie } });
  if (forbidden.status !== 403) throw new Error(`Customer reached dashboard API: ${forbidden.status}`);

  const login = await fetch(`${baseURL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseURL },
    body: JSON.stringify({ email: credentials.ADMIN_EMAIL, password: credentials.ADMIN_PASSWORD }),
  });
  if (!login.ok) throw new Error(`Admin login failed: ${login.status} ${await login.text()}`);
  adminCookie = cookieFrom(login);

  const page = await fetch(`${baseURL}/admin`, { headers: { Cookie: adminCookie }, redirect: "manual" });
  if (!page.ok || !(await page.text()).includes("站长控制台")) throw new Error(`Admin page failed: ${page.status}`);
  const dashboard = await fetch(`${baseURL}/api/admin/dashboard`, { headers: { Cookie: adminCookie } });
  const dashboardBody = await dashboard.json();
  if (!dashboard.ok || !dashboardBody.users.some((user) => user.id === userId)) {
    throw new Error(`Dashboard did not include test user: ${dashboard.status}`);
  }

  await action(adminCookie, userId, { action: "role", role: "admin" });
  await action(adminCookie, userId, { action: "role", role: "user" });
  await action(adminCookie, userId, { action: "ban", reason: "Automated console check" });
  const bannedLogin = await fetch(`${baseURL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseURL },
    body: JSON.stringify({ email, password }),
  });
  if (bannedLogin.ok) throw new Error("Banned user could still sign in");

  await action(adminCookie, userId, { action: "unban" });
  const restoredLogin = await fetch(`${baseURL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseURL },
    body: JSON.stringify({ email, password }),
  });
  if (!restoredLogin.ok) throw new Error(`Unbanned user could not sign in: ${restoredLogin.status}`);
  const restoredCookie = cookieFrom(restoredLogin);
  await action(adminCookie, userId, { action: "revokeSessions" });
  const revokedSession = await fetch(`${baseURL}/api/auth/get-session`, { headers: { Cookie: restoredCookie } }).then((response) => response.json());
  if (revokedSession) throw new Error("Revoked user session remained active");

  const refreshed = await fetch(`${baseURL}/api/admin/dashboard`, { headers: { Cookie: adminCookie } }).then((response) => response.json());
  const testAuditCount = refreshed.audit.filter((item) => item.targetName === "Console Check").length;
  if (testAuditCount < 5) throw new Error(`Expected at least 5 audit rows, received ${testAuditCount}`);
  console.log("Admin console check passed: page/API isolation, dashboard data, role changes, ban/unban, session revocation, and audit logging");
} finally {
  if (adminCookie) {
    await fetch(`${baseURL}/api/auth/sign-out`, {
      method: "POST",
      headers: { Origin: baseURL, Cookie: adminCookie },
    }).catch(() => undefined);
  }
  if (userId) {
    const db = new Database("data/app.db");
    db.prepare("DELETE FROM admin_audit_log WHERE target_user_id = ?").run(userId);
    db.prepare("DELETE FROM session WHERE userId = ?").run(userId);
    db.prepare("DELETE FROM account WHERE userId = ?").run(userId);
    db.prepare("DELETE FROM user WHERE id = ?").run(userId);
  }
}
