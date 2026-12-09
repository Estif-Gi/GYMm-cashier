import { useEffect, useState } from "react";
import { Dumbbell, KeyRound, LogIn } from "lucide-react";
import type { LoginResponse } from "@gym/shared";
import { api, auth, errorText } from "./api";
import { ErrorBox, Field, SuccessBox, inputClassName } from "./ui";

export function LoginScreen() {
  const [mode, setMode] = useState<"login" | "redeem">("login");
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  // Clear invitation token on unmount or when switching back to sign-in.
  useEffect(() => {
    return () => {
      setToken("");
    };
  }, []);

  function switchMode(next: "login" | "redeem") {
    setMode(next);
    setToken("");
    setError("");
    setMessage("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (mode === "redeem") {
        const payload: {
          token: string;
          login: string;
          password: string;
          displayName?: string;
        } = {
          token: token.trim(),
          login: login.trim(),
          password,
        };
        if (displayName.trim()) {
          payload.displayName = displayName.trim();
        }
        const res = await api.post<LoginResponse>(
          "/auth/invitations/redeem",
          payload,
          { skipAuth: true },
        );
        // Clear invitation token immediately after redemption.
        setToken("");
        api.setAccessToken(res.accessToken);
        await auth.getState().restoreSession();
      } else {
        await auth.getState().login(login, password);
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#f4f6f5] text-slate-900 lg:grid lg:grid-cols-2">
      <section className="hidden lg:flex flex-col justify-between bg-[#173e35] p-12 text-white">
        <div className="flex items-center gap-3 text-lg font-bold tracking-tight">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
            <Dumbbell className="h-5 w-5" />
          </span>
          Gym Cashier
        </div>
        <div className="max-w-md space-y-4">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#d6ed99]">
            Front Desk Operations
          </p>
          <h1 className="text-4xl font-bold leading-tight">
            Fast check-ins.
            <br />
            Clear payments.
            <br />
            Calm front desk.
          </h1>
          <p className="text-base text-emerald-100/90">
            Scan member and trainer QR passes, enroll new members, and record
            membership payments with confidence.
          </p>
        </div>
        <p className="text-sm text-emerald-100/75">
          Cashier access is scoped to your active gym assignments.
        </p>
      </section>

      <main className="flex min-h-dvh items-center justify-center p-5 sm:p-8">
        <div className="w-full max-w-md space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-2.5 text-base font-bold text-[#173e35] lg:hidden">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#173e35] text-white">
              <Dumbbell className="h-5 w-5" />
            </span>
            Gym Cashier
          </div>

          <div className="space-y-1">
            <h2 className="text-2xl font-bold text-slate-900">
              {mode === "redeem" ? "Accept cashier invitation" : "Cashier sign in"}
            </h2>
            <p className="text-sm text-slate-600">
              {mode === "redeem"
                ? "Paste the invitation token shared by your gym owner."
                : "Sign in to open the front-desk workspace."}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => switchMode("login")}
              className={`min-h-11 rounded-lg text-sm font-semibold transition ${
                mode === "login"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => switchMode("redeem")}
              className={`min-h-11 rounded-lg text-sm font-semibold transition ${
                mode === "redeem"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Redeem invite
            </button>
          </div>

          <ErrorBox error={error} />
          <SuccessBox message={message} />

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "redeem" && (
              <Field
                label="Invitation token"
                hint="Token is cleared automatically after redemption or when leaving this form."
              >
                <textarea
                  required
                  rows={3}
                  autoComplete="off"
                  spellCheck={false}
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Paste single-use invitation token"
                  className={`${inputClassName} min-h-20 font-mono text-sm`}
                />
              </Field>
            )}

            <Field label="Email">
              <input
                type="email"
                required
                autoComplete="email"
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                placeholder="cashier@gym.com"
                className={inputClassName}
              />
            </Field>

            {mode === "redeem" && (
              <Field
                label="Display name"
                hint="Required for new accounts; optional if you already have an account."
              >
                <input
                  type="text"
                  maxLength={100}
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your full name"
                  className={inputClassName}
                />
              </Field>
            )}

            <Field
              label="Password"
              hint={
                mode === "redeem"
                  ? "Minimum 12 characters for new accounts, or your existing password."
                  : undefined
              }
            >
              <input
                type="password"
                required
                minLength={mode === "redeem" ? 12 : undefined}
                maxLength={128}
                autoComplete={
                  mode === "redeem" ? "new-password" : "current-password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClassName}
              />
            </Field>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#173e35] px-4 py-3 text-base font-semibold text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {mode === "redeem" ? (
                <>
                  <KeyRound className="h-5 w-5" />
                  {busy ? "Redeeming…" : "Redeem & sign in"}
                </>
              ) : (
                <>
                  <LogIn className="h-5 w-5" />
                  {busy ? "Signing in…" : "Sign in"}
                </>
              )}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
