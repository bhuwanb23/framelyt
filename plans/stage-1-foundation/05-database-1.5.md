# Phase 1.5: Database Foundation (as sent by user)

Goal: create a reliable persistence layer.

## 1.5.1 PostgreSQL setup

Configure PostgreSQL container, development database, database credentials, connection pooling strategy, health checks, persistent local volume.

**USER DECISION (overrides 1.5.1): Use SQLite instead of PostgreSQL. Reason given: less time, easy to work with.** PostgreSQL container, pooling, and volume tasks do not apply. Developer database file lives in `packages/database/prisma/dev.db` (git-ignored). Switch to PostgreSQL later only if user says so; Prisma makes the switch a provider + URL change.

## 1.5.2 Prisma setup

Prisma configuration, database client package, initial migration, migration commands, database seed framework.

## 1.5.3 Initial entities

| Entity     | Purpose                          |
| ---------- | -------------------------------- |
| User       | User identity                    |
| Session    | Authentication session           |
| Account    | Authentication provider identity |
| Workspace  | Team or personal workspace       |
| Membership | User-workspace relationship      |
| Project    | Product project                  |
| AuditEvent | Minimal important-action history |

Authentication tables must match the selected authentication library's supported schema.

## 1.5.4 Database conventions

UUID identifiers; UTC timestamps; foreign keys; referential integrity; indexing conventions; transaction boundaries; migration policies.

## 1.5.5 Seed data

Demo user; demo workspace; demo project. Seed operations repeatable without duplicating records.

## Acceptance gate (as sent, container words adapted to SQLite by user decision)

From a clean database: migrations apply; seed data loads; the API reads a demo project; restarting preserves data; re-running seeds creates no duplicates.
