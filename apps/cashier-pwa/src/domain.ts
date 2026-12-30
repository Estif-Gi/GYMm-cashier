import { DateTime } from "luxon";
import type { Gym, GymTheme } from "@gym/shared";

export type CashierGym = Gym & { reminderLeadDays?: number };

export interface GymAffiliation {
  id: string;
  gymId: string;
  userId: string;
  roles: string[];
  status: "ACTIVE" | "INACTIVE";
  memberNumber?: string;
  joinedAt?: string;
}

export interface BootstrapResponse {
  gym: CashierGym;
  access: GymAffiliation;
  membership: {
    active: boolean;
    status?: string;
    currentTermId?: string | null;
    endAt?: string | null;
  };
}

export interface MemberRow {
  id: string;
  gymId: string;
  userId: string;
  roles: string[];
  status: "ACTIVE" | "INACTIVE";
  memberNumber?: string;
  joinedAt?: string;
  profile: {
    displayName: string;
    phone?: string;
  } | null;
  membership?: {
    active: boolean;
    status: string;
    currentTermId?: string | null;
    endAt?: string | null;
  };
}

export interface PlanRow {
  id?: string;
  _id?: string;
  name: string;
  description?: string;
  priceMinor: number;
  currency: string;
  durationUnit: string;
  durationCount: number;
  visibility?: string;
  active?: boolean;
}

export interface DestinationRow {
  id?: string;
  _id?: string;
  type: "CASH" | "BANK_ACCOUNT" | string;
  label: string;
  bankName?: string;
  maskedReference?: string;
  active?: boolean;
}

export interface PaymentRow {
  id?: string;
  _id?: string;
  gymId: string;
  memberGymUserId: string;
  planSnapshot?: {
    id: string;
    name: string;
    priceMinor: number;
    currency: string;
    durationUnit: string;
    durationCount: number;
  };
  destinationSnapshot?: {
    type: string;
    label: string;
    bankName?: string;
    maskedReference?: string;
  };
  amountMinor: number;
  currency: string;
  proofAssetId?: string;
  proofUrl?: string;
  externalReference?: string;
  receivedAt: string;
  status: string;
}

export interface MembershipTermRow {
  id?: string;
  _id?: string;
  startAt: string;
  endAt: string;
  sourcePaymentId?: string;
  canceledAt?: string | null;
}

export interface AttendanceRow {
  id?: string;
  _id?: string;
  gymId: string;
  subjectGymUserId: string;
  subjectType: "MEMBER" | "TRAINER";
  localDate: string;
  checkedInAt: string;
  method: "QR" | "MANUAL" | string;
}

export interface SessionRow {
  id?: string;
  _id?: string;
  title: string;
  description?: string;
  startsAt: string;
  endsAt: string;
  sectionId?: string;
  trainerGymUserIds?: string[];
  maxParticipants?: number;
  bookedCount?: number;
  status: string;
}

export interface SectionRow {
  id?: string;
  _id?: string;
  name: string;
  description?: string;
  status: string;
}

export interface InviteResponse {
  status: string;
  invitationId: string;
  invitationQrCode: string;
  expiresAt: string;
}

export type Row = { id?: string; _id?: unknown; [key: string]: unknown };

export const idOf = (r: { id?: string; _id?: unknown } | null | undefined): string =>
  r ? String(r.id ?? r._id ?? "") : "";

export const labelOf = (r: {
  profile?: { displayName?: string } | null;
  name?: string;
  title?: string;
  label?: string;
  memberNumber?: string;
  id?: string;
  _id?: unknown;
}): string =>
  r.profile?.displayName ??
  r.name ??
  r.title ??
  r.label ??
  r.memberNumber ??
  idOf(r);

export const defaultTheme: GymTheme = {
  primary: "#173e35",
  secondary: "#e3ece8",
  accent: "#d6ed99",
  background: "#f4f6f5",
};

/** Compute high-contrast foreground (#000000 or #ffffff) for a hex background. */
export function ink(hex: string): string {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const c = clean.match(/.{2}/g)?.map((v) => parseInt(v, 16) / 255) ?? [1, 1, 1];
  const l = c
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
  return l > 0.179 ? "#000000" : "#ffffff";
}

export function themeVars(t: GymTheme): Record<string, string> {
  return Object.fromEntries(
    Object.entries(t).flatMap(([k, v]) => [
      [`--${k}`, v],
      [`--on-${k}`, ink(v)],
    ]),
  );
}

/** Format integer amount using the API's currency without decimals. */
export function money(amountMinor: number, currency = "ETB"): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amountMinor);
  } catch {
    return `${Math.round(amountMinor)} ${currency}`;
  }
}

export function dateLabel(iso?: string | null, zone = "UTC"): string {
  if (!iso) return "—";
  const dt = DateTime.fromISO(iso).setZone(zone);
  return dt.isValid ? dt.toFormat("dd LLL yyyy, HH:mm") : "—";
}

export function timeRangeLabel(
  startIso: string,
  endIso: string,
  zone = "UTC",
): string {
  const start = DateTime.fromISO(startIso).setZone(zone);
  const end = DateTime.fromISO(endIso).setZone(zone);
  if (!start.isValid || !end.isValid) return "—";
  if (start.hasSame(end, "day")) {
    return `${start.toFormat("ccc, dd LLL · HH:mm")} – ${end.toFormat("HH:mm")}`;
  }
  return `${start.toFormat("dd LLL HH:mm")} – ${end.toFormat("dd LLL HH:mm")}`;
}

export function dayGroupKey(iso: string, zone = "UTC"): string {
  const dt = DateTime.fromISO(iso).setZone(zone);
  return dt.isValid ? dt.toFormat("yyyy-MM-dd") : "unknown";
}

export function dayGroupTitle(iso: string, zone = "UTC"): string {
  const dt = DateTime.fromISO(iso).setZone(zone);
  if (!dt.isValid) return "Schedule";
  const now = DateTime.now().setZone(zone);
  if (dt.hasSame(now, "day")) return `Today · ${dt.toFormat("dd LLL")}`;
  if (dt.hasSame(now.plus({ days: 1 }), "day"))
    return `Tomorrow · ${dt.toFormat("dd LLL")}`;
  return dt.toFormat("cccc, dd LLL yyyy");
}

const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const ALLOWED_PROOF_TYPES = ["image/png", "image/jpeg", "image/webp"];

export function validateImage(file: File): void {
  if (!ALLOWED_PROOF_TYPES.includes(file.type)) {
    throw new Error("Choose a PNG, JPEG, or WebP image.");
  }
  if (file.size > MAX_PROOF_BYTES) {
    throw new Error("The image must be 5 MiB or smaller.");
  }
}
