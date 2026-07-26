import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getSubject } from "@/lib/db";
import { configureEnvironmentProxy } from "@/lib/proxy";
import { getBangumiUserAgent } from "@/lib/server-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_CONTROL = "public, max-age=604800, s-maxage=2592000, stale-while-revalidate=2592000";
const CACHE_ROOT = path.join(process.cwd(), "data", "cover-cache");

function coverResponse(bytes: Uint8Array, contentType = "image/jpeg") {
  const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new Response(body, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": CACHE_CONTROL,
      "Content-Length": String(bytes.byteLength),
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  const { file } = await context.params;
  const match = file.match(/^(\d+)\.jpg$/);
  if (!match) return NextResponse.json({ error: "无效的封面路径" }, { status: 400 });

  const id = Number(match[1]);
  const cacheFile = path.join(CACHE_ROOT, `${id}.jpg`);
  try {
    const cached = await fs.readFile(cacheFile);
    if (cached.byteLength > 100) return coverResponse(cached);
  } catch {
    // A cache miss falls through to the trusted Bangumi image origin.
  }

  const subject = getSubject(id);
  if (!subject?.image) return NextResponse.json({ error: "没有找到封面" }, { status: 404 });

  let source: URL;
  try {
    source = new URL(subject.image);
  } catch {
    return NextResponse.json({ error: "无效的封面来源" }, { status: 404 });
  }
  if (source.protocol !== "https:" || source.hostname !== "lain.bgm.tv") {
    return NextResponse.json({ error: "不受支持的封面来源" }, { status: 403 });
  }

  try {
    configureEnvironmentProxy();
    const upstream = await fetch(source, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
      headers: {
        Accept: "image/avif,image/webp,image/jpeg,image/*",
        "User-Agent": getBangumiUserAgent(),
      },
    });
    const contentType = upstream.headers.get("content-type") || "";
    if (!upstream.ok || !contentType.startsWith("image/")) {
      throw new Error(`Bangumi cover returned ${upstream.status}`);
    }

    const bytes = new Uint8Array(await upstream.arrayBuffer());
    if (bytes.byteLength <= 100) throw new Error("Bangumi cover response was empty");
    await fs.mkdir(CACHE_ROOT, { recursive: true });
    const temporary = `${cacheFile}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(temporary, bytes);
    await fs.rename(temporary, cacheFile);
    return coverResponse(bytes, contentType);
  } catch (error) {
    console.error(`[cover:${id}]`, error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: "封面暂时无法加载" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
