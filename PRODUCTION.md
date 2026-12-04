# Production-readiness note

What I would change before real users, in priority order.

**Reliability**
- Host n8n properly (named Cloudflare tunnel or a hosted/managed instance with a stable HTTPS URL, Postgres instead of SQLite, queue mode if volume grows). The quick-tunnel URL changes on every restart.
- Do not retry permanent errors (SMTP 5xx / auth failures). Retrying a bad login can lock the mailbox; route those straight to the error workflow.
- Move to a verified-domain email provider (SPF/DKIM/DMARC, bounce handling) instead of Mailtrap.
- CI (GitHub Actions): `tsc`, `eslint`, `vitest run`, `next build` on every PR; block merges on failure.
- Backups: Convex scheduled backups plus a tested restore; back up the n8n volume and `N8N_ENCRYPTION_KEY` (losing it loses all credentials).

**Security**
- Separate HMAC secrets per direction (Convex→n8n, n8n→Convex), stored in a secrets manager, with a rotation procedure (accept old and new during overlap). Add nonce/event-id replay tracking on top of the timestamp window.
- Rate limiting on mutations (borrow requests, listing creation) and on the HTTP endpoints.
- Audit log for admin actions (remove listing, trusted-lender, role changes): who, what, when, immutable.
- Move role changes from CLI to an audited admin flow with two-person approval.

**Observability and data**
- Sentry/Datadog for Next.js and Convex errors; alert on `failed` automation events and n8n error-workflow firings; uptime check on n8n `/healthz`.
- Retention policy for `automationEvents` (e.g. 90 days, scheduled Convex cron to delete) and n8n execution pruning.
- Store dates with explicit time zones if lenders and borrowers span regions (currently UTC days).

**If this were healthcare**
- PHI never in webhook payloads, emails, logs or alerts; send opaque IDs and fetch details over an authenticated channel.
- BAAs with every vendor in the path (Convex, Clerk, n8n host, email provider, monitoring); encryption at rest and in transit; minimum-necessary access with per-record authorization checks and access logging; short log retention.
