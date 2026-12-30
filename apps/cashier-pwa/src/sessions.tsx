import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import listPlugin from "@fullcalendar/list";
import interactionPlugin from "@fullcalendar/interaction";
import luxonPlugin from "@fullcalendar/luxon3";
import type {
  DatesSetArg,
  EventClickArg,
  EventContentArg,
} from "@fullcalendar/core";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  Users,
} from "lucide-react";
import { allRows, auth, errorText } from "./api";
import { subscribeCache } from "./cache";
import {
  dateLabel,
  idOf,
  type CashierGym,
  type SectionRow,
  type SessionRow,
} from "./domain";
import { Badge, Empty, ErrorBox, Modal } from "./ui";

type CalendarView = "dayGridMonth" | "timeGridWeek" | "timeGridDay" | "listWeek";

const VIEW_OPTIONS: { id: CalendarView; label: string }[] = [
  { id: "dayGridMonth", label: "Month" },
  { id: "timeGridWeek", label: "Week" },
  { id: "timeGridDay", label: "Day" },
  { id: "listWeek", label: "Agenda" },
];

function statusStyle(status?: string) {
  if (status === "PUBLISHED") {
    return {
      className: "fc-session-published",
      label: "Published",
      dotClass: "bg-emerald-500",
      badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    };
  }
  if (status === "CANCELED") {
    return {
      className: "fc-session-canceled",
      label: "Canceled",
      dotClass: "bg-rose-500",
      badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
    };
  }
  return {
    className: "fc-session-draft",
    label: "Draft",
    dotClass: "bg-amber-500",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  };
}

