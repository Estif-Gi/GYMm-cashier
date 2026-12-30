import { InstallReminder } from "./InstallReminder";
import React, { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { useStore } from "zustand";
import { MotionConfig } from "framer-motion";
import {
  Building2,
  CalendarDays,
  CreditCard,
  Dumbbell,
  Grid2X2,
  House,
  LogOut,
  QrCode,
  RefreshCw,
  ScanLine,
  UserPlus,
  Users,
} from "lucide-react";
import type { UserProfile } from "@gym/shared";
import { allRows, api, auth, errorText } from "./api";
import { LoginScreen } from "./auth-screens";
import { CheckInScreen } from "./check-in";
import {
  defaultTheme,
  themeVars,
  type BootstrapResponse,
  type CashierGym,
  type GymAffiliation,
} from "./domain";
import { MembersScreen } from "./members";
import { PaymentsScreen } from "./payments";
import { SessionsScreen } from "./sessions";
import { useRealtimeSync } from "./realtime";
import { useCashierStore } from "./store";
import { Badge, ErrorBox, Field, Modal, SuccessBox, inputClassName } from "./ui";
import "./style.css";

const MOBILE_TABS = [
  { to: "/", label: "Home", icon: House },
  { to: "/check-in", label: "Check-in", icon: ScanLine },
  { to: "/members", label: "Members", icon: Users },
  { to: "/sessions", label: "Sessions", icon: CalendarDays },
  { to: "/more", label: "More", icon: Grid2X2 },
] as const;

const SIDEBAR_NAV = [
  { to: "/", label: "Home", icon: House },
  { to: "/check-in", label: "Check-in", icon: ScanLine },
  { to: "/members", label: "Members", icon: Users },
  { to: "/payments", label: "Record payment", icon: CreditCard },
  { to: "/sessions", label: "Sessions", icon: CalendarDays },
  { to: "/more", label: "More", icon: Grid2X2 },
] as const;

function App() {
  const location = useLocation();
  const session = useStore(auth);
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    void auth.getState().restoreSession();
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      {!online && (
        <div
          role="status"
          className="bg-amber-900 px-4 py-2 text-center text-xs font-semibold text-amber-50"
        >
          You are offline. Check-in and payment recording require a live
          connection.
        </div>
      )}
      {session.status === "idle" || session.status === "restoring" ? (
        <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#f4f6f5] text-[#173e35]">
          <Dumbbell className="h-9 w-9 animate-pulse" />
          <p className="text-sm font-semibold">Restoring session…</p>
        </div>
      ) : location.pathname === "/invitation" ? (
        <LoginScreen initialMode="redeem"/>
      ) : session.status === "authenticated" && session.user ? (
        <GymGate key={session.user.id} user={session.user} />
      ) : (
        <LoginScreen />
      )}
    </MotionConfig>
  );
}

