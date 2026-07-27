"use client";

import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { MascotSvg, type MascotPose } from "./mascot-svg";

const STAGES: ReadonlyArray<{ after: number; code: string; jp: string; pose: MascotPose; mutter: string }> = [
  { after: 0, code: "01", jp: "好みを解析しています…", pose: "thinking", mutter: "ふむふむ…" },
  { after: 7, code: "02", jp: "知識ベクトルを探索中…", pose: "searching", mutter: "どれどれ…" },
  { after: 22, code: "03", jp: "候補作品を選別中…", pose: "sorting", mutter: "えいっ、えいっ" },
  { after: 44, code: "04", jp: "推薦理由を執筆中…", pose: "writing", mutter: "カリカリ…" },
  { after: 72, code: "05", jp: "もう少しだけ待ってね！", pose: "cheering", mutter: "できたっ！" },
];

function useTypewriter(text: string): { shown: string; typing: boolean } {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setCount(text.length);
      return;
    }
    setCount(0);
    const timer = window.setInterval(() => {
      setCount((current) => {
        if (current >= text.length) {
          window.clearInterval(timer);
          return current;
        }
        return current + 1;
      });
    }, 42);
    return () => window.clearInterval(timer);
  }, [text]);

  return { shown: text.slice(0, count), typing: count < text.length };
}

export function MascotLoading({ query }: { query: string }) {
  const { copy } = useI18n();
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 500);
    return () => window.clearInterval(timer);
  }, []);

  const stageIndex = useMemo(() => {
    let current = 0;
    STAGES.forEach((stage, index) => {
      if (elapsed >= stage.after) current = index;
    });
    return current;
  }, [elapsed]);
  const stage = STAGES[stageIndex];
  const dialogue = useTypewriter(stage.jp);

  return (
    <section className="mascot-loading" aria-live="polite">
      <div className="mascot-viewport">
        <MascotSvg pose={stage.pose} />
        <div className="mascot-bubble" key={stage.code}>{stage.mutter}</div>
        <div className="mascot-motion-lines" aria-hidden="true"><i /><i /><i /></div>
      </div>
      <div className="loading-dialogue">
        <div className="dialogue-meta"><span>STATUS {stage.code}</span><time>{elapsed.toString().padStart(2, "0")}s</time></div>
        <strong className={dialogue.typing ? "is-typing" : ""}>{dialogue.shown || " "}</strong>
        <p>{copy.loading[stageIndex]}</p>
        <div className="loading-query">“{query}”</div>
        <div className="stage-track" aria-hidden="true">
          {STAGES.slice(0, 4).map((item, index) => (
            <i key={item.code} className={index < stageIndex ? "is-done" : index === stageIndex ? "is-active" : ""} />
          ))}
        </div>
        <ol className="stage-log">
          {STAGES.slice(0, 4).map((item, index) => (
            <li key={item.code} className={index < stageIndex ? "is-done" : index === stageIndex ? "is-active" : ""}>
              <span>{item.code}</span>{item.jp}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
