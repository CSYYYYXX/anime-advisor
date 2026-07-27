import { getUserSession } from "@/lib/admin-session";
import { getCalendar } from "@/lib/calendar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WINDOW_DAYS = 28;

function icsDate(iso: string): string {
  return iso.replaceAll("-", "");
}

function icsEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function foldLine(line: string): string {
  // RFC 5545 folds content lines longer than 75 octets.
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  for (const char of line) {
    const size = new TextEncoder().encode(char).length;
    if (currentBytes + size > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = "";
      currentBytes = 0;
    }
    current += char;
    currentBytes += size;
  }
  if (current) parts.push(current);
  return parts.map((part, index) => (index ? ` ${part}` : part)).join("\r\n");
}

export async function GET(request: Request) {
  const session = await getUserSession(request);
  if (!session) return new Response("Authentication required", { status: 401 });

  const today = new Date();
  const end = new Date(today.getTime() + WINDOW_DAYS * 86_400_000);
  const from = today.toISOString().slice(0, 10);
  const to = end.toISOString().slice(0, 10);
  const calendar = getCalendar(session.user.id, from, to);

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//anime-advisor//watching-calendar//JA",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:动画参谋 · 追番日历",
  ];
  for (const day of calendar.days) {
    for (const item of day.items) {
      const title = item.subject.nameCn || item.subject.name;
      const episodeName = item.episode.nameCn || item.episode.name;
      const summary = `${title} 第${item.episode.sort}话${episodeName ? ` · ${episodeName}` : ""}`;
      const nextDay = new Date(new Date(`${day.date}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);
      lines.push(
        "BEGIN:VEVENT",
        `UID:ep-${item.subject.id}-${item.episode.id}@anime.nst00.com`,
        `DTSTAMP:${calendar.generatedAt.replace(/[-:]/g, "").slice(0, 15)}Z`,
        `DTSTART;VALUE=DATE:${icsDate(day.date)}`,
        `DTEND;VALUE=DATE:${icsDate(nextDay)}`,
        foldLine(`SUMMARY:${icsEscape(summary)}`),
        foldLine(`URL:${item.subject.url}`),
        "END:VEVENT",
      );
    }
  }
  lines.push("END:VCALENDAR");

  return new Response(lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="anime-calendar.ics"',
      "Cache-Control": "private, no-store",
    },
  });
}
