"use client";

/**
 * Stage 3.11.3: AI Decision Assistant region. Actions are filled by
 * their waves (3.11.6 analysis, 3.11.9 challenge, 3.11.7 compare,
 * 3.11.12 change proposal); Wave C ships the shell.
 */
export function DecisionsAssistantPanel({ hasDecision }: { hasDecision: boolean }) {
  return (
    <section
      aria-label="AI Decision Assistant"
      style={{
        border: "1px solid var(--border, #e4e4e7)",
        borderRadius: 8,
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        minWidth: 220,
      }}
    >
      <h4 className="text-sm font-semibold" style={{ margin: 0 }}>
        AI Decision Assistant
      </h4>
      <p className="text-sm" style={{ color: "var(--muted)" }}>
        {hasDecision
          ? "Explain, challenge, and compare actions arrive with the analysis waves (3.11.6–3.11.9)."
          : "Select a decision to unlock assistant actions."}
      </p>
      {[
        "Explain decision",
        "Challenge assumptions",
        "Compare alternatives",
        "Generate change proposal",
      ].map((label) => (
        <button
          key={label}
          type="button"
          disabled
          className="text-sm"
          style={{
            border: "1px solid var(--border, #e4e4e7)",
            borderRadius: 6,
            padding: "4px 10px",
            background: "transparent",
            color: "inherit",
            opacity: 0.55,
            textAlign: "left",
          }}
        >
          {label}
        </button>
      ))}
    </section>
  );
}
