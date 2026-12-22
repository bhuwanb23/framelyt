"use client";

import { Component, type ReactNode } from "react";

/**
 * 3.6.21: canvas render crash boundary. A malformed element shape
 * (older revision, hand-edited JSON) must degrade to a readable
 * notice — with a one-click reload — instead of blanking the whole
 * IDE tab. State resets when the tab's artifact changes (key by
 * artifactId at the call site).
 */

interface BoundaryState {
  error: Error | null;
}

export class CanvasErrorBoundary extends Component<
  { children: ReactNode; artifactId: string },
  BoundaryState
> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error): void {
    // Console-visible for diagnosis; the UI notice is the user surface.
    console.error("Canvas render failed:", error);
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="p-6" aria-label="Canvas studio">
        <h2 className="text-lg font-semibold">This canvas could not be rendered</h2>
        <p role="alert" className="mt-2 text-sm text-red-600">
          {this.state.error.message}
        </p>
        <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
          Your saved revisions are untouched. Reloading often clears a transient rendering fault; if
          it persists, the canvas data may need repair.
        </p>
        <button
          type="button"
          className="mt-3 rounded border px-3 py-1.5 text-sm"
          onClick={() => window.location.reload()}
        >
          Reload canvas
        </button>
      </div>
    );
  }
}
