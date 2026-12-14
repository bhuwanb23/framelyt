# Package Dependency Rules (Phase 1.6.5)

One direction only. No cycles. Apps sit on top; shared base at the bottom.

```text
apps/web ──────────► packages/shared
apps/web ──────────► packages/ui
apps/api ──────────► packages/shared
apps/api ──────────► packages/database
apps/api ──────────► packages/auth (config types only; runtime auth lives in the API)
apps/worker ───────► packages/shared
apps/worker ───────► packages/database
packages/* ────────► packages/shared   (placeholders may import its types; nothing else)
packages/database ─► @prisma/client only (no app imports)
```

Rules:

1. `packages/shared` imports nothing from this repo. It is the base.
2. `packages/database` never imports from apps or other packages.
3. Apps may import packages. Packages never import apps.
4. The web app never imports the database package or Prisma.
5. New cross-package imports need a line added here first.
