"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Bot,
  Check,
  Database,
  Github,
  LogIn,
  MessageSquareQuote,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useI18n, type Locale } from "@/lib/i18n";
import { AccountDialog } from "./account-control";

const COVERS = [
  { id: 10380, title: "STEINS;GATE" },
  { id: 325285, title: "オッドタクシー" },
  { id: 841, title: "パプリカ" },
  { id: 843, title: "妄想代理人" },
  { id: 839, title: "PERFECT BLUE" },
  { id: 404804, title: "天国大魔境" },
  { id: 501963, title: "無職転生Ⅲ" },
  { id: 496276, title: "攻殻機動隊 THE GHOST IN THE SHELL" },
  { id: 545917, title: "これ描いて死ね" },
  { id: 598058, title: "君のことが大大大大大好きな100人の彼女 第3期" },
  { id: 339515, title: "幼女戦記Ⅱ" },
  { id: 552533, title: "天幕のジャードゥーガル" },
] as const;

// Version fixed landing artwork so clients do not keep a stale failed cover response.
const LANDING_COVER_VERSION = "20260716";

function landingCoverSrc(id: number) {
  return `/api/covers/${id}.jpg?v=${LANDING_COVER_VERSION}`;
}

const LOCALES: Array<{ locale: Locale; label: string; short: string }> = [
  { locale: "zh", label: "中文", short: "中" },
  { locale: "ja", label: "日本語", short: "日" },
  { locale: "en", label: "English", short: "EN" },
];

