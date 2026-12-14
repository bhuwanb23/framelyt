// Shared class-name helper placeholder (clsx-like join, no dependency yet).
export function cn(...inputs: Array<string | false | null | undefined>): string {
  return inputs.filter(Boolean).join(" ");
}