export function SessionsScreen({ gym }: { gym: CashierGym }) {
  const zone = gym.timezone || "Africa/Addis_Ababa";
  const calendarRef = useRef<FullCalendar>(null);

  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState<CalendarView>(() =>
    typeof window !== "undefined" && window.innerWidth < 768
      ? "listWeek"
      : "timeGridWeek",
  );
  const [dateTitle, setDateTitle] = useState("");
  const [selected, setSelected] = useState<SessionRow | null>(null);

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
    setSelected(null);
    void load(controller.signal);
    const uid = auth.getState().user?.id ?? "anon";
    const unsubSessions = subscribeCache(`${uid}:/gyms/${gym.id}/sessions`, () => {
      void load();
    });
    const unsubSections = subscribeCache(`${uid}:/gyms/${gym.id}/sections`, () => {
      void load();
    });
    return () => {
      controller.abort();
      unsubSessions();
      unsubSections();
    };
  }, [gym.id, load]);

  const sectionMap = useMemo(
    () => new Map(sections.map((s) => [idOf(s), s.name])),
    [sections],
  );

  const events = useMemo(
    () =>
      sessions.map((s) => {
        const meta = statusStyle(s.status);
        const sectionName = s.sectionId
          ? sectionMap.get(s.sectionId)
          : undefined;
        return {
          id: idOf(s),
          title: s.title,
          start: s.startsAt,
          end: s.endsAt,
          classNames: ["fc-gym-event", meta.className],
          extendedProps: {
            session: s,
            sectionName,
            statusMeta: meta,
          },
        };
      }),
    [sessions, sectionMap],
  );

  function changeView(nextView: CalendarView) {
    setView(nextView);
    calendarRef.current?.getApi().changeView(nextView);
  }

  function handleDatesSet(arg: DatesSetArg) {
    setDateTitle(arg.view.title);
    if (arg.view.type !== view) {
      setView(arg.view.type as CalendarView);
    }
  }

  function handleEventClick(arg: EventClickArg) {
    const s = arg.event.extendedProps.session as SessionRow | undefined;
    if (s) setSelected(s);
  }

  function renderEventContent(arg: EventContentArg) {
    const meta = arg.event.extendedProps.statusMeta as ReturnType<
      typeof statusStyle
    >;
    const sectionName = arg.event.extendedProps.sectionName as
      | string
      | undefined;
    return (
      <div className="flex min-w-0 flex-col gap-0.5 overflow-hidden px-1 py-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className={`h-2 w-2 shrink-0 rounded-full ${meta.dotClass}`} />
          <span className="truncate text-xs font-semibold leading-tight">
            {arg.event.title}
          </span>
        </div>
        {(arg.timeText || sectionName) && (
          <div className="flex items-center gap-1.5 truncate text-[11px] opacity-80">
            {arg.timeText && <span>{arg.timeText}</span>}
            {arg.timeText && sectionName && <span>·</span>}
            {sectionName && <span className="truncate">{sectionName}</span>}
          </div>
        )}
      </div>
    );
  }

  const selectedSection = selected?.sectionId
    ? sectionMap.get(selected.sectionId)
    : undefined;
  const selectedTrainerCount = selected?.trainerGymUserIds?.length ?? 0;
  const selectedMeta = statusStyle(selected?.status);

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold text-slate-900">Sessions</h1>
          <Badge>{zone}</Badge>
        </div>
        <p className="text-sm text-slate-600">
          Manage and view your gym&apos;s scheduled classes.
        </p>
      </header>

      <ErrorBox error={error} retry={() => void load()} />

      <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:p-4">
        {/* Calendar Toolbar */}
        <div className="mb-4 flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => calendarRef.current?.getApi().today()}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Today
            </button>
            <div className="inline-flex rounded-lg border border-slate-300 bg-white">
              <button
                type="button"
                aria-label="Previous"
                onClick={() => calendarRef.current?.getApi().prev()}
                className="min-h-10 rounded-l-lg border-r border-slate-200 px-2.5 py-1.5 text-slate-700 hover:bg-slate-50"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next"
                onClick={() => calendarRef.current?.getApi().next()}
                className="min-h-10 rounded-r-lg px-2.5 py-1.5 text-slate-700 hover:bg-slate-50"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <h2 className="ml-1 text-base font-bold text-slate-900 sm:text-lg">
              {dateTitle || "Schedule"}
            </h2>
          </div>

          <div
            role="group"
            aria-label="Calendar view"
            className="grid w-full grid-cols-4 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:w-auto"
          >
            {VIEW_OPTIONS.map((opt) => {
              const active = view === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => changeView(opt.id)}
                  className={`min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                    active
                      ? "bg-orange-600 text-white shadow-xs"
                      : "text-slate-700 hover:bg-white/70"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Status legend */}
        <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Published
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Draft
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            Canceled
          </span>
        </div>

        {loading && sessions.length === 0 ? (
          <Empty text="Loading sessions…" />
        ) : (
          <>
            {!loading && sessions.length === 0 && (
              <div className="mb-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                No sessions scheduled for this gym yet.
              </div>
            )}
            <div className="gym-fc-wrapper overflow-x-hidden">
              <FullCalendar
                ref={calendarRef}
                plugins={[
                  dayGridPlugin,
                  timeGridPlugin,
                  listPlugin,
                  interactionPlugin,
                  luxonPlugin,
                ]}
                initialView={view}
                timeZone={zone}
                headerToolbar={false}
                events={events}
                datesSet={handleDatesSet}
                eventClick={handleEventClick}
                eventContent={renderEventContent}
                nowIndicator={true}
                dayMaxEvents={3}
                allDaySlot={false}
                slotMinTime="05:00:00"
                slotMaxTime="23:00:00"
                height="auto"
                noEventsContent="No sessions scheduled in this period."
              />
            </div>
          </>
        )}
      </section>

      {selected && (
        <Modal title={selected.title} onClose={() => setSelected(null)}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${selectedMeta.badgeClass}`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${selectedMeta.dotClass}`}
                />
                {selectedMeta.label}
              </span>
              <Badge>{selectedSection || "General class"}</Badge>
            </div>

            {selected.description && (
              <p className="text-sm text-slate-700">{selected.description}</p>
            )}

            <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm sm:grid-cols-2">
              <div className="flex items-start gap-2">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <dt className="text-xs font-semibold uppercase text-slate-500">
                    Start
                  </dt>
                  <dd className="font-medium text-slate-900">
                    {dateLabel(selected.startsAt, zone)}
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <dt className="text-xs font-semibold uppercase text-slate-500">
                    End
                  </dt>
                  <dd className="font-medium text-slate-900">
                    {dateLabel(selected.endsAt, zone)}
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Layers className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <dt className="text-xs font-semibold uppercase text-slate-500">
                    Category / Section
                  </dt>
                  <dd className="font-medium text-slate-900">
                    {selectedSection || "General class"}
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <dt className="text-xs font-semibold uppercase text-slate-500">
                    Instructor
                  </dt>
                  <dd className="font-medium text-slate-900">
                    {selectedTrainerCount === 0
                      ? "Unassigned"
                      : `${selectedTrainerCount} trainer${selectedTrainerCount === 1 ? "" : "s"} assigned`}
                  </dd>
                </div>
              </div>
              {selected.maxParticipants !== undefined && (
                <div className="flex items-start gap-2">
                  <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                  <div>
                    <dt className="text-xs font-semibold uppercase text-slate-500">
                      Max participants
                    </dt>
                    <dd className="font-medium text-slate-900">
                      {selected.maxParticipants}
                    </dd>
                  </div>
                </div>
              )}
              {selected.bookedCount !== undefined && (
                <div className="flex items-start gap-2">
                  <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                  <div>
                    <dt className="text-xs font-semibold uppercase text-slate-500">
                      Bookings
                    </dt>
                    <dd className="font-medium text-slate-900">
                      {selected.bookedCount}
                    </dd>
                  </div>
                </div>
              )}
            </dl>
          </div>
        </Modal>
      )}
    </div>
  );
}
