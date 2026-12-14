import type { JSX } from "react";
import { WorkspaceShell } from "@/components/ide/workspace-shell";
import { IdeProvider } from "@/features/ide/state/ide-context";

export default async function WorkspaceDetailPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}): Promise<JSX.Element> {
  const { workspaceId } = await params;
  return (
    <IdeProvider workspaceId={workspaceId} projectId="">
      <WorkspaceShell workspaceId={workspaceId} />
    </IdeProvider>
  );
}
