import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getArchiveCandidates } from "./recommender";
import type { RecommendationIntent } from "./types";

function intent(overrides: Partial<RecommendationIntent>): RecommendationIntent {
  return {
    summary: "test",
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
    ...overrides,
  };
}

describe("archive retrieval", () => {
  it("removes zero-evidence quality fillers for specific requests", () => {
    const candidates = getArchiveCandidates(intent({
      includeTags: ["白毛", "可爱"],
      visualAge: "modern",
    }), []);

    expect(candidates.length).toBeGreaterThan(4);
    expect(candidates.every((candidate) => candidate.matchCoverage > 0)).toBe(true);
    expect(candidates.map((candidate) => candidate.id)).not.toContain(253);
    expect(candidates.map((candidate) => candidate.id)).not.toContain(326);
  });

  it("validates and boosts model-proposed sparse-attribute seeds", () => {
    const candidates = getArchiveCandidates(intent({
      includeTags: ["白毛", "可爱"],
      seedCandidates: [{ title: "葬送的芙莉莲", matches: ["白毛", "可爱"] }],
      visualAge: "modern",
    }), []);
    const frieren = candidates.find((candidate) => candidate.id === 400602);

    expect(frieren).toBeDefined();
    expect(frieren?.evidence.join(" ")).toContain("属性扩展");
    expect(frieren?.matchCoverage).toBeGreaterThanOrEqual(2);
  });

  it("resolves translated seed titles across punctuation variants", () => {
    const candidates = getArchiveCandidates(intent({
      includeTags: ["白毛", "可爱"],
      seedCandidates: [{ title: "Re:从零开始的异世界生活", matches: ["白毛", "可爱"] }],
      visualAge: "modern",
    }), []);
    const reZero = candidates.find((candidate) => candidate.id === 140001);

    expect(reZero).toBeDefined();
    expect(reZero?.evidence.join(" ")).toContain("属性扩展");
    expect(reZero?.matchCoverage).toBeGreaterThanOrEqual(2);
  });

  it("counts each preference only once across retrieval sources", () => {
    const candidates = getArchiveCandidates(intent({
      includeTags: ["可爱"],
      seedCandidates: [{ title: "天使降临到了我身边！", matches: ["可爱"] }],
    }), []);
    const wataten = candidates.find((candidate) => candidate.id === 249637);

    expect(wataten?.evidence).toHaveLength(2);
    expect(wataten?.matchCoverage).toBe(1);
  });

  it("excludes the named reference work and retrieves by its profile", () => {
    const candidates = getArchiveCandidates(intent({
      includeTags: ["科幻", "公路片"],
      referenceTitles: ["星际牛仔"],
    }), []);

    expect(candidates.length).toBeGreaterThan(8);
    expect(candidates.map((candidate) => candidate.id)).not.toContain(253);
    expect(candidates.slice(0, 10).every((candidate) => candidate.evidence.length > 0)).toBe(true);
  });

  it("keeps every structured hard constraint", () => {
    const candidates = getArchiveCandidates(intent({
      includeTags: ["悬疑"],
      excludeTags: ["校园", "恋爱", "爱情"],
      yearFrom: 2017,
      minEpisodes: 10,
      maxEpisodes: 14,
      platforms: ["TV"],
      minScore: 7,
    }), []);

    expect(candidates.length).toBeGreaterThan(5);
    expect(candidates.every((candidate) =>
      candidate.year !== null &&
      candidate.year >= 2017 &&
      candidate.episodeCount !== null &&
      candidate.episodeCount >= 10 &&
      candidate.episodeCount <= 14 &&
      candidate.platform === "TV" &&
      candidate.score >= 7
    )).toBe(true);
  });
});
