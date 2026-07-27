"use client";

import { Bookmark, ExternalLink, EyeOff, Info, Play, Star, Tv2 } from "lucide-react";
import { localizePlatform, localizeTag, secondarySubjectTitle, subjectTitle, useI18n } from "@/lib/i18n";
import type { Recommendation, Subject } from "@/lib/types";
import { CoverImage } from "./cover-image";
import { ScoreRing } from "./score-ring";
import { trackProviderClick } from "@/lib/client-events";

function isRecommendation(subject: Subject | Recommendation): subject is Recommendation {
  return "reason" in subject;
}

export function SubjectCard({
  subject,
  onOpen,
  onDismiss,
  onSave,
  onWatch,
  saved,
  watching,
  dealIndex,
}: {
  subject: Subject | Recommendation;
  onOpen: (subject: Subject) => void;
  onDismiss?: (subject: Subject) => void;
  onSave?: (subject: Subject) => void;
  onWatch?: (subject: Subject) => void;
  saved?: boolean;
  watching?: boolean;
  dealIndex?: number;
}) {
  const { locale, copy } = useI18n();
  const title = subjectTitle(subject, locale);
  const secondaryTitle = secondarySubjectTitle(subject, locale);
  const premium = isRecommendation(subject) && subject.score >= 8.5;
  const watchLabel = watching
    ? locale === "zh" ? "正在追番" : locale === "ja" ? "視聴中" : "Watching"
    : locale === "zh" ? "开始追番" : locale === "ja" ? "視聴を開始" : "Start watching";
  return (
    <article className={`subject-card ${premium ? "is-ssr" : ""}`} style={dealIndex === undefined ? undefined : ({ "--deal": dealIndex } as React.CSSProperties)}>
      <button className="cover-button" onClick={() => onOpen(subject)} aria-label={`${copy.details}: ${title}`}>
        <div className="cover-frame">
          <CoverImage subject={subject} sizes="(max-width: 720px) 36vw, 220px" />
        </div>
      </button>

      <div className="subject-card-body">
        <div className="subject-card-head">
          <div>
            <p className="subject-kicker">
              {subject.year || copy.unknownYear} · {localizePlatform(subject.platform || copy.anime, locale)}
              {subject.episodeCount ? ` · ${subject.episodeCount} ${locale === "zh" ? "集" : locale === "ja" ? "話" : "eps"}` : ""}
            </p>
            <button className="title-button" onClick={() => onOpen(subject)}>
              <h3>{title}</h3>
            </button>
            {secondaryTitle && <p className="original-title">{secondaryTitle}</p>}
          </div>
          <ScoreRing score={subject.score} compact />
        </div>

        <div className="tag-row" aria-label={copy.tagsAria}>
          {subject.tags.slice(0, 4).map((tag) => <span key={tag.name}>{localizeTag(tag.name, locale)}</span>)}
        </div>

        {isRecommendation(subject) ? (
          <div className="recommendation-copy">
            <p>{subject.reason}</p>
            {subject.caution && <p className="caution"><Info size={14} />{subject.caution}</p>}
            <div className="match-row">
              {subject.matches.map((match) => <span key={match}><Star size={12} />{localizeTag(match, locale)}</span>)}
            </div>
          </div>
        ) : (
          <p className="summary-preview">{subject.summary || copy.noSummary}</p>
        )}

        {isRecommendation(subject) && subject.availability?.offers.length ? (
          <div className="card-availability" aria-label={locale === "zh" ? "已核对观看平台" : locale === "ja" ? "確認済み配信サービス" : "Confirmed providers"}>
            <span aria-hidden="true"><Tv2 size={12} /></span>
            {subject.availability.offers.slice(0, 2).map((offer) => (
              <a href={offer.sourceUrl || offer.provider.homepageUrl} target="_blank" rel="noreferrer" key={`${offer.provider.id}-${offer.offerType}`} onClick={() => trackProviderClick({ subjectId: subject.id, providerId: offer.provider.id, countryCode: subject.availability?.countryCode || null, surface: "recommendation" })} title={offer.stale ? (locale === "zh" ? "信息可能已变化" : locale === "ja" ? "情報が変わっている可能性があります" : "This record may have changed") : offer.provider.name}>
                {offer.provider.shortName}
              </a>
            ))}
            <small>{subject.availability.countryCode}</small>
          </div>
        ) : null}

        <div className="card-actions">
          <button className="text-action" onClick={() => onOpen(subject)}><Info size={16} />{copy.details}</button>
          {onSave && (
            <button className={`icon-action ${saved ? "is-active" : ""}`} onClick={() => onSave(subject)} title={saved ? copy.removeSaved : copy.addSaved} aria-label={saved ? copy.removeSaved : copy.addSaved}>
              <Bookmark size={17} fill={saved ? "currentColor" : "none"} />
            </button>
          )}
          {onWatch && (
            <button className={`icon-action ${watching ? "is-active" : ""}`} onClick={() => onWatch(subject)} disabled={watching} title={watchLabel} aria-label={watchLabel} aria-pressed={watching}>
              <Play size={17} fill={watching ? "currentColor" : "none"} />
            </button>
          )}
          {onDismiss && (
            <button className="icon-action" onClick={() => onDismiss(subject)} title={copy.dismiss} aria-label={copy.dismiss}>
              <EyeOff size={17} />
            </button>
          )}
          <a className="icon-action external-action" href={subject.url} target="_blank" rel="noreferrer" title={copy.openBangumi} aria-label={copy.openBangumi}>
            <ExternalLink size={17} />
          </a>
        </div>
      </div>
    </article>
  );
}
