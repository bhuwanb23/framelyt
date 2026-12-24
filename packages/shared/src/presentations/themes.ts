import { z } from "zod";

/**
 * Stage 3.13.6: theme & brand system.
 *
 * A theme is a flat token set (colors, fonts, heading/body sizes,
 * radius, spacing). Decks store a themeId plus optional brand
 * overrides (a partial token set); `resolvePresentationTheme`
 * merges overrides over the built-in base. The web renderer
 * consumes resolved tokens as CSS variables, and elements with
 * explicit styles always win over theme defaults.
 */

const hexColorSchema = z
  .string()
  .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Expected a hex color");

const fontStackSchema = z.string().trim().min(1).max(120);

export const presentationThemeTokensSchema = z
  .object({
    background: hexColorSchema,
    surface: hexColorSchema,
    text: hexColorSchema,
    muted: hexColorSchema,
    accent: hexColorSchema,
    border: hexColorSchema,
    headingFont: fontStackSchema,
    bodyFont: fontStackSchema,
    headingSize: z.number().int().min(24).max(120),
    bodySize: z.number().int().min(12).max(48),
    radius: z.number().int().min(0).max(40),
    spacing: z.number().int().min(0).max(64),
  })
  .strict();

export type PresentationThemeTokens = z.infer<typeof presentationThemeTokensSchema>;

/** Brand overrides: any subset of tokens, strict (unknown keys rejected). */
export const presentationThemeOverridesSchema = presentationThemeTokensSchema.partial();

export type PresentationThemeOverrides = z.infer<typeof presentationThemeOverridesSchema>;

export const presentationThemeIdSchema = z.enum(["DEFAULT", "EXECUTIVE", "MINIMAL", "DARK"]);

export type PresentationThemeId = z.infer<typeof presentationThemeIdSchema>;

export const presentationThemeSchema = z
  .object({
    id: presentationThemeIdSchema,
    label: z.string().trim().min(1).max(80),
    description: z.string().trim().max(300),
    tokens: presentationThemeTokensSchema,
  })
  .strict();

export type PresentationTheme = z.infer<typeof presentationThemeSchema>;

const SYSTEM_SANS = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

export const PRESENTATION_THEMES: PresentationTheme[] = [
  {
    id: "DEFAULT",
    label: "Default",
    description: "Light serif headings with a blue accent.",
    tokens: {
      background: "#ffffff",
      surface: "#f8fafc",
      text: "#111827",
      muted: "#6b7280",
      accent: "#2563eb",
      border: "#e5e7eb",
      headingFont: SERIF,
      bodyFont: SYSTEM_SANS,
      headingSize: 44,
      bodySize: 20,
      radius: 8,
      spacing: 16,
    },
  },
  {
    id: "EXECUTIVE",
    label: "Executive",
    description: "Navy boardroom palette, tight corners.",
    tokens: {
      background: "#fbfcfe",
      surface: "#eef2f7",
      text: "#0f2a44",
      muted: "#5b6b7f",
      accent: "#0b5cad",
      border: "#d3dde8",
      headingFont: SYSTEM_SANS,
      bodyFont: SYSTEM_SANS,
      headingSize: 40,
      bodySize: 18,
      radius: 4,
      spacing: 20,
    },
  },
  {
    id: "MINIMAL",
    label: "Minimal",
    description: "Monochrome, square corners, generous spacing.",
    tokens: {
      background: "#ffffff",
      surface: "#fafafa",
      text: "#111111",
      muted: "#9ca3af",
      accent: "#111111",
      border: "#eeeeee",
      headingFont: SYSTEM_SANS,
      bodyFont: SYSTEM_SANS,
      headingSize: 36,
      bodySize: 18,
      radius: 0,
      spacing: 24,
    },
  },
  {
    id: "DARK",
    label: "Dark",
    description: "Slate dark theme with a sky accent.",
    tokens: {
      background: "#0f172a",
      surface: "#1e293b",
      text: "#f1f5f9",
      muted: "#94a3b8",
      accent: "#38bdf8",
      border: "#334155",
      headingFont: SYSTEM_SANS,
      bodyFont: SYSTEM_SANS,
      headingSize: 44,
      bodySize: 20,
      radius: 10,
      spacing: 16,
    },
  },
];

const THEMES_BY_ID = new Map(PRESENTATION_THEMES.map((t) => [t.id, t]));

export const DEFAULT_PRESENTATION_THEME_ID: PresentationThemeId = "DEFAULT";

export function isPresentationThemeId(value: unknown): value is PresentationThemeId {
  return typeof value === "string" && THEMES_BY_ID.has(value as PresentationThemeId);
}

export function getPresentationTheme(id: PresentationThemeId): PresentationTheme {
  const theme = THEMES_BY_ID.get(id);
  if (!theme) throw new Error(`Unknown presentation theme: ${id}`);
  return theme;
}

/**
 * Resolve the effective theme for a deck: built-in base by id
 * (unknown/null ids fall back to DEFAULT), with brand overrides
 * merged over base tokens. Undefined override values are ignored.
 */
export function resolvePresentationTheme(
  themeId?: string | null,
  overrides?: PresentationThemeOverrides | null,
): PresentationTheme {
  const base = isPresentationThemeId(themeId)
    ? getPresentationTheme(themeId)
    : getPresentationTheme(DEFAULT_PRESENTATION_THEME_ID);
  if (!overrides) return base;
  const tokens: PresentationThemeTokens = { ...base.tokens };
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined) {
      (tokens as Record<string, unknown>)[key] = value;
    }
  }
  return { ...base, tokens };
}

/** CSS custom properties the slide renderer sets on its container. */
export function themeCssVariables(tokens: PresentationThemeTokens): Record<string, string> {
  return {
    "--pres-bg": tokens.background,
    "--pres-surface": tokens.surface,
    "--pres-text": tokens.text,
    "--pres-muted": tokens.muted,
    "--pres-accent": tokens.accent,
    "--pres-border": tokens.border,
    "--pres-heading-font": tokens.headingFont,
    "--pres-body-font": tokens.bodyFont,
    "--pres-heading-size": `${tokens.headingSize}px`,
    "--pres-body-size": `${tokens.bodySize}px`,
    "--pres-radius": `${tokens.radius}px`,
    "--pres-spacing": `${tokens.spacing}px`,
  };
}
