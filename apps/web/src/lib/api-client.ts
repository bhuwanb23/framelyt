/** Typed API client: auth-aware requests, error normalization, cancellation, retry hints. */

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

async function readToken(): Promise<string | null> {
  // Token storage lands with the auth foundation (Phase 1.7).
  return null;
}

export async function apiFetch<T>(
  path: string,
  init?: RequestInit & { retry?: number },
): Promise<T> {
  const { retry = 0, ...requestInit } = init ?? {};
  const token = await readToken();
  const controller = new AbortController();
  const externallyAborted = requestInit.signal;
  if (externallyAborted) {
    externallyAborted.addEventListener("abort", () => controller.abort(), { once: true });
  }
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...requestInit,
      credentials: "include",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(requestInit.headers ?? {}),
      },
    });
  } catch (error) {
    if (retry > 0) return apiFetch<T>(path, { ...init, retry: retry - 1 });
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      error instanceof Error ? error.message : "Network request failed",
    );
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const serverError = (
      body as { error?: { code?: string; message?: string; details?: unknown } } | null
    )?.error;
    throw new ApiError(
      response.status,
      serverError?.code ?? "REQUEST_ERROR",
      serverError?.message ?? "Request failed",
      serverError?.details,
    );
  }
  return body as T;
}

/** 3.4.17: binary download variant (document export). Returns the blob
 * plus the Content-Disposition filename when present. */
export async function apiFetchBlob(
  path: string,
  init?: RequestInit,
): Promise<{ blob: Blob; filename: string | null }> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const serverError = (
      body as { error?: { code?: string; message?: string; details?: unknown } } | null
    )?.error;
    throw new ApiError(
      response.status,
      serverError?.code ?? "REQUEST_ERROR",
      serverError?.message ?? "Request failed",
      serverError?.details,
    );
  }
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(disposition);
  return { blob: await response.blob(), filename: match?.[1] ?? null };
}

export interface HealthStatus {
  status: string;
  timestamp: string;
}
export function getHealth(): Promise<HealthStatus> {
  return apiFetch<HealthStatus>("/health/live", { retry: 1 });
}
