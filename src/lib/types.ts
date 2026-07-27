export type SubjectTag = { name: string; count: number };
export type RetrievalSeed = { title: string; matches: string[] };
export type Locale = "zh" | "ja" | "en";
export type LibraryStatus = "wish" | "watching" | "completed" | "paused" | "dropped" | "not_interested";
export type AvailabilityMode = "ignore" | "prefer" | "require";
export type OfferType = "flatrate" | "free" | "ads" | "rent" | "buy";
export type AvailabilityState = "available" | "unknown";

export type Subject = {
  id: number;
  name: string;
  nameCn: string;
  summary: string;
  date: string | null;
  endDate: string | null;
  year: number | null;
  platform: string;
  score: number;
  rank: number;
  votes: number;
  favorite: number;
  episodeCount: number | null;
  tags: SubjectTag[];
  metaTags: string[];
  image: string | null;
  url: string;
};

export type RecommendationIntent = {
  summary: string;
  includeTags: string[];
  excludeTags: string[];
  keywords: string[];
  yearFrom: number | null;
  yearTo: number | null;
  minEpisodes: number | null;
  maxEpisodes: number | null;
  platforms: string[];
  minScore: number | null;
  completedOnly: boolean;
  allowNsfw: boolean;
  pace: "fast" | "slow" | "any";
  mood: string[];
  referenceTitles: string[];
  seedCandidates: RetrievalSeed[];
  visualAge: "modern" | "classic" | "any";
  countryCode: string | null;
  availabilityMode: AvailabilityMode | null;
  preferredProviders: string[];
  excludedProviders: string[];
  preferredOfferTypes: OfferType[];
  requiredProviders: string[];
  requiredOfferTypes: OfferType[];
};

export type Recommendation = Subject & {
  reason: string;
  caution: string | null;
  matches: string[];
  availability: SubjectAvailability | null;
};

export type RecommendationResponse = {
  query: string;
  locale: Locale;
  interpretation: RecommendationIntent;
  recommendations: Recommendation[];
  source: "archive" | "bangumi-api";
  modelUsed: boolean;
  generatedAt: string;
};

export type RecommendationFilters = {
  era?: "any" | "recent" | "classic";
  length?: "any" | "short" | "medium" | "long";
  platform?: "any" | "TV" | "WEB" | "OVA" | "剧场版";
  minScore?: 0 | 7 | 8;
};

export type DiscoverResponse = {
  picks: Subject[];
  databaseReady: boolean;
  subjectCount: number;
  archiveDate: string | null;
};

export type SeasonReviewContent = {
  headline: string;
  body: string;
  verdict: string;
  highlights: string[];
  caution: string | null;
};

export type SeasonReview = {
  content: SeasonReviewContent;
  contentLocale: Locale;
  score: number | null;
  source: "g" | "n";
  author: string;
  updatedAt: string;
};

export type SeasonalSubject = Subject & {
  gReview: SeasonReview | null;
  nReview: SeasonReview | null;
  availability: SubjectAvailability | null;
};

export type SeasonalResponse = {
  year: number;
  month: 1 | 4 | 7 | 10;
  locale: Locale;
  items: SeasonalSubject[];
};

