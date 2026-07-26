import "server-only";

import { getBangumiUserAgent } from "./server-config";
import { configureEnvironmentProxy } from "./proxy";
import type { Subject, SubjectTag } from "./types";

const API_ROOT = "https://api.bgm.tv";

type ApiSubject = {
  id: number;
  name: string;
  name_cn: string;
  summary: string;
  date?: string;
  platform: string;
  eps: number;
  total_episodes: number;
  rating: { rank: number; total: number; score: number };
  collection: { wish: number; collect: number; doing: number; on_hold: number; dropped: number };
  tags: SubjectTag[];
  meta_tags: string[];
  images?: { common?: string; medium?: string; large?: string; grid?: string };
};

async function bangumiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  configureEnvironmentProxy();
  const response = await fetch(`${API_ROOT}${path}`, {
    ...init,
    headers: {
      "User-Agent": getBangumiUserAgent(),
      Accept: "application/json",
      "Content-Type": "application/json",
      ...init?.headers,
    },
    next: { revalidate: 3600 },
  });

  if (!response.ok) {
    throw new Error(`Bangumi API ${response.status}: ${path}`);
  }
  return (await response.json()) as T;
}

export function apiSubjectToSubject(item: ApiSubject): Subject {
  const favorite = item.collection
    ? Object.values(item.collection).reduce((total, value) => total + value, 0)
    : 0;
  return {
    id: item.id,
    name: item.name,
    nameCn: item.name_cn || "",
    summary: item.summary || "",
    date: item.date || null,
    endDate: null,
    year: item.date ? Number(item.date.slice(0, 4)) : null,
    platform: item.platform || "动画",
    score: item.rating?.score || 0,
    rank: item.rating?.rank || 0,
    votes: item.rating?.total || 0,
    favorite,
    episodeCount: item.eps || item.total_episodes || null,
    tags: item.tags || [],
    metaTags: item.meta_tags || [],
    image: item.images?.common || item.images?.medium || item.images?.grid || null,
    url: `https://bgm.tv/subject/${item.id}`,
  };
}

export async function fetchSubject(id: number): Promise<Subject> {
  return apiSubjectToSubject(await bangumiFetch<ApiSubject>(`/v0/subjects/${id}`));
}

export async function fetchSubjects(ids: number[]): Promise<Subject[]> {
  const results = await Promise.allSettled(ids.map(fetchSubject));
  return results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
}

export async function searchSubjects(keyword: string, limit = 20): Promise<Subject[]> {
  const data = await bangumiFetch<{ data: ApiSubject[] }>(
    `/v0/search/subjects?limit=${Math.min(limit, 50)}`,
    {
      method: "POST",
      body: JSON.stringify({
        keyword,
        sort: "match",
        filter: { type: [2], nsfw: false },
      }),
    },
  );
  return data.data.map(apiSubjectToSubject);
}
