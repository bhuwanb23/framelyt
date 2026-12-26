import { runWithRetry, type ChatMessage, type ModelInfo, type Usage } from "@onesource/shared";
export function estimateText(messages: ChatMessage[]): string {
  // 3.2.3: echo the user's own words. The user turn carries context blocks
  // plus a "User request:\n" tail (context.service). Echo only the tail so
  // tests see their prompt come back (markdown proof included). Direct
  // generate() calls without the marker echo the whole last user turn.
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  if (!lastUser)
    return messages
      .map((m) => m.content)
      .join("\n")
      .trim();
  const marker = "User request:\n";
  const at = lastUser.content.lastIndexOf(marker);
  // 3.4.14: structured edit/quality prompts list block ids BEFORE any
  // grounded-context "User request:" tail (buildContext userPrompt), so
  // tail-extraction would drop the anchoring lines. Keep the full turn
  // for those marker prompts.
  const hasStructuredMarker =
    lastUser.content.includes("DOCUMENT_EDIT_JSON_REQUEST") ||
    lastUser.content.includes("QUALITY_JSON_REQUEST");
  const source =
    at >= 0 && !hasStructuredMarker ? lastUser.content.slice(at + marker.length) : lastUser.content;
  return source.trim();
}

export function countApprox(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}
/**
 * Parse a structured reply that may carry prose or markdown fences around
 * the JSON object (common with local models despite JSON mode). Extraction
 * only — every service still validates the parsed value against its zod
 * schema, so this never weakens a contract. Throws when no JSON object can
 * be recovered.
 */
export function parseJsonObjectReply(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    // fall through to extraction
  }
  const fencedText = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  if (fencedText) {
    try {
      return JSON.parse(fencedText) as unknown;
    } catch {
      // fall through to outermost-brace extraction
    }
  }
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
  }
  throw new Error("no JSON object in provider reply");
}
