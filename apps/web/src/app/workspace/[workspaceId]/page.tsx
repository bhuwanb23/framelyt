import type { JSX } from "react";
import { WorkspaceShell } from "@/components/ide/workspace-shell";

export default async function WorkspaceDetailPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}): Promise<JSX.Element> {
  const { workspaceId } = await params;
  return <WorkspaceShell workspaceId={workspaceId} />;
}
