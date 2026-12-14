import type { JSX } from "react";
("use client");
export default function ErrorPage({ reset }: { error: Error; reset: () => void }): JSX.Element {
  return (
    <section>
      <h2 className="text-xl font-semibold">Something went wrong</h2>
      <button type="button" onClick={() => reset()} className="mt-3 underline">
        Try again
      </button>
    </section>
  );
}
