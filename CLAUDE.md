# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository shape (today)

Single-file static prototype. The entire app — markup, styles, logic — lives in `prototype.html`. There is no `package.json`, no build step, no test runner, no lint config. Open `prototype.html` directly in a browser to run it.

External dependencies via CDN:
- FullCalendar 6.1.15 (`index.global.min.js` + CSS)
- Inter font from Google Fonts

This is **Phase 0** of a four-phase plan. The roadmap below is the source of truth — when picking up work, identify which phase is in progress and follow its conventions.

## Architecture (current prototype)

The app models a **single shared meeting room** with conflict-checked bookings. State is in-memory and resets on refresh.

**Data flow**

- `bookings` (let-bound array at the top of `<script>`) is the single source of truth. Each entry: `{ id, title, bookedBy, start (ISO), end (ISO), notes }`.
- FullCalendar's `events(info, success)` callback maps `bookings` into calendar events on every render. After any mutation, call `calendar.refetchEvents()` — do not push events into FullCalendar directly.
- `findConflict(candidate)` enforces single-room semantics: any time-range overlap with another booking is a conflict. Excludes `candidate.id` so editing doesn't clash with itself.

**Identity ("Who am I")**

- Header `whoInput` persists to `localStorage` under key `booking.who`.
- Bookings whose `bookedBy` (case-insensitive) matches the current "who" tint green (`--success`); others get a deterministic color from `colorFor(name)`, which hashes into a fixed `PALETTE`.
- Changing the input calls `refreshWho()` → `calendar.refetchEvents()` so colors update live.

**Modal**

- One modal (`#overlay`) handles both create and edit, mode driven by module-level `editingId` (`null` = create).
- Opened from three places: header `+ New booking` button, FullCalendar's `select` (drag empty slot), and `eventClick`.
- Helpers: `refreshByAvatar`, `refreshDuration` (live duration pill + active preset highlight), `refreshSub` (date subtitle). Quick-set preset pills mutate `fEnd` relative to `fStart`.
- Save validation order: title required → bookedBy required → end > start → no conflict. Failures call `showError` which writes to `#errorText` (not the banner element — the banner contains an icon span).

**Styling**

- Design tokens live as CSS custom properties on `:root` (brand-50→700, neutral-0→900, semantic, spacing 1–10, radius sm/lg/xl, shadows). Prefer these over hardcoded values.
- Modal body uses `overflow-y: auto` + `overflow-x: hidden` + `min-width: 0` on its children. This is intentional: per CSS spec, setting one overflow axis to non-`visible` promotes the other to `auto`, which previously caused a spurious horizontal scrollbar. Don't "clean up" these rules.

## Roadmap to production

Stack chosen: **Node.js + SQLite + vanilla frontend**, deployed to a **Linux VPS with SSH**. Identity is **name-only** (no real auth) — the trust model is "internal company use, everyone is honest". Server-side validation still treats every request as untrusted input.

**Sprint-level breakdown lives in `SPRINTS.md`** — stories, acceptance criteria, task lists, and DoD per sprint. Read it before starting work on any phase. The four phases below are the architectural shape; SPRINTS.md is the execution plan.

### Phase 1 — Backend + persistence

Goal: replace the in-memory `bookings` array with a real API + SQLite, but keep the frontend mostly unchanged.

- Init `package.json`. Deps: `fastify`, `@fastify/static`, `@fastify/rate-limit`, `better-sqlite3`, `pino-pretty` (dev only).
- Project layout:
  ```
  server.js              # Fastify bootstrap, static + API mount
  db.js                  # better-sqlite3 connection, runs migrations on boot
  routes/bookings.js     # GET / POST / PATCH / DELETE
  migrations/001_init.sql
  public/index.html      # the current prototype.html, moved here
  app.db                 # SQLite file (gitignored)
  ```
- Schema (single table for now):
  ```sql
  CREATE TABLE bookings (
    id         TEXT PRIMARY KEY,
    title      TEXT NOT NULL,
    booked_by  TEXT NOT NULL,
    start_at   TEXT NOT NULL,   -- ISO8601 UTC
    end_at     TEXT NOT NULL,   -- ISO8601 UTC
    notes      TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX idx_bookings_range ON bookings(start_at, end_at);
  ```
- API:
  - `GET  /api/bookings?from=ISO&to=ISO` — list within window
  - `POST /api/bookings` — create
  - `PATCH /api/bookings/:id` — update
  - `DELETE /api/bookings/:id` — delete