export type UserSubjectState = {
  subjectId: number;
  status: LibraryStatus;
  episodeProgress: number;
  userScore: number | null;
  notes: string;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type LibraryItem = UserSubjectState & {
  subject: Subject;
};

export type LibraryResponse = {
  items: LibraryItem[];
  counts: Record<LibraryStatus, number>;
};

export type ViewingPreferences = {
  homeCountry: string | null;
  temporaryCountry: string | null;
  preferredProviders: string[];
  hiddenProviders: string[];
  availabilityMode: AvailabilityMode;
  preferredOfferTypes: OfferType[];
  episodeNotificationsEnabled: boolean;
  availabilityNotificationsEnabled: boolean;
};

export type StreamingProvider = {
  id: string;
  name: string;
  shortName: string;
  homepageUrl: string;
  countries: string[];
};

export type StreamingOffer = {
  id: number;
  subjectId: number;
  countryCode: string;
  provider: StreamingProvider;
  offerType: OfferType;
  source: string;
  sourceUrl: string;
  checkedAt: string;
  expiresAt: string | null;
  stale: boolean;
  manual: boolean;
};

export type UnavailableProviderRecord = {
  provider: StreamingProvider;
  source: string;
  sourceUrl: string;
  checkedAt: string;
  expiresAt: string | null;
  stale: boolean;
  manual: boolean;
};

export type SubjectAvailability = {
  subjectId: number;
  countryCode: string;
  state: AvailabilityState;
  offers: StreamingOffer[];
  knownUnavailableProviderIds: string[];
  unavailableProviders: UnavailableProviderRecord[];
  checkedAt: string | null;
  generatedAt: string;
};

export type ProviderCoverage = {
  provider: StreamingProvider;
  subjectCount: number;
  flatrateCount: number;
  freeCount: number;
  staleCount: number;
  subjects: Subject[];
  checkedAt: string | null;
  sources: string[];
};

export type ProviderOverview = {
  countryCode: string;
  providers: StreamingProvider[];
  coverage: ProviderCoverage[];
  trackedSubjectCount: number;
  knownSubjectCount: number;
  unknownSubjectCount: number;
  unknownSubjects: Subject[];
  sources: string[];
  attributionSources: string[];
  generatedAt: string;
};

export type AvailabilityMappingReview = {
  subjectId: number;
  subject: Subject | null;
  source: string;
  externalId: string;
  sourceUrl: string;
  confidence: number;
  status: "accepted" | "pending" | "rejected";
  locked: boolean;
  updatedAt: string;
};

export type AvailabilityReportReview = {
  id: number;
  subjectId: number;
  subject: Subject | null;
  countryCode: string;
  providerId: string | null;
  providerName: string | null;
  reportType: "missing" | "incorrect" | "expired" | "other";
  message: string;
  sourceUrl: string;
  status: "pending" | "accepted" | "rejected";
  createdAt: string;
};

export type AvailabilityAdminData = {
  generatedAt: string;
  metrics: {
    mappings: number;
    acceptedMappings: number;
    pendingMappings: number;
    offers: number;
    staleOffers: number;
    manualOverrides: number;
    pendingReports: number;
    trackingUsers: number;
    watchingItems: number;
    providerClicks7d: number;
    providerRecommendationClicks7d: number;
    providerClickRate7d: number | null;
    requireMode7d: number;
    requireModeRate7d: number | null;
    wishAdds7d: number;
    wishAddRate7d: number | null;
    watchingStarts7d: number;
    watchingStartRate7d: number | null;
    progressUsers7d: number;
    progressUserRate7d: number | null;
    calendarUsers7d: number;
    calendarReturnRate7d: number | null;
    reports7d: number;
    reportRate7d: number | null;
    mappingReviewAccuracy: number | null;
    mappingReviewSample: number;
    staleRate: number;
    manualShare: number;
    syncSuccessRate30d: number;
    tmdbRequests30d: number;
    recommendationNoResultRate7d: number;
    platformNoResultRate7d: number | null;
    hardConditionViolationRate7d: number | null;
    excludedRecommendationViolationRate7d: number | null;
    availabilityWishConversion7d: number | null;
    ignoreWishConversion7d: number | null;
    availabilityWishLift7d: number | null;
    recommendationP50Ms: number | null;
    recommendationP95Ms: number | null;
    averageModelCalls: number | null;
    averageModelInputTokens: number | null;
    averageModelOutputTokens: number | null;
    averageTmdbRequests: number;
  };
  countryCoverage: Array<{ countryCode: string; subjects: number; offers: number }>;
  currentSeason: {
    year: number;
    month: 1 | 4 | 7 | 10;
    totalSubjects: number;
    mappedSubjects: number;
    subjectsWithOffers: number;
    missingSubjects: Subject[];
  };
  mappings: AvailabilityMappingReview[];
  reports: AvailabilityReportReview[];
  syncLogs: Array<{
    id: number;
    source: string;
    task: string;
    status: "running" | "success" | "failed" | "skipped";
    processedCount: number;
    changedCount: number;
    requestCount: number;
    remainingQuota: number | null;
    error: string | null;
    startedAt: string;
    finishedAt: string | null;
  }>;
  providers: StreamingProvider[];
};

export type Episode = {
  id: number;
  subjectId: number;
  type: number;
  sort: number;
  name: string;
  nameCn: string;
  airdate: string | null;
  durationMinutes: number | null;
  description: string;
};

export type EpisodeSchedule = {
  latestAiredEpisode: Episode | null;
  nextEpisode: Episode | null;
  generatedAt: string;
};

export type CalendarItem = {
  episode: Episode;
  subject: Subject;
  state: UserSubjectState;
  latestAiredEpisode: number | null;
  behindEpisodes: number;
};

export type CalendarDay = {
  date: string;
  items: CalendarItem[];
};

export type CalendarResponse = {
  from: string;
  to: string;
  generatedAt: string;
  days: CalendarDay[];
  watchingCount: number;
  behindCount: number;
};

export type BehindItem = LibraryItem & {
  latestAiredEpisode: number;
  behindEpisodes: number;
};

export type InAppNotification = {
  id: number;
  type: "episode_aired" | "series_completed" | "availability_added" | "availability_unavailable" | string;
  subjectId: number | null;
  episodeId: number | null;
  subject: Subject | null;
  payload: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
};

export type SeriesResponse = {
  subjectId: number;
  timeline: Array<{ subject: Subject; current: boolean }>;
  related: Array<{ subject: Subject; relationType: number }>;
};
