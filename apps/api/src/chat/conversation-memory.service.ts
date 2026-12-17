import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  ChatMemoryDiagnosticsDto,
  ContextHistoryMessage,
  ConversationMemoryDto,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { estTokens } from "../context/context.service.js";

/**
 * 3.2.12: conversation memory layers.
 *
 * Order of authority per turn (highest first): current prompt + selected
 * text, authoritative Product Brain/context blocks, then this service's
 * older-history layers — a compressed summary (non-authoritative), a few
 * keyword-relevant older turns verbatim, and the recent window verbatim.
 * Summaries never override approved entities; they only keep long
 * conversations coherent inside the token budget.
 */

export interface StoredMessage {
  id: string;
  role: string;
  content: string;
}

export const RECENT_WINDOW = 8;
export const SUMMARY_MIN_OLDER = 4;
export const RETRIEVED_LIMIT = 3;

const SUMMARY_PROMPT =
  "Summarize the earlier turns of this product-development conversation for " +
  "continuity. Keep decisions, constraints, names, and open questions verbatim " +
  "where possible. Plain text, at most 350 words. Do not add new facts.\n\n";

/** Keyword scoring only — explicitly NOT semantic search. */
export function keywordTerms(text: string): string[] {
  const terms = text.toLowerCase().match(/[a-z0-9][a-z0-9_-]{2,}/g) ?? [];
  return [...new Set(terms)].slice(0, 40);
}

export function keywordScore(prompt: string, text: string): number {
  const haystack = text.toLowerCase();
  let score = 0;
  for (const term of keywordTerms(prompt)) {
    if (haystack.includes(term)) score += 1;
  }
  return score;
}

