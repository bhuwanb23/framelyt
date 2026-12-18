/**
 * 3.5.17 dedupe keys (pure, unit-tested).
 *
 * A finding saved twice must never become two Brain entities. The dedupe key
 * is the normalized statement/title: lowercased, punctuation and whitespace
 * collapsed, so "Activation fell — after the paywall!" and
 * "activation fell after the paywall" collide deliberately.
 */
export function normalizeBrainTitle(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

export function brainTitleKey(text: string): string {
  return normalizeBrainTitle(text);
}

/** Find an existing entity id whose normalized title matches, if any. */
export function findDedupeMatch(
  title: string,
  existing: Iterable<{ id: string; title: string }>,
): string | null {
  const key = brainTitleKey(title);
  if (key.length === 0) return null;
  for (const entity of existing) {
    if (brainTitleKey(entity.title) === key) return entity.id;
  }
  return null;
}
