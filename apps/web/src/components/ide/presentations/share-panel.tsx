"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { PresentationShareDto } from "@onesource/shared";
import {
  createPresentationShare,
  listPresentationShares,
  revokePresentationShare,
} from "@/lib/api/presentations";

/**
 * Stage 3.13.21: share panel — create token links (shown once),
 * list them with status, revoke. The public page at
 * /shared/presentations/<token> renders the bundle read-only.
 */

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 12,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 12,
  background: "transparent",
  color: "inherit",
};

interface SharePanelProps {
  deckId: string;
}

export function SharePanel({ deckId }: SharePanelProps): JSX.Element {
  const [shares, setShares] = useState<PresentationShareDto[]>([]);
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [expiryDays, setExpiryDays] = useState("");
  const [busyLocal, setBusyLocal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setShares(await listPresentationShares(deckId));
    } catch {
      setShares([]);
    }
  }, [deckId]);

  useEffect(() => {
    setCreatedUrl(null);
    setExpiryDays("");
    void reload();
  }, [reload]);

  const create = async () => {
    setBusyLocal(true);
    setError(null);
    try {
      const days = expiryDays.trim() ? Number(expiryDays) : undefined;
      const created = await createPresentationShare(deckId, {
        expiresInDays: days !== undefined && Number.isFinite(days) ? Math.trunc(days) : undefined,
      });
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      setCreatedUrl(`${origin}/shared/presentations/${created.token}`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLocal(false);
    }
  };

  const revoke = async (shareId: string) => {
    setBusyLocal(true);
    setError(null);
    try {
      await revokePresentationShare(deckId, shareId);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLocal(false);
    }
  };

  return (
    <section aria-label="Presentation sharing" className="flex flex-col gap-2 border-t pt-2">
      <h3
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
        SHARE
      </h3>
      <div className="flex flex-wrap items-center gap-1">
        <input
          aria-label="Share expiry in days"
          style={{ ...inputStyle, width: 130 }}
          inputMode="numeric"
          placeholder="Never expires"
          value={expiryDays}
          onChange={(e) => setExpiryDays(e.target.value)}
        />
        <button
          type="button"
          style={btnStyle}
          disabled={busyLocal}
          aria-label="Create share link"
          onClick={() => void create()}
        >
          Create share link
        </button>
      </div>

      {createdUrl ? (
        <div className="flex flex-col gap-1">
          <input
            aria-label="Share link"
            style={inputStyle}
            readOnly
            value={createdUrl}
            onFocus={(e) => e.target.select()}
          />
          <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Copy this link now — the token is shown only once.
          </p>
        </div>
      ) : null}

      {shares.length > 0 ? (
        <ul className="flex flex-col gap-1 text-xs">
          {shares.map((share) => (
            <li key={share.id} className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{share.status}</span>
              <span style={{ color: "var(--on-surface-variant)" }}>
                {share.expiresAt ? `expires ${share.expiresAt.slice(0, 10)}` : "never expires"}
              </span>
              <button
                type="button"
                style={btnStyle}
                disabled={busyLocal || share.status !== "ACTIVE"}
                aria-label={`Revoke share ${share.id}`}
                onClick={() => void revoke(share.id)}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          No share links yet.
        </p>
      )}

      {error ? (
        <p className="text-xs" role="alert" style={{ color: "#b91c1c" }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
