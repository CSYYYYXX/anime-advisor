"use client";

import { useI18n } from "@/lib/i18n";

export function ScoreRing({ score, compact = false }: { score: number; compact?: boolean }) {
  const { copy } = useI18n();
  const tone = score >= 8 ? "high" : score >= 7 ? "good" : "plain";
  return (
    <div className={`score-ring score-${tone} ${compact ? "score-compact" : ""}`} aria-label={`${copy.score} ${score.toFixed(1)}`}>
      <span>{score > 0 ? score.toFixed(1) : "--"}</span>
      {!compact && <small>{copy.score}</small>}
    </div>
  );
}
