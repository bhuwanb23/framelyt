import type { JSX } from "react";
const mockWorkspaces = [{ id: "demo", name: "Demo workspace (mock data)" }];

export default function WorkspacePage(): JSX.Element {
  return (
    <section>
      <h1 className="text-2xl font-semibold">Workspaces</h1>
      <ul className="mt-4 space-y-2">
        {mockWorkspaces.map((w) => (
          <li key={w.id}>
            <a className="underline" href={`/workspace/${w.id}`}>
              {w.name}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
