import { createAuthClient } from "better-auth/react";

// Phase 1.7 web client. API_URL already ends with /api/v1; Better Auth routes live under /auth.
export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1",
});

export const { signIn, signUp, signOut, useSession } = authClient;
