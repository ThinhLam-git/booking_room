# Sprint Plan — Meeting Room Booking

Four sprints map to the four phases in `CLAUDE.md`. Sprint length is **1 week**, except Sprint 1 which is **2 weeks** because Phase 1 carries the heaviest scaffolding work.

Sized for **one developer working part-time** (≈4h/day). Halve the durations for full-time; double them if you can only spare a few evenings a week.

Conventions:
- Stories follow `As <role>, I want <capability>, so that <outcome>`.
- T-shirt sizing: **S** = ≤2h, **M** = ½ day, **L** = 1 day, **XL** = 2+ days.
- "Done" means merged + demoable, not just code-complete.

---

## Sprint 1 — API skeleton, reads, writes (Phase 1) · 2 weeks

**Goal**: Replace the in-memory `bookings` array with a real Node + SQLite backend that serves the prototype and exposes a complete CRUD API with server-side conflict detection.

**Demo at end**: Open the served prototype in two browser windows, create a booking in one, refresh the other, see it appear. Try to book a conflicting slot via `curl` and watch the server return 409.

### Stories

| # | Story | Size | Acceptance criteria |
|---|---|---|---|
| 1.1 | As a developer, I want a Fastify project that serves `prototype.html` so I have a deploy target. | M | `npm start` boots on `PORT`; visiting `/` returns the prototype; static assets served from `public/`. |
| 1.2 | As a user, I want my bookings to survive a refresh so I don't lose work. | L | SQLite file created on first run; schema applied via migration; rows persist across restarts. |
| 1.3 | As a user, I want the calendar to load bookings from the server windowed by visible date range. | M | `GET /api/bookings?from=ISO&to=ISO` returns rows whose `[start_at, end_at)` overlaps the window. |
| 1.4 | As a user, I want to create, edit, and cancel bookings via the API. | L | `POST /api/bookings` (201), `PATCH /api/bookings/:id` (200), `DELETE /api/bookings/:id` (204) all work. |
| 1.5 | As a user, I want the server to reject conflicting bookings so two people can't double-book. | L | Conflict check + write happen in **one** SQLite transaction. Conflict returns 409 with `{ conflictWith: { id, title, bookedBy, start, end } }`. |
| 1.6 | As a developer, I want validation errors with clear messages so the frontend can surface them. | S | 400 with `{ field, message }` for missing title, missing bookedBy, end ≤ start, malformed ISO dates. |

### Task breakdown

- [ ] `npm init`; install `fastify`, `@fastify/static`, `better-sqlite3`. Commit `package.json` + lockfile.
- [ ] `server.js` — Fastify bootstrap, register `@fastify/static` against `public/`, mount routes module, log boot port.
- [ ] `db.js` — `better-sqlite3` connection; `migrate()` that scans `migrations/*.sql` and runs unapplied ones (track applied filenames in a `_migrations` table).
- [ ] `migrations/001_init.sql` — `bookings` table + `idx_bookings_range` index per CLAUDE.md schema.
- [ ] Move `prototype.html` → `public/index.html`. Verify it still loads with no script changes.
- [ ] `routes/bookings.js`:
  - `GET /api/bookings` — query with `from`/`to` filter, return `[{ id, title, bookedBy, start, end, notes }]`.
  - `POST /api/bookings` — generate id (`b_` + random), validate, conflict-check, insert, all in one tx.
  - `PATCH /api/bookings/:id` — same as POST minus id generation; conflict check excludes own id.
  - `DELETE /api/bookings/:id` — 204 on success, 404 if not found.
- [ ] Standardize error shape: `{ error: { code, message, details? } }`.
- [ ] `seed.js` — one-shot script that inserts the same demo bookings the prototype currently hard-codes.
- [ ] Write a `curl`-based smoke test script (`scripts/smoke.sh`) that exercises create → conflict → list → patch → delete.

### Definition of Done

- `npm start` brings up server on a configurable `PORT`.
- `app.db` is `.gitignore`d.
- Smoke script passes end-to-end.
- README block (or inline comment in `server.js`) explains how to run migrations and seed dev data.
- The frontend is **not yet wired** — it still uses the in-memory array. That's Sprint 2.

### Risks

- **Date handling.** Store ISO8601 in UTC, render in local. Pick a convention now (recommend UTC strings end-to-end) so Sprint 2 doesn't trip on timezones.
- **`better-sqlite3` native build.** Needs build tools on the dev machine. If install fails, install `build-essential` (Linux) or Xcode CLT (Mac) before trying again.

---

## Sprint 2 — Frontend integration (Phase 2) · 1 week

**Goal**: The prototype no longer uses `let bookings = [...]`. All reads/writes go through the API. Soft owner-only edit/cancel UX.

**Demo at end**: Two browsers on different machines see each other's bookings live (after refetch). Conflict from another user shows a 409 message with their booking's title.

