import "server-only";

import { structuredResponse } from "./model";
import type { Locale, RecommendationIntent, RetrievalSeed } from "./types";

const EMPTY_INTENT: RecommendationIntent = {
  summary: "寻找符合描述的动画",
  includeTags: [],
  excludeTags: [],
  keywords: [],
  yearFrom: null,
  yearTo: null,
  minEpisodes: null,
  maxEpisodes: null,
  platforms: [],
  minScore: null,
  completedOnly: false,
  allowNsfw: false,
  pace: "any",
  mood: [],
  referenceTitles: [],
  seedCandidates: [],
  visualAge: "any",
  countryCode: null,
  availabilityMode: null,
  preferredProviders: [],
  excludedProviders: [],
  preferredOfferTypes: [],
  requiredProviders: [],
  requiredOfferTypes: [],
};

const INTENT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: Object.keys(EMPTY_INTENT),
  properties: {
    summary: { type: "string" },
    includeTags: { type: "array", items: { type: "string" }, maxItems: 12 },
    excludeTags: { type: "array", items: { type: "string" }, maxItems: 12 },
    keywords: { type: "array", items: { type: "string" }, maxItems: 12 },
    yearFrom: { anyOf: [{ type: "integer" }, { type: "null" }] },
    yearTo: { anyOf: [{ type: "integer" }, { type: "null" }] },
    minEpisodes: { anyOf: [{ type: "integer" }, { type: "null" }] },
    maxEpisodes: { anyOf: [{ type: "integer" }, { type: "null" }] },
    platforms: { type: "array", items: { enum: ["TV", "WEB", "OVA", "剧场版", "短片"] } },
    minScore: { anyOf: [{ type: "number" }, { type: "null" }] },
    completedOnly: { type: "boolean" },
    allowNsfw: { type: "boolean" },
    pace: { enum: ["fast", "slow", "any"] },
    mood: { type: "array", items: { type: "string" }, maxItems: 8 },
    referenceTitles: { type: "array", items: { type: "string" }, maxItems: 6 },
    seedCandidates: {
      type: "array",
      maxItems: 16,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "matches"],
        properties: {
          title: { type: "string" },
          matches: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 5 },
        },
      },
    },
    visualAge: { enum: ["modern", "classic", "any"] },
    countryCode: { anyOf: [{ enum: ["CN", "JP", "US", "HK", "TW"] }, { type: "null" }] },
    availabilityMode: { anyOf: [{ enum: ["ignore", "prefer", "require"] }, { type: "null" }] },
    preferredProviders: { type: "array", items: { type: "string" }, maxItems: 10 },
    excludedProviders: { type: "array", items: { type: "string" }, maxItems: 10 },
    preferredOfferTypes: { type: "array", items: { enum: ["flatrate", "free", "ads", "rent", "buy"] }, maxItems: 5 },
    requiredProviders: { type: "array", items: { type: "string" }, maxItems: 10 },
    requiredOfferTypes: { type: "array", items: { enum: ["flatrate", "free", "ads", "rent", "buy"] }, maxItems: 5 },
  },
} as const;

const SEED_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["seedCandidates"],
  properties: {
    seedCandidates: {
      type: "array",
      minItems: 8,
      maxItems: 16,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "matches"],
        properties: {
          title: { type: "string" },
          matches: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 5 },
        },
      },
    },
  },
} as const;

const TAG_ALIASES: Record<string, string[]> = {
  悬疑: ["悬疑", "推理"],
  推理: ["推理", "悬疑"],
  科幻: ["科幻"],
  恋爱: ["恋爱", "爱情"],
  校园: ["校园"],
  治愈: ["治愈"],
  搞笑: ["搞笑", "喜剧"],
  战斗: ["战斗", "动作"],
  冒险: ["冒险"],
  奇幻: ["奇幻", "幻想"],
  音乐: ["音乐"],
  运动: ["运动", "体育"],
  心理: ["心理"],
  历史: ["历史"],
  日常: ["日常"],
  青春: ["青春"],
  机战: ["机战"],
  百合: ["百合"],
  异世界: ["异世界"],
  赛博朋克: ["赛博朋克"],
  白毛: ["白毛", "白发", "银发", "银毛"],
  可爱: ["可爱", "萌", "萌系"],
  公路片: ["公路片", "旅行"],
  职场: ["职场", "工作"],
};

