"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { Locale, Subject } from "./types";

export type { Locale } from "./types";

const COPY = {
  zh: {
    brand: "动画参谋",
    language: "界面语言",
    dataStatus: "Bangumi 数据状态",
    liveData: "实时数据",
    advisorTitle: "动画推荐台",
    queryPlaceholder: "想看什么？也可以写下不想看的元素……",
    queryAria: "动画推荐需求",
    filter: "筛选",
    start: "开始推荐",
    era: "年代",
    length: "篇幅",
    format: "形式",
    minScore: "最低评分",
    any: "不限",
    recent: "近十年",
    classic: "2009 以前",
    short: "16 集以内",
    medium: "17–30 集",
    long: "31 集以上",
    movie: "剧场版",
    retry: "重试",
    roundPicks: "本轮推荐",
    restart: "重新开始",
    allReviewed: "这一轮已经看完了。",
    anotherBatch: "换一批",
    sourceModel: "数据来自 Bangumi · 推荐理由基于条目事实生成 · 智能排序",
    sourceLocal: "数据来自 Bangumi · 推荐理由基于条目事实生成 · 本地排序",
    recentAcclaim: "近期口碑",
    footerSource: "数据来源 Bangumi 番组计划",
    unavailable: "推荐服务暂时不可用",
    unknownYear: "年份未知",
    anime: "动画",
    tagsAria: "作品标签",
    noSummary: "暂无简介",
    details: "详情",
    removeSaved: "取消想看",
    addSaved: "加入想看",
    dismiss: "不感兴趣",
    openBangumi: "在 Bangumi 打开",
    score: "评分",
    close: "关闭",
    communityRank: "社区排名",
    voteCount: "评分人数",
    episodes: "话数",
    airDate: "首播",
    introduction: "简介",
    tags: "标签",
    bangumiPage: "Bangumi 条目页",
    prompts: [
      "节奏紧凑的悬疑动画，不要恋爱主线",
      "适合周末看完的 12 集治愈系",
      "像《星际牛仔》一样成熟的科幻公路片",
      "近十年完成度高但不太热门的原创动画",
    ],
    loading: ["正在解析你的偏好", "正在努力搜索知识库", "正在重排候选作品", "正在努力写推荐理由", "马上就整理好了"],
  },
  ja: {
    brand: "アニメ参謀",
    language: "表示言語",
    dataStatus: "Bangumi データ状況",
    liveData: "ライブデータ",
    advisorTitle: "アニメ推薦デスク",
    queryPlaceholder: "観たい作品の雰囲気や、避けたい要素を入力してください…",
    queryAria: "アニメ推薦のリクエスト",
    filter: "絞り込み",
    start: "推薦を開始",
    era: "年代",
    length: "話数",
    format: "形式",
    minScore: "最低評価",
    any: "指定なし",
    recent: "直近10年",
    classic: "2009年以前",
    short: "16話以内",
    medium: "17～30話",
    long: "31話以上",
    movie: "劇場版",
    retry: "再試行",
    roundPicks: "今回のおすすめ",
    restart: "最初から",
    allReviewed: "今回の作品はすべて確認しました。",
    anotherBatch: "別の候補を見る",
    sourceModel: "データ: Bangumi · 作品情報に基づく推薦文 · AIランキング",
    sourceLocal: "データ: Bangumi · 作品情報に基づく推薦文 · ローカルランキング",
    recentAcclaim: "最近の高評価",
    footerSource: "データ提供 Bangumi 番組計画",
    unavailable: "推薦サービスを一時的に利用できません",
    unknownYear: "年不明",
    anime: "アニメ",
    tagsAria: "作品タグ",
    noSummary: "あらすじはまだありません",
    details: "詳細",
    removeSaved: "気になるから削除",
    addSaved: "気になるに追加",
    dismiss: "興味なし",
    openBangumi: "Bangumiで開く",
    score: "評価",
    close: "閉じる",
    communityRank: "コミュニティ順位",
    voteCount: "評価人数",
    episodes: "話数",
    airDate: "放送開始",
    introduction: "あらすじ",
    tags: "タグ",
    bangumiPage: "Bangumi 作品ページ",
    prompts: [
      "テンポの良いミステリー、恋愛メインは除外",
      "週末で見終えられる全12話の癒やし系",
      "『カウボーイビバップ』のような大人向けSFロードムービー",
      "この10年の完成度が高い隠れたオリジナルアニメ",
    ],
    loading: ["好みを詳しく読み取っています", "知識ベースを丁寧に探しています", "候補作品を並べ替えています", "おすすめの理由をまとめています", "もうすぐ完成です"],
  },
  en: {
    brand: "Anime Advisor",
    language: "Interface language",
    dataStatus: "Bangumi data status",
    liveData: "Live data",
    advisorTitle: "Anime Recommendation Desk",
    queryPlaceholder: "Describe what you want to watch, including anything to avoid…",
    queryAria: "Anime recommendation request",
    filter: "Filters",
    start: "Get recommendations",
    era: "Era",
    length: "Length",
    format: "Format",
    minScore: "Minimum score",
    any: "Any",
    recent: "Last 10 years",
    classic: "Before 2010",
    short: "Up to 16 episodes",
    medium: "17–30 episodes",
    long: "31+ episodes",
    movie: "Movie",
    retry: "Retry",
    roundPicks: "Recommendations",
    restart: "Start over",
    allReviewed: "You have reviewed every title in this round.",
    anotherBatch: "Show another batch",
    sourceModel: "Data from Bangumi · Fact-grounded recommendations · AI-ranked",
    sourceLocal: "Data from Bangumi · Fact-grounded recommendations · Locally ranked",
    recentAcclaim: "Recently acclaimed",
    footerSource: "Data provided by Bangumi",
    unavailable: "The recommendation service is temporarily unavailable",
    unknownYear: "Year unknown",
    anime: "Anime",
    tagsAria: "Title tags",
    noSummary: "No synopsis available",
    details: "Details",
    removeSaved: "Remove from saved",
    addSaved: "Save for later",
    dismiss: "Not interested",
    openBangumi: "Open on Bangumi",
    score: "Score",
    close: "Close",
    communityRank: "Community rank",
    voteCount: "Ratings",
    episodes: "Episodes",
    airDate: "First aired",
    introduction: "Synopsis",
    tags: "Tags",
    bangumiPage: "View on Bangumi",
    prompts: [
      "A tightly paced mystery anime without romance as the main plot",
      "A healing 12-episode series I can finish over a weekend",
      "A mature sci-fi road story like Cowboy Bebop",
      "A polished but underseen original anime from the last decade",
    ],
    loading: ["Reading your preferences", "Searching the knowledge base", "Reranking matching titles", "Writing personalized reasons", "Almost ready"],
  },
} as const;

