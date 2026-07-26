export function trackProviderClick(input: {
  subjectId: number | null;
  providerId: string;
  countryCode: string | null;
  surface: "recommendation" | "detail" | "seasonal" | "providers";
}): void {
  void fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ eventType: "provider_click", ...input }),
    keepalive: true,
  }).catch(() => undefined);
}