- **Server-side validation is authoritative.** Re-check title/bookedBy non-empty, end > start, and *re-run conflict detection inside the same SQLite transaction as the insert/update*. Client-side checks stay for UX but never gate the source of truth.
- Conflict query (single-room rule): `SELECT id FROM bookings WHERE id != ? AND start_at < ? AND end_at > ?` (existing.start < new.end AND existing.end > new.start).

### Phase 2 — Frontend integration

- Delete the seed `bookings` array. Wire FullCalendar's `events(info, success, failure)` callback to `fetch('/api/bookings?from=' + info.startStr + '&to=' + info.endStr)`.
- Save handler: `POST` for create, `PATCH` for edit. On 409 (conflict), surface the response body's clash info via `showError` exactly like the current client check. After success, `closeModal()` + `calendar.refetchEvents()`.
- Delete handler: `DELETE /api/bookings/:id` then refetch.
- **Soft ownership UX** (since there's no real auth): only show Cancel/Edit affordances when `booking.booked_by.toLowerCase() === whoInput.value.trim().toLowerCase()`. The server does *not* enforce this — it's a UX guardrail to prevent accidents, documented honestly in the prototype banner.
- Keep `localStorage['booking.who']`. The "Who am I" input remains the identity.

### Phase 3 — Production hardening

- `@fastify/rate-limit` on write routes (e.g. 30/min per IP). Read routes can stay open.
- Body size limit (e.g. 4KB), JSON-only.
- CORS: same-origin (don't enable cross-origin unless needed).
- Structured logging via Fastify's built-in pino. Log every write with `{ ip, route, id, bookedBy }`.
- Optional admin escape hatch: `ADMIN_TOKEN` env var; if request sends matching `x-admin-token` header, allow delete on any booking. Useful for cleaning up squatters when there's no real auth.
- Backups: nightly `cp app.db app.db.$(date +%F)` retained for 7 days, plus offsite copy via `rsync`/`restic` to a different host.

### Phase 4 — Deploy to VPS

Target: Ubuntu 22.04+ LTS with sudo SSH access, public-internet-reachable, DNS pointing at it.

1. **Server prep**
   - Create non-root sudo user; SSH key-only login (`PasswordAuthentication no`).
   - `ufw allow OpenSSH; ufw allow 'Nginx Full'; ufw enable`.
   - `unattended-upgrades` enabled.
2. **Runtime**
   - Node LTS via NodeSource apt repo (preferred over nvm for system services).
   - App lives at `/opt/meeting-room`, owned by a dedicated `meetroom` system user (no shell).
   - `npm ci --omit=dev` from a checked-out git tag.
3. **Process supervision** — systemd unit `/etc/systemd/system/meeting-room.service`:
   ```
   [Service]
   User=meetroom
   WorkingDirectory=/opt/meeting-room
   EnvironmentFile=/etc/meeting-room/env
   ExecStart=/usr/bin/node server.js
   Restart=on-failure
   RestartSec=5
   ```
   Env file holds `PORT=3000`, `ADMIN_TOKEN=...`, `NODE_ENV=production`.
4. **Reverse proxy + TLS**
   - Nginx site: `proxy_pass http://127.0.0.1:3000`, gzip on, `Cache-Control` for `/public/*` static assets.
   - `certbot --nginx -d <domain>` for Let's Encrypt; auto-renew via the certbot systemd timer (default).
5. **Deploy loop**
   - `git pull && npm ci --omit=dev && sudo systemctl restart meeting-room`. Wrap as a `deploy.sh`.
   - Tag releases (`v0.1.0`) so you can roll back with `git checkout` + restart.

## Conventions for future work

- **One file is the rule until Phase 1.** Don't introduce a build step, framework, or split files in `prototype.html`.
- **Once Phase 1 starts**, the prototype moves to `public/index.html`. From that point, the in-memory `bookings` array goes away — there is no "fall back to localStorage" mode. The server is the source of truth.
- After mutating data, always refetch from the server. Do not maintain a parallel client-side store beyond what FullCalendar caches between renders.
- New modal fields go through `openModal` (init) and the save handler (read + validate). Don't read DOM values from elsewhere.
- Server-side conflict re-check happens **inside the same SQLite transaction** as the write. Don't split it into "check then write" — that's a race.
- Prefer SQLite (`better-sqlite3`, synchronous API) over Postgres until there's an actual reason to switch. One room, low concurrency.
