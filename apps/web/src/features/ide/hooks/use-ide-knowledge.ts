"use client";

import { useCallback, useState } from "react";
import type { AgentRunDto, BuildContextResultDto, SearchHitDto } from "@onesource/shared";
import { buildContext } from "@/lib/api/context";
import { runAsk } from "@/lib/api/agent";
import { searchProject } from "@/lib/api/search";

/** 3.1.1: search, context, and Ask run behind one hook. Thin wrappers over lib/api. */
export function useKnowledge(projectId: string) {
  const [hits, setHits] = useState<SearchHitDto[]>([]);
  const [searchError, setSearchError] = useState("");
  const [context, setContext] = useState<BuildContextResultDto | null>(null);
  const [contextError, setContextError] = useState("");
  const [agentRun, setAgentRun] = useState<AgentRunDto | null>(null);
  const [agentError, setAgentError] = useState("");

  const search = useCallback(
    async (query: string): Promise<void> => {
      if (!projectId || !query.trim()) return;
      try {
        const res = await searchProject(projectId, query.trim());
        setHits(res.hits);
        setSearchError("");
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : "Search failed");
      }
    },
    [projectId],
  );

  const build = useCallback(
    async (prompt: string): Promise<void> => {
      if (!projectId || !prompt.trim()) return;
      try {
        setContext(await buildContext(projectId, prompt.trim()));
        setContextError("");
      } catch (err) {
        setContextError(err instanceof Error ? err.message : "Build context failed");
      }
    },
    [projectId],
  );

  const ask = useCallback(async (): Promise<void> => {
    if (!projectId) return;
    try {
      setAgentRun(await runAsk(projectId));
      setAgentError("");
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : "Agent run failed");
    }
  }, [projectId]);

  return {
    hits,
    searchError,
    search,
    context,
    contextError,
    build,
    agentRun,
    agentError,
    ask,
  };
}