const NUMBER_LOCALES: Record<Locale, string> = { zh: "zh-CN", ja: "ja-JP", en: "en-US" };
const HTML_LANGS: Record<Locale, string> = { zh: "zh-CN", ja: "ja", en: "en" };
const listeners = new Set<() => void>();
let currentLocale: Locale = "zh";
let initialized = false;

function detectLocale(): Locale {
  const saved = window.localStorage.getItem("anime-advisor-locale");
  if (saved === "zh" || saved === "ja" || saved === "en") return saved;
  const browser = window.navigator.language.toLowerCase();
  if (browser.startsWith("ja")) return "ja";
  if (browser.startsWith("en")) return "en";
  return "zh";
}

function getSnapshot(): Locale {
  if (!initialized && typeof window !== "undefined") {
    currentLocale = detectLocale();
    initialized = true;
  }
  return currentLocale;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setAppLocale(locale: Locale) {
  currentLocale = locale;
  initialized = true;
  window.localStorage.setItem("anime-advisor-locale", locale);
  document.documentElement.lang = HTML_LANGS[locale];
  listeners.forEach((listener) => listener());
}

export function useI18n() {
  const locale = useSyncExternalStore(subscribe, getSnapshot, () => "zh" as Locale);
  useEffect(() => {
    document.documentElement.lang = HTML_LANGS[locale];
  }, [locale]);
  return { locale, copy: COPY[locale], numberLocale: NUMBER_LOCALES[locale], setLocale: setAppLocale };
}

const TAGS: Record<string, { ja: string; en: string }> = {
  原创: { ja: "オリジナル", en: "Original" },
  悬疑: { ja: "ミステリー", en: "Mystery" },
  推理: { ja: "推理", en: "Detective" },
  科幻: { ja: "SF", en: "Sci-fi" },
  恋爱: { ja: "恋愛", en: "Romance" },
  校园: { ja: "学園", en: "School" },
  治愈: { ja: "癒やし", en: "Healing" },
  搞笑: { ja: "コメディ", en: "Comedy" },
  战斗: { ja: "バトル", en: "Action" },
  冒险: { ja: "冒険", en: "Adventure" },
  奇幻: { ja: "ファンタジー", en: "Fantasy" },
  音乐: { ja: "音楽", en: "Music" },
  运动: { ja: "スポーツ", en: "Sports" },
  心理: { ja: "心理", en: "Psychological" },
  历史: { ja: "歴史", en: "Historical" },
  日常: { ja: "日常", en: "Slice of life" },
  青春: { ja: "青春", en: "Coming of age" },
  机战: { ja: "ロボット", en: "Mecha" },
  百合: { ja: "百合", en: "Yuri" },
  异世界: { ja: "異世界", en: "Isekai" },
  可爱: { ja: "かわいい", en: "Cute" },
  白毛: { ja: "白髪", en: "White hair" },
  漫画改: { ja: "漫画原作", en: "Manga adaptation" },
  小说改: { ja: "小説原作", en: "Novel adaptation" },
  轻小说改: { ja: "ラノベ原作", en: "Light novel adaptation" },
  游戏改: { ja: "ゲーム原作", en: "Game adaptation" },
  日本: { ja: "日本", en: "Japan" },
  剧场版: { ja: "劇場版", en: "Movie" },
};

export function localizeTag(tag: string, locale: Locale): string {
  if (locale === "zh") return tag;
  return TAGS[tag]?.[locale] || tag;
}

export function localizePlatform(platform: string, locale: Locale): string {
  if (platform === "剧场版") return locale === "ja" ? "劇場版" : locale === "en" ? "Movie" : platform;
  if (platform === "短片") return locale === "ja" ? "短編" : locale === "en" ? "Short" : platform;
  return platform;
}

export function subjectTitle(subject: Pick<Subject, "name" | "nameCn">, locale: Locale): string {
  return locale === "zh" ? subject.nameCn || subject.name : subject.name || subject.nameCn;
}

export function secondarySubjectTitle(subject: Pick<Subject, "name" | "nameCn">, locale: Locale): string {
  const title = subjectTitle(subject, locale);
  const secondary = locale === "zh" ? subject.name : subject.nameCn;
  return secondary && secondary !== title ? secondary : "";
}