### Stories

| # | Story | Size | Acceptance criteria |
|---|---|---|---|
| 2.1 | As a user, I want the calendar to show real persisted bookings. | M | FullCalendar `events` callback fetches `/api/bookings?from=&to=` using the view's date range. Network failure shows a non-blocking inline error. |
| 2.2 | As a user, I want create/edit/cancel to persist immediately. | M | Save → POST/PATCH; Delete → DELETE; on success: close modal + `calendar.refetchEvents()`. |
| 2.3 | As a user, I want to know when my booking conflicts with someone else's. | S | Server 409 surfaces via existing `showError`, using the `conflictWith` payload. |
| 2.4 | As a user, I want only my own bookings to show edit/cancel affordances so I don't accidentally change someone else's. | M | When viewing a booking whose `bookedBy` ≠ my "who", the modal opens read-only: Save and Cancel buttons hidden, Close shown. |
| 2.5 | As a user, I want a clear note that ownership is honor-system. | S | The existing prototype-mode banner is updated to say "anyone with your name can edit your bookings". |

### Task breakdown

- [ ] Delete the seed `bookings` array and `dayOffset()` helper from `public/index.html`.
- [ ] Rewrite FullCalendar `events()` to async-fetch the API, mapping rows to FC event objects (preserve the green-when-mine logic).
- [ ] `saveBtn.onclick` → `await fetch(method, url, body)`; on `!ok`, parse error JSON and call `showError`.
- [ ] `deleteBtn.onclick` → `await fetch(DELETE, url)`; refetch on success.
- [ ] In `eventClick`, set a read-only flag on the modal when not the owner; toggle button visibility from `openModal`.
- [ ] Update the banner copy.
- [ ] Manual cross-browser test: Chrome + Firefox on the same machine pointing at the dev server, both create + edit, verify refetch shows updates.

### Definition of Done

- No reference to the old in-memory `bookings` remains.
- All four CRUD paths exercised manually from the UI.
- Read-only mode visually obvious (e.g. inputs `readonly`, footer says "Booked by X").

### Risks

- **Refetch storm.** FullCalendar refetches on every navigation; make sure the API is fast enough that arrow-clicking the week view feels snappy. With SQLite + the range index, it will be — but verify.
- **Optimistic vs. pessimistic UI.** Recommend pessimistic for now (wait for server response before closing modal). Keeps the conflict story honest.

---

## Sprint 3 — Production hardening (Phase 3) · 1 week

**Goal**: Safe to expose to the public internet without real auth. Backups verified by a successful restore.

**Demo at end**: Hammer the API with `ab`/`hey` and watch 429s kick in. Delete a booking using the admin token. Restore yesterday's `app.db` from backup into a scratch copy and confirm rows are intact.

### Stories

| # | Story | Size | Acceptance criteria |
|---|---|---|---|
| 3.1 | As an admin, I want abuse limits on writes so a bad actor can't flood the calendar. | M | `@fastify/rate-limit` on POST/PATCH/DELETE: 30/min per IP. Returns 429 with `Retry-After`. Reads remain unlimited. |
| 3.2 | As an admin, I want a way to clean up squatter bookings without going into the database. | S | Requests carrying `x-admin-token: $ADMIN_TOKEN` can DELETE any booking regardless of `bookedBy`. Logged with the IP. |
| 3.3 | As an operator, I want structured logs so I can debug from production. | S | Pino logs include request id, route, ip, status, duration, and (for writes) booking id + bookedBy. |
| 3.4 | As an admin, I want nightly backups so I can recover from data loss. | M | `scripts/backup.sh`: copies `app.db` to `/var/backups/meetroom/app.db.YYYY-MM-DD`, retains 7 days, rsyncs offsite. Tested by restoring to a scratch DB. |
| 3.5 | As an operator, I want a health-check endpoint so I can wire it to monitoring. | S | `GET /healthz` returns 200 with `{ ok: true, dbWritable: true }` (verifies SQLite is reachable). |

### Task breakdown

- [ ] Install `@fastify/rate-limit`; register only on the `/api/bookings` write routes.
- [ ] Set Fastify `bodyLimit` to 4096; reject non-JSON content types early.
- [ ] CORS off (default) — single-origin only.
- [ ] Read `ADMIN_TOKEN` from env. Add a small preHandler on DELETE that bypasses ownership-equivalent checks if the header matches.
- [ ] Pino redactions for `ADMIN_TOKEN` (paranoia).
- [ ] `scripts/backup.sh`: cron-callable, idempotent, exits non-zero on failure.
- [ ] Document the restore procedure in `SPRINTS.md` (here ↓) so future-you isn't lost during an incident.
- [ ] Add `/healthz` route.

