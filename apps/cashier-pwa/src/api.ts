import {
  ApiClientError,
  createApiClient,
  createAuthStore,
  type CursorPage,
} from "@gym/shared";
import {
  clearAllCache,
  dedupeFetch,
  getCached,
  isPersistablePath,
} from "./cache";
import { validateImage } from "./domain";

export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || "/api/v1";

export const api = createApiClient({
  baseUrl: apiBaseUrl,
  onSessionExpired: () => {
    clearAllCache();
    auth.getState().clearSession();
  },
});

export const auth = createAuthStore({ apiClient: api });

const ERROR_MESSAGES: Record<string, string> = {
  INVITATION_ROLE_MISMATCH: "This invitation belongs to another app. Ask your owner for a cashier QR.",
  ALREADY_CHECKED_IN_TODAY: "Already checked in today. Please return on the next gym day.",
  INVALID_CREDENTIALS: "Incorrect phone number or password. Please check and try again.",
  INVALID_INVITATION:
    "This invitation token is invalid, already used, or expired.",
  DISPLAY_NAME_REQUIRED: "Enter your display name to create your account.",
  IDENTITY_VERIFICATION_FAILED:
    "An account already exists for this phone number, and the password did not match.",
  INVITER_REVOKED:
    "The staff member who sent this invitation is no longer active.",
  GYM_ACCESS_REACTIVATION_REQUIRED:
    "Your previous access to this gym was deactivated. Ask the gym owner to reactivate you.",
  INVALID_TOKEN:
    "Invalid or expired QR pass. Ask the person to generate a fresh QR code.",
  QR_SCOPE_INVALID:
    "Wrong gym or invalid QR pass type. Check that the right gym is selected.",
  MEMBERSHIP_INACTIVE:
    "Inactive membership. Record a membership payment before checking this member in.",
  SUBJECT_NOT_FOUND:
    "This person does not have an active affiliation at the selected gym.",
  GYM_ACCESS_DENIED:
    "Your cashier access to this gym is not active.",
  ROLE_REQUIRED:
    "You do not have permission for this action.",
  IDEMPOTENCY_CONFLICT:
    "A different payment was already submitted with this key. Start a fresh payment.",
  BANK_PROOF_REQUIRED:
    "A bank payment requires a proof image before recording.",
  PROOF_ACCESS_DENIED:
    "This proof image cannot be accessed or was uploaded by someone else.",
  PLAN_OR_DESTINATION_NOT_FOUND:
    "The selected plan or payment destination is no longer active.",
  AMOUNT_OR_CURRENCY_MISMATCH:
    "The plan amount or currency no longer matches the gym configuration. Refresh and try again.",
  PAYMENT_NOT_FOUND:
    "Payment record not found or not accessible to your account.",
  ORIGIN_DENIED:
    "This app origin is not allowed by the backend (ORIGIN_DENIED). Add this URL (e.g. http://localhost:4175 or http://localhost:5175) to ALLOWED_ORIGINS in the backend .env and restart the backend.",
};

export function errorText(e: unknown): string {
  if (!navigator.onLine) {
    return "You are offline. Reconnect and try again.";
  }
  if (e instanceof ApiClientError) {
    if (ERROR_MESSAGES[e.code]) {
      return ERROR_MESSAGES[e.code]!;
    }
    const issueText = e.issues
      ?.map((i) => `${i.path.join(".")}: ${i.message}`)
      .join(" · ");
    return issueText
      ? `${e.code.replaceAll("_", " ")} (${issueText})`
      : e.code.replaceAll("_", " ");
  }
  if (e instanceof TypeError && /fetch|network/i.test(e.message)) {
    return "Network error while contacting the gym server. Please try again.";
  }
  return e instanceof Error ? e.message : "Something went wrong. Please retry.";
}

export async function fetchPage<T>(
  path: string,
  options: { after?: string | null; limit?: number; signal?: AbortSignal } = {},
): Promise<CursorPage<T>> {
  return api.get<CursorPage<T>>(path, {
    query: {
      limit: options.limit ?? 100,
      after: options.after ?? undefined,
    },
    signal: options.signal,
    cache: "no-store",
  });
}

export async function allRows<T>(
  path: string,
  signal?: AbortSignal,
  options: { force?: boolean; ttlMs?: number } = {},
): Promise<T[]> {
  const userId = auth.getState().user?.id ?? "anon";
  const cacheKey = `${userId}:${path}`;
  const persist = isPersistablePath(path);
  const ttlMs = options.ttlMs ?? 60_000;

  if (!options.force) {
    const cached = getCached<T[]>(cacheKey, persist);
    if (cached && cached.status === "ready") {
      return cached.entry.data;
    }
  }

  return dedupeFetch<T[]>(
    cacheKey,
    async () => {
      const items: T[] = [];
      let after: string | null = null;
      do {
        const page: CursorPage<T> = await fetchPage<T>(path, {
          after,
          limit: 100,
          signal,
        });
        items.push(...page.items);
        after = page.nextCursor;
      } while (after);
      return items;
    },
    ttlMs,
    persist,
  );
}

export async function binary(
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  if (!navigator.onLine) {
    throw new Error("Reconnect to upload or view private images.");
  }
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const run = () =>
    fetch(`${apiBaseUrl.replace(/\/+$/, "")}${cleanPath}`, {
      ...options,
      credentials: "include",
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${api.getAccessToken()}`,
        "X-CSRF-Protection": "1",
        ...options.headers,
      },
    });
  let res = await run();
  if (res.status === 401) {
    await api.refreshAccessToken();
    res = await run();
  }
  if (!res.ok) {
    const payload = (await res.json().catch(() => ({
      error: `HTTP_${res.status}`,
    }))) as { error?: string };
    throw new ApiClientError(res.status, payload.error ?? `HTTP_${res.status}`);
  }
  return res;
}

export async function uploadProof(
  gymId: string,
  file: File,
): Promise<{ id?: string; _id?: string }> {
  validateImage(file);
  const path = `/gyms/${gymId}/media?category=PROOF`;
  const endpoint = `${apiBaseUrl.replace(/\/+$/, "")}${path}`;
  const res = await binary(path, {
    method: "POST",
    headers: { "Content-Type": file.type },
    body: file,
  });
  if (!res.headers.get("content-type")?.includes("application/json")) {
    throw new Error("The receipt upload service is unavailable. Please contact your gym administrator.");
  }
  const asset = (await res.json()) as { id?: string; _id?: string };
  if (!asset.id && !asset._id) {
    throw new Error("The receipt upload could not be confirmed. Please try again.");
  }
  console.info("[cashier] Payment proof uploaded", {
    endpoint: new URL(endpoint, window.location.origin).toString(),
    assetId: asset.id ?? asset._id,
    status: res.status,
  });
  return asset;
}
