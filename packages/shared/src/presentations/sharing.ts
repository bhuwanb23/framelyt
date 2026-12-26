import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { presentationStatusSchema } from "./core.js";
import { slideElementSchema } from "./deck.js";
import { presentationThemeOverridesSchema } from "./themes.js";
import { visualResolutionSchema } from "./visuals.js";

/**
 * Stage 3.13.21: presentation mode & sharing.
 *
 * Share links are unguessable random tokens; only their SHA-256
 * hashes persist (mirrors RoadmapShare). The public bundle is
 * the read-only deck view served without auth: deck facts +
 * slides with elements and server-resolved visuals. Speaker
 * notes are deliberately excluded from the public bundle.
 */

export const createPresentationShareInputSchema = z
  .object({
    /** Days until expiry; 0 = expires immediately; omitted = never. */
    expiresInDays: z.number().int().min(0).max(3650).optional(),
  })
  .strict();
export type CreatePresentationShareInput = z.infer<typeof createPresentationShareInputSchema>;

export const presentationShareCreatedSchema = z
  .object({
    id: idSchema,
    presentationId: idSchema,
    /** Plaintext token — returned exactly once at creation. */
    token: z.string().min(1).max(500),
    expiresAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type PresentationShareCreated = z.infer<typeof presentationShareCreatedSchema>;

export const presentationShareStatusSchema = z.enum(["ACTIVE", "EXPIRED", "REVOKED"]);
export type PresentationShareStatus = z.infer<typeof presentationShareStatusSchema>;

export const presentationShareDtoSchema = z
  .object({
    id: idSchema,
    presentationId: idSchema,
    status: presentationShareStatusSchema,
    expiresAt: timestampSchema.nullable(),
    revokedAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type PresentationShareDto = z.infer<typeof presentationShareDtoSchema>;

/** One slide in the public bundle (no speaker notes — see header). */
export const presentationPublicSlideSchema = z
  .object({
    id: idSchema,
    order: z.number().int().min(0).max(500),
    layoutId: idSchema.nullable(),
    elements: z.array(slideElementSchema).max(200),
    visuals: z.array(visualResolutionSchema).max(200),
  })
  .strict();
export type PresentationPublicSlide = z.infer<typeof presentationPublicSlideSchema>;

/** Unauthenticated read model for /shared-presentations/:token. */
export const presentationPublicBundleSchema = z
  .object({
    deck: z
      .object({
        id: idSchema,
        title: z.string().trim().max(500),
        status: presentationStatusSchema,
        themeId: idSchema.nullable(),
        themeOverrides: presentationThemeOverridesSchema.nullable(),
      })
      .strict(),
    slides: z.array(presentationPublicSlideSchema).max(500),
    generatedAt: timestampSchema,
  })
  .strict();
export type PresentationPublicBundle = z.infer<typeof presentationPublicBundleSchema>;