**Restore procedure** (run on the VPS):
```bash
sudo systemctl stop meeting-room
sudo cp /var/backups/meetroom/app.db.YYYY-MM-DD /opt/meeting-room/app.db
sudo chown meetroom:meetroom /opt/meeting-room/app.db
sudo systemctl start meeting-room
```

### Definition of Done

- Manual test: 31st write request from same IP returns 429.
- Manual test: DELETE with admin token succeeds on a booking owned by someone else.
- Logs show the request id end-to-end (boot → handler → response).
- Backup-and-restore drill performed successfully into a scratch directory.

---

## Sprint 4 — Deploy to VPS (Phase 4) · 1 week

**Goal**: Live at `https://<domain>` with TLS, supervised by systemd, behind nginx, with a one-command deploy script.

**Demo at end**: Visit the URL on a phone over cellular (not the office network), book a meeting, refresh, see it persist. Run `deploy.sh` while someone is using the app and verify the brief restart is the only disruption.

### Stories

| # | Story | Size | Acceptance criteria |
|---|---|---|---|
| 4.1 | As an admin, I want the VPS hardened before exposing it. | M | Non-root sudo user; SSH key-only (`PasswordAuthentication no`); `ufw` allows only OpenSSH + 80/443; `unattended-upgrades` on. |
| 4.2 | As an operator, I want the app to run as a non-shell system user under systemd. | M | `meetroom` user owns `/opt/meeting-room`; systemd unit restarts on failure; `journalctl -u meeting-room` shows logs. |
| 4.3 | As a user, I want to access the site over HTTPS at our domain. | M | nginx proxies to `127.0.0.1:$PORT`; Let's Encrypt cert installed via certbot; auto-renewal verified by `certbot renew --dry-run`. |
| 4.4 | As an operator, I want a single command to deploy a new version. | S | `./deploy.sh` does `git pull && npm ci --omit=dev && systemctl restart meeting-room`; exits non-zero on any failure. |
| 4.5 | As an operator, I want the backup cron running on the live server. | S | `/etc/cron.d/meetroom-backup` runs `backup.sh` at 03:00 daily; first run produces a file in `/var/backups/meetroom/`. |

### Task breakdown

- [ ] **VPS prep**: provision Ubuntu LTS, point DNS, create sudo user, harden SSH, enable ufw, install `unattended-upgrades`.
- [ ] Install Node LTS via NodeSource (system service-friendly).
- [ ] `useradd -r -s /usr/sbin/nologin meetroom`; `mkdir -p /opt/meeting-room /etc/meeting-room /var/backups/meetroom`; chown.
- [ ] First deploy: clone repo to `/opt/meeting-room`, `npm ci --omit=dev`, run migrations.
- [ ] Write `/etc/meeting-room/env` (PORT, ADMIN_TOKEN, NODE_ENV); `chmod 600`, owner `meetroom`.
- [ ] systemd unit (per CLAUDE.md); `systemctl daemon-reload && enable --now`.
- [ ] nginx site config: server_name, proxy_pass, gzip, static asset caching for `/public/*`. `nginx -t && systemctl reload nginx`.
- [ ] `certbot --nginx -d <domain>`; verify auto-renew timer.
- [ ] `cron.d` entry for backups.
- [ ] `deploy.sh` in repo root.
- [ ] Tag `v0.1.0` and deploy from the tag.

### Definition of Done

- HTTPS works on first hit, no warnings in DevTools.
- `kill -9` on the node process auto-restarts via systemd within 5s.
- `deploy.sh` produces zero-downtime feel (proxy buffers during the ~2s restart).
- Cert auto-renewal dry-run succeeds.
- A short `RUNBOOK.md` (in repo) covers: deploy, restart, restore, rotate admin token.

### Risks

- **DNS propagation.** Point DNS *before* running certbot; the HTTP-01 challenge needs the A record live.
- **Filesystem perms after deploy.** `git pull` as your sudo user can leave files unreadable to `meetroom`. Either deploy as `meetroom` (give it a key for the repo) or `chown -R meetroom:meetroom` in `deploy.sh`.

---

## Cross-sprint hygiene

Each sprint ends with a 30-min review answering:

1. **What shipped?** — link the demo and the merged commits.
2. **What slipped?** — anything carried into the next sprint, with a one-line reason.
3. **What surprised us?** — usually the most valuable item. Capture it in CLAUDE.md if it's a permanent constraint future-you should know.

---

## After Sprint 4 — backlog (not committed)

Things deliberately out of scope for the first four sprints, in rough priority order:

- **Recurring bookings** (weekly standups). Schema needs an `rrule` column or a separate `recurrence` table.
- **Email/calendar invites** (.ics download per booking).
- **Real auth** when the team grows past name-based trust — Google Workspace SSO is the cleanest fit.
- **Multi-room** when a second room appears — adds a `rooms` table and a room picker to the UI.
- **Booking history / audit log** — append-only table of mutations, useful once it's not just trusted internal users.
