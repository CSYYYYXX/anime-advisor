"use client";

import { useEffect, useState } from "react";
import { Bell, CheckCheck, ExternalLink } from "lucide-react";
import { subjectTitle, useI18n } from "@/lib/i18n";
import type { InAppNotification } from "@/lib/types";

const TEXT = {
  zh: { title: "站内提醒", empty: "暂时没有新提醒。", allRead: "全部已读", episode: "新一话已播出", completed: "已经完结，可以一次看完", available: "新增已核对观看平台", unavailable: "已核对的平台不再可用", episodePrefix: "第", episodeSuffix: "话", unknown: "作品更新" },
  ja: { title: "お知らせ", empty: "新しいお知らせはありません。", allRead: "すべて既読", episode: "新しいエピソードが放送されました", completed: "放送終了。一気見できます", available: "配信サービスが追加されました", unavailable: "確認済みの配信が終了しました", episodePrefix: "第", episodeSuffix: "話", unknown: "作品のお知らせ" },
  en: { title: "Notifications", empty: "There are no new notifications.", allRead: "Mark all read", episode: "A new episode has aired", completed: "The series has finished airing and is ready to binge", available: "A verified provider was added", unavailable: "A verified provider is no longer available", episodePrefix: "Episode ", episodeSuffix: "", unknown: "Title update" },
} as const;

type NotificationResponse = { items: InAppNotification[]; unreadCount: number };

function payloadString(item: InAppNotification, key: string): string {
  const value = item.payload[key];
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

export function NotificationControl() {
  const { locale } = useI18n();
  const text = TEXT[locale];
  const [data, setData] = useState<NotificationResponse | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/notifications", { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<NotificationResponse> : null)
      .then((result) => { if (!cancelled && result) setData(result); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  async function mark(notificationId: number | null) {
    try {
      const response = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId }),
      });
      if (!response.ok) return;
      setData((current) => current ? {
        unreadCount: notificationId === null ? 0 : Math.max(0, current.unreadCount - (current.items.find((item) => item.id === notificationId)?.readAt ? 0 : 1)),
        items: current.items.map((item) => notificationId === null || item.id === notificationId ? { ...item, readAt: item.readAt || new Date().toISOString() } : item),
      } : current);
    } catch {
      // A failed read receipt should not interrupt navigation.
    }
  }

  return (
    <div className="notification-control">
      <button className="notification-trigger" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label={text.title} title={text.title}>
        <Bell size={16} />{Boolean(data?.unreadCount) && <b>{Math.min(data?.unreadCount || 0, 99)}</b>}
      </button>
      {open && (
        <div className="notification-panel">
          <header><div><small>NOTICE / お知らせ</small><strong>{text.title}</strong></div><button onClick={() => void mark(null)} disabled={!data?.unreadCount} title={text.allRead} aria-label={text.allRead}><CheckCheck size={16} /></button></header>
          <div className="notification-list">
            {!data?.items.length && <p>{text.empty}</p>}
            {data?.items.map((item) => {
              const title = item.subject ? subjectTitle(item.subject, locale) : text.unknown;
              const provider = payloadString(item, "providerName");
              const episodeSort = payloadString(item, "episodeSort");
              const href = item.type === "availability_added"
                ? payloadString(item, "sourceUrl") || "/providers"
                : item.type === "availability_unavailable"
                  ? "/providers"
                  : "/calendar";
              return (
                <a className={item.readAt ? "is-read" : ""} href={href} target={href.startsWith("http") ? "_blank" : undefined} rel={href.startsWith("http") ? "noreferrer" : undefined} key={item.id} onClick={() => void mark(item.id)}>
                  <i />
                  <div><strong>{title}</strong><span>{item.type === "availability_added" ? `${text.available}${provider ? ` · ${provider}` : ""}` : item.type === "availability_unavailable" ? `${text.unavailable}${provider ? ` · ${provider}` : ""}` : item.type === "series_completed" ? text.completed : `${text.episode}${episodeSort ? ` · ${text.episodePrefix}${episodeSort}${text.episodeSuffix}` : ""}`}</span></div>
                  {href.startsWith("http") && <ExternalLink size={13} />}
                </a>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
