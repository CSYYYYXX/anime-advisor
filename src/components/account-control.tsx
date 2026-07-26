"use client";

import { FormEvent, useState } from "react";
import { createPortal } from "react-dom";
import { LayoutDashboard, LogIn, LogOut, ShieldCheck, UserRound, X } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useI18n } from "@/lib/i18n";

const TEXT = {
  zh: { account: "账户", login: "登录", register: "注册", name: "昵称", email: "邮箱", password: "密码", passwordHint: "至少 10 位", submitLogin: "登录", submitRegister: "创建账户", switchRegister: "还没有账户？注册", switchLogin: "已有账户？登录", logout: "退出登录", admin: "管理员", user: "普通用户", close: "关闭账户窗口" },
  ja: { account: "アカウント", login: "ログイン", register: "新規登録", name: "表示名", email: "メール", password: "パスワード", passwordHint: "10文字以上", submitLogin: "ログイン", submitRegister: "アカウント作成", switchRegister: "初めての方はこちら", switchLogin: "登録済みの方はこちら", logout: "ログアウト", admin: "管理者", user: "一般ユーザー", close: "アカウント画面を閉じる" },
  en: { account: "Account", login: "Sign in", register: "Register", name: "Display name", email: "Email", password: "Password", passwordHint: "At least 10 characters", submitLogin: "Sign in", submitRegister: "Create account", switchRegister: "Need an account? Register", switchLogin: "Already registered? Sign in", logout: "Sign out", admin: "Administrator", user: "Customer", close: "Close account dialog" },
} as const;

export function AccountControl() {
  const { locale } = useI18n();
  const text = TEXT[locale];
  const { data: session } = authClient.useSession();
  const [open, setOpen] = useState(false);

  return (
    <>
      {session?.user.role === "admin" && <a className="admin-console-trigger" href="/admin" aria-label="站长控制台" title="站长控制台"><LayoutDashboard size={16} /><span>控制台</span></a>}
      <button className="account-trigger" onClick={() => setOpen(true)} aria-label={text.account} title={text.account}>
        {session?.user.role === "admin" ? <ShieldCheck size={16} /> : <UserRound size={16} />}
        <span>{session?.user.name || text.account}</span>
      </button>
      {open && (
        <AccountDialog
          initialMode="login"
          onClose={() => setOpen(false)}
          onSignedOut={() => window.location.assign("/")}
        />
      )}
    </>
  );
}

export function AccountDialog({
  initialMode,
  onClose,
  onAuthenticated,
  onSignedOut,
}: {
  initialMode: "login" | "register";
  onClose: () => void;
  onAuthenticated?: () => void;
  onSignedOut?: () => void;
}) {
  const { locale } = useI18n();
  const text = TEXT[locale];
  const { data: session, isPending, refetch } = authClient.useSession();
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = mode === "login"
        ? await authClient.signIn.email({ email, password })
        : await authClient.signUp.email({ email, password, name: name.trim() });
      if (result.error) throw new Error(result.error.message || "Authentication failed");
      await refetch();
      setPassword("");
      onClose();
      onAuthenticated?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await authClient.signOut();
    await refetch();
    onClose();
    onSignedOut?.();
  }

  return createPortal(
    <div className="account-layer" role="dialog" aria-modal="true" aria-label={text.account}>
      <button className="account-backdrop" onClick={onClose} aria-label={text.close} />
      <section className="account-dialog">
        <header>
          <div><small>ACCOUNT / アカウント</small><h2>{session ? session.user.name : mode === "login" ? text.login : text.register}</h2></div>
          <button onClick={onClose} aria-label={text.close}><X size={19} /></button>
        </header>
        {session ? (
          <div className="account-session">
            <UserRound size={28} />
            <strong>{session.user.email}</strong>
            <span>{session.user.role === "admin" ? text.admin : text.user}</span>
            <button onClick={signOut}><LogOut size={16} />{text.logout}</button>
          </div>
        ) : (
          <form onSubmit={submit}>
            {mode === "register" && <label><span>{text.name}</span><input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={40} autoComplete="name" /></label>}
            <label><span>{text.email}</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" /></label>
            <label><span>{text.password}<small>{text.passwordHint}</small></span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={10} autoComplete={mode === "login" ? "current-password" : "new-password"} /></label>
            {error && <p className="account-error">{error}</p>}
            <button className="account-submit" disabled={busy || isPending}><LogIn size={17} />{mode === "login" ? text.submitLogin : text.submitRegister}</button>
            <button type="button" className="account-switch" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>
              {mode === "login" ? text.switchRegister : text.switchLogin}
            </button>
          </form>
        )}
      </section>
    </div>,
    document.body,
  );
}
