import { describe, expect, it } from "vitest";
import type { AiGatewayService } from "../ai/ai.service.js";
import {
  ConversationMemoryService,
  extractiveSummary,
  keywordScore,
  retrieveRelevant,
  type StoredMessage,
} from "./conversation-memory.service.js";

/**
 * 3.2.12: memory layering units. Keyword retrieval is scoring over stored
 * text (never semantic); summarization falls back to extractive when the
 * provider fails, leaving the conversation usable.
 */

const msg = (id: string, role: string, content: string): StoredMessage => ({ id, role, content });

describe("keyword retrieval", () => {
  it("scores overlapping terms and ignores unrelated text", () => {
    expect(keywordScore("launch falcon in march", "We will launch Falcon in March.")).toBe(3);
    expect(keywordScore("launch falcon in march", "The pricing page needs a refresh.")).toBe(0);
  });

  it("returns the top matches in chronological order", () => {
    const older = [
      msg("1", "user", "Falcon launch moved to March."),
      msg("2", "user", "Unrelated note about catering."),
      msg("3", "assistant", "Falcon launch checklist started."),
      msg("4", "user", "Falcon launch budget approved."),
    ];
    const hits = retrieveRelevant(older, "falcon launch status");
    expect(hits.map((h) => h.id)).toEqual(["1", "3", "4"]);
  });
});

describe("extractive summary", () => {
  it("keeps the first sentence of each user turn", () => {
    const text = extractiveSummary([
      msg("1", "user", "We launch Falcon in March. Extra detail here."),
      msg("2", "assistant", "Noted, March it is."),
      msg("3", "user", "Budget is frozen until April."),
    ]);
    expect(text).toContain("We launch Falcon in March.");
    expect(text).toContain("Budget is frozen until April.");
    expect(text).not.toContain("Noted");
  });
});

describe("summarizeOlder provider handling", () => {
  const older = [
    msg("1", "user", "We launch Falcon in March."),
    msg("2", "assistant", "Confirmed."),
    msg("3", "user", "Budget is frozen until April."),
    msg("4", "assistant", "Understood."),
  ];

  it("uses provider text when generation succeeds", async () => {
    const fakeAi = {
      generate: async () => ({ text: "Provider summary: Falcon launches in March." }),
    } as unknown as AiGatewayService;
    const service = new ConversationMemoryService(fakeAi);
    const result = await service.summarizeOlder(older);
    expect(result.method).toBe("provider");
    expect(result.text).toContain("Falcon launches in March");
  });

  it("falls back to extractive summary when the provider fails", async () => {
    const fakeAi = {
      generate: async () => {
        throw new Error("provider unavailable");
      },
    } as unknown as AiGatewayService;
    const service = new ConversationMemoryService(fakeAi);
    const result = await service.summarizeOlder(older);
    expect(result.method).toBe("extractive");
    expect(result.text).toContain("We launch Falcon in March.");
  });
});
