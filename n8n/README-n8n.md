# n8n workflows

| File | Trigger | Does |
|---|---|---|
| `workflows/request-notification.json` | `POST /webhook/lendloop-loan-event` (from Convex `notify.loanEvent`) | verify HMAC → email the relevant user → signed write-back to Convex `POST /n8n/automation-event` |

Exports contain no secrets or credential IDs: the HMAC secret and Convex URL come from `$env`, SMTP from an n8n credential matched by name.

## Setup

1. `cp n8n/.env.example n8n/.env` and fill `N8N_ENCRYPTION_KEY`, `LENDLOOP_WEBHOOK_SECRET`, `CONVEX_SITE_URL` (`https://<deployment>.convex.site`).
2. Same secret in Convex: `npx convex env set N8N_WEBHOOK_SECRET <LENDLOOP_WEBHOOK_SECRET>`.
3. `docker compose --profile tunnel up -d`, then `docker compose logs cloudflared` for the `https://*.trycloudflare.com` URL.
4. `npx convex env set N8N_WEBHOOK_URL https://<tunnel>/webhook/lendloop-loan-event`.
5. Open http://localhost:5678 → **Credentials → New → SMTP**, name it exactly **`Mailtrap SMTP`** (Mailtrap sandbox host/port/user/pass).
6. **Workflows → Import from file** → `n8n/workflows/request-notification.json`. If *Send Email* shows a credential warning, pick `Mailtrap SMTP` there.
7. Toggle **Active** (production webhook URL `/webhook/…`; `/webhook-test/…` only works while "Listen for test event" is on).

## Behaviour

| Case | Response | Effect |
|---|---|---|
| Bad/missing signature, or timestamp > 300 s off | 401 | nothing sent; Convex does not succeed → retries, then records `failed` |
| Email fails (3 tries, 5 s apart) | 500 | execution errors; Convex retries with the same `eventId` |
| Email sent, write-back OK | 200 | `automationEvents` row `request_notified` (idempotent by `eventId`) |
| Email sent, write-back fails (3 tries) | 200 + execution errors | no Convex retry (avoids duplicate email); failure visible in n8n executions / error workflow |

Convex checks for an existing `request_notified` row before every attempt, so an email whose HTTP response was lost is not sent twice.
