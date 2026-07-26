import "server-only";

import { getAppDb } from "./app-db";
import { getMetadata, getSubjectCount } from "./db";
import { isModelConfigured } from "./model";
import { currentSeason, getSeasonal } from "./seasonal";
import { getModelConfig } from "./server-config";
import { getAvailabilityAdminData } from "./availability-admin";
import type { AvailabilityAdminData } from "./types";

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "user";
  banned: boolean;
  banReason: string | null;
  banExpires: string | null;
  createdAt: string;
  activeSessions: number;
  lastSeen: string | null;
};

export type AdminDashboardData = {
  generatedAt: string;
  overview: {
    users: number;
    admins: number;
    bannedUsers: number;
    activeSessions: number;
    newUsers7d: number;
    recommendationsToday: number;
    recommendations7d: number;
    recommendationsTotal: number;
    modelShare7d: number;
    gReviews: number;
    nReviews: number;
    subjectCount: number;
    archiveDate: string | null;
    modelReady: boolean;
    model: string | null;
  };
  activity: Array<{ day: string; count: number }>;
  themes: Array<{ name: string; count: number }>;
  users: AdminUser[];
  recentRecommendations: Array<{
    id: number;
    createdAt: string;
    query: string;
    summary: string;
    tags: string[];
    resultCount: number;
    modelUsed: boolean;
  }>;
  season: {
    year: number;
    month: 1 | 4 | 7 | 10;
    items: Array<{
      id: number;
      title: string;
      originalTitle: string;
      image: boolean;
      score: number;
      gReview: { headline: string; score: number | null; updatedAt: string } | null;
      nReview: { headline: string; score: number | null; updatedAt: string } | null;
    }>;
  };
  audit: Array<{
    id: number;
    actorName: string;
    targetName: string | null;
    action: string;
    details: Record<string, unknown>;
    createdAt: string;
  }>;
  availability: AvailabilityAdminData;
};

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: string | null;
  banned: number | null;
  ban_reason: string | null;
  ban_expires: string | null;
  created_at: string;
  active_sessions: number;
  last_seen: string | null;
};

type RecommendationRow = {
  id: number;
  created_at: string;
  query: string;
  intent_json: string;
  result_ids: string;
  model_used: number;
};

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function numberValue(row: unknown, key: string): number {
  return Number((row as Record<string, unknown> | undefined)?.[key] || 0);
}

