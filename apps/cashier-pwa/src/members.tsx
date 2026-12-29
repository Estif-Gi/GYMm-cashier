import { RegisterMember } from "./RegisterMember";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CreditCard,
  UserPlus,
  Users,
} from "lucide-react";
import { api, errorText, fetchPage } from "./api";
import {
  dateLabel,
  idOf,
  labelOf,
  type CashierGym,
  type InviteResponse,
  type MemberRow,
} from "./domain";
import { Badge, Empty, ErrorBox, Field, Modal, inputClassName } from "./ui";

export function MembersScreen({
  gym,
  openInviteOnMount = false,
}: {
  gym: CashierGym;
  openInviteOnMount?: boolean;
}) {
  const [register, setRegister] = useState(false);
  const navigate = useNavigate();
  const zone = gym.timezone || "UTC";

  const [members, setMembers] = useState<MemberRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const [inviteOpen, setInviteOpen] = useState(openInviteOnMount);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [pendingInvite, setPendingInvite] = useState<InviteResponse | null>(
    null,
  );

  const loadMembers = useCallback(
    async (after: string | null = null, append = false, signal?: AbortSignal) => {
      setLoading(true);
      setError("");
      try {
        const page = await fetchPage<MemberRow>(`/gyms/${gym.id}/members`, {
          after,
          limit: 50,
          signal,
        });
        if (signal?.aborted) return;
        setMembers((prev) => (append ? [...prev, ...page.items] : page.items));
        setNextCursor(page.nextCursor);
      } catch (e) {
        if (signal?.aborted) return;
        setError(errorText(e));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [gym.id],
  );

  useEffect(() => {
    const controller = new AbortController();
    setMembers([]);
    setNextCursor(null);
    setSearch("");
    void loadMembers(null, false, controller.signal);
    return () => controller.abort();
  }, [loadMembers]);

  useEffect(() => {
    if (openInviteOnMount) {
      setInviteOpen(true);
    }
  }, [openInviteOnMount]);

  function closeInviteModal() {
    setInviteOpen(false);
    setPendingInvite(null);
    setInviteEmail("");
    setInviteError("");
  }

  async function submitInvite(e: React.FormEvent) {
    e.preventDefault();
    if (inviteBusy) return;
    setInviteBusy(true);
    setInviteError("");
    try {
      const res = await api.post<InviteResponse>(`/gyms/${gym.id}/members`, {
        login: inviteEmail.trim(),
      });
      setPendingInvite(res);
    } catch (err) {
      setInviteError(errorText(err));
    } finally {
      setInviteBusy(false);
    }
  }

  const filtered = members.filter((m) =>
    `${labelOf(m)} ${m.memberNumber ?? ""}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Members</h1>
          <p className="text-sm opacity-80">
            Register members, send invitations, or start a payment.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setPendingInvite(null);
            setInviteEmail("");
            setInviteError("");
            setInviteOpen(true);
          }}
          className="gym-primary-btn inline-flex min-h-12 items-center gap-2 rounded-xl px-4 py-2.5 text-base font-semibold"
        >
          <UserPlus className="h-5 w-5" />
          Invite member
        </button>
        <button type="button" className="gym-primary-btn min-h-12 rounded-xl px-4 py-2.5 font-semibold" onClick={() => setRegister(true)}>Register without invitation</button>
      </header>
      {register && <RegisterMember gymId={gym.id} onClose={() => setRegister(false)} onCreated={() => { void loadMembers(); }}/>}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-xs">
        <Field
          label="Search members"
          hint={
            nextCursor
              ? `Filtering ${members.length} loaded members. Load more below to search further.`
              : `Searching all ${members.length} loaded member${members.length === 1 ? "" : "s"} by name or member number.`
          }
        >
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name or member number…"
            className={inputClassName}
          />
        </Field>
      </div>

      <ErrorBox error={error} retry={() => void loadMembers()} />

      {loading && members.length === 0 ? (
        <Empty text="Loading member directory…" />
      ) : filtered.length === 0 ? (
        <Empty text="No matching members found in the loaded list." />
      ) : (
        <div className="space-y-3">
          {filtered.map((m) => {
            const active = m.membership?.active === true;
            return (
              <article
                key={idOf(m)}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="gym-secondary-surface flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold">
                    <Users className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-base font-bold text-slate-900">
                        {labelOf(m)}
                      </h2>
                      <Badge tone={m.status === "ACTIVE" ? "success" : "danger"}>
                        {m.status}
                      </Badge>
                    </div>
                    <p className="text-sm text-slate-600">
                      {m.memberNumber ? `#${m.memberNumber}` : "No member #"}
                      {m.profile?.phone ? ` · ${m.profile.phone}` : ""}
                    </p>
                    <p className="text-xs font-medium text-slate-600">
                      {active ? "Active membership" : "Inactive membership"} ·
                      Expiry: {dateLabel(m.membership?.endAt, zone)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    navigate("/payments", { state: { selectedMember: m } })
                  }
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
                >
                  <CreditCard className="h-4 w-4" />
                  Record payment
                </button>
              </article>
            );
          })}
        </div>
      )}

      {nextCursor && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadMembers(nextCursor, true)}
          className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-55"
        >
          {loading ? "Loading…" : "Load more members"}
        </button>
      )}

      {inviteOpen && (
        <Modal title="Invite member" onClose={closeInviteModal}>
          {pendingInvite ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <Badge tone="warning">{pendingInvite.status}</Badge>
                <span className="text-xs font-medium text-slate-600">
                  Expires {dateLabel(pendingInvite.expiresAt, zone)}
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-800">
                <p className="font-semibold">
                  Deliver this single-use QR invitation privately to{" "}
                  <span className="underline">{inviteEmail}</span>.
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  The member must redeem this invitation before their first
                  payment can be recorded.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs break-all text-slate-900">
                <img src={pendingInvite.invitationQrCode} alt="Member invitation QR code" width={320} height={320}/>
                <p>Scan in the member app or with your phone camera to accept your invitation.</p>
              </div>

              <a href={pendingInvite.invitationQrCode} download="member-invitation.png" className="gym-primary-btn inline-flex min-h-12 items-center justify-center rounded-xl px-4">Save invitation QR</a>

            </div>
          ) : (
            <form onSubmit={submitInvite} className="space-y-4">
              <p className="text-sm text-slate-600">
                Create a 72-hour QR invitation for a new member. The member
                must redeem the invitation before their first payment can be
                recorded.
              </p>
              <ErrorBox error={inviteError} />
              <Field label="Member phone number (with country code)">
                <input
                  type="tel"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="+254712345678"
                  className={inputClassName}
                />
              </Field>
              <button
                type="submit"
                disabled={inviteBusy || !inviteEmail.trim()}
                className="gym-primary-btn inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold disabled:opacity-55"
              >
                <UserPlus className="h-5 w-5" />
                {inviteBusy ? "Creating invitation…" : "Create invitation"}
              </button>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}