const SPARSE_ENTITY_TAGS = new Set(["白毛"]);

const MULTILINGUAL_TAG_ALIASES: Record<string, string[]> = {
  悬疑: ["mystery", "suspense", "ミステリー", "サスペンス"],
  推理: ["detective", "deduction", "推理"],
  科幻: ["sci-fi", "science fiction", "sf", "SF", "サイエンスフィクション"],
  恋爱: ["romance", "romantic", "love story", "恋愛"],
  校园: ["school", "campus", "学園", "学校"],
  治愈: ["healing", "comforting", "iyashikei", "癒やし", "癒し"],
  搞笑: ["comedy", "funny", "コメディ", "ギャグ"],
  战斗: ["action", "battle", "バトル", "戦闘"],
  冒险: ["adventure", "冒険"],
  奇幻: ["fantasy", "ファンタジー"],
  音乐: ["music", "band", "音楽", "バンド"],
  运动: ["sports", "sport", "スポーツ"],
  心理: ["psychological", "心理"],
  历史: ["historical", "history", "歴史"],
  日常: ["slice of life", "daily life", "日常"],
  青春: ["coming of age", "youth", "青春"],
  机战: ["mecha", "robot", "メカ", "ロボット"],
  百合: ["yuri", "girls love", "百合"],
  异世界: ["isekai", "another world", "異世界"],
  赛博朋克: ["cyberpunk", "サイバーパンク"],
  白毛: ["white hair", "white-haired", "silver hair", "白髪", "銀髪"],
  可爱: ["cute", "kawaii", "かわいい", "可愛い"],
  公路片: ["road movie", "road story", "ロードムービー"],
  职场: ["workplace", "office", "仕事", "お仕事"],
};

function queryIncludesAlias(query: string, alias: string): boolean {
  if (/^[a-z0-9 -]+$/i.test(alias)) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ +/g, "\\s+");
    return new RegExp(`\\b${escaped}\\b`, "i").test(query);
  }
  return query.toLocaleLowerCase().includes(alias.toLocaleLowerCase());
}

function queryMentionsTag(query: string, tag: string): boolean {
  return [tag, ...(TAG_ALIASES[tag] || []), ...(MULTILINGUAL_TAG_ALIASES[tag] || [])]
    .some((alias) => queryIncludesAlias(query, alias));
}

