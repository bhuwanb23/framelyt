import { createAuthClient } from "better-auth/react";

// Phase 1.7 web client. The API mounts auth under /api/v1/auth, so baseURL must end with /auth.
// NEXT_PUBLIC_API_URL already ends with /api/v1, so append /auth once.
// Phase 1.7 web client. The API mounts auth under /api/v1/auth, so baseURL must end with /auth.
const apiOrigin = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1").replace(
  /\/$/,
  "",
);
export const authClient = createAuthClient({
  baseURL: apiOrigin.endsWith("/auth") ? apiOrigin : `${apiOrigin}/auth`,
});

// Wave 5 (doc 23 Settings): profile endpoints the settings page drives
// directly (rename, password change, session list/revoke).
export const {
  signIn,
  signUp,
  signOut,
  useSession,
  updateUser,
  changePassword,
  listSessions,
  revokeSession,
} = authClient;
