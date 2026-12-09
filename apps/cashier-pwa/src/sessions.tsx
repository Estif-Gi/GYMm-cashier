import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Layers, Users } from "lucide-react";
import { allRows, errorText } from "./api";
import {
  dayGroupKey,
  dayGroupTitle,
  idOf,
  timeRangeLabel,
  type CashierGym,
  type SectionRow,
  type SessionRow,
} from "./domain";
import { Badge, Empty, ErrorBox } from "./ui";

export function SessionsScreen({ gym }: { gym: CashierGym }) {
  const zone = gym.timezone || "UTC";
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError("");
      try {
        const [sess, secs] = await Promise.all([
          allRows<SessionRow>(`/gyms/${gym.id}/sessions`, signal),
          allRows<SectionRow>(`/gyms/${gym.id}/sections`, signal),
        ]);
        if (signal?.aborted) return;
        setSessions(
          [...sess].sort((a, b) =>
            String(a.startsAt).localeCompare(String(b.startsAt)),
          ),
        );
        setSections(secs);
      } catch (e) {
        if (!signal?.aborted) setError(errorText(e));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [gym.id],
  );

  useEffect(() => {
    const controller = new AbortController();
    setSessions([]);
    setSections([]);
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const sectionMap = new Map(sections.map((s) => [idOf(s), s.name]));

  const grouped = new Map<string, { title: string; items: SessionRow[] }>();
  for (const s of sessions) {
    const key = dayGroupKey(s.startsAt, zone);
    const entry = grouped.get(key) ?? {
      title: dayGroupTitle(s.startsAt, zone),
      items: [],
    };
    entry.items.push(s);
    grouped.set(key, entry);
  }

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold">Sessions</h1>
          <Badge>{zone}</Badge>
        </div>
        <p className="text-sm opacity-80">
          Read-only gym schedule shown in gym-local time.
        </p>
      </header>

      <ErrorBox error={error} retry={() => void load()} />

      {loading ? (
        <Empty text="Loading sessions…" />
      ) : sessions.length === 0 ? (
        <Empty text="No sessions scheduled for this gym." />
      ) : (
        <div className="space-y-6">
          {[...grouped.entries()].map(([key, group]) => (
            <section key={key} className="space-y-3">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide opacity-80">
                <CalendarDays className="h-4 w-4" />
                {group.title}
              </h2>
              <div className="space-y-3">
                {group.items.map((s) => {
                  const sectionName = s.sectionId
                    ? sectionMap.get(s.sectionId)
                    : undefined;
                  const trainerCount = s.trainerGymUserIds?.length ?? 0;
                  const statusTone =
                    s.status === "PUBLISHED"
                      ? "success"
                      : s.status === "CANCELED"
                        ? "danger"
                        : "neutral";
                  return (
                    <article
                      key={idOf(s)}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <h3 className="text-base font-bold text-slate-900">
                            {s.title}
                          </h3>
                          <p className="text-sm font-medium text-slate-700">
                            {timeRangeLabel(s.startsAt, s.endsAt, zone)}
                          </p>
                        </div>
                        <Badge tone={statusTone}>{s.status}</Badge>
                      </div>

                      {s.description && (
                        <p className="mt-2 text-sm text-slate-600">
                          {s.description}
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600">
                        {sectionName && (
                          <span className="inline-flex items-center gap-1">
                            <Layers className="h-3.5 w-3.5" />
                            {sectionName}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          {trainerCount === 0
                            ? "No trainer assigned"
                            : `${trainerCount} trainer${trainerCount === 1 ? "" : "s"} assigned`}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
