import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserSession, hasSameOrigin } from "@/lib/admin-session";
import { recommend } from "@/lib/recommender";
import { checkRateLimit } from "@/lib/rate-limit";
import { getRecommendationExcludedIds, getViewingPreferences } from "@/lib/library";
import { getAppDb } from "@/lib/app-db";
import { createModelUsage, withModelUsage } from "@/lib/model";
import type { Locale, RecommendationResponse } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

const requestSchema = z.object({
  query: z.string().trim().min(2).max(500),
  locale: z.enum(["zh", "ja", "en"]).default("zh"),
  excludedIds: z.array(z.number().int().positive()).max(200).optional(),
  filters: z
    .object({
      era: z.enum(["any", "recent", "classic"]).optional(),
      length: z.enum(["any", "short", "medium", "long"]).optional(),
      platform: z.enum(["any", "TV", "WEB", "OVA", "剧场版"]).optional(),
      minScore: z.union([z.literal(0), z.literal(7), z.literal(8)]).optional(),
    })
    .optional(),
});

const responseCache = new Map<string, { expiresAt: number; value: RecommendationResponse }>();
const CACHE_MS = 10 * 60 * 1000;
const API_COPY: Record<Locale, { short: string; rate: string; invalid: string; unavailable: string }> = {
  zh: { short: "请再多说一点想看的内容", rate: "请求有些频繁，请稍后再试", invalid: "请求格式不正确", unavailable: "推荐服务暂时不可用" },
  ja: { short: "もう少し詳しく入力してください", rate: "リクエストが多すぎます。しばらくしてからお試しください", invalid: "リクエストの形式が正しくありません", unavailable: "推薦サービスを一時的に利用できません" },
  en: { short: "Please describe what you want in a little more detail", rate: "Too many requests. Please try again shortly", invalid: "The request format is invalid", unavailable: "The recommendation service is temporarily unavailable" },
};

function recommendationMetrics(value: RecommendationResponse, excludedIds: number[]) {
  const excluded = new Set(excludedIds);
  const intent = value.interpretation;
  const hardRequired = intent.availabilityMode === "require" && Boolean(intent.countryCode);
  const hardConditionViolationCount = hardRequired ? value.recommendations.filter((recommendation) => {
    if (recommendation.availability?.countryCode !== intent.countryCode) return true;
    let offers = recommendation.availability.offers.filter((offer) => !offer.stale);
    if (intent.requiredProviders.length) offers = offers.filter((offer) => intent.requiredProviders.includes(offer.provider.id));
    if (intent.requiredOfferTypes.length) offers = offers.filter((offer) => intent.requiredOfferTypes.includes(offer.offerType));
    return !offers.length;
  }).length : 0;
  return {
    resultCount: value.recommendations.length,
    availabilityMode: intent.availabilityMode,
    providerImpressions: value.recommendations.reduce((total, recommendation) => total + Math.min(2, recommendation.availability?.offers.length || 0), 0),
    hardConditionCheckedResults: hardRequired ? value.recommendations.length : 0,
    hardConditionViolationCount,
    excludedRecommendationViolationCount: value.recommendations.filter((recommendation) => excluded.has(recommendation.id)).length,
  };
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  const modelUsage = createModelUsage();
  let eventUserId: string | null = null;
  const recordRequest = (status: "success" | "no_result" | "error" | "rate_limited", details: Record<string, unknown> = {}) => {
    if (!eventUserId) return;
    getAppDb().prepare(
      `INSERT INTO product_event(user_id, event_type, details_json)
       VALUES (?, 'recommendation_request', ?)`,
    ).run(eventUserId, JSON.stringify({
      status,
      durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
      modelCalls: modelUsage.calls,
      modelInputTokens: modelUsage.inputTokens,
      modelOutputTokens: modelUsage.outputTokens,
      modelTotalTokens: modelUsage.totalTokens,
      tmdbRequests: 0,
      telemetryVersion: 1,
      ...details,
    }));
  };
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const session = await getUserSession(request);
  if (!session) {
    return NextResponse.json({ error: "请登录后使用动画参谋", code: "AUTH_REQUIRED" }, { status: 401 });
  }
  eventUserId = session.user.id;
  let locale: Locale = "zh";
  try {
    const raw = await request.json();
    if (raw?.locale === "ja" || raw?.locale === "en") locale = raw.locale;
    const body = requestSchema.parse(raw);
    locale = body.locale;
    const excludedIds = [...new Set([
      ...(body.excludedIds || []),
      ...getRecommendationExcludedIds(session.user.id),
    ])];
    const viewingPreferences = getViewingPreferences(session.user.id);
    const client =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "local";
    const limit = checkRateLimit(client);
    if (!limit.allowed) {
      recordRequest("rate_limited");
      return NextResponse.json(
        { error: API_COPY[locale].rate },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
      );
    }

    const cacheKey = JSON.stringify({
      query: body.query,
      locale: body.locale,
      filters: body.filters || {},
      excludedIds: [...excludedIds].sort((a, b) => a - b),
      viewingPreferences,
    });
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      recordRequest("success", { cacheHit: true, ...recommendationMetrics(cached.value, excludedIds) });
      return NextResponse.json(cached.value, { headers: { "X-Recommendation-Cache": "HIT" } });
    }

    const value = await withModelUsage(modelUsage, () => recommend({ ...body, excludedIds, viewingPreferences, userId: session.user.id }));
    if (responseCache.size >= 100) responseCache.delete(responseCache.keys().next().value ?? "");
    responseCache.set(cacheKey, { value, expiresAt: Date.now() + CACHE_MS });
    recordRequest("success", { cacheHit: false, ...recommendationMetrics(value, excludedIds) });
    return NextResponse.json(value, { headers: { "X-Recommendation-Cache": "MISS" } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      const tooShort = error.issues.some((issue) => issue.path[0] === "query" && issue.code === "too_small");
      return NextResponse.json({ error: tooShort ? API_COPY[locale].short : API_COPY[locale].invalid }, { status: 400 });
    }
    const message = error instanceof Error ? error.message : API_COPY[locale].unavailable;
    const noResult = /没有找到|見つかりません|No (?:titles|matching titles)/i.test(message);
    const platformFilteredNoResult = noResult && /平台数据|配信確認済み|confirmed availability/i.test(message);
    recordRequest(noResult ? "no_result" : "error", { platformFilteredNoResult });
    console.error("[recommend]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
