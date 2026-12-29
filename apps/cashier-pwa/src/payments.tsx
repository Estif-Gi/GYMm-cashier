import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Camera,
  CheckCircle2,
  CreditCard,
  Eye,
  FileImage,
  Lock,
  RotateCcw,
  UserCheck,
} from "lucide-react";
import { allRows, api, binary, errorText, fetchPage, uploadProof } from "./api";
import {
  dateLabel,
  idOf,
  labelOf,
  money,
  validateImage,
  type CashierGym,
  type DestinationRow,
  type MemberRow,
  type MembershipTermRow,
  type PaymentRow,
  type PlanRow,
} from "./domain";
import { useCashierStore } from "./store";
import { Badge, Empty, ErrorBox, Field, Modal, inputClassName } from "./ui";

export function PaymentsScreen({ gym }: { gym: CashierGym }) {
  const location = useLocation();
  const initialMember = (
    location.state as { selectedMember?: MemberRow } | null
  )?.selectedMember;
  const zone = gym.timezone || "UTC";
  const setPaymentDirty = useCashierStore((s) => s.setPaymentDirty);

  const [members, setMembers] = useState<MemberRow[]>(
    initialMember ? [initialMember] : [],
  );
  const [membersNextCursor, setMembersNextCursor] = useState<string | null>(null);
  const [membersLoading, setMembersLoading] = useState(true);
  const [memberSearch, setMemberSearch] = useState("");
  const [selectedMember, setSelectedMember] = useState<MemberRow | null>(
    initialMember ?? null,
  );

  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [destinations, setDestinations] = useState<DestinationRow[]>([]);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState("");

  const [planId, setPlanId] = useState("");
  const [destinationId, setDestinationId] = useState("");
  const [externalReference, setExternalReference] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState("");
  const [fileError, setFileError] = useState("");

  // Payment intent state (idempotency + retry)
  const [locked, setLocked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [recordedPayment, setRecordedPayment] = useState<PaymentRow | null>(
    null,
  );
  const [latestTerm, setLatestTerm] = useState<MembershipTermRow | null>(null);
  const [receiptUrl, setReceiptUrl] = useState("");
  const [receiptError, setReceiptError] = useState("");

  const submitLockRef = useRef(false);
  const intentRef = useRef<{
    key: string;
    proofAssetId?: string;
    body?: Record<string, unknown>;
  }>({ key: crypto.randomUUID() });

  const loadDirectory = useCallback(
    async (after: string | null = null, append = false, signal?: AbortSignal) => {
      setMembersLoading(true);
      try {
        const page = await fetchPage<MemberRow>(`/gyms/${gym.id}/members`, {
          after,
          limit: 50,
          signal,
        });
        if (signal?.aborted) return;
        setMembers((prev) => {
          const base = append ? [...prev, ...page.items] : page.items;
          if (initialMember && !base.some((m) => idOf(m) === idOf(initialMember))) {
            return [initialMember, ...base];
          }
          return base;
        });
        setMembersNextCursor(page.nextCursor);
      } catch {
        // Error surfaced in meta or member list
      } finally {
        if (!signal?.aborted) setMembersLoading(false);
      }
    },
    [gym.id, initialMember],
  );

  const loadMeta = useCallback(
    async (signal?: AbortSignal) => {
      setMetaLoading(true);
      setMetaError("");
      try {
        const [p, d] = await Promise.all([
          allRows<PlanRow>(`/gyms/${gym.id}/plans`, signal),
          allRows<DestinationRow>(`/gyms/${gym.id}/payment-destinations`, signal),
        ]);
        if (signal?.aborted) return;
        setPlans(p.filter((x) => x.active !== false));
        setDestinations(d.filter((x) => x.active !== false));
      } catch (e) {
        if (!signal?.aborted) setMetaError(errorText(e));
      } finally {
        if (!signal?.aborted) setMetaLoading(false);
      }
    },
    [gym.id],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadDirectory(null, false, controller.signal);
    void loadMeta(controller.signal);
    return () => {
      controller.abort();
      setPaymentDirty(false);
    };
  }, [loadDirectory, loadMeta, setPaymentDirty]);

  useEffect(() => {
    if (!proofFile) {
      setProofPreview("");
      return;
    }
    const url = URL.createObjectURL(proofFile);
    setProofPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [proofFile]);

  useEffect(() => {
    return () => {
      if (receiptUrl.startsWith("blob:")) URL.revokeObjectURL(receiptUrl);
    };
  }, [receiptUrl]);

  // Track unsaved / in-progress payment so gym switch prompts the cashier.
  useEffect(() => {
    const dirty =
      !recordedPayment &&
      Boolean(
        selectedMember ||
          planId ||
          destinationId ||
          externalReference.trim() ||
          proofFile ||
          locked,
      );
    setPaymentDirty(dirty);
  }, [
    selectedMember,
    planId,
    destinationId,
    externalReference,
    proofFile,
    locked,
    recordedPayment,
    setPaymentDirty,
  ]);

  function resetPaymentIntent() {
    intentRef.current = { key: crypto.randomUUID() };
    setPlanId("");
    setDestinationId("");
    setExternalReference("");
    setProofFile(null);
    setFileError("");
    setLocked(false);
    setSubmitError("");
    setRecordedPayment(null);
    setLatestTerm(null);
    setReceiptUrl("");
    setReceiptError("");
  }

  function handleProofSelect(file?: File) {
    if (!file || locked) return;
    try {
      validateImage(file);
      setFileError("");
      setProofFile(file);
      intentRef.current.proofAssetId = undefined;
    } catch (e) {
      setFileError(errorText(e));
    }
  }

  const chosenPlan = plans.find((p) => idOf(p) === planId) ?? null;
  const chosenDest =
    destinations.find((d) => idOf(d) === destinationId) ?? null;
  const requiresProof = chosenDest?.type === "BANK_ACCOUNT";

  const canSubmit = Boolean(
    selectedMember &&
      chosenPlan &&
      chosenDest &&
      (!requiresProof || proofFile || intentRef.current.proofAssetId) &&
      !submitting,
  );

  async function submitPayment() {
    if (!selectedMember || !chosenPlan || !chosenDest || submitLockRef.current) {
      return;
    }
    if (!navigator.onLine) {
      setSubmitError(
        "Connection required to record payments. Reconnect and retry.",
      );
      return;
    }
    submitLockRef.current = true;
    setSubmitting(true);
    setLocked(true);
    setSubmitError("");

    try {
      if (proofFile && !intentRef.current.proofAssetId) {
        const asset = await uploadProof(gym.id, proofFile);
        intentRef.current.proofAssetId = idOf(asset);
      }

      if (!intentRef.current.body) {
        intentRef.current.body = {
          memberGymUserId: idOf(selectedMember),
          planId: idOf(chosenPlan),
          destinationId: idOf(chosenDest),
          amountMinor: chosenPlan.priceMinor,
          ...(intentRef.current.proofAssetId
            ? { proofAssetId: intentRef.current.proofAssetId }
            : {}),
          ...(externalReference.trim()
            ? { externalReference: externalReference.trim() }
            : {}),
        };
      }

      const payment = await api.post<PaymentRow>(
        `/gyms/${gym.id}/payments`,
        intentRef.current.body,
        { headers: { "Idempotency-Key": intentRef.current.key } },
      );

      setRecordedPayment(payment);
      setPaymentDirty(false);

      // Fetch member's latest membership term to show updated membership dates.
      try {
        const terms = await allRows<MembershipTermRow>(
          `/gyms/${gym.id}/membership-terms?memberGymUserId=${encodeURIComponent(idOf(selectedMember))}`,
        );
        const matching =
          terms.find((t) => t.sourcePaymentId === idOf(payment)) ??
          terms[terms.length - 1] ??
          null;
        setLatestTerm(matching);
      } catch {
        // Non-fatal if term lookup fails
      }
    } catch (e) {
      setSubmitError(errorText(e));
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  async function viewReceipt(payment: PaymentRow) {
    setReceiptError("");
    if (payment.proofUrl) {
      setReceiptUrl(payment.proofUrl);
      return;
    }
    if (!payment.proofAssetId) return;
    try {
      const res = await binary(`/gyms/${gym.id}/media/${payment.proofAssetId}`);
      const blob = await res.blob();
      setReceiptUrl(URL.createObjectURL(blob));
    } catch (e) {
      setReceiptError(errorText(e));
    }
  }

  const filteredMembers = members.filter((m) =>
    `${labelOf(m)} ${m.memberNumber ?? ""}`
      .toLowerCase()
      .includes(memberSearch.trim().toLowerCase()),
  );

  if (recordedPayment) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16 }}
        className="space-y-5"
      >
        <section
          role="status"
          className="space-y-4 rounded-2xl border-2 border-emerald-500 bg-emerald-50 p-6 text-emerald-950"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-700" />
            <div className="space-y-1">
              <h1 className="text-xl font-bold">Payment recorded</h1>
              <p className="text-sm">
                {selectedMember ? labelOf(selectedMember) : "Member"}
                {selectedMember?.memberNumber
                  ? ` (#${selectedMember.memberNumber})`
                  : ""}
              </p>
            </div>
          </div>

          <dl className="grid gap-3 rounded-xl bg-white/80 p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase text-slate-500">
                Amount
              </dt>
              <dd className="text-lg font-bold text-slate-900">
                {money(recordedPayment.amountMinor, recordedPayment.currency)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-slate-500">
                Status
              </dt>
              <dd className="mt-0.5">
                <Badge tone="success">{recordedPayment.status}</Badge>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-slate-500">
                Plan
              </dt>
              <dd className="font-semibold text-slate-900">
                {recordedPayment.planSnapshot?.name ?? chosenPlan?.name ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-slate-500">
                Destination
              </dt>
              <dd className="font-semibold text-slate-900">
                {recordedPayment.destinationSnapshot?.label ??
                  chosenDest?.label ??
                  "—"}
                {recordedPayment.destinationSnapshot?.maskedReference
                  ? ` (${recordedPayment.destinationSnapshot.maskedReference})`
                  : ""}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-slate-500">
                Recorded at
              </dt>
              <dd className="font-semibold text-slate-900">
                {dateLabel(recordedPayment.receivedAt, zone)}
              </dd>
            </div>
            {latestTerm && (
              <div>
                <dt className="text-xs font-semibold uppercase text-slate-500">
                  Membership term dates
                </dt>
                <dd className="font-semibold text-slate-900">
                  {dateLabel(latestTerm.startAt, zone)} →{" "}
                  {dateLabel(latestTerm.endAt, zone)}
                </dd>
              </div>
            )}
          </dl>

          <ErrorBox error={receiptError} />

          <div className="flex flex-wrap gap-3">
            {(recordedPayment.proofUrl || recordedPayment.proofAssetId) && (
              <button
                type="button"
                onClick={() => void viewReceipt(recordedPayment)}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-emerald-700 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-100"
              >
                <Eye className="h-4 w-4" />
                View receipt
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedMember(null);
                resetPaymentIntent();
              }}
              className="gym-primary-btn inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
            >
              <CreditCard className="h-4 w-4" />
              Record another payment
            </button>
          </div>
        </section>

        {receiptUrl && (
          <Modal
            title="Payment proof receipt"
            onClose={() => setReceiptUrl("")}
          >
            <img
              src={receiptUrl}
              alt="Authenticated payment proof"
              className="max-h-[70dvh] w-full rounded-xl object-contain"
            />
          </Modal>
        )}
      </motion.div>
    );
  }

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">Record payment</h1>
        <p className="text-sm opacity-80">
          Select a member, plan, and destination. Bank transfers require proof.
        </p>
      </header>

      <ErrorBox error={metaError} retry={() => void loadMeta()} />

      {/* Persistent chosen member banner */}
      {selectedMember ? (
        <div className="gym-secondary-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-300 p-4">
          <div className="flex items-center gap-3">
            <span className="gym-primary-btn inline-flex h-10 w-10 items-center justify-center rounded-xl">
              <UserCheck className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-bold uppercase tracking-wide opacity-75">
                Selected member
              </p>
              <p className="text-base font-bold">{labelOf(selectedMember)}</p>
              <p className="text-xs opacity-80">
                {selectedMember.memberNumber
                  ? `#${selectedMember.memberNumber}`
                  : "Member"}
                {selectedMember.membership?.endAt
                  ? ` · Current expiry ${dateLabel(selectedMember.membership.endAt, zone)}`
                  : " · No active term"}
              </p>
            </div>
          </div>
          {!locked && (
            <button
              type="button"
              onClick={() => setSelectedMember(null)}
              className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50"
            >
              Change member
            </button>
          )}
        </div>
      ) : (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <Field
            label="Step 1 · Choose member"
            hint={`Searching ${members.length} loaded member${members.length === 1 ? "" : "s"}${membersNextCursor ? " (load more below)" : ""}.`}
          >
            <input
              type="search"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="Search by name or member number…"
              className={inputClassName}
            />
          </Field>
          {membersLoading && members.length === 0 ? (
            <Empty text="Loading members…" />
          ) : filteredMembers.length === 0 ? (
            <Empty text="No matching members. Invited members must redeem their invitation before payment." />
          ) : (
            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {filteredMembers.map((m) => (
                <button
                  key={idOf(m)}
                  type="button"
                  onClick={() => setSelectedMember(m)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left hover:bg-slate-50"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{labelOf(m)}</p>
                    <p className="text-xs text-slate-600">
                      {m.memberNumber ? `#${m.memberNumber}` : "Member"}
                    </p>
                  </div>
                  <Badge tone={m.membership?.active ? "success" : "neutral"}>
                    {m.membership?.active ? "Active" : "Inactive"}
                  </Badge>
                </button>
              ))}
            </div>
          )}
          {membersNextCursor && (
            <button
              type="button"
              disabled={membersLoading}
              onClick={() => void loadDirectory(membersNextCursor, true)}
              className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800"
            >
              {membersLoading ? "Loading…" : "Load more members"}
            </button>
          )}
        </section>
      )}

      {selectedMember && (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <fieldset disabled={locked || metaLoading} className="space-y-4">
            <Field label="Membership plan">
              <select
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
                className={inputClassName}
              >
                <option value="">Choose a plan</option>
                {plans.map((p) => (
                  <option key={idOf(p)} value={idOf(p)}>
                    {p.name} · {money(p.priceMinor, p.currency)} (
                    {p.durationCount} {p.durationUnit.toLowerCase()})
                  </option>
                ))}
              </select>
            </Field>

            {chosenPlan && (
              <div className="rounded-xl bg-slate-50 px-4 py-3">
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Exact plan amount
                </p>
                <p className="text-2xl font-bold text-slate-900">
                  {money(chosenPlan.priceMinor, chosenPlan.currency)}
                </p>
              </div>
            )}

            <Field label="Payment destination">
              <select
                value={destinationId}
                onChange={(e) => setDestinationId(e.target.value)}
                className={inputClassName}
              >
                <option value="">Choose destination</option>
                {destinations.map((d) => (
                  <option key={idOf(d)} value={idOf(d)}>
                    {d.label}
                    {d.bankName ? ` · ${d.bankName}` : ""}
                    {d.maskedReference ? ` (${d.maskedReference})` : ""}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="External reference (optional)">
              <input
                type="text"
                maxLength={100}
                value={externalReference}
                onChange={(e) => setExternalReference(e.target.value)}
                placeholder="Receipt or transfer reference"
                className={inputClassName}
              />
            </Field>

            <div className="space-y-3 rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  {requiresProof
                    ? "Bank proof image (required)"
                    : "Payment proof image (optional)"}
                </p>
                <Badge tone={requiresProof ? "warning" : "neutral"}>
                  PNG / JPEG / WebP · max 5 MiB
                </Badge>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50">
                  <FileImage className="h-4 w-4" />
                  Choose from gallery
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      handleProofSelect(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                    className="sr-only"
                  />
                </label>

                <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50">
                  <Camera className="h-4 w-4" />
                  Take proof photo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    capture="environment"
                    onChange={(e) => {
                      handleProofSelect(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                    className="sr-only"
                  />
                </label>
              </div>

              <ErrorBox error={fileError} />

              {proofPreview && (
                <img
                  src={proofPreview}
                  alt="Selected payment proof preview"
                  className="max-h-56 w-full rounded-xl border border-slate-200 object-contain bg-slate-50"
                />
              )}
            </div>
          </fieldset>

          {chosenPlan && chosenDest && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Payment summary
              </p>
              <div className="grid gap-1 sm:grid-cols-2">
                <p>
                  <span className="text-slate-600">Member:</span>{" "}
                  <strong>{labelOf(selectedMember)}</strong>
                </p>
                <p>
                  <span className="text-slate-600">Plan:</span>{" "}
                  <strong>{chosenPlan.name}</strong>
                </p>
                <p>
                  <span className="text-slate-600">Amount:</span>{" "}
                  <strong>
                    {money(chosenPlan.priceMinor, chosenPlan.currency)}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-600">Destination:</span>{" "}
                  <strong>
                    {chosenDest.label}
                    {chosenDest.maskedReference
                      ? ` (${chosenDest.maskedReference})`
                      : ""}
                  </strong>
                </p>
              </div>
            </div>
          )}

          {locked && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <p className="font-semibold">
                  Submission locked for safe retry
                </p>
                <p>
                  Retrying keeps the same idempotency key and uploaded proof so
                  a duplicate charge is never created.
                </p>
              </div>
            </div>
          )}

          <ErrorBox error={submitError} />

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => void submitPayment()}
              className="gym-primary-btn inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CreditCard className="h-5 w-5" />
              {submitting
                ? "Recording payment…"
                : locked
                  ? "Retry same payment"
                  : "Record payment"}
            </button>

            {locked && !submitting && (
              <button
                type="button"
                onClick={resetPaymentIntent}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                <RotateCcw className="h-4 w-4" />
                Start new intent
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