const TEXT = {
  zh: {
    brand: "动画参谋",
    navMethod: "推荐方法",
    navSeason: "季度锐评",
    login: "登录",
    register: "注册账户",
    enter: "进入推荐台",
    eyebrow: "BANGUMI × YOUR NEXT ANIME",
    heroTitle: "动画参谋",
    heroBody: "在三万余部 Bangumi 动画里，找到真正合你口味的下一部。想看的氛围、在意的角色和不愿踩的雷点，都会被认真对待。",
    heroNote: "注册后即可进入完整推荐台",
    archive: "动画条目",
    languages: "三语界面",
    picks: "每轮推荐",
    ticker: ["悬疑推理", "科幻世界", "治愈日常", "冷门佳作", "周末片单", "季度锐评"],
    methodLabel: "RECOMMENDATION METHOD",
    methodTitle: "不是热榜换皮，而是从你的喜好开始。",
    methodBody: "题材、氛围、年代和篇幅，都可以成为选择的依据；不想看的元素也不会被悄悄忽略。你最终得到的不是一串标题，而是一份说得清“为什么适合你”的片单。",
    steps: [
      { no: "01", title: "记住你的口味", body: "喜欢的主题、念念不忘的作品，以及明确不想碰到的元素，都同样重要。" },
      { no: "02", title: "找到对味作品", body: "从三万余部动画中缩小范围，不让熟悉的热榜答案淹没真正合适的选择。" },
      { no: "03", title: "看懂为什么", body: "每一部都说明它为什么贴合这次心情，也坦白可能需要留意的地方。" },
    ],
    previewLabel: "THE RECOMMENDATION DESK",
    previewTitle: "一句自然语言，换来一份有判断的片单。",
    previewBody: "无论使用中文、日文还是英文，细微的偏好与雷点都能得到同样认真、自然的回应，让片单更接近你此刻真正想看的故事。",
    previewFacts: ["三万余部 Bangumi 条目", "尊重明确雷点", "每部都有推荐理由"],
    query: "想看视觉表现独特、人物写得好的科幻悬疑，不要恋爱主线。",
    matched: "已理解：科幻 · 悬疑 · 人物描写 · 排除恋爱",
    resultReasons: ["梦境与现实不断翻面的视觉语言", "群像线索最终严密交汇", "世界观谜团推动人物成长"],
    seasonLabel: "SEASONAL VERDICT",
    seasonTitle: "新番不只列出来，还要有人说真话。",
    seasonBody: "每年 1、4、7、10 月，新番会在这里接受两种不同视角的评价：G老师关注作品本身的完成度，N老师留下站长本人鲜明的观看判断。",
    gTitle: "G老师如是说",
    gBody: "从作品表现与 Bangumi 社区讨论出发，整理成中、日、英三版有立场、有重点的原创锐评。",
    nTitle: "N老师如是说",
    nBody: "由站长本人亲自撰写，保留个人审美与立场；尚未形成判断时，就先不急着下结论。",
    updatesLabel: "DESK UPDATES",
    updatesTitle: "编辑部最近上新。",
    updatesBody: "推荐台在持续打磨，从加载演出到开放源码，这些是最近值得一看的变化。",
    updates: [
      { tag: "MASCOT", title: "看板娘「参谋小姐」上任", body: "推荐加载不再干等：参谋小姐会翻资料、写评语、举笔欢呼，全程实况汇报进度。" },
      { tag: "STAGE", title: "结果页开卡演出", body: "推荐卡逐张登场、评分环动态描绘；8.5 分以上的作品佩戴 EDITOR'S GOLD 金标。" },
      { tag: "OPEN SOURCE", title: "代码全面开源", body: "推荐台与数据管线已发布在 GitHub，欢迎围观架构或提出建议。" },
    ],
    updatesRepo: "在 GitHub 查看源码",
    accessLabel: "MEMBERS' DESK / 次の一本へ",
    accessTitle: "你的下一部，值得认真挑选。",
    accessBody: "创建账户后即可进入完整推荐台、阅读季度锐评，慢慢建立只属于自己的观看坐标。",
    accountReady: "账户已登录",
    footer: "数据来源 Bangumi 番组计划",
  },
  ja: {
    brand: "アニメ参謀",
    navMethod: "推薦メソッド",
    navSeason: "シーズン評",
    login: "ログイン",
    register: "新規登録",
    enter: "推薦デスクへ",
    eyebrow: "BANGUMI × YOUR NEXT ANIME",
    heroTitle: "アニメ参謀",
    heroBody: "Bangumi の3万作品以上から、本当に今の気分に合う一本を。好きな空気感も、大切な人物描写も、避けたい要素も丁寧に受け止めます。",
    heroNote: "登録すると推薦デスクのすべてを利用できます",
    archive: "アニメ作品",
    languages: "3言語対応",
    picks: "1回の推薦",
    ticker: ["ミステリー", "サイエンスフィクション", "癒やしの日常", "隠れた名作", "週末の一本", "新作を批評"],
    methodLabel: "RECOMMENDATION METHOD",
    methodTitle: "ランキングの焼き直しではなく、あなたの好みから始まる。",
    methodBody: "ジャンルも空気感も年代も話数も、作品選びの大切な手掛かりです。避けたい要素も置き去りにせず、「なぜあなたに合うのか」まで読める作品リストを届けます。",
    steps: [
      { no: "01", title: "好みを覚える", body: "好きなテーマ、忘れられない作品、避けたい要素を同じように大切にします。" },
      { no: "02", title: "今に合う一本へ", body: "3万作品以上から範囲を絞り、いつもの人気作だけではない選択肢に出会えます。" },
      { no: "03", title: "理由までわかる", body: "今の気分に合う理由と、気になるかもしれない点を作品ごとに伝えます。" },
    ],
    previewLabel: "THE RECOMMENDATION DESK",
    previewTitle: "自然な一文から、判断のある作品リストへ。",
    previewBody: "中国語・日本語・英語のどの言葉でも、細かな好みや避けたい要素に同じように向き合い、今の気分に近い作品リストを届けます。",
    previewFacts: ["Bangumi 3万作品以上", "避けたい要素も大切に", "すべての作品に理由を"],
    query: "映像表現が独創的で、人物描写が丁寧なSFミステリー。恋愛メインは除外。",
    matched: "理解済み：SF · ミステリー · 人物描写 · 恋愛を除外",
    resultReasons: ["夢と現実が反転する映像表現", "群像の手掛かりが緻密に交差", "世界の謎が人物の成長を動かす"],
    seasonLabel: "SEASONAL VERDICT",
    seasonTitle: "新作を並べるだけでなく、誰かが本音で語る。",
    seasonBody: "毎年1・4・7・10月、今季の新作を二つの視点から語ります。G先生は作品としての完成度を見つめ、N先生はサイト主本人の率直な鑑賞判断を残します。",
    gTitle: "G先生曰く",
    gBody: "作品の出来と Bangumi コミュニティの声を手掛かりに、中・日・英で要点と立場のあるオリジナル評を届けます。",
    nTitle: "N先生曰く",
    nBody: "サイト主本人が、自分の美意識と立場で執筆します。まだ判断できない作品には、急いで結論を出しません。",
    updatesLabel: "DESK UPDATES",
    updatesTitle: "編集部の最近のアップデート。",
    updatesBody: "演出からオープンソース化まで、推薦デスクは磨き込みを続けています。",
    updates: [
      { tag: "MASCOT", title: "看板娘「参謀さん」着任", body: "読み込み中は参謀さんが資料をめくり、評を書き、進捗を実況します。" },
      { tag: "STAGE", title: "結果画面のカード演出", body: "推薦カードが一枚ずつ登場し、スコアリングが動きます。8.5以上には EDITOR'S GOLD。" },
      { tag: "OPEN SOURCE", title: "ソースコード公開", body: "推薦デスクとデータパイプラインを GitHub で公開しています。" },
    ],
    updatesRepo: "GitHub でソースを見る",
    accessLabel: "MEMBERS' DESK / 次の一本へ",
    accessTitle: "次の一本だからこそ、丁寧に選ぼう。",
    accessBody: "アカウントを作ると、推薦デスクとシーズン評のすべてに入り、自分だけの鑑賞座標を育てられます。",
    accountReady: "ログイン済み",
    footer: "データ提供 Bangumi 番組計画",
  },
  en: {
    brand: "Anime Advisor",
    navMethod: "Method",
    navSeason: "Seasonal desk",
    login: "Sign in",
    register: "Create account",
    enter: "Enter the desk",
    eyebrow: "BANGUMI × YOUR NEXT ANIME",
    heroTitle: "Anime Advisor",
    heroBody: "Find the next anime that genuinely fits among more than thirty thousand Bangumi titles. The mood you want, the characters you care about, and every deal-breaker all matter.",
    heroNote: "Create an account to enter the complete recommendation desk",
    archive: "anime titles",
    languages: "languages",
    picks: "picks per round",
    ticker: ["Mystery", "Science fiction", "Healing stories", "Hidden gems", "Weekend watches", "Seasonal criticism"],
    methodLabel: "RECOMMENDATION METHOD",
    methodTitle: "Not a chart in disguise. It starts with your taste.",
    methodBody: "Genre, mood, era, and length can all shape a good choice, and the things you want to avoid deserve equal attention. The result is more than a list of titles: it explains why each one belongs on your shortlist.",
    steps: [
      { no: "01", title: "Remember your taste", body: "Favorite themes, unforgettable titles, and firm deal-breakers all carry equal weight." },
      { no: "02", title: "Find the right fit", body: "Narrow over thirty thousand titles without letting the usual popularity chart drown out better choices." },
      { no: "03", title: "Know why it fits", body: "Every title explains why it suits this mood and what may be worth knowing first." },
    ],
    previewLabel: "THE RECOMMENDATION DESK",
    previewTitle: "One natural sentence becomes a shortlist with a point of view.",
    previewBody: "Whether your thoughts arrive in Chinese, Japanese, or English, subtle preferences and deal-breakers receive the same thoughtful, natural response.",
    previewFacts: ["30,000+ Bangumi titles", "Deal-breakers respected", "A reason for every pick"],
    query: "Visually inventive, character-driven science-fiction mystery without romance as the main plot.",
    matched: "Understood: sci-fi · mystery · character writing · exclude romance",
    resultReasons: ["Dream and reality trade places visually", "An ensemble mystery with tightly joined clues", "World-building mysteries drive character growth"],
    seasonLabel: "SEASONAL VERDICT",
    seasonTitle: "New releases deserve judgment, not just a calendar.",
    seasonBody: "Every January, April, July, and October, new anime face two distinct points of view. G considers how well each work comes together; N records the site owner's candid personal judgment.",
    gTitle: "Thus Spoke G",
    gBody: "Drawing on the work itself and Bangumi community perspectives, G delivers focused original criticism in Chinese, Japanese, and English.",
    nTitle: "Thus Spoke N",
    nBody: "Written personally by the site owner, with an individual taste and point of view. When a judgment is not ready, the desk does not rush one.",
    updatesLabel: "DESK UPDATES",
    updatesTitle: "Fresh from the editorial desk.",
    updatesBody: "The desk keeps evolving — from stage direction to open source, here is what recently shipped.",
    updates: [
      { tag: "MASCOT", title: "Meet the desk mascot", body: "While recommendations load, the strategist keeps flipping files, writing notes, and reporting every step." },
      { tag: "STAGE", title: "Card-reveal results", body: "Cards deal in one by one with animated score rings; titles rated 8.5+ wear EDITOR'S GOLD." },
      { tag: "OPEN SOURCE", title: "Fully open source", body: "The desk and its data pipeline are now published on GitHub." },
    ],
    updatesRepo: "View the source on GitHub",
    accessLabel: "MEMBERS' DESK / 次の一本へ",
    accessTitle: "Your next anime deserves a thoughtful choice.",
    accessBody: "Create an account to enter the full recommendation and seasonal desks, and begin shaping a viewing compass of your own.",
    accountReady: "Signed in",
    footer: "Data provided by Bangumi",
  },
} as const;

