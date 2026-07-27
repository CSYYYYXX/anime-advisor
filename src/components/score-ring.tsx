"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";

function useCountUp(target: number, duration = 750): number {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (target <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }
    let frame = 0;
    const startedAt = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - startedAt) / duration, 1);
      const eased = 1 - (1 - progress) ** 3;
      setValue(target * eased);
      if (progress < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
}

export function ScoreRing({ score, compact = false }: { score: number; compact?: boolean }) {
  const { copy } = useI18n();
  const tone = score >= 8 ? "high" : score >= 7 ? "good" : "plain";
  const shown = useCountUp(score);
  return (
    <div className={`score-ring score-${tone} ${compact ? "score-compact" : ""}`} aria-label={`${copy.score} ${score.toFixed(1)}`}>
      {score > 0 && (
        <svg className="score-arc" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="46" pathLength={100} style={{ strokeDasharray: `${Math.min(score * 10, 100)} 100` }} />
        </svg>
      )}
      <span>{score > 0 ? shown.toFixed(1) : "--"}</span>
      {!compact && <small>{copy.score}</small>}
    </div>
  );
}
