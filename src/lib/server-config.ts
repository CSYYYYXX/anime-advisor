import "server-only";

import fs from "node:fs";
import path from "node:path";

type ModelConfig = {
  apiKey: string;
  baseURL: string;
  model: string;
};

export const DEFAULT_MODEL = "gpt-5.6-luna";

let cached: ModelConfig | null | undefined;

function readApiMarkdown(): Partial<Pick<ModelConfig, "apiKey" | "baseURL">> {
  const file = path.join(/* turbopackIgnore: true */ process.cwd(), "api.md");
  if (!fs.existsSync(file)) return {};

  const raw = fs.readFileSync(file, "utf8");
  const key = raw.match(/"OPENAI_API_KEY"\s*:\s*"([^"]+)"/)?.[1];
  const baseURL = raw.match(/^base_url\s*=\s*"([^"]+)"/m)?.[1];
  return { apiKey: key, baseURL };
}

export function getModelConfig(): ModelConfig | null {
  if (cached !== undefined) return cached;

  const local = readApiMarkdown();
  const apiKey = process.env.OPENAI_API_KEY || local.apiKey || "";
  if (!apiKey) {
    cached = null;
    return cached;
  }

  cached = {
    apiKey,
    baseURL: process.env.OPENAI_BASE_URL || local.baseURL || "https://api.openai.com/v1",
    model: process.env.OPENAI_MODEL || DEFAULT_MODEL,
  };
  return cached;
}

export function getDatabasePath(): string {
  const configured = process.env.DATABASE_PATH;
  if (!configured) return path.join(process.cwd(), "data", "bangumi.db");
  if (path.isAbsolute(configured)) return configured;
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), configured);
}

export function getBangumiUserAgent(): string {
  return (
    process.env.BANGUMI_USER_AGENT ||
    "csy/comic-recommender/0.1 (https://github.com/csy/comic-recommender)"
  );
}