export function LandingPage({ subjectCount }: { subjectCount: number }) {
  const { locale, numberLocale, setLocale } = useI18n();
  const text = TEXT[locale];

  return (
    <div className={`landing-shell locale-${locale}`}>
      <header className="landing-header">
        <a className="brand landing-brand" href="#top" aria-label={text.brand}>
          <span className="brand-mark">参</span>
          <span><strong>{text.brand}</strong><small>ANIME STRATEGY DESK</small></span>
        </a>
        <nav className="landing-nav" aria-label="Introduction">
          <a href="#method">{text.navMethod}</a>
          <a href="#season">{text.navSeason}</a>
        </nav>
        <div className="landing-header-tools">
          <LanguageSwitcher locale={locale} setLocale={setLocale} />
          <LandingAuth compact autoOpen login={text.login} register={text.register} enter={text.enter} ready={text.accountReady} />
        </div>
      </header>

      <main id="top">
        <section className="landing-hero">
          <CoverWall />
          <div className="landing-speed-lines" aria-hidden="true">{Array.from({ length: 8 }, (_, index) => <i key={index} />)}</div>
          <div className="landing-hero-frame" aria-hidden="true"><i /><i /><i /><i /></div>
          <div className="landing-hero-copy">
            <div className="landing-eyebrow"><Sparkles size={14} />{text.eyebrow}</div>
            <h1>{text.heroTitle}</h1>
            <p>{text.heroBody}</p>
            <LandingAuth login={text.login} register={text.register} enter={text.enter} ready={text.accountReady} />
            <span className="landing-members-note"><ShieldCheck size={14} />{text.heroNote}</span>
          </div>
          <div className="landing-vertical-jp" aria-hidden="true">次に観る一本を、理由とともに。</div>
          <dl className="landing-stats">
            <div><dt>{subjectCount.toLocaleString(numberLocale)}</dt><dd>{text.archive}</dd></div>
            <div><dt>ZH · JA · EN</dt><dd>{text.languages}</dd></div>
            <div><dt>10</dt><dd>{text.picks}</dd></div>
          </dl>
        </section>

        <div className="landing-ticker" aria-hidden="true">
          <div>{[...text.ticker, ...text.ticker].map((item, index) => <span key={`${item}-${index}`}><i>◆</i>{item}</span>)}</div>
        </div>

        <section className="landing-method landing-reveal" id="method">
          <div className="landing-section-copy">
            <div className="section-label"><span>01</span>{text.methodLabel}</div>
            <h2>{text.methodTitle}</h2>
            <p>{text.methodBody}</p>
          </div>
          <div className="landing-steps">
            {text.steps.map((step) => (
              <article key={step.no}>
                <span>{step.no}</span>
                <Search size={19} />
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-preview-band landing-reveal">
          <div className="landing-preview-copy">
            <div className="section-label"><span>02</span>{text.previewLabel}</div>
            <h2>{text.previewTitle}</h2>
            <p>{text.previewBody}</p>
            <div className="landing-preview-facts"><span><Database size={15} />{text.previewFacts[0]}</span><span><Check size={15} />{text.previewFacts[1]}</span><span><MessageSquareQuote size={15} />{text.previewFacts[2]}</span></div>
          </div>
          <div className="landing-demo" aria-label={text.previewLabel}>
            <div className="landing-demo-toolbar"><span><i />ANIME DESK / QUERY 001</span><span>推薦準備完了</span></div>
            <p className="landing-demo-query">{text.query}<i /></p>
            <div className="landing-demo-match"><Check size={14} />{text.matched}</div>
            <div className="landing-demo-results">
              {[841, 325285, 404804].map((id, index) => {
                const cover = COVERS.find((item) => item.id === id) || { id, title: String(id) };
                return <div key={id}><span><Image src={landingCoverSrc(id)} alt={cover.title} fill sizes="52px" loading="eager" /></span><p><strong>{cover.title}</strong><small>{text.resultReasons[index]}</small></p><b>{["8.5", "8.5", "8.4"][index]}</b></div>;
              })}
            </div>
          </div>
        </section>

        <section className="landing-season landing-reveal" id="season">
          <div className="landing-season-intro">
            <div className="section-label"><span>03</span>{text.seasonLabel}</div>
            <h2>{text.seasonTitle}</h2>
            <p>{text.seasonBody}</p>
            <div className="landing-season-months"><span>01</span><span>04</span><span className="is-current">07</span><span>10</span></div>
          </div>
          <div className="landing-critics">
            <article><Bot size={23} /><small>G EDITORIAL / 作品批評</small><h3>{text.gTitle}</h3><p>{text.gBody}</p><span>G</span></article>
            <article><ShieldCheck size={23} /><small>OWNER SIGNED / 本人執筆</small><h3>{text.nTitle}</h3><p>{text.nBody}</p><span>N</span></article>
          </div>
        </section>

        <section className="landing-updates landing-reveal" id="updates">
          <div className="landing-section-copy">
            <div className="section-label"><span>04</span>{text.updatesLabel}</div>
            <h2>{text.updatesTitle}</h2>
            <p>{text.updatesBody}</p>
            <a className="landing-repo-link" href="https://github.com/CSYYYYXX/anime-advisor" target="_blank" rel="noreferrer"><Github size={15} />{text.updatesRepo}<ArrowRight size={14} /></a>
          </div>
          <div className="landing-update-cards">
            {text.updates.map((item) => (
              <article key={item.tag}><small>{item.tag}</small><h3>{item.title}</h3><p>{item.body}</p></article>
            ))}
          </div>
        </section>

        <section className="landing-access landing-reveal">
          <div><small>{text.accessLabel}</small><h2>{text.accessTitle}</h2><p>{text.accessBody}</p></div>
          <LandingAuth login={text.login} register={text.register} enter={text.enter} ready={text.accountReady} />
        </section>
      </main>

      <footer className="landing-footer"><span>{text.brand} / ANIME STRATEGY DESK</span><span>{text.footer}</span></footer>
    </div>
  );
}

function LanguageSwitcher({ locale, setLocale }: { locale: Locale; setLocale: (locale: Locale) => void }) {
  return <nav className="language-switcher landing-language" aria-label="Language">{LOCALES.map((item) => <button key={item.locale} onClick={() => setLocale(item.locale)} aria-pressed={locale === item.locale} title={item.label}><span>{item.label}</span><small>{item.short}</small></button>)}</nav>;
}

function LandingAuth({ compact = false, autoOpen = false, login, register, enter, ready }: { compact?: boolean; autoOpen?: boolean; login: string; register: string; enter: string; ready: string }) {
  const { data: session, isPending } = authClient.useSession();
  const [mode, setMode] = useState<"login" | "register" | null>(null);

  useEffect(() => {
    if (!autoOpen || new URLSearchParams(window.location.search).get("auth") !== "login") return;
    const frame = window.requestAnimationFrame(() => setMode("login"));
    return () => window.cancelAnimationFrame(frame);
  }, [autoOpen]);

  if (isPending) return <div className={`landing-auth-actions ${compact ? "is-compact" : ""}`} aria-hidden="true"><span className="landing-auth-skeleton" /></div>;
  if (session) {
    return <div className={`landing-auth-actions ${compact ? "is-compact" : ""}`}><a className="landing-primary-action" href="/desk" title={ready}><span>{compact ? session.user.name : enter}</span><ArrowRight size={17} /></a></div>;
  }
  return (
    <div className={`landing-auth-actions ${compact ? "is-compact" : ""}`}>
      <button className="landing-secondary-action" onClick={() => setMode("login")}><LogIn size={16} /><span>{login}</span></button>
      <button className="landing-primary-action" onClick={() => setMode("register")}><UserPlus size={16} /><span>{register}</span><ArrowRight size={16} /></button>
      {mode && <AccountDialog key={mode} initialMode={mode} onClose={() => setMode(null)} onAuthenticated={() => window.location.assign("/desk")} />}
    </div>
  );
}

function CoverWall() {
  return (
    <div className="landing-cover-wall" aria-hidden="true">
      {[0, 1, 2, 3].map((column) => (
        <div className={`landing-cover-column column-${column + 1}`} key={column}>
          {COVERS.slice(column * 3, column * 3 + 3).map((cover) => <span key={cover.id}><Image src={landingCoverSrc(cover.id)} alt="" fill sizes="18vw" priority={column < 2} /></span>)}
        </div>
      ))}
    </div>
  );
}
