"use client";

import { useState, type FormEvent } from "react";

export default function LoginForm({ demo }: { demo: { username: string; password: string } | null }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      });
      if (!res.ok) { setError((await res.json()).error ?? "Couldn't sign in."); return; }
      const next = new URLSearchParams(location.search).get("next");
      location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    } catch {
      setError("Couldn't reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={submit}>
        <div className="login-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={56} height={56} />
          <div><h1>Alpanoes</h1><p className="muted">Seller dashboard</p></div>
        </div>
        <div className="field">
          <label htmlFor="u">Username</label>
          <input id="u" name="username" autoComplete="username" defaultValue={demo?.username} required />
        </div>
        <div className="field">
          <label htmlFor="p">Password</label>
          <input id="p" name="password" type="password" autoComplete="current-password" required />
        </div>
        {error && <div className="error-box">{error}</div>}
        <button className="btn primary full" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        {demo && (
          <div className="note demo-login">
            <b>Demo login</b><br />
            Username <code>{demo.username}</code> · Password <code>{demo.password}</code>
          </div>
        )}
      </form>
    </main>
  );
}
