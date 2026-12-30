import type { JSX } from "react";
import { WorkspaceShell } from "@/components/ide/workspace-shell";
import { AppFrame } from "@/components/workspace/app-frame";
import { IdeProvider } from "@/features/ide/state/ide-context";

export default async function WorkspaceDetailPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}): Promise<JSX.Element> {
  const { workspaceId } = await params;
  return (
    <IdeProvider workspaceId={workspaceId} projectId="">
      <AppFrame workspaceId={workspaceId}>
        <WorkspaceShell workspaceId={workspaceId} />
      </AppFrame>
    </IdeProvider>
  );
}