/** Top-scoring older messages for this prompt, chronological among themselves. */
export function retrieveRelevant(
  older: StoredMessage[],
  prompt: string,
  limit = RETRIEVED_LIMIT,
): StoredMessage[] {
  return older
    .map((message, index) => ({ message, index, score: keywordScore(prompt, message.content) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.index - a.index)
    .slice(0, limit)
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.message);
}

/** Deterministic fallback when the provider cannot summarize. */
export function extractiveSummary(older: StoredMessage[]): string {
  const picked: string[] = [];
  let chars = 0;
  const firstSentence = (text: string): string => {
    const match = text
      .replace(/\s+/g, " ")
      .trim()
      .match(/^[^.!?]{1,240}[.!?]?/);
    return match ? match[0].trim() : "";
  };
  for (const message of older) {
    if (message.role !== "user") continue;
    const sentence = firstSentence(message.content);
    if (!sentence) continue;
    picked.push(sentence);
    chars += sentence.length;
    if (chars > 1800) break;
  }
  if (picked.length === 0) {
    for (const message of older) {
      const sentence = firstSentence(message.content);
      if (!sentence) continue;
      picked.push(sentence);
      chars += sentence.length;
      if (chars > 1800) break;
    }
  }
  return picked.join(" ");
}

@Injectable()
export class ConversationMemoryService {
  constructor(@Inject(AiGatewayService) private readonly ai: AiGatewayService) {}

  async getMemory(conversationId: string) {
    return prisma.chatConversationMemory.findUnique({ where: { conversationId } });
  }

  toDto(
    conversationId: string,
    projectId: string,
    row: {
      summaryText: string;
      method: string;
      suppressed?: boolean;
      coveredFromMessageId: string | null;
      coveredThroughMessageId: string | null;
      coveredMessageCount: number;
      tokenEstimate: number;
      updatedAt: Date;
    } | null,
  ): ConversationMemoryDto {
    const active = row !== null && !row.suppressed;
    return {
      conversationId,
      projectId,
      hasSummary: active,
      summaryPreview: active ? row.summaryText.slice(0, 600) : null,
      method: active ? (row.method === "provider" ? "provider" : "extractive") : null,
      coveredMessageCount: active ? row.coveredMessageCount : 0,
      coveredFromMessageId: active ? row.coveredFromMessageId : null,
      coveredThroughMessageId: active ? row.coveredThroughMessageId : null,
      tokenEstimate: active ? row.tokenEstimate : 0,
      updatedAt: active ? row.updatedAt.toISOString() : null,
    };
  }

  /** Provider-first summarization; provider failure degrades to extractive. */
  async summarizeOlder(
    older: StoredMessage[],
  ): Promise<{ text: string; method: "provider" | "extractive" }> {
    const transcript = older
      .map((m) => `${m.role}: ${m.content.slice(0, 600)}`)
      .join("\n")
      .slice(0, 12000);
    try {
      const result = await this.ai.generate({
        messages: [{ role: "user", content: SUMMARY_PROMPT + transcript }],
        maxTokens: 800,
      });
      const text = result.text.trim().slice(0, 3500);
      if (!text) throw new Error("Empty summary");
      return { text, method: "provider" };
    } catch {
      return { text: extractiveSummary(older).slice(0, 3500), method: "extractive" };
    }
  }

  private async upsertSummary(
    conversation: { id: string; projectId: string },
    older: StoredMessage[],
    force = false,
  ) {
    const first = older[0];
    const last = older[older.length - 1];
    if (!first || !last) throw new Error("upsertSummary needs at least one older message");
    const existing = await this.getMemory(conversation.id);
    if (
      !force &&
      existing &&
      existing.coveredThroughMessageId === last.id &&
      existing.coveredMessageCount === older.length
    ) {
      return existing;
    }
    const { text, method } = await this.summarizeOlder(older);
    const data = {
      projectId: conversation.projectId,
      summaryText: text,
      method,
      suppressed: false,
      coveredFromMessageId: first.id,
      coveredThroughMessageId: last.id,
      coveredMessageCount: older.length,
      tokenEstimate: estTokens(text),
    };
    return prisma.chatConversationMemory.upsert({
      where: { conversationId: conversation.id },
      create: { conversationId: conversation.id, ...data },
      update: data,
    });
  }

  /**
   * Build the per-turn history layers. Below the summary threshold the
   * verbatim history is returned unchanged; above it, older turns collapse
   * to summary + retrieved + recent.
   */
  async prepareHistory(
    conversation: { id: string; projectId: string },
    all: StoredMessage[],
    prompt: string,
  ): Promise<{
    history: ContextHistoryMessage[];
    summaryText: string | undefined;
    diagnostics: ChatMemoryDiagnosticsDto;
  }> {
    if (all.length <= RECENT_WINDOW + SUMMARY_MIN_OLDER) {
      return {
        history: all.map(toHistoryMessage),
        summaryText: undefined,
        diagnostics: {
          hasSummary: false,
          summaryTokens: 0,
          retrievedCount: 0,
          droppedHistoryCount: 0,
          recentCount: all.length,
        },
      };
    }
    const recent = all.slice(-RECENT_WINDOW);
    const older = all.slice(0, all.length - RECENT_WINDOW);
    // Deletion tombstone: recent-history-only until an explicit refresh.
    const existing = await this.getMemory(conversation.id);
    if (existing?.suppressed) {
      return {
        history: recent.map(toHistoryMessage),
        summaryText: undefined,
        diagnostics: {
          hasSummary: false,
          summaryTokens: 0,
          retrievedCount: 0,
          droppedHistoryCount: older.length,
          recentCount: recent.length,
        },
      };
    }
    const row = await this.upsertSummary(conversation, older);
    const retrieved = retrieveRelevant(older, prompt);
    return {
      history: [...retrieved, ...recent].map(toHistoryMessage),
      summaryText: row.summaryText,
      diagnostics: {
        hasSummary: true,
        summaryTokens: row.tokenEstimate,
        retrievedCount: retrieved.length,
        droppedHistoryCount: older.length - retrieved.length,
        recentCount: recent.length,
      },
    };
  }

  /** Recompute from stored messages (all but the recent window; tiny
   *  conversations cover all but the last two turns). Returns null when
   *  there is nothing worth summarizing. */
  async refresh(conversation: { id: string; projectId: string }, all: StoredMessage[]) {
    const older =
      all.length > RECENT_WINDOW
        ? all.slice(0, all.length - RECENT_WINDOW)
        : all.slice(0, Math.max(0, all.length - 2));
    if (older.length === 0) return this.getMemory(conversation.id);
    return this.upsertSummary(conversation, older, true);
  }

  /** Explicit deletion: clears the summary and suppresses auto-rebuild.
   *  Only refresh() restores memory. Returns true when a row now exists. */
  async deleteMemory(conversation: { id: string; projectId: string }): Promise<boolean> {
    const data = {
      projectId: conversation.projectId,
      summaryText: "",
      method: "extractive",
      suppressed: true,
      coveredFromMessageId: null,
      coveredThroughMessageId: null,
      coveredMessageCount: 0,
      tokenEstimate: 0,
    };
    await prisma.chatConversationMemory.upsert({
      where: { conversationId: conversation.id },
      create: { conversationId: conversation.id, ...data },
      update: data,
    });
    return true;
  }
}

function toHistoryMessage(message: StoredMessage): ContextHistoryMessage {
  return {
    role: message.role === "assistant" ? "assistant" : "user",
    content: message.content,
  };
}
