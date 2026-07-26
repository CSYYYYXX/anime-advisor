"use client";

import { useEffect, useState } from "react";
import { SkipForward } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export function EntranceSequence() {
  const { locale, copy } = useI18n();
  const [phase, setPhase] = useState<"enter" | "exit" | "hidden">("enter");

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const exitTimer = window.setTimeout(() => setPhase("exit"), reducedMotion ? 100 : 2200);
    const hideTimer = window.setTimeout(() => setPhase("hidden"), reducedMotion ? 180 : 2900);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  if (phase === "hidden") return null;
  return (
    <div className={`entrance-sequence entrance-locale-${locale} is-${phase}`} aria-label={`${copy.brand} startup`}>
      <div className="entrance-panel panel-a" aria-hidden="true">
        <span className="entrance-case-number">CASE<br />001</span>
      </div>
      <div className="entrance-panel panel-b" aria-hidden="true">
        <span className="entrance-vertical-type">推薦解析中 / ANIME ARCHIVE</span>
      </div>
      <div className="entrance-halftone" aria-hidden="true" />
      <div className="entrance-speed-lines" aria-hidden="true">
        {Array.from({ length: 12 }, (_, index) => <i key={index} />)}
      </div>
      <div className="entrance-frame" aria-hidden="true"><i /><i /><i /><i /></div>
      <div className="entrance-meta" aria-hidden="true">
        <span>ANIME ADVISOR / STARTUP</span>
        <span>BGM ARCHIVE · 030434</span>
      </div>
      <div className="entrance-title">
        <span className="entrance-emblem" aria-hidden="true">参</span>
        <span className="entrance-copy">
          <span className="entrance-kana">アニメ推薦戦略室</span>
          <strong data-text={copy.brand}>{copy.brand}</strong>
          <small>好みの物語を、見つけに行こう。</small>
        </span>
      </div>
      <div className="entrance-progress" aria-hidden="true">
        <span><i /></span>
        <small>ARCHIVE LINK / READY</small>
      </div>
      <button onClick={() => setPhase("hidden")} aria-label={copy.close} title={copy.close}>
        <SkipForward size={14} /><span>SKIP</span>
      </button>
    </div>
  );
}
