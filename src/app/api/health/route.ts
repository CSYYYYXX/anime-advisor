import { NextResponse } from "next/server";
import { getMetadata, getSubjectCount, isDatabaseReady } from "@/lib/db";
import { isModelConfigured } from "@/lib/model";
import { getModelConfig } from "@/lib/server-config";

export const runtime = "nodejs";

export function GET() {
  return NextResponse.json({
    ok: true,
    database: {
      ready: isDatabaseReady(),
      subjectCount: getSubjectCount(),
      archiveDate: getMetadata("archive_date"),
    },
    modelConfigured: isModelConfigured(),
    model: getModelConfig()?.model ?? null,
  });
}
