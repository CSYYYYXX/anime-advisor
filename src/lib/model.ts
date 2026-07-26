import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import OpenAI from "openai";
import { configureEnvironmentProxy } from "./proxy";
import { getModelConfig } from "./server-config";

let client: OpenAI | null = null;

export type ModelUsage = {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};

const usageStorage = new AsyncLocalStorage<ModelUsage>();

export function createModelUsage(): ModelUsage {
  return { calls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
}

export function withModelUsage<T>(usage: ModelUsage, operation: () => Promise<T>): Promise<T> {
  return usageStorage.run(usage, operation);
}

export function isModelConfigured(): boolean {
  return getModelConfig() !== null;
}

function getClient(): OpenAI | null {
  const config = getModelConfig();
  if (!config) return null;
  if (!client) {
    configureEnvironmentProxy();
    client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
      maxRetries: 1,
      timeout: 55_000,
    });
  }
  return client;
}

export async function structuredResponse<T>(options: {
  name: string;
  schema: Record<string, unknown>;
  instructions: string;
  input: string;
  maxOutputTokens?: number;
  reasoningEffort?: "minimal" | "low" | "medium";
  model?: string;
}): Promise<T | null> {
  const openai = getClient();
  const config = getModelConfig();
  if (!openai || !config) return null;

  try {
    const trackedUsage = usageStorage.getStore();
    if (trackedUsage) trackedUsage.calls += 1;
    const response = await openai.responses.create({
      model: options.model || config.model,
      store: false,
      instructions: options.instructions,
      input: options.input,
      max_output_tokens: options.maxOutputTokens ?? 1800,
      reasoning: { effort: options.reasoningEffort ?? "low" },
      text: {
        format: {
          type: "json_schema",
          name: options.name,
          strict: true,
          schema: options.schema,
        },
      },
    });
    if (trackedUsage && response.usage) {
      trackedUsage.inputTokens += response.usage.input_tokens || 0;
      trackedUsage.outputTokens += response.usage.output_tokens || 0;
      trackedUsage.totalTokens += response.usage.total_tokens || 0;
    }
    if (!response.output_text) return null;
    return JSON.parse(response.output_text) as T;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[model:${options.name}] ${message}`);
    return null;
  }
}