export async function getAdminDashboardData(): Promise<AdminDashboardData> {
  const appDb = getAppDb();
  const users = appDb.prepare(
    `SELECT
       u.id,
       u.name,
       u.email,
       COALESCE(u.role, 'user') AS role,
       COALESCE(u.banned, 0) AS banned,
       u.banReason AS ban_reason,
       u.banExpires AS ban_expires,
       u.createdAt AS created_at,
       SUM(CASE WHEN julianday(s.expiresAt) > julianday('now') THEN 1 ELSE 0 END) AS active_sessions,
       MAX(s.updatedAt) AS last_seen
     FROM user u
     LEFT JOIN session s ON s.userId = u.id
     GROUP BY u.id
     ORDER BY u.createdAt DESC`,
  ).all() as UserRow[];

  const userSummary = appDb.prepare(
    `SELECT
       count(*) AS users,
       sum(CASE WHEN COALESCE(role, 'user') = 'admin' THEN 1 ELSE 0 END) AS admins,
       sum(CASE WHEN COALESCE(banned, 0) = 1 THEN 1 ELSE 0 END) AS banned_users,
       sum(CASE WHEN julianday(createdAt) >= julianday('now', '-7 days') THEN 1 ELSE 0 END) AS new_users_7d
     FROM user`,
  ).get();
  const sessionSummary = appDb.prepare(
    "SELECT count(*) AS active_sessions FROM session WHERE julianday(expiresAt) > julianday('now')",
  ).get();
  const reviewSummary = appDb.prepare(
    `SELECT
       sum(CASE WHEN source = 'g' THEN 1 ELSE 0 END) AS g_reviews,
       sum(CASE WHEN source = 'n' THEN 1 ELSE 0 END) AS n_reviews
     FROM seasonal_reviews`,
  ).get();

  const recommendationSummary = appDb.prepare(
    `SELECT
       count(*) AS total,
       sum(CASE WHEN date(created_at) = date('now') THEN 1 ELSE 0 END) AS today,
       sum(CASE WHEN datetime(created_at) >= datetime('now', '-7 days') THEN 1 ELSE 0 END) AS last_7d,
       sum(CASE WHEN datetime(created_at) >= datetime('now', '-7 days') AND model_used = 1 THEN 1 ELSE 0 END) AS model_7d
     FROM recommendation_events`,
  ).get();
  const dailyRows = appDb.prepare(
    `SELECT date(created_at) AS day, count(*) AS count
     FROM recommendation_events
     WHERE datetime(created_at) >= datetime('now', '-13 days')
     GROUP BY date(created_at)`,
  ).all() as Array<{ day: string; count: number }>;
  const dailyMap = new Map(dailyRows.map((row) => [row.day, Number(row.count)]));
  const activity = Array.from({ length: 14 }, (_, index) => {
    const date = new Date();
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() - (13 - index));
    const day = date.toISOString().slice(0, 10);
    return { day, count: dailyMap.get(day) || 0 };
  });

  const themes = appDb.prepare(
    `SELECT json_extract(intent_json, '$.includeTags[0]') AS name, count(*) AS count
     FROM recommendation_events
     WHERE json_valid(intent_json)
       AND json_array_length(json_extract(intent_json, '$.includeTags')) > 0
       AND datetime(created_at) >= datetime('now', '-30 days')
     GROUP BY name
     ORDER BY count DESC
     LIMIT 8`,
  ).all() as Array<{ name: string; count: number }>;

  const recentRows = appDb.prepare(
    `SELECT id, created_at, query, intent_json, result_ids, model_used
     FROM recommendation_events
     ORDER BY id DESC
     LIMIT 12`,
  ).all() as RecommendationRow[];
  const recentRecommendations = recentRows.map((row) => {
    const intent = parseJson<{ summary?: string; includeTags?: string[] }>(row.intent_json, {});
    const resultIds = parseJson<number[]>(row.result_ids, []);
    return {
      id: row.id,
      createdAt: row.created_at,
      query: row.query,
      summary: intent.summary || "",
      tags: (intent.includeTags || []).slice(0, 4),
      resultCount: resultIds.length,
      modelUsed: Boolean(row.model_used),
    };
  });

  const season = currentSeason();
  const seasonal = await getSeasonal(season.year, season.month, "zh");
  const auditRows = appDb.prepare(
    `SELECT
       a.id,
       a.action,
       a.details_json,
       a.created_at,
       actor.name AS actor_name,
       target.name AS target_name
     FROM admin_audit_log a
     LEFT JOIN user actor ON actor.id = a.actor_user_id
     LEFT JOIN user target ON target.id = a.target_user_id
     ORDER BY a.id DESC
     LIMIT 12`,
  ).all() as Array<{
    id: number;
    action: string;
    details_json: string;
    created_at: string;
    actor_name: string | null;
    target_name: string | null;
  }>;

  const recommendations7d = numberValue(recommendationSummary, "last_7d");
  return {
    generatedAt: new Date().toISOString(),
    overview: {
      users: numberValue(userSummary, "users"),
      admins: numberValue(userSummary, "admins"),
      bannedUsers: numberValue(userSummary, "banned_users"),
      activeSessions: numberValue(sessionSummary, "active_sessions"),
      newUsers7d: numberValue(userSummary, "new_users_7d"),
      recommendationsToday: numberValue(recommendationSummary, "today"),
      recommendations7d,
      recommendationsTotal: numberValue(recommendationSummary, "total"),
      modelShare7d: recommendations7d
        ? Math.round((numberValue(recommendationSummary, "model_7d") / recommendations7d) * 100)
        : 0,
      gReviews: numberValue(reviewSummary, "g_reviews"),
      nReviews: numberValue(reviewSummary, "n_reviews"),
      subjectCount: getSubjectCount(),
      archiveDate: getMetadata("archive_date"),
      modelReady: isModelConfigured(),
      model: getModelConfig()?.model || null,
    },
    activity,
    themes: themes.map((item) => ({ name: item.name, count: Number(item.count) })),
    users: users.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role === "admin" ? "admin" : "user",
      banned: Boolean(user.banned),
      banReason: user.ban_reason,
      banExpires: user.ban_expires,
      createdAt: user.created_at,
      activeSessions: Number(user.active_sessions || 0),
      lastSeen: user.last_seen,
    })),
    recentRecommendations,
    season: {
      year: season.year,
      month: season.month,
      items: seasonal.items.map((item) => ({
        id: item.id,
        title: item.nameCn || item.name,
        originalTitle: item.name,
        image: Boolean(item.image),
        score: item.score,
        gReview: item.gReview ? {
          headline: item.gReview.content.headline,
          score: item.gReview.score,
          updatedAt: item.gReview.updatedAt,
        } : null,
        nReview: item.nReview ? {
          headline: item.nReview.content.headline,
          score: item.nReview.score,
          updatedAt: item.nReview.updatedAt,
        } : null,
      })),
    },
    audit: auditRows.map((item) => ({
      id: item.id,
      actorName: item.actor_name || "管理员",
      targetName: item.target_name,
      action: item.action,
      details: parseJson<Record<string, unknown>>(item.details_json, {}),
      createdAt: item.created_at,
    })),
    availability: getAvailabilityAdminData(),
  };
}
