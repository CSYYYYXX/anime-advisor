import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { fallbackIntent } from "./intent";

describe("fallbackIntent", () => {
  it("extracts positive and negative genres", () => {
    const intent = fallbackIntent("想看节奏快的悬疑科幻，不要校园和恋爱");
    expect(intent.includeTags).toContain("悬疑");
    expect(intent.includeTags).toContain("科幻");
    expect(intent.excludeTags).toContain("校园");
    expect(intent.excludeTags).toContain("恋爱");
    expect(intent.pace).toBe("fast");
  });

  it("extracts year and episode constraints", () => {
    const intent = fallbackIntent("2018 年以后，12 集左右的治愈动画");
    expect(intent.yearFrom).toBe(2018);
    expect(intent.minEpisodes).toBe(10);
    expect(intent.maxEpisodes).toBe(14);
    expect(intent.includeTags).toContain("治愈");
  });

  it("extracts explicit platform", () => {
    const intent = fallbackIntent("想看一部科幻剧场版电影");
    expect(intent.platforms).toEqual(["剧场版"]);
  });

  it("understands recent years and short-form wording", () => {
    const intent = fallbackIntent("近十年的短篇悬疑动画");
    expect(intent.yearFrom).toBe(new Date().getFullYear() - 9);
    expect(intent.maxEpisodes).toBe(16);
  });

  it("does not leak tags between requests", () => {
    fallbackIntent("想看悬疑科幻动画");
    const next = fallbackIntent("想看治愈日常动画");
    expect(next.includeTags).toContain("治愈");
    expect(next.includeTags).not.toContain("悬疑");
    expect(next.includeTags).not.toContain("科幻");
  });

  it("captures visual age and explicit reference works", () => {
    const modern = fallbackIntent("有白毛、可爱的，画风不要太老");
    expect(modern.visualAge).toBe("modern");
    expect(modern.includeTags).toContain("白毛");

    const reference = fallbackIntent("像《星际牛仔》一样成熟的科幻公路片");
    expect(reference.referenceTitles).toEqual(["星际牛仔"]);
  });

  it("keeps English positive and negative preferences distinct", () => {
    const intent = fallbackIntent("A tightly paced mystery anime without romance");
    expect(intent.includeTags).toContain("悬疑");
    expect(intent.excludeTags).toContain("恋爱");
  });

  it("keeps Japanese positive and negative preferences distinct", () => {
    const intent = fallbackIntent("テンポの良いミステリー、恋愛なし");
    expect(intent.includeTags).toContain("悬疑");
    expect(intent.excludeTags).toContain("恋爱");
  });

  it("extracts region, provider, and access-type constraints", () => {
    const intent = fallbackIntent("我人在日本，只看 Netflix 上有的，不要只能单独购买");
    expect(intent.countryCode).toBe("JP");
    expect(intent.preferredProviders).toContain("netflix");
    expect(intent.requiredProviders).toContain("netflix");
    expect(intent.availabilityMode).toBe("require");
    expect(intent.preferredOfferTypes).toEqual(expect.arrayContaining(["flatrate", "free", "ads", "rent"]));
    expect(intent.preferredOfferTypes).not.toContain("buy");
    expect(intent.requiredOfferTypes).toEqual(expect.arrayContaining(["flatrate", "free", "ads", "rent"]));
    expect(intent.requiredOfferTypes).not.toContain("buy");
  });

  it("keeps a standalone purchase exclusion as an availability constraint", () => {
    const intent = fallbackIntent("想看一部治愈系奇幻公路片，不要只能单独购买");
    expect(intent.availabilityMode).toBe("require");
    expect(intent.requiredOfferTypes).toEqual(["flatrate", "free", "ads", "rent"]);
  });
});
