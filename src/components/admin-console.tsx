"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Ban,
  Bot,
  CalendarDays,
  Check,
  CircleX,
  Database,
  Gauge,
  Home,
  Link2,
  LogOut,
  LockKeyhole,
  MapPinned,
  MessageSquareQuote,
  MonitorPlay,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldOff,
  Tv2,
  Users,
  X,
} from "lucide-react";
import type { AdminDashboardData, AdminUser } from "@/lib/admin-dashboard";
import { AccountControl } from "./account-control";

type PendingAction =
  | { user: AdminUser; action: "role"; role: "admin" | "user" }
  | { user: AdminUser; action: "ban" | "unban" | "revokeSessions" };

const ACTION_LABELS: Record<string, string> = {
  role: "调整了角色",
  ban: "封禁了用户",
  unban: "解除了封禁",
  revokeSessions: "撤销了全部会话",
  "availability.mapping": "更新了外部条目映射",
  "availability.override": "更新了观看平台人工覆盖",
  "availability.report": "审核了平台纠错",
};

function asUtc(value: string): string {
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? `${value.replace(" ", "T")}Z` : value;
}

function formatDate(value: string | null, compact = false): string {
  if (!value) return "从未";
  const date = new Date(asUtc(value));
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "2-digit",
    day: "2-digit",
    ...(compact ? {} : { year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }),
  }).format(date);
}

