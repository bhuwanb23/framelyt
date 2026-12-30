import type { JSX } from "react";
import { WorkspaceHomeFrame } from "@/components/workspace/workspace-home-frame";
import { IdeProvider } from "@/features/ide/state/ide-context";

export default async function WorkspaceDetailPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}): Promise<JSX.Element> {
  const { workspaceId } = await params;
  return (
    <IdeProvider workspaceId={workspaceId} projectId="">
      <WorkspaceHomeFrame workspaceId={workspaceId} />
    </IdeProvider>
  );
}
