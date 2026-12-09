import { useCallback, useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  QrCode,
  RotateCcw,
  UserCheck,
  XCircle,
} from "lucide-react";
import { ApiClientError } from "@gym/shared";
import { api, errorText, fetchPage } from "./api";
import {
  dateLabel,
  idOf,
  labelOf,
  type AttendanceRow,
  type CashierGym,
  type MemberRow,
} from "./domain";
import { useCashierStore } from "./store";
import { Badge, Empty, ErrorBox, Field, inputClassName } from "./ui";

interface CheckInOutcome {
  kind: "recorded" | "duplicate" | "error";
  title: string;
  detail: string;
  record?: AttendanceRow;
  subjectLabel?: string;
}

export function CheckInScreen({ gym }: { gym: CashierGym }) {
  const zone = gym.timezone || "UTC";
  const setCameraStopHandler = useCashierStore((s) => s.setCameraStopHandler);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraDenied, setCameraDenied] = useState(false);
  const [pending, setPending] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [outcome, setOutcome] = useState<CheckInOutcome | null>(null);

  // Manual member check-in state
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [membersNextCursor, setMembersNextCursor] = useState<string | null>(null);
  const [membersLoading, setMembersLoading] = useState(true);
  const [membersError, setMembersError] = useState("");
  const [memberSearch, setMemberSearch] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [confirmManual, setConfirmManual] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const scanLockRef = useRef(false);
  const aliveRef = useRef(true);
  const generationRef = useRef(0);

  const stopCamera = useCallback(() => {
    generationRef.current += 1;
    controlsRef.current?.stop();
    controlsRef.current = null;
    const stream = videoRef.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((t) => t.stop());
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    setCameraStopHandler(stopCamera);
    return () => {
      aliveRef.current = false;
      stopCamera();
      setCameraStopHandler(null);
    };
  }, [setCameraStopHandler, stopCamera]);

  // Reset state when gym changes.
  useEffect(() => {
    stopCamera();
    setOutcome(null);
    setTokenInput("");
    setSelectedMemberId("");
    setConfirmManual(false);
    setMemberSearch("");
  }, [gym.id, stopCamera]);

  // Load gym members for manual check-in.
  const loadMembers = useCallback(
    async (after: string | null = null, append = false, signal?: AbortSignal) => {
      setMembersLoading(true);
      setMembersError("");
      try {
        const page = await fetchPage<MemberRow>(`/gyms/${gym.id}/members`, {
          after,
          limit: 50,
          signal,
        });
        if (signal?.aborted || !aliveRef.current) return;
        setMembers((prev) => (append ? [...prev, ...page.items] : page.items));
        setMembersNextCursor(page.nextCursor);
      } catch (e) {
        if (signal?.aborted || !aliveRef.current) return;
        setMembersError(errorText(e));
      } finally {
        if (!signal?.aborted && aliveRef.current) {
          setMembersLoading(false);
        }
      }
    },
    [gym.id],
  );

  useEffect(() => {
    const controller = new AbortController();
    setMembers([]);
    setMembersNextCursor(null);
    void loadMembers(null, false, controller.signal);
    return () => controller.abort();
  }, [loadMembers]);

  const submitCheckIn = useCallback(
    async (
      body: { qrToken: string } | { subjectGymUserId: string; subjectType: "MEMBER" },
      subjectLabel?: string,
    ) => {
      if (scanLockRef.current) return;
      scanLockRef.current = true;
      stopCamera();
      setPending(true);
      setOutcome(null);
      const requestStartedAt = Date.now();

      try {
        if (!navigator.onLine) {
          throw new Error("Connection required for check-in. Reconnect and try again.");
        }
        const record = await api.post<AttendanceRow>(
          `/gyms/${gym.id}/attendance`,
          body,
        );
        if (!aliveRef.current) return;
        const checkedInMs = new Date(record.checkedInAt).getTime();
        const isExistingDuplicate =
          Number.isFinite(checkedInMs) && checkedInMs < requestStartedAt - 2500;

        setTokenInput("");
        setConfirmManual(false);
        setOutcome({
          kind: isExistingDuplicate ? "duplicate" : "recorded",
          title: isExistingDuplicate
            ? "Already checked in today"
            : "Check-in recorded",
          detail: isExistingDuplicate
            ? `An earlier ${record.subjectType.toLowerCase()} check-in already exists for today. No second record was created.`
            : `${record.subjectType === "TRAINER" ? "Trainer" : "Member"} check-in confirmed.`,
          record,
          subjectLabel,
        });
      } catch (e) {
        if (!aliveRef.current) return;
        let title = "Check-in could not be recorded";
        if (e instanceof ApiClientError) {
          if (e.code === "INVALID_TOKEN") title = "Invalid or expired QR pass";
          else if (e.code === "QR_SCOPE_INVALID") title = "Wrong gym or QR pass";
          else if (e.code === "MEMBERSHIP_INACTIVE") title = "Membership inactive";
          else if (e.code === "SUBJECT_NOT_FOUND") title = "Person not active at this gym";
        } else if (!navigator.onLine) {
          title = "Offline — connection required";
        }
        setOutcome({
          kind: "error",
          title,
          detail: errorText(e),
          subjectLabel,
        });
      } finally {
        if (aliveRef.current) {
          setPending(false);
        }
        setTimeout(() => {
          scanLockRef.current = false;
        }, 800);
      }
    },
    [gym.id, stopCamera],
  );

  async function startCamera() {
    setOutcome(null);
    setCameraDenied(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraDenied(true);
      setOutcome({
        kind: "error",
        title: "Camera unavailable",
        detail:
          "Camera access requires HTTPS or localhost. Use manual member check-in or paste a QR token below.",
      });
      return;
    }

    setCameraActive(true);
    const gen = ++generationRef.current;

    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      if (!aliveRef.current || gen !== generationRef.current) return;
      const reader = new BrowserQRCodeReader();
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } }, audio: false },
        videoRef.current!,
        (result) => {
          if (result && aliveRef.current && gen === generationRef.current) {
            void submitCheckIn({ qrToken: result.getText() });
          }
        },
      );
      if (!aliveRef.current || gen !== generationRef.current) {
        controls.stop();
      } else {
        controlsRef.current = controls;
      }
    } catch (e) {
      stopCamera();
      const denied =
        e instanceof DOMException &&
        (e.name === "NotAllowedError" || e.name === "PermissionDeniedError");
      if (denied) {
        setCameraDenied(true);
      }
      setOutcome({
        kind: "error",
        title: denied ? "Camera permission denied" : "Could not start camera",
        detail: denied
          ? "Allow camera access in your browser settings, or use manual member check-in below."
          : errorText(e),
      });
    }
  }

  const filteredMembers = members.filter((m) =>
    `${labelOf(m)} ${m.memberNumber ?? ""}`
      .toLowerCase()
      .includes(memberSearch.trim().toLowerCase()),
  );
  const selectedMember = members.find((m) => idOf(m) === selectedMemberId) ?? null;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">Check-in</h1>
        <p className="text-sm opacity-80">
          Scan a member or trainer QR pass, or check in a member manually.
        </p>
      </header>

      {outcome && (
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
          role={outcome.kind === "error" ? "alert" : "status"}
          className={`rounded-2xl border-2 p-5 shadow-sm ${
            outcome.kind === "recorded"
              ? "border-emerald-500 bg-emerald-50 text-emerald-950"
              : outcome.kind === "duplicate"
                ? "border-amber-500 bg-amber-50 text-amber-950"
                : "border-red-500 bg-red-50 text-red-950"
          }`}
        >
          <div className="flex items-start gap-3">
            {outcome.kind === "recorded" ? (
              <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-700" />
            ) : outcome.kind === "duplicate" ? (
              <AlertTriangle className="mt-0.5 h-7 w-7 shrink-0 text-amber-700" />
            ) : (
              <XCircle className="mt-0.5 h-7 w-7 shrink-0 text-red-700" />
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold">{outcome.title}</h2>
                {outcome.record && (
                  <Badge tone={outcome.kind === "recorded" ? "success" : "warning"}>
                    {outcome.record.subjectType} · {outcome.record.method}
                  </Badge>
                )}
              </div>
              {outcome.subjectLabel && (
                <p className="text-sm font-semibold">{outcome.subjectLabel}</p>
              )}
              <p className="text-sm">{outcome.detail}</p>
              {outcome.record && (
                <dl className="grid grid-cols-1 gap-1 pt-1 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-semibold uppercase opacity-75">
                      {outcome.kind === "duplicate"
                        ? "Original check-in time"
                        : "Checked in at"}
                    </dt>
                    <dd className="font-semibold">
                      {dateLabel(outcome.record.checkedInAt, zone)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase opacity-75">
                      Gym local date
                    </dt>
                    <dd className="font-semibold">{outcome.record.localDate}</dd>
                  </div>
                </dl>
              )}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="gym-primary-btn inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-bold sm:w-auto"
                >
                  <RotateCcw className="h-5 w-5" />
                  Scan next
                </button>
              </div>
            </div>
          </div>
        </motion.section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <QrCode className="h-5 w-5" />
              QR Scanner
            </h2>
            <Badge>Member &amp; Trainer</Badge>
          </div>

          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-slate-900">
            <video
              ref={videoRef}
              muted
              playsInline
              aria-label="QR camera preview"
              className="h-full w-full object-cover"
            />
            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-slate-200">
                <Camera className="h-10 w-10 opacity-80" />
                <p className="text-sm font-semibold">
                  {pending
                    ? "Submitting check-in…"
                    : cameraDenied
                      ? "Camera permission denied — use manual check-in"
                      : "Camera is off"}
                </p>
                <p className="text-xs text-slate-400">
                  Start the camera when someone is ready to scan.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            {cameraActive ? (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-900 hover:bg-slate-50"
              >
                <CameraOff className="h-5 w-5" />
                Stop camera
              </button>
            ) : (
              <button
                type="button"
                disabled={pending}
                onClick={() => void startCamera()}
                className="gym-primary-btn inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-base font-semibold disabled:opacity-55"
              >
                <Camera className="h-5 w-5" />
                Start camera
              </button>
            )}
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-4">
            <Field label="Or paste QR token">
              <textarea
                rows={2}
                autoComplete="off"
                spellCheck={false}
                maxLength={2000}
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Paste scanned QR token as-is"
                className={`${inputClassName} min-h-16 font-mono text-sm`}
              />
            </Field>
            <button
              type="button"
              disabled={!tokenInput.trim() || pending}
              onClick={() =>
                void submitCheckIn({ qrToken: tokenInput.trim() })
              }
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? "Checking in…" : "Submit QR token"}
            </button>
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <UserCheck className="h-5 w-5" />
              Manual Member Check-in
            </h2>
            <Badge>MEMBER</Badge>
          </div>

          <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            Trainer manual lookup is not exposed to cashiers on the current API.
            Use the QR scanner above for trainer check-ins.
          </p>

          <Field
            label="Find member"
            hint={`Searching ${members.length} loaded member${members.length === 1 ? "" : "s"}${membersNextCursor ? " (load more below if needed)" : ""}.`}
          >
            <input
              type="search"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="Search by name or member number"
              className={inputClassName}
            />
          </Field>

          <ErrorBox error={membersError} retry={() => void loadMembers()} />

          {membersLoading && members.length === 0 ? (
            <Empty text="Loading members…" />
          ) : filteredMembers.length === 0 ? (
            <Empty text="No matching members in loaded results." />
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {filteredMembers.map((m) => {
                const mId = idOf(m);
                const isSelected = mId === selectedMemberId;
                return (
                  <button
                    key={mId}
                    type="button"
                    onClick={() => {
                      setSelectedMemberId(mId);
                      setConfirmManual(true);
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? "border-slate-900 bg-slate-100"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">
                        {labelOf(m)}
                      </p>
                      <p className="text-xs text-slate-600">
                        {m.memberNumber ? `#${m.memberNumber}` : "Member"} ·{" "}
                        {m.membership?.active ? "Active pass" : "No active pass"}
                      </p>
                    </div>
                    <Badge tone={m.membership?.active ? "success" : "neutral"}>
                      MEMBER
                    </Badge>
                  </button>
                );
              })}
            </div>
          )}

          {membersNextCursor && (
            <button
              type="button"
              disabled={membersLoading}
              onClick={() => void loadMembers(membersNextCursor, true)}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-55"
            >
              {membersLoading ? "Loading…" : "Load more members"}
            </button>
          )}

          {confirmManual && selectedMember && (
            <div className="space-y-3 rounded-2xl border border-slate-300 bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Confirm check-in
                  </p>
                  <p className="text-base font-bold text-slate-900">
                    {labelOf(selectedMember)}
                  </p>
                  <p className="text-xs text-slate-600">
                    Type: MEMBER
                    {selectedMember.memberNumber
                      ? ` · #${selectedMember.memberNumber}`
                      : ""}
                  </p>
                </div>
                <Badge tone="accent">MEMBER</Badge>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmManual(false)}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    void submitCheckIn(
                      {
                        subjectGymUserId: idOf(selectedMember),
                        subjectType: "MEMBER",
                      },
                      labelOf(selectedMember),
                    )
                  }
                  className="gym-primary-btn min-h-11 rounded-xl px-3 text-sm font-semibold disabled:opacity-55"
                >
                  {pending ? "Checking in…" : "Confirm check-in"}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
