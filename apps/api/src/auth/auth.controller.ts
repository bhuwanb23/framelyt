import { All, Controller, Req, Res } from "@nestjs/common";
import { ApiTags, ApiExcludeController } from "@nestjs/swagger";
import { auth } from "./auth";
import type { AuthedRequest } from "./auth.guard";

/**
 * Phase 1.7: all Better Auth routes live under /api/v1/auth/*
 * (sign-up, sign-in, sign-out, session, password reset paths provided by the library).
 *
 * Why not toNodeHandler: it rebuilds the routing URL from Express fields
 * (base + baseUrl + url). Under Nest route mounting baseUrl arrives empty and the rebuilt
 * URL never contains the "/api/v1" basePath Better Auth derives from baseURL, so every
 * auth route 404s (verified against better-auth@1.7.30 / better-call@1.4.6 internals).
 * Instead we call auth.handler (Fetch API) directly. Better Auth routes on the URL
 * pathname minus its baseURL pathname ("/api/v1" here), so the Request URL must be
 * the full mounted path "/api/v1/auth/..." — direct calls confirm only that shape
 * returns 200. Body: Nest's JSON parser has already consumed the stream, so
 * re-serialize req.body. Remove this note only if the auth mounting changes.
 */
@ApiTags("auth")
@ApiExcludeController()
@Controller("auth")
export class AuthController {
  @All("*path")
  async handle(@Req() req: AuthedRequest, @Res() res: never): Promise<void> {
    const request = req as unknown as {
      method?: string;
      originalUrl?: string;
      url?: string;
      headers: Record<string, string | string[] | undefined>;
      body?: unknown;
      socket?: { encrypted?: boolean };
    };
    const response = res as unknown as {
      status: (code: number) => {
        set: (name: string, value: string) => void;
        send: (body: unknown) => void;
      };
      setHeader: (name: string, value: string) => void;
      writeHead: (code: number) => void;
      end: (body?: string) => void;
      headersSent?: boolean;
    };

    // Better Auth routes on pathname minus the baseURL pathname ("/api/v1" here).
    // So the Fetch URL must be origin + "/api/v1" + the part after "/auth" in the
    // mounted path — "/api/v1/auth/ok" would route as "/auth/ok" and 404.
    const mounted = request.originalUrl ?? request.url ?? "/api/v1/auth";
    const at = mounted.indexOf("/auth");
    const subPath = at >= 0 ? mounted.slice(at + "/auth".length) : mounted;
    const path = "/api/v1" + (subPath.startsWith("/") ? subPath : "/" + subPath);
    const host = (request.headers["host"] as string) || "localhost:4000";
    const proto = request.socket?.encrypted ? "https" : "http";
    const method = (request.method ?? "GET").toUpperCase();
    const hasBody = method !== "GET" && method !== "HEAD";

    const headers = new Headers();
    for (const [name, value] of Object.entries(request.headers)) {
      if (Array.isArray(value)) value.forEach((v) => headers.append(name, v));
      else if (value !== undefined) headers.set(name, value);
    }

    const fetchRequest = new Request(`${proto}://${host}${path}`, {
      method,
      headers,
      body: hasBody ? JSON.stringify(request.body ?? {}) : undefined,
    });

    const fetchResponse = await auth.handler(fetchRequest);

    response.status(fetchResponse.status);
    fetchResponse.headers.forEach((value, name) => {
      if (name.toLowerCase() === "set-cookie") {
        // Keep every cookie; Headers may have combined them, split on comma boundaries.
        const combined = fetchResponse.headers.getSetCookie?.() ?? [value];
        combined.forEach((cookie) => response.setHeader("Set-Cookie", cookie));
      } else {
        response.setHeader(name, value);
      }
    });
    response.end(await fetchResponse.text());
  }
}
