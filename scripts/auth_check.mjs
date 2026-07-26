import Database from "better-sqlite3";

const baseURL = process.env.BASE_URL || "http://127.0.0.1:3001";
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const email = `auth-check-${suffix}@example.invalid`;
const password = `Check-${suffix}-A7!`;
let userId = null;

try {
  const publicHome = await fetch(baseURL);
  if (!publicHome.ok || !(await publicHome.text()).includes("ANIME STRATEGY DESK")) {
    throw new Error(`Public introduction failed: ${publicHome.status}`);
  }
  const publicHealth = await fetch(`${baseURL}/api/health`);
  if (!publicHealth.ok) throw new Error(`Public health check failed: ${publicHealth.status}`);
  const publicCover = await fetch(`${baseURL}/api/covers/10380.jpg`);
  if (!publicCover.ok || !publicCover.headers.get("content-type")?.startsWith("image/")) {
    throw new Error(`Public introduction cover failed: ${publicCover.status}`);
  }
  const anonymousDesk = await fetch(`${baseURL}/desk`, { redirect: "manual" });
  if (![302, 303, 307, 308].includes(anonymousDesk.status) || anonymousDesk.headers.get("location") !== "/?auth=login") {
    throw new Error(`Anonymous desk access was not redirected: ${anonymousDesk.status} ${anonymousDesk.headers.get("location")}`);
  }
  const anonymousChecks = [
    fetch(`${baseURL}/api/discover`),
    fetch(`${baseURL}/api/seasonal?locale=zh`),
    fetch(`${baseURL}/api/subjects/10380`),
    fetch(`${baseURL}/api/recommend`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: baseURL },
      body: JSON.stringify({ query: "悬疑动画", locale: "zh" }),
    }),
  ];
  for (const response of await Promise.all(anonymousChecks)) {
    if (response.status !== 401) throw new Error(`Anonymous business API returned ${response.status}`);
  }

  const signup = await fetch(`${baseURL}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseURL },
    body: JSON.stringify({ name: "Auth Check", email, password }),
  });
  const signupBody = await signup.json();
  if (!signup.ok) throw new Error(`Signup failed: ${JSON.stringify(signupBody)}`);
  userId = signupBody.user.id;
  const cookie = signup.headers.getSetCookie().map((value) => value.split(";", 1)[0]).join("; ");
  const sessionResponse = await fetch(`${baseURL}/api/auth/get-session`, { headers: { Cookie: cookie } });
  const session = await sessionResponse.json();
  if (!sessionResponse.ok || session?.user?.id !== userId || session?.user?.role !== "user") {
    throw new Error(`Unexpected session: ${JSON.stringify(session)}`);
  }
  const memberDesk = await fetch(`${baseURL}/desk`, { headers: { Cookie: cookie }, redirect: "manual" });
  if (!memberDesk.ok) throw new Error(`Registered member could not open desk: ${memberDesk.status}`);
  const memberAdmin = await fetch(`${baseURL}/admin`, { headers: { Cookie: cookie }, redirect: "manual" });
  if (![302, 303, 307, 308].includes(memberAdmin.status) || memberAdmin.headers.get("location") !== "/desk") {
    throw new Error(`Registered member reached admin page: ${memberAdmin.status} ${memberAdmin.headers.get("location")}`);
  }
  const memberAdminApi = await fetch(`${baseURL}/api/admin/dashboard`, { headers: { Cookie: cookie } });
  if (memberAdminApi.status !== 403) throw new Error(`Registered member reached admin API: ${memberAdminApi.status}`);
  const memberDiscover = await fetch(`${baseURL}/api/discover`, { headers: { Cookie: cookie } });
  if (!memberDiscover.ok) throw new Error(`Registered member could not load discovery: ${memberDiscover.status}`);
  const memberValidation = await fetch(`${baseURL}/api/recommend`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseURL, Cookie: cookie },
    body: JSON.stringify({ query: "x", locale: "zh" }),
  });
  if (memberValidation.status !== 400) throw new Error(`Authenticated recommendation gate returned ${memberValidation.status}`);
  const forbidden = await fetch(`${baseURL}/api/seasonal/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseURL, Cookie: cookie },
    body: JSON.stringify({ subjectId: 501963, year: 2026, month: 7 }),
  });
  if (forbidden.status !== 403) throw new Error(`Customer reached admin endpoint: ${forbidden.status}`);
  console.log("Auth check passed: public introduction, anonymous isolation, member desk access, admin page/API isolation, user role, and editor isolation");
} finally {
  if (userId) {
    const db = new Database("data/app.db");
    db.prepare("DELETE FROM session WHERE userId = ?").run(userId);
    db.prepare("DELETE FROM account WHERE userId = ?").run(userId);
    db.prepare("DELETE FROM user WHERE id = ?").run(userId);
  }
}
