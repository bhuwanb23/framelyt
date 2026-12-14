import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "@onesource/database";

// Phase 1.7.1: Better Auth with the Prisma (SQLite) adapter.
// 1.7.3 session security defaults in Better Auth: HTTP-only cookies, session expiry + invalidation on logout.
export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "sqlite" }),
  basePath: "/auth",
  secret: process.env.BETTER_AUTH_SECRET ?? "dev-only-secret-change-me",
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:4000/api/v1",
  trustedOrigins: (process.env.CORS_ORIGINS ?? "http://localhost:3000,http://localhost:4000")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
  emailAndPassword: {
    enabled: true,
    // Password reset + email verification need a mail sender; wire in Stage 2. Config surface is ready.
    sendResetPassword: async () => {
      // No mail provider in Stage 1 (no production AI/mail required yet).
    },
    requireEmailVerification: false,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh once a day
  },
  advanced: {
    cookiePrefix: "framelyt",
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      // Secure flag turns on automatically in production behind HTTPS.
    },
  },
});
