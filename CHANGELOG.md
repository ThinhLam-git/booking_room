# Changelog

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [SemVer](https://semver.org/).

## [0.1.0] — 2026-05-08

Sprint 1 (Phase 1 — Backend + persistence). Adds a Node.js + Fastify + SQLite backend with full CRUD and authoritative server-side conflict detection. The frontend is **not yet wired** to the API — it still uses the in-memory `bookings` array. That is Sprint 2.

### Added

- **Project scaffold** — `package.json` with `start` / `dev` / `migrate` / `seed` / `smoke` scripts. Engines pinned to Node ≥ 20. Dependencies: `fastify ^5`, `@fastify/static ^8`, `better-sqlite3 ^11`.
- **`server.js`** — Fastify bootstrap. Static `public/` served at `/`, JSON body limit 4 KB, structured pino logging, `GET /healthz`. Listens on `PORT` (default 3000), `HOST` (default `0.0.0.0`).
- **`db.js`** — `better-sqlite3` connection plus a tiny migrations runner: scans `migrations/*.sql`, tracks applied filenames in a `_migrations` table, applies each pending file in its own transaction. `DB_PATH` is configurable via env.
- **`migrations/001_init.sql`** — `bookings` table (`id`, `title`, `booked_by`, `start_at`, `end_at`, `notes`, `created_at`) plus `idx_bookings_range` on `(start_at, end_at)` for the overlap query.
- **`routes/bookings.js`** — full CRUD:
  - `GET /api/bookings?from=&to=` — overlap-window list, ordered by `start_at`. Both query params optional.
  - `POST /api/bookings` — validates, generates `b_<random>` id, inserts. Returns 201 + the new row.
  - `PATCH /api/bookings/:id` — validates, updates. Returns 200 + the updated row, or 404.
  - `DELETE /api/bookings/:id` — 204, or 404.
  - **Conflict check + write happen inside one SQLite transaction** so a race cannot slip a conflicting row in between. Conflicts return `409` with `error.conflictWith` populated.
  - Standardized error shape: `{ error: { code, message, details? } }`. Validation errors carry `details` as `[{ field, message }]`.
- **`seed.js`** — wipes `bookings` and inserts five demo rows mirroring the original prototype seed. Idempotent.
- **`scripts/smoke.sh`** — six-step end-to-end smoke: healthz → list → create → conflict (expects 409) → patch → delete (expects 204). Exit-code driven, suitable for CI.
- **`public/index.html`** — moved from repository root (was `prototype.html`). Served by Fastify static at `/`.
- **`.gitignore`** — excludes `node_modules/`, `app.db*`, `.env`.

### Removed

- **`prototype.html` at repo root** — superseded by `public/index.html`. Kept the file content; just relocated.

### Changed

- **In-memory bookings array remains in `public/index.html`** — intentionally unchanged for this sprint. Sprint 2 swaps it for `fetch` calls.

### Fixed (during Sprint 1 development)

- **Module-load order bug** — `routes/bookings.js` prepares its SQL statements at module load. Originally `server.js` required it at the top, before `migrate()` ran, so prepared statements hit a missing `bookings` table on a fresh DB. Resolved by deferring the require until after `migrate()` inside `main()`. The brief comment in `server.js` documents why the require is positioned where it is.

### Notes for developers

- **WSL-over-UNC dev quirk.** The repository lives on a WSL Ubuntu filesystem accessed from Windows via `\\wsl.localhost\...`. SQLite's file-locking primitives don't behave correctly on this 9P mount when accessed by Windows-native Node. For local development on this setup, run the server with `DB_PATH` pointing at a Windows-local file (e.g. `%TEMP%\meeting-room.db`). On the production Linux VPS the project's default `app.db` works without any override — the FS is native ext4 and locks behave normally.
- **WAL pragma intentionally not set.** The default rollback journal is sufficient for a single-room app's write rate. Re-enabling WAL is a Phase 3 concern if write contention ever shows up; doing so will be safe on the Linux VPS but should not be re-enabled in this WSL-UNC dev setup.
- **Native module rebuild.** `better-sqlite3` requires a native build per platform. The Windows install built `better_sqlite3.node` for win32-x64. The first VPS deploy will run `npm ci --omit=dev` which rebuilds for linux-x64 — no manual step needed.

### Sprint 1 Definition of Done — verification

- [x] `npm start` boots; `GET /` serves the prototype; `GET /healthz` returns `{ ok: true }`.
- [x] `npm run migrate` (or first start) creates `app.db` and applies `001_init.sql`.
- [x] `npm run seed` inserts 5 demo bookings; `GET /api/bookings` returns them.
- [x] `npm run smoke` exercises healthz → list → create → conflict (409) → patch → delete (204) end-to-end.
- [x] `app.db` is git-ignored.
- [x] Frontend deliberately not yet wired — verified `public/index.html` still loads with the original in-memory seed.

---

## [0.0.0] — 2026-05-08 (pre-sprint baseline)

Single-file HTML prototype (`prototype.html`) with FullCalendar 6.1.15 and a vanilla-JS modal. In-memory `bookings` array, name-only identity, deterministic per-name colors, soft conflict detection on the client. No build, no backend, no persistence beyond the page session. This is the artifact the four-phase plan in `CLAUDE.md` / `SPRINTS.md` builds from.