function queryNegatesTag(query: string, tag: string): boolean {
  const normalized = query.toLocaleLowerCase();
  const aliases = [tag, ...(TAG_ALIASES[tag] || []), ...(MULTILINGUAL_TAG_ALIASES[tag] || [])];
  return aliases.some((alias) => {
    const index = normalized.indexOf(alias.toLocaleLowerCase());
    if (index < 0) return false;
    const before = normalized.slice(Math.max(0, index - 28), index);
    const after = normalized.slice(index + alias.length, index + alias.length + 16);
    return /(?:不要|不想|排除|避免|不含|no|without|avoid|exclude|not|don't want|do not want|なし|抜き|除外|避け|いらない)[\s,:;，。]*$/i.test(before) ||
      /^[\s,:;，。]*(?:なし|抜き|は避ける|を避ける|ではない)/i.test(after);
  });
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function canonicalTag(tag: string): string {
  for (const [canonical, aliases] of Object.entries(TAG_ALIASES)) {
    if (canonical === tag || aliases.includes(tag)) return canonical;
  }
  return tag;
}

function seedMatchIsExplicit(match: string, query: string, includeTags: string[]): boolean {
  if (queryMentionsTag(query, match) || includeTags.includes(match)) return true;
  return includeTags.some((tag) =>
    (TAG_ALIASES[tag] || []).includes(match) || (TAG_ALIASES[match] || []).includes(tag),
  );
}

function fallbackIntent(query: string): RecommendationIntent {
  const intent: RecommendationIntent = {
    ...EMPTY_INTENT,
    summary: query.slice(0, 80),
    includeTags: [],
    excludeTags: [],
    keywords: [],
    platforms: [],
    mood: [],
    referenceTitles: [],
    seedCandidates: [],
    preferredProviders: [],
    excludedProviders: [],
    preferredOfferTypes: [],
    requiredProviders: [],
    requiredOfferTypes: [],
  };
  const negativeSection = query.match(/(?:不要|不想看|排除|避免)([^，。；]+)/g)?.join(" ") || "";

  for (const term of Object.keys(TAG_ALIASES)) {
    if (!queryMentionsTag(query, term)) continue;
    if (negativeSection.includes(term) || queryNegatesTag(query, term)) intent.excludeTags.push(term);
    else intent.includeTags.push(term);
  }

  const afterYear = query.match(/(20\d{2}|19\d{2})\s*年?(?:以后|之后|至今)/);
  const beforeYear = query.match(/(20\d{2}|19\d{2})\s*年?(?:以前|之前)/);
  const range = query.match(/(19\d{2}|20\d{2})\s*(?:-|到|至|~)\s*(19\d{2}|20\d{2})/);
  const recentYears = query.match(/近\s*([一二三四五六七八九十\d]+)\s*年/);
  if (afterYear) intent.yearFrom = Number(afterYear[1]);
  if (beforeYear) intent.yearTo = Number(beforeYear[1]);
  if (range) [intent.yearFrom, intent.yearTo] = [Number(range[1]), Number(range[2])];
  if (recentYears) {
    const chineseNumbers: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
    const years = Number(recentYears[1]) || chineseNumbers[recentYears[1]] || 10;
    intent.yearFrom = new Date().getFullYear() - years + 1;
  }

  const maxEpisodes = query.match(/(?:不超过|最多|以内|少于)\s*(\d{1,3})\s*集|(?:\d{1,3})\s*集(?:以内|以下)/);
  const aroundEpisodes = query.match(/(\d{1,3})\s*集(?:左右|上下)/);
  if (maxEpisodes) intent.maxEpisodes = Number(maxEpisodes[1] || maxEpisodes[0].match(/\d+/)?.[0]);
  if (aroundEpisodes) {
    const count = Number(aroundEpisodes[1]);
    intent.minEpisodes = Math.max(1, count - 2);
    intent.maxEpisodes = count + 2;
  }
  if (/短篇|一季看完/.test(query) && !intent.maxEpisodes) intent.maxEpisodes = 16;
  if (/长篇|长寿动画/.test(query) && !intent.minEpisodes) intent.minEpisodes = 31;

  if (/(节奏快|紧凑|爽快|不拖沓)/.test(query)) intent.pace = "fast";
  if (/(慢节奏|舒缓|细腻|慢热)/.test(query)) intent.pace = "slow";
  if (/(?:画风|作画|视觉).{0,5}(?:不要太老|不老|新|现代)|近年画风/.test(query)) intent.visualAge = "modern";
  if (/(?:老动画|复古画风|经典画风|昭和风)/.test(query)) intent.visualAge = "classic";
  if (/剧场版|电影/.test(query)) intent.platforms.push("剧场版");
  if (/OVA/.test(query)) intent.platforms.push("OVA");
  if (/TV|电视动画/.test(query)) intent.platforms.push("TV");
  if (/完结|已完|播完/.test(query)) intent.completedOnly = true;
  const minScore = query.match(/(?:评分|至少)?\s*([6-9](?:\.\d)?)\s*分?(?:以上|起)/);
  if (minScore) intent.minScore = Number(minScore[1]);

  const countryPatterns: Array<[RecommendationIntent["countryCode"], RegExp]> = [
    ["JP", /(?:人在|位于|地区|region|in|住んで|現在地)?\s*(?:日本|Japan|JP\b)/i],
    ["US", /(?:美国|美國|United States|USA|US\b)/i],
    ["HK", /(?:香港|Hong Kong|HK\b)/i],
    ["TW", /(?:台湾|台灣|Taiwan|TW\b)/i],
    ["CN", /(?:中国大陆|中國大陸|大陆地区|Mainland China|CN\b)/i],
  ];
  intent.countryCode = countryPatterns.find(([, pattern]) => pattern.test(query))?.[0] || null;
  const providerAliases: Array<[string, RegExp]> = [
    ["netflix", /Netflix/i], ["bilibili", /哔哩哔哩|B站|bilibili/i],
    ["danime", /dアニメ(?:ストア)?/i], ["abema", /ABEMA/i], ["unext", /U-?NEXT/i],
    ["amazon-prime-video", /Prime Video|Amazon Prime/i], ["disney-plus", /Disney\+|Disney Plus/i],
    ["crunchyroll", /Crunchyroll/i], ["hidive", /HIDIVE/i], ["hulu", /Hulu/i],
    ["bahamut-anime", /巴哈姆特|動畫瘋|动画疯/i], ["tencent-video", /腾讯视频|騰訊視頻/i],
    ["iqiyi", /爱奇艺|愛奇藝|iQIYI/i], ["youku", /优酷|優酷|Youku/i],
  ];
  for (const [provider, pattern] of providerAliases) {
    const match = query.match(pattern);
    if (!match || match.index === undefined) continue;
    const before = query.slice(Math.max(0, match.index - 18), match.index);
    const after = query.slice(match.index + match[0].length, match.index + match[0].length + 18);
    if (/(?:不要|排除|隐藏|不看|without|exclude|hide|除外|非表示)[\s,:;，。]*$/i.test(before)) intent.excludedProviders.push(provider);
    else {
      intent.preferredProviders.push(provider);
      if (/(?:只看|只推荐|只要|仅限|僅限|限定|only(?:\s+on)?|must\s+be\s+on)[\s,:;，。]*$/i.test(before) ||
          /^[\s,:;，。]*(?:上有|能看|可看|で配信|だけ|のみ|only)/i.test(after)) intent.requiredProviders.push(provider);
    }
  }
  if (/(?:只推荐|只看|必须|限定|only|must|confirmed|だけ|のみ).{0,18}(?:能看|可看|有的|available|配信|見られる)/i.test(query) ||
      /(?:Netflix|Bilibili|dアニメ|ABEMA|Crunchyroll).{0,8}(?:上有|能看|only|だけ)/i.test(query)) intent.availabilityMode = "require";
  else if (/(?:优先|最好|prefer|priority|優先).{0,18}(?:平台|可看|Netflix|Bilibili|配信)/i.test(query)) intent.availabilityMode = "prefer";
  if (/免费|免費|free/i.test(query)) intent.preferredOfferTypes.push("free", "ads");
  if (/会员|會員|订阅|訂閱|subscription|flatrate|見放題/i.test(query)) intent.preferredOfferTypes.push("flatrate");
  if (/(?:不要|不接受|排除|without|exclude|除外).{0,12}(?:只能)?(?:单独|單獨)?(?:租赁|租賃|レンタル|rent).{0,8}(?:购买|購買|購入|buy)?/i.test(query)) {
    intent.preferredOfferTypes.push("flatrate", "free", "ads");
    intent.requiredOfferTypes.push("flatrate", "free", "ads");
    intent.availabilityMode = "require";
  } else if (/(?:不要|不接受|排除|without|exclude|除外).{0,12}(?:只能)?(?:单独|單獨)?(?:购买|購買|購入|buy)/i.test(query)) {
    intent.preferredOfferTypes.push("flatrate", "free", "ads", "rent");
    intent.requiredOfferTypes.push("flatrate", "free", "ads", "rent");
    intent.availabilityMode = "require";
  }

  const references = [...query.matchAll(/[《「『]([^》」』]{1,80})[》」』]/g)].map((match) => match[1]);
  if (/(?:像|类似|同类|风格接近|看完).{0,8}[《「『]/.test(query)) {
    intent.referenceTitles = unique(references).slice(0, 6);
  }

  intent.includeTags = unique(intent.includeTags.map(canonicalTag));
  intent.excludeTags = unique(intent.excludeTags.map(canonicalTag));
  intent.keywords = unique([...intent.includeTags]);
  return intent;
}

function sanitizeIntent(value: RecommendationIntent, query: string): RecommendationIntent {
  const currentYear = new Date().getFullYear() + 2;
  const nullableYear = (year: number | null) =>
    year && year >= 1910 && year <= currentYear ? Math.trunc(year) : null;
  const nullableEpisodes = (count: number | null) =>
    count && count > 0 && count < 2000 ? Math.trunc(count) : null;
  const fallback = fallbackIntent(query);
  const sanitized: RecommendationIntent = {
    ...EMPTY_INTENT,
    ...value,
    summary: String(value.summary || EMPTY_INTENT.summary).slice(0, 160),
    includeTags: unique([...(value.includeTags || []), ...fallback.includeTags].map(canonicalTag)).slice(0, 12),
    excludeTags: unique([...(value.excludeTags || []), ...fallback.excludeTags])
      .map(canonicalTag)
      .filter((tag) => queryMentionsTag(query, tag) || fallback.excludeTags.includes(tag))
      .slice(0, 12),
    keywords: unique(value.keywords || []).slice(0, 12),
    yearFrom: nullableYear(value.yearFrom),
    yearTo: nullableYear(value.yearTo),
    minEpisodes: nullableEpisodes(value.minEpisodes),
    maxEpisodes: nullableEpisodes(value.maxEpisodes),
    platforms: unique(value.platforms || []).slice(0, 5),
    minScore: value.minScore && value.minScore >= 0 && value.minScore <= 10 ? value.minScore : null,
    completedOnly: Boolean(value.completedOnly),
    allowNsfw: Boolean(value.allowNsfw),
    pace: ["fast", "slow", "any"].includes(value.pace) ? value.pace : "any",
    mood: unique(value.mood || []).slice(0, 8),
    referenceTitles: unique(value.referenceTitles || [])
      .filter((title) => query.includes(title) || /(?:像|类似|同类|风格接近|like|similar to|in the vein of|のような|みたいな)/i.test(query))
      .slice(0, 6),
    seedCandidates: (value.seedCandidates || [])
      .filter((seed) => seed && typeof seed.title === "string" && Array.isArray(seed.matches))
      .map((seed) => ({
        title: seed.title.trim(),
        matches: unique(seed.matches.map(canonicalTag))
          .filter((match) => seedMatchIsExplicit(match, query, value.includeTags || []))
          .slice(0, 5),
      }))
      .filter((seed) => seed.title && seed.matches.length)
      .slice(0, 16),
    visualAge: ["modern", "classic", "any"].includes(value.visualAge) ? value.visualAge : "any",
    countryCode: /^[A-Z]{2}$/.test(value.countryCode || "") ? value.countryCode : fallback.countryCode,
    availabilityMode: ["ignore", "prefer", "require"].includes(value.availabilityMode || "")
      ? value.availabilityMode
      : fallback.availabilityMode,
    preferredProviders: unique([...(value.preferredProviders || []), ...fallback.preferredProviders]).slice(0, 10),
    excludedProviders: unique([...(value.excludedProviders || []), ...fallback.excludedProviders]).slice(0, 10),
    preferredOfferTypes: unique([...(value.preferredOfferTypes || []), ...fallback.preferredOfferTypes])
      .filter((item): item is RecommendationIntent["preferredOfferTypes"][number] => ["flatrate", "free", "ads", "rent", "buy"].includes(item))
      .slice(0, 5),
    requiredProviders: unique([...(value.requiredProviders || []), ...fallback.requiredProviders]).slice(0, 10),
    requiredOfferTypes: unique([...(value.requiredOfferTypes || []), ...fallback.requiredOfferTypes])
      .filter((item): item is RecommendationIntent["requiredOfferTypes"][number] => ["flatrate", "free", "ads", "rent", "buy"].includes(item))
      .slice(0, 5),
  };
  if (!/(?:19|20)\d{2}|年|年代|新番|旧番|经典|years?|decade|recent|latest|年間|近年/i.test(query)) {
    sanitized.yearFrom = null;
    sanitized.yearTo = null;
  } else if (fallback.yearFrom || fallback.yearTo) {
    sanitized.yearFrom = fallback.yearFrom;
    sanitized.yearTo = fallback.yearTo;
  }
  if (!/集|话|篇幅|短篇|长篇|一季|episodes?|eps?|話|クール|short|long/i.test(query)) {
    sanitized.minEpisodes = null;
    sanitized.maxEpisodes = null;
  } else if (fallback.minEpisodes || fallback.maxEpisodes) {
    sanitized.minEpisodes = fallback.minEpisodes;
    sanitized.maxEpisodes = fallback.maxEpisodes;
  }
  if (!/TV|电视动画|WEB|网播|OVA|剧场版|电影|movie|film|theatrical|テレビ|映画/i.test(query)) sanitized.platforms = [];
  if (!/评分|[6-9](?:\.\d)?\s*分|高分|score|rating|評価/i.test(query)) sanitized.minScore = null;
  if (!/完结|已完|播完|completed|finished|complete series|完結|放送済み/i.test(query)) sanitized.completedOnly = false;
  if (!/NSFW|R-?18|成人向|里番/i.test(query)) sanitized.allowNsfw = false;
  if (!/(?:地区|所在|人在|日本|美国|美國|香港|台湾|台灣|大陆|大陸|region|country|Japan|United States|USA|Hong Kong|Taiwan|Mainland|日本|アメリカ)/i.test(query)) {
    sanitized.countryCode = null;
  } else if (fallback.countryCode) sanitized.countryCode = fallback.countryCode;
  if (!/(?:平台|可看|观看|觀看|正版|会员|會員|订阅|訂閱|免费|免費|购买|購買|租赁|租賃|Netflix|Bilibili|哔哩|dアニメ|ABEMA|U-?NEXT|Prime Video|Disney|Crunchyroll|HIDIVE|Hulu|巴哈姆特|動畫瘋|腾讯视频|爱奇艺|优酷|stream|watch|available|provider|subscription|free|rent|buy|配信|見放題|レンタル|購入)/i.test(query)) {
    sanitized.availabilityMode = null;
    sanitized.preferredProviders = [];
    sanitized.excludedProviders = [];
    sanitized.preferredOfferTypes = [];
    sanitized.requiredProviders = [];
    sanitized.requiredOfferTypes = [];
  } else {
    if (fallback.availabilityMode) sanitized.availabilityMode = fallback.availabilityMode;
    sanitized.preferredProviders = unique([...sanitized.preferredProviders, ...fallback.preferredProviders]);
    sanitized.excludedProviders = unique([...sanitized.excludedProviders, ...fallback.excludedProviders]);
    sanitized.preferredOfferTypes = unique([...sanitized.preferredOfferTypes, ...fallback.preferredOfferTypes]) as RecommendationIntent["preferredOfferTypes"];
    sanitized.requiredProviders = unique([...sanitized.requiredProviders, ...fallback.requiredProviders]);
    sanitized.requiredOfferTypes = unique([...sanitized.requiredOfferTypes, ...fallback.requiredOfferTypes]) as RecommendationIntent["requiredOfferTypes"];
  }
  if (fallback.visualAge !== "any") sanitized.visualAge = fallback.visualAge;
  if (fallback.referenceTitles.length) sanitized.referenceTitles = fallback.referenceTitles;
  const sparseRequirements = sanitized.includeTags.filter((tag) => SPARSE_ENTITY_TAGS.has(tag));
  if (sparseRequirements.length) {
    sanitized.seedCandidates = sanitized.seedCandidates.filter((seed) =>
      sparseRequirements.every((requirement) => seed.matches.includes(requirement)),
    );
  }
  if (
    sanitized.minEpisodes &&
    sanitized.maxEpisodes &&
    sanitized.minEpisodes > sanitized.maxEpisodes
  ) {
    [sanitized.minEpisodes, sanitized.maxEpisodes] = [sanitized.maxEpisodes, sanitized.minEpisodes];
  }
  return sanitized;
}

export async function parseIntent(query: string, locale: Locale = "zh"): Promise<{ intent: RecommendationIntent; modelUsed: boolean }> {
  const outputLanguage = locale === "ja" ? "日文" : locale === "en" ? "英文" : "简体中文";
  const parsed = await structuredResponse<RecommendationIntent>({
    name: "anime_recommendation_intent",
    schema: INTENT_SCHEMA,
    instructions: `你是动画推荐系统的查询解析器。用户可能使用中文、日文或英文，把自然语言需求转换成严格 JSON。
- summary 使用${outputLanguage}概括用户需求；其他用于检索的标签和关键词仍使用 Bangumi 常见中文写法。
- includeTags/excludeTags 使用 Bangumi 常见的简短中文标签，不要写句子。
- keywords 放作品名、导演、制作公司、题材或其他可检索实体；不要重复停用词。
- referenceTitles 只放用户明确提到、用于“像某作品”比较的作品名，不要自行添加。
- seedCandidates 只用于数据库文字很难覆盖的需求，例如发色、服装、角色属性、特殊画风。列出 10-16 个你高度确定真实存在且满足这些显式需求的动画标题；matches 只能写用户明确要求的匹配点。普通题材查询保持空数组。这些只是待数据库验证的召回种子，不是最终推荐。
- visualAge 只表达用户对现代或复古视觉风格的偏好；“画风不要太老”是 modern，不要擅自转换成硬年份。
- “近十年”以当前年份 ${new Date().getFullYear()} 计算。
- 只有用户明确要求时才设置 minScore、平台或 completedOnly。
- countryCode 只在用户明确说出所在地区时填写；支持 CN、JP、US、HK、TW。
- availabilityMode 只在用户谈到观看平台或地区可用性时填写。只推荐已确认能看的用 require，优先可看的用 prefer。
- preferredProviders/excludedProviders 使用稳定 ID：netflix、bilibili、danime、abema、unext、amazon-prime-video、disney-plus、crunchyroll、hidive、hulu、bahamut-anime、tencent-video、iqiyi、youku。
- preferredOfferTypes 使用 flatrate、free、ads、rent、buy；不要把作品载体 TV/WEB 写入这里。
- requiredProviders/requiredOfferTypes 只在用户明确使用“只看”“必须”“仅限”“不要只能购买”等硬条件时填写；普通的“优先”只写 preferred 字段。
- 默认禁止 NSFW。不要提供推荐，不要解释 JSON。`,
    input: query,
    maxOutputTokens: 1000,
    reasoningEffort: "minimal",
  });
  if (!parsed) return { intent: fallbackIntent(query), modelUsed: false };
  let intent = sanitizeIntent(parsed, query);
  if (locale === "ja" && !/[ぁ-んァ-ン]/.test(intent.summary)) intent.summary = query.slice(0, 160);
  if (locale === "en" && !/\b[a-z]{2,}\b/i.test(intent.summary)) intent.summary = query.slice(0, 160);
  const sparseRequirements = intent.includeTags.filter((tag) => SPARSE_ENTITY_TAGS.has(tag));
  if (sparseRequirements.length && intent.seedCandidates.length < 8) {
    const expanded = await structuredResponse<{ seedCandidates: RetrievalSeed[] }>({
      name: "anime_sparse_entity_expansion",
      schema: SEED_SCHEMA,
      instructions: `你是动画实体召回器。为用户难以用数据库标签检索的角色属性提供 8-16 个真实动画标题。
- 每一部作品都必须高度确定包含全部稀疏属性：${sparseRequirements.join("、")}。
- matches 必须列出它实际满足的全部用户显式条件；例如用户要求“白毛、可爱”，只有同时满足时才列入，并写 ["白毛","可爱"]。严禁只因作品可爱就列入。
- 使用 Bangumi 常见中文译名，不能虚构作品，不能列同一系列的不同季度凑数。
- 只输出结构化数据，不提供推荐理由。`,
      input: JSON.stringify({ query, explicitRequirements: intent.includeTags }),
      maxOutputTokens: 900,
      reasoningEffort: "minimal",
    });
    if (expanded?.seedCandidates?.length) {
      intent = sanitizeIntent({ ...intent, seedCandidates: expanded.seedCandidates }, query);
    }
  }
  return { intent, modelUsed: true };
}

export { fallbackIntent };