function GymGate({ user }: { user: UserProfile }) {
  useRealtimeSync(user.id);
  const eligibleGyms = useCashierStore((s) => s.eligibleGyms);
  const selectedGymId = useCashierStore((s) => s.selectedGymId);
  const gym = useCashierStore((s) => s.gym);
  const setEligibleGyms = useCashierStore((s) => s.setEligibleGyms);
  const setSelectedGym = useCashierStore((s) => s.setSelectedGym);
  const clearGymState = useCashierStore((s) => s.clearGymState);
  const pendingGymSwitchId = useCashierStore((s) => s.pendingGymSwitchId);
  const requestGymSwitch = useCashierStore((s) => s.requestGymSwitch);
  const cancelGymSwitch = useCashierStore((s) => s.cancelGymSwitch);
  const confirmGymSwitch = useCashierStore((s) => s.confirmGymSwitch);

  const [loadingGyms, setLoadingGyms] = useState(true);
  const [loadingBootstrap, setLoadingBootstrap] = useState(false);
  const [error, setError] = useState("");
  const [gymNames, setGymNames] = useState<Record<string, string>>({});

  const bootstrapAbortRef = useRef<AbortController | null>(null);
  const bootstrapGenRef = useRef(0);

  const loadBootstrap = useCallback(
    async (gymId: string) => {
      bootstrapAbortRef.current?.abort();
      const controller = new AbortController();
      bootstrapAbortRef.current = controller;
      const gen = ++bootstrapGenRef.current;

      setLoadingBootstrap(true);
      setError("");
      try {
        const res = await api.get<BootstrapResponse>(
          `/me/gyms/${gymId}/bootstrap`,
          { signal: controller.signal, cache: "no-store" },
        );
        if (controller.signal.aborted || gen !== bootstrapGenRef.current) {
          return;
        }
        if (
          res.access.status !== "ACTIVE" ||
          !res.access.roles.includes("CASHIER")
        ) {
          throw new Error("Cashier access to this gym is no longer active.");
        }
        setSelectedGym(gymId, res.gym);
        setGymNames((prev) => ({ ...prev, [gymId]: res.gym.name }));
      } catch (e) {
        if (controller.signal.aborted || gen !== bootstrapGenRef.current) {
          return;
        }
        setError(errorText(e));
      } finally {
        if (!controller.signal.aborted && gen === bootstrapGenRef.current) {
          setLoadingBootstrap(false);
        }
      }
    },
    [setSelectedGym],
  );

  const loadMyGyms = useCallback(
    async (signal?: AbortSignal) => {
      setLoadingGyms(true);
      setError("");
      try {
        const affiliations = await allRows<GymAffiliation>("/me/gyms", signal);
        if (signal?.aborted) return;
        const activeCashierGyms = affiliations.filter(
          (g) => g.status === "ACTIVE" && g.roles.includes("CASHIER"),
        );
        setEligibleGyms(activeCashierGyms);
        if (activeCashierGyms.length > 0) {
          const firstGymId = activeCashierGyms[0]!.gymId;
          await loadBootstrap(firstGymId);
        }
      } catch (e) {
        if (!signal?.aborted) setError(errorText(e));
      } finally {
        if (!signal?.aborted) setLoadingGyms(false);
      }
    },
    [loadBootstrap, setEligibleGyms],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadMyGyms(controller.signal);
    return () => {
      controller.abort();
      bootstrapAbortRef.current?.abort();
      clearGymState();
    };
  }, [clearGymState, loadMyGyms]);

  const handleSwitchGym = useCallback(
    (targetGymId: string) => {
      if (requestGymSwitch(targetGymId)) {
        void loadBootstrap(targetGymId);
      }
    },
    [loadBootstrap, requestGymSwitch],
  );

  const handleConfirmSwitch = useCallback(() => {
    const target = confirmGymSwitch();
    if (target) {
      void loadBootstrap(target);
    }
  }, [confirmGymSwitch, loadBootstrap]);

  const handleLogout = useCallback(async () => {
    bootstrapAbortRef.current?.abort();
    clearGymState();
    await auth.getState().logout();
  }, [clearGymState]);

  if (loadingGyms || (loadingBootstrap && !gym)) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#f4f6f5] text-[#173e35]">
        <Dumbbell className="h-9 w-9 animate-pulse" />
        <p className="text-sm font-semibold">Loading your gym desk…</p>
      </div>
    );
  }

  if (error && !gym) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
        <ErrorBox error={error} retry={() => void loadMyGyms()} />
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 font-semibold text-slate-900"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </main>
    );
  }

  if (eligibleGyms.length === 0 || !gym || !selectedGymId) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6 text-center">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs space-y-3">
          <Building2 className="mx-auto h-10 w-10 text-slate-500" />
          <h1 className="text-xl font-bold text-slate-900">
            No active cashier access
          </h1>
          <p className="text-sm text-slate-600">
            Signed in as <strong>{user.displayName}</strong> ({user.login}), but
            this account has no active CASHIER gym affiliation. Ask a gym owner
            to invite or reactivate you.
          </p>
          <Link to="/invitation">Scan cashier invitation</Link>
          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              onClick={() => void loadMyGyms()}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900"
            >
              <RefreshCw className="h-4 w-4" />
              Refresh access
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      </main>
    );
  }

  const theme = { ...defaultTheme, ...(gym.theme ?? {}) };

  return (
    <div
      style={themeVars(theme) as CSSProperties}
      className="min-h-dvh bg-[var(--background)] text-[var(--on-background)]"
    >
      <CashierShell
        gym={gym}
        user={user}
        eligibleGyms={eligibleGyms}
        gymNames={gymNames}
        onSwitchGym={handleSwitchGym}
        onLogout={handleLogout}
        switching={loadingBootstrap}
      />

      {pendingGymSwitchId && (
        <Modal title="Discard payment in progress?" onClose={cancelGymSwitch}>
          <p className="text-sm text-slate-700">
            You have an in-progress payment on <strong>{gym.name}</strong>.
            Switching gyms will clear the current payment form and any selected
            proof image.
          </p>
          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={cancelGymSwitch}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900"
            >
              Stay on {gym.name}
            </button>
            <button
              type="button"
              onClick={handleConfirmSwitch}
              className="min-h-11 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800"
            >
              Discard &amp; switch
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function CashierShell({
  gym,
  user,
  eligibleGyms,
  gymNames,
  onSwitchGym,
  onLogout,
  switching,
}: {
  gym: CashierGym;
  user: UserProfile;
  eligibleGyms: GymAffiliation[];
  gymNames: Record<string, string>;
  onSwitchGym: (gymId: string) => void;
  onLogout: () => Promise<void>;
  switching: boolean;
}) {
  const location = useLocation();
  const stopCamera = useCashierStore((s) => s.stopCamera);

  // Stop camera whenever navigating away from /check-in.
  useEffect(() => {
    if (location.pathname !== "/check-in") {
      stopCamera();
    }
  }, [location.pathname, stopCamera]);

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      {/* Desktop compact sidebar */}
      <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col md:justify-between md:border-r md:border-slate-200 md:bg-white md:p-4">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2">
            <span className="gym-primary-btn inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
              <Dumbbell className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">
                {gym.name}
              </p>
              <p className="text-xs text-slate-500">Cashier Desk</p>
            </div>
          </div>

          <nav aria-label="Cashier navigation" className="space-y-1">
            {SIDEBAR_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === "/"}
                  className={({ isActive }) =>
                    `flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition ${
                      isActive
                        ? "gym-primary-btn"
                        : "text-slate-700 hover:bg-slate-100"
                    }`
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 border-t border-slate-100 pt-3">
          {eligibleGyms.length > 1 && (
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-500">
                Switch gym
              </span>
              <select
                value={gym.id}
                disabled={switching}
                onChange={(e) => onSwitchGym(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-slate-300 bg-white px-2.5 text-sm font-medium text-slate-900"
              >
                {eligibleGyms.map((g) => (
                  <option key={g.gymId} value={g.gymId}>
                    {gymNames[g.gymId] ?? `Gym ${g.gymId.slice(-6)}`}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="px-1 text-xs text-slate-500">
            <p className="truncate font-semibold text-slate-800">
              {user.displayName}
            </p>
            <p className="truncate">{user.login}</p>
          </div>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col pb-24 md:pb-8">
        {/* Top header with selected gym name */}
        <header className="gym-header-bar sticky top-0 z-20 flex items-center justify-between gap-3 px-4 py-3 shadow-xs md:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <Dumbbell className="h-5 w-5 shrink-0 md:hidden" />
            <div className="min-w-0">
              <p className="truncate text-base font-bold leading-tight">
                {gym.name}
              </p>
              <p className="text-xs opacity-80">
                Cashier · {gym.currency || "ETB"} · {gym.timezone || "UTC"}
              </p>
            </div>
          </div>

          {eligibleGyms.length > 1 && (
            <select
              aria-label="Select gym"
              value={gym.id}
              disabled={switching}
              onChange={(e) => onSwitchGym(e.target.value)}
              className="max-w-44 min-h-9 rounded-lg border border-white/30 bg-white/15 px-2.5 text-xs font-semibold text-white md:hidden"
            >
              {eligibleGyms.map((g) => (
                <option
                  key={g.gymId}
                  value={g.gymId}
                  className="text-slate-900"
                >
                  {gymNames[g.gymId] ?? `Gym ${g.gymId.slice(-6)}`}
                </option>
              ))}
            </select>
          )}
        </header>

        <main className="mx-auto w-full max-w-4xl flex-1 p-4 sm:p-6 md:p-8">
          <Routes>
            <Route path="/" element={<HomeScreen gym={gym} user={user} />} />
            <Route path="/check-in" element={<CheckInScreen gym={gym} />} />
            <Route
              path="/members"
              element={
                <MembersScreen
                  gym={gym}
                  openInviteOnMount={Boolean(
                    (location.state as { openInvite?: boolean } | null)
                      ?.openInvite,
                  )}
                />
              }
            />
            <Route path="/payments" element={<PaymentsScreen gym={gym} />} />
            <Route path="/sessions" element={<SessionsScreen gym={gym} />} />
            <Route
              path="/more"
              element={
                <MoreScreen
                  gym={gym}
                  user={user}
                  eligibleGyms={eligibleGyms}
                  gymNames={gymNames}
                  onSwitchGym={onSwitchGym}
                  onLogout={onLogout}
                  switching={switching}
                />
              }
            />
            <Route path="*" element={<HomeScreen gym={gym} user={user} />} />
          </Routes>
        </main>
      </div>

      {/* Phone 5-tab bottom navigation */}
      <nav
        aria-label="Bottom tabs"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white/95 backdrop-blur-sm md:hidden"
      >
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.to === "/"}
              className={({ isActive }) =>
                `flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold ${
                  isActive ? "text-slate-950" : "text-slate-500"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex h-7 w-11 items-center justify-center rounded-full ${
                      isActive ? "gym-accent-pill" : ""
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <span>{tab.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}

function HomeScreen({ gym, user }: { gym: CashierGym; user: UserProfile }) {
  const navigate = useNavigate();

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <p className="text-xs font-bold uppercase tracking-wider opacity-75">
          Front Desk · {gym.name}
        </p>
        <h1 className="text-2xl font-bold">
          Ready at the desk, {user.displayName}
        </h1>
        <p className="text-sm opacity-80">
          Choose a front-desk action below.
        </p>
      </header>

      {/* Main Home action: Scan QR */}
      <Link
        to="/check-in"
        className="gym-primary-btn flex min-h-28 w-full items-center justify-between gap-4 rounded-3xl p-6 shadow-sm transition hover:brightness-95"
      >
        <div className="space-y-1">
          <span className="gym-accent-pill inline-block rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide">
            Primary action
          </span>
          <h2 className="text-2xl font-bold">Scan QR</h2>
          <p className="text-sm opacity-90">
            Check in members &amp; trainers, or use manual member check-in
          </p>
        </div>
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15">
          <QrCode className="h-8 w-8" />
        </span>
      </Link>

      {/* Secondary actions immediately below Scan QR */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Link
          to="/payments"
          className="flex min-h-24 items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:bg-slate-50"
        >
          <span className="gym-secondary-surface flex h-12 w-12 shrink-0 items-center justify-center rounded-xl">
            <CreditCard className="h-6 w-6" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Record payment</h2>
            <p className="text-sm text-slate-600">
              Cash or bank transfer with proof upload
            </p>
          </div>
        </Link>

        <button
          type="button"
          onClick={() =>
            navigate("/members", { state: { openInvite: true } })
          }
          className="flex min-h-24 items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-xs transition hover:bg-slate-50"
        >
          <span className="gym-secondary-surface flex h-12 w-12 shrink-0 items-center justify-center rounded-xl">
            <UserPlus className="h-6 w-6" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Invite member</h2>
            <p className="text-sm text-slate-600">
              Generate a 72-hour enrollment token
            </p>
          </div>
        </button>
      </div>
    </div>
  );
}

function MoreScreen({
  gym,
  user,
  eligibleGyms,
  gymNames,
  onSwitchGym,
  onLogout,
  switching,
}: {
  gym: CashierGym;
  user: UserProfile;
  eligibleGyms: GymAffiliation[];
  gymNames: Record<string, string>;
  onSwitchGym: (gymId: string) => void;
  onLogout: () => Promise<void>;
  switching: boolean;
}) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [bio, setBio] = useState(user.bio ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setSavedMsg("");
    try {
      await api.patch("/me", {
        displayName: displayName.trim(),
        phone: phone.trim() || undefined,
        bio: bio.trim() || undefined,
      });
      await auth.getState().restoreSession();
      setSavedMsg("Account settings updated.");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">More</h1><Link to="/invitation" className="text-sm underline">Scan cashier invitation</Link>
        <p className="text-sm opacity-80">
          Account settings, gym switching, and sign-out.
        </p>
      </header>

      {eligibleGyms.length > 1 && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900">Switch gym</h2>
            <Badge>{eligibleGyms.length} active gyms</Badge>
          </div>
          <div className="grid gap-2">
            {eligibleGyms.map((g) => {
              const isCurrent = g.gymId === gym.id;
              return (
                <button
                  key={g.gymId}
                  type="button"
                  disabled={isCurrent || switching}
                  onClick={() => onSwitchGym(g.gymId)}
                  className={`flex min-h-12 items-center justify-between rounded-xl border px-4 text-left text-sm font-semibold ${
                    isCurrent
                      ? "gym-secondary-surface border-slate-400"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <span>
                    {gymNames[g.gymId] ?? `Gym ${g.gymId.slice(-6)}`}
                  </span>
                  {isCurrent && <Badge tone="accent">Selected</Badge>}
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">Account settings</h2>
        <ErrorBox error={error} />
        <SuccessBox message={savedMsg} />
        <form onSubmit={saveProfile} className="space-y-4">
          <Field label="Phone number (login)">
            <input
              type="text"
              disabled
              value={user.login}
              className={`${inputClassName} bg-slate-100 text-slate-500`}
            />
          </Field>
          <Field label="Display name">
            <input
              type="text"
              required
              maxLength={100}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className={inputClassName}
            />
          </Field>
          <Field label="Phone">
            <input
              type="tel"
              maxLength={40}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={inputClassName}
            />
          </Field>
          <Field label="Bio">
            <textarea
              rows={2}
              maxLength={1000}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className={`${inputClassName} min-h-20`}
            />
          </Field>
          <button
            type="submit"
            disabled={saving || !displayName.trim()}
            className="gym-primary-btn inline-flex min-h-12 w-full items-center justify-center rounded-xl px-4 text-base font-semibold disabled:opacity-55"
          >
            {saving ? "Saving…" : "Save account settings"}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <button
          type="button"
          onClick={() => void onLogout()}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-red-300 bg-red-50 px-4 text-base font-semibold text-red-900 hover:bg-red-100"
        >
          <LogOut className="h-5 w-5" />
          Sign out
        </button>
      </section>
    </div>
  );
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => {
      // Non-fatal if SW registration fails in unsupported context
    });
  });
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    <InstallReminder appName="Gym Cashier" />
    </BrowserRouter>
  </React.StrictMode>,
);
