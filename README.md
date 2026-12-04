# LendLoop

Neighborhood tool-lending board. Borrow what you need, lend what you don't. Signed-in users list tools, request date ranges, approve/decline, and mark returns; n8n sends email notifications and daily overdue reminders. Public visitors see only tool name and category.

**Stack:** Next.js (App Router, TS) · Clerk · Convex · n8n (Docker) · SMTP (Mailtrap in dev).

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|sign-in| C[Clerk]
  B <-->|reactive queries/mutations, Clerk JWT| V[(Convex)]
  V -->|"HMAC-signed webhook: loan event"| N[n8n]
  N -->|"HMAC-signed write-back + overdue GET"| V
  N -->|email| S[SMTP / Mailtrap]
  C -. "JWT issuer" .-> V
```

- **Workflow 1** (`request-notification`): Convex action `notify.loanEvent` posts a signed event on every request/status change; n8n verifies, emails the relevant user, writes `request_notified` back.
- **Workflow 2** (`overdue-reminders`): daily schedule; signed `GET /n8n/overdue-loans`; emails each borrower; writes `reminder_sent` back.
- **Workflow 3** (`error-handler`): set as the Error workflow of the other two; emails `ADMIN_ALERT_EMAIL` (redacted).
- Per-loan automation activity ("Reminder sent 2 days ago") is shown in the app; failures are visible to admins only (**Admin → Automation**).

Workflow details: [n8n/README-n8n.md](n8n/README-n8n.md). Production notes: [PRODUCTION.md](PRODUCTION.md). Security note: [docs/security-note.md](docs/security-note.md).

## Local setup

Prereqs: Node 20+, Docker, free Clerk / Convex / Mailtrap accounts.

> **Windows (PowerShell):** use `Copy-Item` for `cp`; generate a secret without openssl via `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`; for `convex run` JSON args, escape inner quotes: `npx convex run users:setRole '{\"email\":\"you@example.com\",\"role\":\"admin\"}'`.

1. **Install:** `npm install`
2. **Clerk:** create an application. In **Configure → Integrations → Convex**, activate the integration (not a JWT template). Under **Sessions → Customize session token**, add claims `{"email": "{{user.primary_email_address}}", "name": "{{user.full_name}}"}`. Copy the publishable and secret keys and the Frontend API URL.
3. **Convex:** `npx convex dev` (log in, create a project; it writes `NEXT_PUBLIC_CONVEX_URL` and `CONVEX_DEPLOYMENT` to `.env.local`). Leave it running.
4. **Env:** `cp .env.example .env.local`, add the Clerk keys. Set Convex-side variables:
   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<name>.clerk.accounts.dev
   ```
5. **Run the app:** `npm run dev` → http://localhost:3000. Sign in once.
6. **Admin bootstrap** (roles are never settable from the client):
   ```bash
   npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
   ```
7. **n8n:**
   ```bash
   cp n8n/.env.example n8n/.env      # fill N8N_ENCRYPTION_KEY, LENDLOOP_WEBHOOK_SECRET (openssl rand -hex 32),
                                     # CONVEX_SITE_URL (https://<deployment>.convex.site), ADMIN_ALERT_EMAIL
   docker compose --profile tunnel up -d
   docker compose logs cloudflared   # copy the https://*.trycloudflare.com URL
   ```
8. **Point Convex at n8n** (same secret as `LENDLOOP_WEBHOOK_SECRET`):
   ```bash
   npx convex env set N8N_WEBHOOK_URL https://<tunnel>.trycloudflare.com/webhook/lendloop-loan-event
   npx convex env set N8N_WEBHOOK_SECRET <secret>
   ```
9. **In n8n (http://localhost:5678):**
   - **Credentials → New → SMTP**, name exactly `Mailtrap SMTP`: Mailtrap sandbox host, port **2525**, user/pass, SSL **off**.
   - Import the 3 files from `n8n/workflows/`.
   - In *Request notification* and *Overdue reminders*: **⋯ → Settings → Error workflow → LendLoop – Error handler**.
   - **Publish/activate** the first two. Test the reminder run with **Execute workflow**.

### Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_CONVEX_URL`, `CONVEX_DEPLOYMENT` | `.env.local` | Convex client / CLI (written by `convex dev`) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | `.env.local` | Clerk |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex env | Clerk issuer for Convex auth |
| `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET` | Convex env | Where/how Convex signs and calls n8n |
| `N8N_ENCRYPTION_KEY` | `n8n/.env` | Encrypts n8n credentials |
| `LENDLOOP_WEBHOOK_SECRET` | `n8n/.env` | HMAC secret (= `N8N_WEBHOOK_SECRET`) |
| `CONVEX_SITE_URL` | `n8n/.env` | Convex HTTP actions base URL |
| `ADMIN_ALERT_EMAIL` | `n8n/.env` | Error-alert recipient |
| `GENERIC_TIMEZONE`, `WEBHOOK_URL` (optional) | `n8n/.env` | Schedule timezone; public webhook URL display |
| SMTP host/port/user/pass | n8n credential `Mailtrap SMTP` | Never in app env or exported JSON |

## Tests

```bash
npm test          # vitest + convex-test: authz, overlap, HMAC, idempotent write-back, overdue feed
npm run typecheck && npm run lint   # typecheck runs `next typegen` first (route types like LayoutProps)
```

Tests, lint and typecheck need no env. `next build` needs only `NEXT_PUBLIC_CONVEX_URL` (any Convex URL; Clerk keys are read at runtime).

## Roles & access control

Enforced in Convex functions (UI hiding is cosmetic only).

| Role | Can |
|---|---|
| Visitor | Read public list: tool name + category only |
| User | CRUD own listings; request borrows; approve/decline/mark-returned only on own tools; see only loans they borrow or lend |
| Admin | Everything a user can, plus remove any listing, view all loans/users/automation events, toggle Trusted Lender |

`ownerId`/`borrowerId` always come from the auth identity, never from arguments. Errors are `ConvexError` codes (`UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `INVALID`, `CONFLICT`).

## Security & data-minimization decisions

- **HMAC-SHA256 + timestamp, both directions:** signature over `${unixSeconds}.${rawBody}` (GET: `${ts}.GET <path>`); ±5 min window; constant-time compare (Convex Web Crypto, n8n `timingSafeEqual`).
- **Minimal payloads:** event, loan/tool name, dates, recipient name+email (only to n8n, only to send the email). Public page has no owner info. Emails are never sent to browsers; other parties appear by first name only.
- **Secrets only in env vars / n8n credentials.** Exported workflow JSON holds none; `.env*` is gitignored except `.env.example`.
- **Idempotency:** eventId `${loanId}:${event}:${updatedAt}` is stable across retries; write-backs are keyed (`${eventId}:${kind}`) so replays return `duplicate`; reminders keyed per loan per UTC day.
- **Retries, no silent failures:** Convex 1+3 retries (30s/2m/10m) then a `failed` event; n8n nodes retry 3×; any failure ends in the error workflow alert.
- **Failed events are admin-only;** alerts redact emails and carry no payload data.

## Known limitations

- Quick-tunnel URL changes on restart: update `N8N_WEBHOOK_URL` each time.
- If a reminder's write-back fails, that loan can get a second reminder the same day.
- One shared HMAC secret for both directions (see PRODUCTION.md).
- All dates are UTC days.
- SMTP auth failures are retried like any other error, which risks provider lockout.