export function AdminConsole({ initialData, currentUserId }: { initialData: AdminDashboardData; currentUserId: string }) {
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [banReason, setBanReason] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [overrideDraft, setOverrideDraft] = useState({ subjectId: "", countryCode: "JP", providerId: "", status: "available", offerType: "flatrate", sourceUrl: "", note: "" });
  const [mappingDraft, setMappingDraft] = useState({ subjectId: "", source: "tmdb_tv", externalId: "", sourceUrl: "" });
  const filteredUsers = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("zh-CN");
    if (!needle) return data.users;
    return data.users.filter((user) => `${user.name} ${user.email}`.toLocaleLowerCase("zh-CN").includes(needle));
  }, [data.users, search]);
  const maxActivity = Math.max(1, ...data.activity.map((item) => item.count));
  const overrideProviders = data.availability.providers.filter((provider) => provider.countries.includes(overrideDraft.countryCode));

  async function refresh() {
    setRefreshing(true);
    setError("");
    try {
      const response = await fetch("/api/admin/dashboard", { cache: "no-store" });
      const next = await response.json();
      if (!response.ok) throw new Error(next.error || "刷新失败");
      setData(next as AdminDashboardData);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "刷新失败");
    } finally {
      setRefreshing(false);
    }
  }

  async function confirmAction() {
    if (!pending || working) return;
    setWorking(true);
    setError("");
    try {
      const body = pending.action === "role"
        ? { action: pending.action, role: pending.role }
        : pending.action === "ban"
          ? { action: pending.action, reason: banReason.trim() }
          : { action: pending.action };
      const response = await fetch(`/api/admin/users/${pending.user.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "操作失败");
      setPending(null);
      setBanReason("");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "操作失败");
    } finally {
      setWorking(false);
    }
  }

  function openAction(action: PendingAction) {
    setError("");
    setBanReason(action.action === "ban" ? action.user.banReason || "" : "");
    setPending(action);
  }

  async function adminPost(url: string, body: Record<string, unknown>) {
    if (working) return;
    setWorking(true);
    setError("");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "操作失败");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "操作失败");
    } finally {
      setWorking(false);
    }
  }

  async function saveOverride() {
    const subjectId = Number(overrideDraft.subjectId);
    if (!Number.isInteger(subjectId) || !overrideDraft.providerId) {
      setError("请填写有效的 Bangumi 条目 ID 和平台");
      return;
    }
    await adminPost("/api/admin/availability/overrides", {
      subjectId,
      countryCode: overrideDraft.countryCode,
      providerId: overrideDraft.providerId,
      status: overrideDraft.status,
      offerType: overrideDraft.status === "available" ? overrideDraft.offerType : null,
      sourceUrl: overrideDraft.sourceUrl,
      note: overrideDraft.note,
      expiresAt: null,
    });
  }

  async function saveMapping() {
    const subjectId = Number(mappingDraft.subjectId);
    if (!Number.isInteger(subjectId) || !mappingDraft.externalId) {
      setError("请填写有效的 Bangumi 条目 ID 和外部条目 ID");
      return;
    }
    await adminPost(`/api/admin/availability/mappings/${subjectId}`, {
      source: mappingDraft.source,
      externalId: mappingDraft.externalId,
      sourceUrl: mappingDraft.sourceUrl,
      confidence: 1,
      status: "accepted",
      locked: true,
    });
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <Link className="admin-brand" href="/admin"><span>参</span><strong>站长控制台<small>運営管理室</small></strong></Link>
        <nav aria-label="控制台导航">
          <a href="#overview"><Gauge size={17} />概览</a>
          <a href="#users"><Users size={17} />用户</a>
          <a href="#reviews"><MessageSquareQuote size={17} />季度锐评</a>
          <a href="#activity"><Activity size={17} />推荐活动</a>
          <a href="#availability"><Tv2 size={17} />追番与平台</a>
        </nav>
        <div className="admin-sidebar-links">
          <Link href="/"><Home size={16} />公开首页</Link>
          <Link href="/desk"><MonitorPlay size={16} />推荐台</Link>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div><small>ADMIN CONSOLE / 運営状況</small><h1>站长控制台</h1></div>
          <div className="admin-topbar-actions">
            <span>更新于 {formatDate(data.generatedAt)}</span>
            <button className="admin-icon-button" onClick={refresh} disabled={refreshing} title="刷新数据" aria-label="刷新数据"><RefreshCw className={refreshing ? "spin-icon" : ""} size={17} /></button>
            <AccountControl />
          </div>
        </header>

        <main className="admin-content">
          {error && <div className="admin-error"><span>{error}</span><button onClick={() => setError("")} aria-label="关闭错误"><X size={15} /></button></div>}

          <section id="overview" className="admin-section">
            <div className="admin-section-heading"><div><small>01 / OVERVIEW</small><h2>运行概览</h2></div><span>今日推荐 {data.overview.recommendationsToday} 次</span></div>
            <div className="admin-metric-grid">
              <Metric icon={<Users size={18} />} label="注册用户" value={data.overview.users} note={`近 7 天 +${data.overview.newUsers7d}`} />
              <Metric icon={<ShieldCheck size={18} />} label="有效会话" value={data.overview.activeSessions} note={`${data.overview.admins} 名管理员`} />
              <Metric icon={<Activity size={18} />} label="七日推荐" value={data.overview.recommendations7d} note={`累计 ${data.overview.recommendationsTotal}`} />
              <Metric icon={<Bot size={18} />} label="智能排序占比" value={`${data.overview.modelShare7d}%`} note="近 7 天" />
              <Metric icon={<MessageSquareQuote size={18} />} label="G 老师锐评" value={data.overview.gReviews} note={`${data.season.year} 年 ${data.season.month} 月`} />
              <Metric icon={<CalendarDays size={18} />} label="N 老师锐评" value={data.overview.nReviews} note="站长署名" />
            </div>
            <div className="admin-status-strip">
              <span><Database size={15} /><b>{data.overview.subjectCount.toLocaleString("zh-CN")}</b> 条动画 · 归档 {data.overview.archiveDate || "未知"}</span>
              <span><i className={data.overview.modelReady ? "is-online" : ""} /><b>{data.overview.modelReady ? "推荐服务正常" : "推荐服务未配置"}</b>{data.overview.model ? ` · ${data.overview.model}` : ""}</span>
              <span><i className={data.overview.bannedUsers ? "is-warn" : "is-online"} /><b>{data.overview.bannedUsers}</b> 名封禁用户</span>
            </div>
          </section>

          <section id="activity" className="admin-section admin-activity-section">
            <div className="admin-section-heading"><div><small>02 / ACTIVITY</small><h2>推荐活动</h2></div><span>过去 14 天</span></div>
            <div className="admin-activity-layout">
              <div className="admin-chart" aria-label="过去十四天推荐次数">
                <div className="admin-chart-scale"><span>{maxActivity}</span><span>{Math.round(maxActivity / 2)}</span><span>0</span></div>
                <div className="admin-chart-bars">
                  {data.activity.map((item) => <div key={item.day} title={`${item.day}: ${item.count} 次`}><span style={{ height: `${Math.max(item.count ? 8 : 2, (item.count / maxActivity) * 100)}%` }} /><small>{item.day.slice(5).replace("-", "/")}</small></div>)}
                </div>
              </div>
              <div className="admin-themes">
                <h3>近 30 天热门偏好</h3>
                {data.themes.length ? data.themes.map((item) => (
                  <div key={item.name}><span>{item.name}</span><i><b style={{ width: `${Math.max(8, (item.count / Math.max(...data.themes.map((theme) => theme.count))) * 100)}%` }} /></i><strong>{item.count}</strong></div>
                )) : <p>还没有足够的偏好数据。</p>}
              </div>
            </div>
            <div className="admin-table-wrap">
              <table className="admin-table admin-activity-table">
                <thead><tr><th>时间</th><th>用户需求</th><th>理解结果</th><th>候选</th><th>排序</th></tr></thead>
                <tbody>{data.recentRecommendations.map((item) => (
                  <tr key={item.id}><td>{formatDate(item.createdAt)}</td><td><strong>{item.query}</strong></td><td><span>{item.summary || "未记录"}</span><small>{item.tags.join(" · ")}</small></td><td>{item.resultCount}</td><td>{item.modelUsed ? "智能" : "本地"}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </section>

          <section id="users" className="admin-section">
            <div className="admin-section-heading admin-users-heading">
              <div><small>03 / USERS</small><h2>用户管理</h2></div>
              <label className="admin-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索昵称或邮箱" aria-label="搜索用户" /></label>
            </div>
            <div className="admin-table-wrap">
              <table className="admin-table admin-user-table">
                <thead><tr><th>用户</th><th>角色</th><th>状态</th><th>有效会话</th><th>最近活动</th><th>注册时间</th><th aria-label="操作" /></tr></thead>
                <tbody>{filteredUsers.map((user) => {
                  const isSelf = user.id === currentUserId;
                  return (
                    <tr key={user.id}>
                      <td><strong>{user.name}{isSelf && <small>当前账户</small>}</strong><span>{user.email}</span></td>
                      <td><select value={user.role} disabled={isSelf} onChange={(event) => openAction({ user, action: "role", role: event.target.value as "admin" | "user" })} aria-label={`调整 ${user.name} 的角色`}><option value="user">普通用户</option><option value="admin">管理员</option></select></td>
                      <td>{user.banned ? <span className="admin-status is-banned">已封禁</span> : <span className="admin-status is-normal">正常</span>}</td>
                      <td>{user.activeSessions}</td>
                      <td>{formatDate(user.lastSeen)}</td>
                      <td>{formatDate(user.createdAt)}</td>
                      <td><div className="admin-row-actions">
                        {user.banned
                          ? <button onClick={() => openAction({ user, action: "unban" })} disabled={isSelf} title="解除封禁" aria-label={`解除封禁 ${user.name}`}><ShieldCheck size={16} /></button>
                          : <button onClick={() => openAction({ user, action: "ban" })} disabled={isSelf || user.role === "admin"} title="封禁用户" aria-label={`封禁 ${user.name}`}><Ban size={16} /></button>}
                        <button onClick={() => openAction({ user, action: "revokeSessions" })} disabled={isSelf || user.role === "admin"} title="撤销全部会话" aria-label={`撤销 ${user.name} 的全部会话`}><LogOut size={16} /></button>
                      </div></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            {!filteredUsers.length && <div className="admin-empty">没有找到匹配的用户。</div>}
          </section>

          <section id="reviews" className="admin-section">
            <div className="admin-section-heading"><div><small>04 / SEASONAL REVIEWS</small><h2>{data.season.year} 年 {data.season.month} 月新番</h2></div><Link className="admin-text-link" href="/desk#seasonal">打开季度锐评台<ArrowUpRight size={15} /></Link></div>
            <div className="admin-review-grid">
              {data.season.items.map((item) => (
                <article key={item.id}>
                  <div className="admin-review-cover">{item.image ? <Image src={`/api/covers/${item.id}.jpg`} alt="" fill sizes="66px" /> : <span>{item.title.slice(0, 1)}</span>}</div>
                  <div className="admin-review-title"><small>BGM {item.score.toFixed(1)}</small><strong>{item.title}</strong><span>{item.originalTitle}</span></div>
                  <div className="admin-review-status"><span className={item.gReview ? "is-ready" : ""}>G {item.gReview ? item.gReview.score?.toFixed(1) || "完成" : "待生成"}</span><span className={item.nReview ? "is-ready" : ""}>N {item.nReview ? item.nReview.score?.toFixed(1) || "完成" : "尚未发言"}</span></div>
                  <Link href={`/desk?critic=n&edit=${item.id}&season=${data.season.year}-${data.season.month}#seasonal`} title={`编辑 ${item.title}`}><ArrowUpRight size={16} /></Link>
                </article>
              ))}
            </div>
          </section>

          <section id="availability" className="admin-section admin-availability-section">
            <div className="admin-section-heading"><div><small>05 / TRACKING & AVAILABILITY</small><h2>追番与观看平台</h2></div><span>自动数据与人工核对分开记录</span></div>
            <div className="admin-metric-grid admin-availability-metrics">
              <Metric icon={<Link2 size={18} />} label="外部映射" value={data.availability.metrics.mappings} note={`${data.availability.metrics.acceptedMappings} 条已接受`} />
              <Metric icon={<Tv2 size={18} />} label="平台记录" value={data.availability.metrics.offers} note={`${data.availability.metrics.staleOffers} 条已过期`} />
              <Metric icon={<MapPinned size={18} />} label="人工覆盖" value={data.availability.metrics.manualOverrides} note="优先于自动数据" />
              <Metric icon={<ShieldCheck size={18} />} label="待审纠错" value={data.availability.metrics.pendingReports} note="用户提交" />
              <Metric icon={<Users size={18} />} label="片单用户" value={data.availability.metrics.trackingUsers} note="至少保存一部作品" />
              <Metric icon={<CalendarDays size={18} />} label="当前在追" value={data.availability.metrics.watchingItems} note="全部用户条目" />
              <Metric icon={<ArrowUpRight size={18} />} label="平台点击率" value={data.availability.metrics.providerClickRate7d === null ? "--" : `${data.availability.metrics.providerClickRate7d}%`} note={`推荐卡 ${data.availability.metrics.providerRecommendationClicks7d} / 全部 ${data.availability.metrics.providerClicks7d} 次`} />
              <Metric icon={<ShieldCheck size={18} />} label="仅限可看使用率" value={data.availability.metrics.requireModeRate7d === null ? "--" : `${data.availability.metrics.requireModeRate7d}%`} note={`${data.availability.metrics.requireMode7d} 次 · 近 7 天`} />
            </div>

            <div className="admin-availability-country-strip">
              {["CN", "JP", "US", "HK", "TW"].map((country) => {
                const coverage = data.availability.countryCoverage.find((item) => item.countryCode === country);
                return <div key={country}><strong>{country}</strong><span>{coverage?.subjects || 0} 部</span><small>{coverage?.offers || 0} 条 offer</small></div>;
              })}
            </div>

            <div className="admin-season-availability">
              <header><div><small>CURRENT SEASON GAPS</small><h3>{data.availability.currentSeason.year} 年 {data.availability.currentSeason.month} 月新番平台缺口</h3></div><p><b>{data.availability.currentSeason.subjectsWithOffers}</b> / {data.availability.currentSeason.totalSubjects} 部已有平台记录 · {data.availability.currentSeason.mappedSubjects} 部已有 TMDB 映射</p></header>
              {data.availability.currentSeason.missingSubjects.length ? <div>{data.availability.currentSeason.missingSubjects.map((subject) => <a href={`https://bgm.tv/subject/${subject.id}`} target="_blank" rel="noreferrer" key={subject.id}><strong>{subject.nameCn || subject.name}</strong><small>#{subject.id} · {subject.date || "日期未知"}</small><ArrowUpRight size={12} /></a>)}</div> : <p className="admin-season-complete">当前季度作品均已有平台记录。</p>}
            </div>

            <div className="admin-availability-monitor-grid">
              <div><span>映射抽检准确率</span><strong>{data.availability.metrics.mappingReviewAccuracy === null ? "--" : `${data.availability.metrics.mappingReviewAccuracy}%`}</strong><small>{data.availability.metrics.mappingReviewSample} 条人工样本</small></div>
              <div><span>同步成功率</span><strong>{data.availability.metrics.syncSuccessRate30d}%</strong><small>近 30 天 · TMDB {data.availability.metrics.tmdbRequests30d} 次请求</small></div>
              <div><span>过期 / 人工占比</span><strong>{data.availability.metrics.staleRate}% / {data.availability.metrics.manualShare}%</strong><small>平台数据质量</small></div>
              <div><span>想看 / 开始追番率</span><strong>{data.availability.metrics.wishAddRate7d === null ? "--" : `${data.availability.metrics.wishAddRate7d}%`} / {data.availability.metrics.watchingStartRate7d === null ? "--" : `${data.availability.metrics.watchingStartRate7d}%`}</strong><small>{data.availability.metrics.wishAdds7d} / {data.availability.metrics.watchingStarts7d} 次状态变更</small></div>
              <div><span>每周更新进度率</span><strong>{data.availability.metrics.progressUserRate7d === null ? "--" : `${data.availability.metrics.progressUserRate7d}%`}</strong><small>{data.availability.metrics.progressUsers7d} 名片单用户</small></div>
              <div><span>日历回访率</span><strong>{data.availability.metrics.calendarReturnRate7d === null ? "--" : `${data.availability.metrics.calendarReturnRate7d}%`}</strong><small>{data.availability.metrics.calendarUsers7d} 名近 7 天用户</small></div>
              <div><span>平台信息纠错率</span><strong>{data.availability.metrics.reportRate7d === null ? "--" : `${data.availability.metrics.reportRate7d}%`}</strong><small>{data.availability.metrics.reports7d} 次提交 / 平台点击</small></div>
              <div><span>推荐延迟 / 无结果</span><strong>{data.availability.metrics.recommendationP50Ms === null ? "--" : `${data.availability.metrics.recommendationP50Ms}ms`} / {data.availability.metrics.recommendationNoResultRate7d}%</strong><small>P50 · 无结果率，P95 {data.availability.metrics.recommendationP95Ms === null ? "--" : `${data.availability.metrics.recommendationP95Ms}ms`}</small></div>
              <div><span>平台过滤无结果率</span><strong>{data.availability.metrics.platformNoResultRate7d === null ? "--" : `${data.availability.metrics.platformNoResultRate7d}%`}</strong><small>近 7 天已启用审计的推荐请求</small></div>
              <div><span>硬条件 / 已看误推荐</span><strong>{data.availability.metrics.hardConditionViolationRate7d === null ? "--" : `${data.availability.metrics.hardConditionViolationRate7d}%`} / {data.availability.metrics.excludedRecommendationViolationRate7d === null ? "--" : `${data.availability.metrics.excludedRecommendationViolationRate7d}%`}</strong><small>运行时返回结果审计</small></div>
              <div><span>平台偏好想看转化</span><strong>{data.availability.metrics.availabilityWishConversion7d === null ? "--" : `${data.availability.metrics.availabilityWishConversion7d}%`}</strong><small>关闭平台 {data.availability.metrics.ignoreWishConversion7d === null ? "--" : `${data.availability.metrics.ignoreWishConversion7d}%`} · 提升 {data.availability.metrics.availabilityWishLift7d === null ? "--" : `${data.availability.metrics.availabilityWishLift7d > 0 ? "+" : ""}${data.availability.metrics.availabilityWishLift7d}pp`}</small></div>
              <div><span>单次推荐模型用量</span><strong>{data.availability.metrics.averageModelInputTokens === null ? "--" : `${data.availability.metrics.averageModelInputTokens} / ${data.availability.metrics.averageModelOutputTokens || 0}`}</strong><small>输入 / 输出 token · {data.availability.metrics.averageModelCalls ?? "--"} 次模型 · TMDB {data.availability.metrics.averageTmdbRequests} 次</small></div>
            </div>

            <div className="admin-availability-forms">
              <section>
                <header><small>MANUAL OVERRIDE</small><h3>人工平台覆盖</h3></header>
                <div className="admin-compact-form">
                  <label><span>Bangumi ID</span><input inputMode="numeric" value={overrideDraft.subjectId} onChange={(event) => setOverrideDraft({ ...overrideDraft, subjectId: event.target.value })} placeholder="400602" /></label>
                  <label><span>地区</span><select value={overrideDraft.countryCode} onChange={(event) => setOverrideDraft({ ...overrideDraft, countryCode: event.target.value, providerId: "" })}>{["CN", "JP", "US", "HK", "TW"].map((country) => <option key={country}>{country}</option>)}</select></label>
                  <label><span>平台</span><select value={overrideDraft.providerId} onChange={(event) => setOverrideDraft({ ...overrideDraft, providerId: event.target.value })}><option value="">选择平台</option>{overrideProviders.map((provider) => <option value={provider.id} key={provider.id}>{provider.name}</option>)}</select></label>
                  <label><span>状态</span><select value={overrideDraft.status} onChange={(event) => setOverrideDraft({ ...overrideDraft, status: event.target.value })}><option value="available">已确认可看</option><option value="unavailable">该平台不可用</option></select></label>
                  <label><span>观看类型</span><select value={overrideDraft.offerType} disabled={overrideDraft.status !== "available"} onChange={(event) => setOverrideDraft({ ...overrideDraft, offerType: event.target.value })}><option value="flatrate">会员</option><option value="free">免费</option><option value="ads">广告</option><option value="rent">租赁</option><option value="buy">购买</option></select></label>
                  <label className="is-wide"><span>官方来源链接</span><input type="url" value={overrideDraft.sourceUrl} onChange={(event) => setOverrideDraft({ ...overrideDraft, sourceUrl: event.target.value })} placeholder="https://" /></label>
                  <label className="is-wide"><span>核对备注</span><input value={overrideDraft.note} onChange={(event) => setOverrideDraft({ ...overrideDraft, note: event.target.value })} maxLength={600} /></label>
                  <button onClick={() => void saveOverride()} disabled={working}><Check size={15} />写入覆盖</button>
                </div>
              </section>
              <section>
                <header><small>EXTERNAL MAPPING</small><h3>锁定条目映射</h3></header>
                <div className="admin-compact-form mapping-form">
                  <label><span>Bangumi ID</span><input inputMode="numeric" value={mappingDraft.subjectId} onChange={(event) => setMappingDraft({ ...mappingDraft, subjectId: event.target.value })} placeholder="400602" /></label>
                  <label><span>来源</span><select value={mappingDraft.source} onChange={(event) => setMappingDraft({ ...mappingDraft, source: event.target.value })}><option value="tmdb_tv">TMDB TV</option><option value="tmdb_movie">TMDB Movie</option><option value="imdb">IMDb</option><option value="tvdb">TVDB</option></select></label>
                  <label><span>外部 ID</span><input value={mappingDraft.externalId} onChange={(event) => setMappingDraft({ ...mappingDraft, externalId: event.target.value })} /></label>
                  <label className="is-wide"><span>来源链接</span><input type="url" value={mappingDraft.sourceUrl} onChange={(event) => setMappingDraft({ ...mappingDraft, sourceUrl: event.target.value })} placeholder="https://" /></label>
                  <button onClick={() => void saveMapping()} disabled={working}><LockKeyhole size={15} />接受并锁定</button>
                </div>
              </section>
            </div>

            <div className="admin-table-wrap">
              <table className="admin-table admin-mapping-table">
                <thead><tr><th>作品</th><th>来源</th><th>外部 ID</th><th>置信度</th><th>状态</th><th>更新</th><th aria-label="操作" /></tr></thead>
                <tbody>{data.availability.mappings.slice(0, 24).map((item) => <tr key={`${item.subjectId}-${item.source}`}><td><strong>{item.subject?.nameCn || item.subject?.name || `#${item.subjectId}`}</strong><small>#{item.subjectId}</small></td><td>{item.source}</td><td>{item.sourceUrl ? <a href={item.sourceUrl} target="_blank" rel="noreferrer">{item.externalId}<ArrowUpRight size={12} /></a> : item.externalId}</td><td>{Math.round(item.confidence * 100)}%</td><td>{item.status}{item.locked ? " · 已锁定" : ""}</td><td>{formatDate(item.updatedAt, true)}</td><td>{item.status === "pending" ? <div className="admin-report-actions"><button onClick={() => void adminPost(`/api/admin/availability/mappings/${item.subjectId}`, { source: item.source, externalId: item.externalId, sourceUrl: item.sourceUrl, confidence: item.confidence, status: "accepted", locked: true })} title="接受并锁定" aria-label="接受并锁定"><Check size={14} /></button><button onClick={() => void adminPost(`/api/admin/availability/mappings/${item.subjectId}`, { source: item.source, externalId: item.externalId, sourceUrl: item.sourceUrl, confidence: item.confidence, status: "rejected", locked: true })} title="拒绝映射" aria-label="拒绝映射"><CircleX size={14} /></button></div> : <button className="admin-table-action" onClick={() => void adminPost(`/api/admin/availability/mappings/${item.subjectId}`, { source: item.source, externalId: item.externalId, sourceUrl: item.sourceUrl, confidence: item.confidence, status: item.status, locked: !item.locked })} title={item.locked ? "解除锁定" : "锁定映射"} aria-label={item.locked ? "解除锁定" : "锁定映射"}><LockKeyhole size={14} /></button>}</td></tr>)}</tbody>
              </table>
            </div>

            <div className="admin-section-heading admin-subsection-heading"><div><small>USER REPORTS</small><h3>平台纠错队列</h3></div><span>{data.availability.metrics.pendingReports} 条待审核</span></div>
            {data.availability.reports.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>作品</th><th>地区 / 平台</th><th>类型</th><th>说明</th><th>提交时间</th><th>处理</th></tr></thead><tbody>{data.availability.reports.slice(0, 30).map((report) => <tr key={report.id}><td>{report.subject?.nameCn || report.subject?.name || `#${report.subjectId}`}</td><td>{report.countryCode} · {report.providerName || "未指定"}</td><td>{report.reportType}</td><td>{report.message || "--"}</td><td>{formatDate(report.createdAt)}</td><td>{report.status === "pending" ? <div className="admin-report-actions"><button onClick={() => void adminPost(`/api/admin/availability/reports/${report.id}`, { status: "accepted" })} title="接受" aria-label="接受"><Check size={14} /></button><button onClick={() => void adminPost(`/api/admin/availability/reports/${report.id}`, { status: "rejected" })} title="驳回" aria-label="驳回"><CircleX size={14} /></button></div> : report.status}</td></tr>)}</tbody></table></div> : <div className="admin-empty">暂无平台纠错。</div>}

            <div className="admin-sync-log"><h3>最近同步</h3>{data.availability.syncLogs.slice(0, 6).map((log) => <div key={log.id}><i className={`is-${log.status}`} /><strong>{log.source} · {log.task}</strong><span>{log.status} · 处理 {log.processedCount} · 变更 {log.changedCount} · 外部请求 {log.requestCount}{log.remainingQuota !== null ? ` · 剩余配额 ${log.remainingQuota}` : ""}</span><time>{formatDate(log.finishedAt || log.startedAt)}</time>{log.error && <small>{log.error}</small>}</div>)}</div>
          </section>

          <section className="admin-section admin-audit-section">
            <div className="admin-section-heading"><div><small>06 / AUDIT LOG</small><h2>最近管理操作</h2></div><span>只记录控制台操作</span></div>
            {data.audit.length ? <ol className="admin-audit-list">{data.audit.map((item) => <li key={item.id}><ShieldOff size={15} /><p><strong>{item.actorName}</strong> {ACTION_LABELS[item.action] || item.action}{item.targetName ? <><span> · </span><b>{item.targetName}</b></> : null}</p><time>{formatDate(item.createdAt)}</time></li>)}</ol> : <div className="admin-empty">暂无管理操作记录。</div>}
          </section>
        </main>
      </div>

      {pending && <AdminConfirm action={pending} reason={banReason} setReason={setBanReason} busy={working} onClose={() => { if (!working) setPending(null); }} onConfirm={confirmAction} />}
    </div>
  );
}

function Metric({ icon, label, value, note }: { icon: React.ReactNode; label: string; value: string | number; note: string }) {
  return <article className="admin-metric"><div>{icon}<span>{label}</span></div><strong>{value}</strong><small>{note}</small></article>;
}

function AdminConfirm({ action, reason, setReason, busy, onClose, onConfirm }: { action: PendingAction; reason: string; setReason: (value: string) => void; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  const title = action.action === "role"
    ? `将 ${action.user.name} 设为${action.role === "admin" ? "管理员" : "普通用户"}`
    : action.action === "ban"
      ? `封禁 ${action.user.name}`
      : action.action === "unban"
        ? `解除封禁 ${action.user.name}`
        : `撤销 ${action.user.name} 的全部会话`;
  const description = action.action === "revokeSessions"
    ? "该用户需要重新登录，其他账户不受影响。"
    : action.action === "role"
      ? "角色变更会立即影响该用户可以访问的页面和管理能力。"
      : action.action === "ban"
        ? "封禁后该用户将无法继续使用推荐台。"
        : "解除后该用户可以重新登录。";
  return (
    <div className="admin-confirm-layer" role="dialog" aria-modal="true" aria-label={title}>
      <button className="admin-confirm-backdrop" onClick={onClose} aria-label="取消操作" />
      <section className="admin-confirm-dialog">
        <header><div><small>CONFIRM / 操作确认</small><h2>{title}</h2></div><button onClick={onClose} disabled={busy} aria-label="关闭"><X size={18} /></button></header>
        <p>{description}</p>
        {action.action === "ban" && <label><span>封禁原因</span><input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={160} placeholder="可选，将显示在审计记录中" /></label>}
        <footer><button onClick={onClose} disabled={busy}>取消</button><button className="is-danger" onClick={onConfirm} disabled={busy}>{busy ? <RefreshCw className="spin-icon" size={15} /> : action.action === "ban" ? <Ban size={15} /> : <ShieldCheck size={15} />}确认操作</button></footer>
      </section>
    </div>
  );
}
