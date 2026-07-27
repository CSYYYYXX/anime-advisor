import "server-only";

import { getAvailabilityDb } from "./availability-db";
import { getSubjects } from "./db";
import type {
  OfferType,
  ProviderCoverage,
  ProviderOverview,
  StreamingOffer,
  StreamingProvider,
  SubjectAvailability,
  UnavailableProviderRecord,
} from "./types";

type ProviderRow = {
  id: string;
  name: string;
  short_name: string;
  homepage_url: string;
  countries_json: string;
};

type OfferRow = ProviderRow & {
  offer_id: number;
  subject_id: number;
  country_code: string;
  offer_type: OfferType;
  source: string;
  source_url: string;
  checked_at: string;
  expires_at: string | null;
};

type OverrideRow = ProviderRow & {
  override_id: number;
  subject_id: number;
  country_code: string;
  status: "available" | "unavailable";
  offer_type: OfferType | null;
  source_url: string;
  checked_at: string;
  expires_at: string | null;
};

function parseCountries(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function providerFromRow(row: ProviderRow): StreamingProvider {
  return {
    id: row.id,
    name: row.name,
    shortName: row.short_name,
    homepageUrl: row.homepage_url,
    countries: parseCountries(row.countries_json),
  };
}

function isStale(expiresAt: string | null): boolean {
  return Boolean(expiresAt && Date.parse(expiresAt) <= Date.now());
}

function normalizeCountry(value: string): string {
  const country = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) throw new Error("INVALID_COUNTRY");
  return country;
}

export function listProviders(countryCode: string): StreamingProvider[] {
  const country = normalizeCountry(countryCode);
  const rows = getAvailabilityDb().prepare(
    `SELECT id, name, short_name, homepage_url, countries_json
     FROM streaming_provider WHERE active = 1 ORDER BY name COLLATE NOCASE`,
  ).all() as ProviderRow[];
  return rows.map(providerFromRow).filter((provider) => provider.countries.includes(country));
}

export function getAvailabilityForSubjects(subjectIds: number[], countryCode: string): SubjectAvailability[] {
  const country = normalizeCountry(countryCode);
  const ids = [...new Set(subjectIds.filter((id) => Number.isInteger(id) && id > 0))];
  const generatedAt = new Date().toISOString();
  if (!ids.length) return [];
  const placeholders = ids.map(() => "?").join(",");
  const db = getAvailabilityDb();
  const offers = db.prepare(
    `SELECT o.id AS offer_id, o.subject_id, o.country_code, o.offer_type, o.source,
            o.source_url, o.checked_at, o.expires_at,
            p.id, p.name, p.short_name, p.homepage_url, p.countries_json
     FROM streaming_offer o
     JOIN streaming_provider p ON p.id = o.provider_id AND p.active = 1
     WHERE o.country_code = ? AND o.subject_id IN (${placeholders})`,
  ).all(country, ...ids) as OfferRow[];
  const overrides = db.prepare(
    `SELECT v.id AS override_id, v.subject_id, v.country_code, v.status, v.offer_type,
            v.source_url, v.checked_at, v.expires_at,
            p.id, p.name, p.short_name, p.homepage_url, p.countries_json
     FROM availability_override v
     JOIN streaming_provider p ON p.id = v.provider_id AND p.active = 1
     WHERE v.active = 1 AND v.country_code = ? AND v.subject_id IN (${placeholders})`,
  ).all(country, ...ids) as OverrideRow[];
  const offersBySubject = new Map<number, StreamingOffer[]>();
  const unavailableBySubject = new Map<number, UnavailableProviderRecord[]>();

  for (const row of offers) {
    const next = offersBySubject.get(row.subject_id) || [];
    next.push({
      id: row.offer_id,
      subjectId: row.subject_id,
      countryCode: row.country_code,
      provider: providerFromRow(row),
      offerType: row.offer_type,
      source: row.source,
      sourceUrl: row.source_url,
      checkedAt: row.checked_at,
      expiresAt: row.expires_at,
      stale: isStale(row.expires_at),
      manual: false,
    });
    offersBySubject.set(row.subject_id, next);
  }

  for (const row of overrides) {
    const current = offersBySubject.get(row.subject_id) || [];
    const withoutProvider = current.filter((offer) => offer.provider.id !== row.id);
    if (row.status === "unavailable") {
      offersBySubject.set(row.subject_id, withoutProvider);
      const unavailable = unavailableBySubject.get(row.subject_id) || [];
      unavailable.push({
        provider: providerFromRow(row),
        source: "admin",
        sourceUrl: row.source_url || row.homepage_url,
        checkedAt: row.checked_at,
        expiresAt: row.expires_at,
        stale: isStale(row.expires_at),
        manual: true,
      });
      unavailableBySubject.set(row.subject_id, unavailable);
      continue;
    }
    withoutProvider.push({
      id: -row.override_id,
      subjectId: row.subject_id,
      countryCode: row.country_code,
      provider: providerFromRow(row),
      offerType: row.offer_type || "flatrate",
      source: "admin",
      sourceUrl: row.source_url || row.homepage_url,
      checkedAt: row.checked_at,
      expiresAt: row.expires_at,
      stale: isStale(row.expires_at),
      manual: true,
    });
    offersBySubject.set(row.subject_id, withoutProvider);
  }

  const offerPriority: Record<OfferType, number> = { free: 0, flatrate: 1, ads: 2, rent: 3, buy: 4 };
  return ids.map((subjectId) => {
    const subjectOffers = (offersBySubject.get(subjectId) || []).sort((left, right) =>
      offerPriority[left.offerType] - offerPriority[right.offerType] || left.provider.name.localeCompare(right.provider.name),
    );
    const unavailableProviders = (unavailableBySubject.get(subjectId) || []).sort((left, right) => left.provider.name.localeCompare(right.provider.name));
    const checkedAt = [...subjectOffers, ...unavailableProviders].reduce<string | null>((latest, record) =>
      !latest || record.checkedAt > latest ? record.checkedAt : latest, null);
    return {
      subjectId,
      countryCode: country,
      state: subjectOffers.length ? "available" : "unknown",
      offers: subjectOffers,
      knownUnavailableProviderIds: unavailableProviders.filter((record) => !record.stale).map((record) => record.provider.id),
      unavailableProviders,
      checkedAt,
      generatedAt,
    };
  });
}

