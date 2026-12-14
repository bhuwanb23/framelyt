# Troubleshooting

## "Authentication failed" on the login page

The web auth client must call `/api/v1/auth/*`. `NEXT_PUBLIC_API_URL` ends with `/api/v1`, so the client appends `/auth` once. A 404 here means that append is missing or doubled.

## API returns 500 on allowed origins

Check `CORS_ORIGINS`. The API origin `http://localhost:4000` must be listed for direct curl checks, because Better Auth requires the Origin header to match `BETTER_AUTH_URL`.

## Prisma client not initialized

Run `pnpm build` first. The database package generates the client during its build.

## Port already in use

```bash
netstat -ano | grep ":4000"
taskkill //PID <pid> //F
```

## Redis absent

Jobs still run in-process. Diagnostics shows `queue: in-process fallback` and `redis: not-configured`. This is correct behavior for a machine without Redis.

## Worker idle

The worker logs why it is idle: missing `REDIS_URL` or unreachable Redis. Set `REDIS_URL=redis://localhost:6379` and start Redis to switch to BullMQ.

## Invalid config at startup

The API stops with plain lines naming each bad variable. Fix the variable named in the message. In production, the secret must be long and CORS must not list localhost.
