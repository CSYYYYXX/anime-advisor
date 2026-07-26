import "server-only";

import { auth } from "./auth";

export async function getUserSession(request: Request) {
  return auth.api.getSession({ headers: request.headers });
}

export async function getAdminSession(request: Request) {
  const session = await getUserSession(request);
  return session?.user.role === "admin" ? session : null;
}

export function hasSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  return new Set([
    new URL(request.url).origin,
    "https://anime.nst00.com",
    "http://127.0.0.1:3001",
    "http://localhost:3001",
  ]).has(origin);
}