export function getSubjectAvailability(subjectId: number, countryCode: string): SubjectAvailability {
  return getAvailabilityForSubjects([subjectId], countryCode)[0];
}

export function getProviderOverview(subjectIds: number[], countryCode: string): ProviderOverview {
  const country = normalizeCountry(countryCode);
  const ids = [...new Set(subjectIds.filter((id) => Number.isInteger(id) && id > 0))];
  const automaticSourcePresent = Boolean(getAvailabilityDb().prepare(
    `SELECT 1 FROM streaming_offer
     WHERE source = 'tmdb-justwatch' OR source LIKE 'tmdb-justwatch:test:%'
     LIMIT 1`,
  ).get());
  const availability = getAvailabilityForSubjects(ids, country);
  const providers = listProviders(country);
  const subjectById = new Map(getSubjects(ids).map((subject) => [subject.id, subject]));
  const coverageByProvider = new Map<string, ProviderCoverage>();
  for (const item of availability) {
    const subjectProviderTypes = new Map<string, Set<OfferType>>();
    const staleProviders = new Set<string>();
    const checkedAtByProvider = new Map<string, string>();
    const sourcesByProvider = new Map<string, Set<string>>();
    for (const offer of item.offers) {
      const types = subjectProviderTypes.get(offer.provider.id) || new Set<OfferType>();
      types.add(offer.offerType);
      subjectProviderTypes.set(offer.provider.id, types);
      if (offer.stale) staleProviders.add(offer.provider.id);
      if (!checkedAtByProvider.get(offer.provider.id) || checkedAtByProvider.get(offer.provider.id)! < offer.checkedAt) {
        checkedAtByProvider.set(offer.provider.id, offer.checkedAt);
      }
      const sources = sourcesByProvider.get(offer.provider.id) || new Set<string>();
      sources.add(offer.source);
      sourcesByProvider.set(offer.provider.id, sources);
    }
    for (const [providerId, types] of subjectProviderTypes) {
      const provider = providers.find((candidate) => candidate.id === providerId) || item.offers.find((offer) => offer.provider.id === providerId)?.provider;
      if (!provider) continue;
      const current = coverageByProvider.get(providerId) || { provider, subjectCount: 0, flatrateCount: 0, freeCount: 0, staleCount: 0, subjects: [], checkedAt: null, sources: [] };
      current.subjectCount += 1;
      if (types.has("flatrate")) current.flatrateCount += 1;
      if (types.has("free") || types.has("ads")) current.freeCount += 1;
      if (staleProviders.has(providerId)) current.staleCount += 1;
      const subject = subjectById.get(item.subjectId);
      if (subject) current.subjects.push(subject);
      const checkedAt = checkedAtByProvider.get(providerId);
      if (checkedAt && (!current.checkedAt || checkedAt > current.checkedAt)) current.checkedAt = checkedAt;
      current.sources = [...new Set([...current.sources, ...(sourcesByProvider.get(providerId) || [])])];
      coverageByProvider.set(providerId, current);
    }
  }
  const knownSubjectCount = availability.filter((item) => item.state === "available").length;
  const knownIds = new Set(availability.filter((item) => item.state === "available").map((item) => item.subjectId));
  const unknownSubjects = ids
    .filter((id) => !knownIds.has(id))
    .map((id) => subjectById.get(id))
    .filter((subject): subject is NonNullable<typeof subject> => Boolean(subject))
    .slice(0, 12);
  return {
    countryCode: country,
    providers,
    coverage: [...coverageByProvider.values()].sort((left, right) => right.subjectCount - left.subjectCount || left.provider.name.localeCompare(right.provider.name)),
    trackedSubjectCount: ids.length,
    knownSubjectCount,
    unknownSubjectCount: Math.max(0, ids.length - knownSubjectCount),
    unknownSubjects,
    sources: [...new Set(availability.flatMap((item) => item.offers.map((offer) => offer.source)))],
    attributionSources: automaticSourcePresent ? ["tmdb-justwatch"] : [],
    generatedAt: new Date().toISOString(),
  };
}

export function createAvailabilityReport(input: {
  userId: string;
  subjectId: number;
  countryCode: string;
  providerId: string | null;
  reportType: "missing" | "incorrect" | "expired" | "other";
  message: string;
  sourceUrl: string;
}): number {
  const country = normalizeCountry(input.countryCode);
  const db = getAvailabilityDb();
  if (input.providerId && !db.prepare("SELECT 1 FROM streaming_provider WHERE id = ? AND active = 1").get(input.providerId)) {
    throw new Error("PROVIDER_NOT_FOUND");
  }
  const result = db.prepare(
    `INSERT INTO availability_report(
       reporter_user_id, subject_id, country_code, provider_id, report_type, message, source_url
     ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(input.userId, input.subjectId, country, input.providerId, input.reportType, input.message.trim(), input.sourceUrl.trim());
  return Number(result.lastInsertRowid);
}
