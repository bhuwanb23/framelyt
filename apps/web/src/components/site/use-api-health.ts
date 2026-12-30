"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, getHealth } from "@/lib/api-client";

/** Live API health state shared by the status badge, landing telemetry, and login pill. */
export type ApiHealthState = "checking" | "operational" | "unreachable";

export interface ApiHealth {
  state: ApiHealthState;
  /** Client-measured round-trip of the last check, ms (null until first result). */
  latencyMs: number | null;
  /** Server timestamp from the last successful check (ISO), null otherwise. */
  checkedAt: string | null;
  /** Human-readable detail for error states. */
  detail: string | null;
  recheck: () => void;
}

export function useApiHealth(): ApiHealth {
  const [state, setState] = useState<ApiHealthState>("checking");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const recheck = useCallback((): void => {
    setState("checking");
    const started = performance.now();
    void getHealth()
      .then((health) => {
        if (!mountedRef.current) return;
        setLatencyMs(Math.round(performance.now() - started));
        setCheckedAt(health.timestamp);
        setDetail(null);
        setState("operational");
      })
      .catch((error: unknown) => {
        if (!mountedRef.current) return;
        setLatencyMs(Math.round(performance.now() - started));
        setCheckedAt(null);
        setDetail(
          error instanceof ApiError
            ? `API error ${error.status} (${error.code}): ${error.message}`
            : "API request failed",
        );
        setState("unreachable");
      });
  }, []);

  useEffect(() => {
    recheck();
  }, [recheck]);

  return { state, latencyMs, checkedAt, detail, recheck };
}
