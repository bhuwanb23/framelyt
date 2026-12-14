"use client";

import { Component, type ReactNode } from "react";

/** 3.1.2: one failed region shows a plain message. The rest of the shell stays. */
export class ShellErrorBoundary extends Component<
  { label: string; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): ReactNode {
    if (this.state.failed) {
      return (
        <p role="alert" className="p-4 text-sm text-red-600">
          The {this.props.label} could not load. Reload the page to try again.
        </p>
      );
    }
    return this.props.children;
  }
}
