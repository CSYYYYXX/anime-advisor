"use client";

import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/lib/i18n";

const STAGES = [
  { after: 0, code: "01", jp: "好みを解析しています…", pose: "thinking" },
  { after: 7, code: "02", jp: "知識ベクトルを探索中…", pose: "searching" },
  { after: 22, code: "03", jp: "候補作品を選別中…", pose: "sorting" },
  { after: 44, code: "04", jp: "推薦理由を執筆中…", pose: "writing" },
  { after: 72, code: "05", jp: "もう少しだけ待ってね！", pose: "cheering" },
] as const;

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

  return (
    <section className="mascot-loading" aria-live="polite">
      <div className={`mascot-viewport pose-${stage.pose}`}>
        <div className="mascot-placeholder" aria-hidden="true">
          <span className="mascot-hair" />
          <span className="mascot-face"><i /><i /></span>
          <span className="mascot-body">参</span>
          <span className="mascot-arm" />
        </div>
        <div className="mascot-motion-lines" aria-hidden="true"><i /><i /><i /></div>
      </div>
      <div className="loading-dialogue">
        <div className="dialogue-meta"><span>STATUS {stage.code}</span><time>{elapsed.toString().padStart(2, "0")}s</time></div>
        <strong key={stage.code}>{stage.jp}</strong>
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
