import { newRequestId, runWithRequestContext } from "@onesource/observability";

// Phase 1.11.4 + 1.12: secure headers, request IDs, simple rate limits.
// Hand-written on purpose. No extra package needed for this baseline.

type NextFn = () => void;

interface ReqLike {
  headers: Record<string, string | string[] | undefined>;
  method?: string;
  url?: string;
  originalUrl?: string;
  ip?: string;
  socket?: { remoteAddress?: string };
}
interface ResLike {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => ResLike;
  json: (body: unknown) => void;
}

export function secureHeadersMiddleware() {
  return (req: ReqLike, res: ResLike, next: NextFn) => {
    void req;
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
  };
}

export function requestIdMiddleware() {
  return (req: ReqLike, res: ResLike, next: NextFn) => {
    const incoming = req.headers["x-request-id"];
    const first = Array.isArray(incoming) ? incoming[0] : incoming;
    const requestId = typeof first === "string" && first.length > 0 ? first : newRequestId();
    res.setHeader("x-request-id", requestId);
    void runWithRequestContext(
      { requestId, method: req.method, path: req.originalUrl ?? req.url },
      async () => {
        next();
      },
    );
  };
}

interface Bucket {
  count: number;
  resetAt: number;
}

export function rateLimitMiddleware(opts: {
  windowMs: number;
  max: number;
  authMax: number;
  authPaths: string[];
}) {
  const buckets = new Map<string, Bucket>();
  function hit(key: string, limit: number, now: number): boolean {
    const bucket = buckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + opts.windowMs });
      return true;
    }
    bucket.count += 1;
    return bucket.count <= limit;
  }
  return (req: ReqLike, res: ResLike, next: NextFn) => {
    const path = req.originalUrl ?? req.url ?? "";
    const isAuth = opts.authPaths.some((p) => path.includes(p));
    const ip = req.ip ?? req.socket?.remoteAddress ?? "unknown";
    const key = `${isAuth ? "auth" : "all"}:${ip}`;
    const limit = isAuth ? opts.authMax : opts.max;
    if (!hit(key, limit, Date.now())) {
      res.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests. Try again soon.",
          category: "validation",
        },
        path,
        timestamp: new Date().toISOString(),
      });
      return;
    }
    next();
  };
}
