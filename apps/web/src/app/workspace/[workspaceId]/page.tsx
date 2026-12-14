import type { JSX } from "react";
export default async function WorkspaceDetailPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}): Promise<JSX.Element> {
  const { workspaceId } = await params;
  return (
    <section>
      <h1 className="text-2xl font-semibold">Workspace: {workspaceId}</h1>
      <p className="mt-2 text-sm">IDE shell arrives in Phase 1.8. Mock data only.</p>
    </section>
  );
}
