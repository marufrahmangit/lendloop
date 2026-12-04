# n8n workflows

| File | Trigger | Does |
|---|---|---|
| `workflows/request-notification.json` | `POST /webhook/lendloop-loan-event` (from Convex `notify.loanEvent`) | verify HMAC → email the relevant user → signed write-back to Convex `POST /n8n/automation-event` |
| `workflows/overdue-reminders.json` | Daily 09:00 (`GENERIC_TIMEZONE`, UTC by default) + manual | signed `GET /n8n/overdue-loans` → email each borrower → signed write-back `reminder_sent` |
| `workflows/error-handler.json` | Error Trigger (any workflow that names it as its Error workflow fails) | alert email to `ADMIN_ALERT_EMAIL`: workflow, failed node, error, execution id/link, time |

Exports contain no secrets or credential IDs: the HMAC secret and Convex URL come from `$env`, SMTP from an n8n credential matched by name.

## Setup

1. `cp n8n/.env.example n8n/.env` and fill `N8N_ENCRYPTION_KEY`, `LENDLOOP_WEBHOOK_SECRET`, `CONVEX_SITE_URL` (`https://<deployment>.convex.site`), `ADMIN_ALERT_EMAIL`. (Windows: `Copy-Item n8n/.env.example n8n/.env`; secret without openssl: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.)
2. Same secret in Convex: `npx convex env set N8N_WEBHOOK_SECRET <LENDLOOP_WEBHOOK_SECRET>`.
3. `docker compose --profile tunnel up -d`, then `docker compose logs cloudflared` for the `https://*.trycloudflare.com` URL.
4. `npx convex env set N8N_WEBHOOK_URL https://<tunnel>/webhook/lendloop-loan-event`.
5. Open http://localhost:5678 → **Credentials → New → SMTP**, name it exactly **`Mailtrap SMTP`** (Mailtrap sandbox host/port/user/pass).
6. **Workflows → Import from file** → each file in `n8n/workflows/`. If *Send Email* shows a credential warning, pick `Mailtrap SMTP` there.
7. Toggle **Active** on the request-notification and overdue-reminders workflows (production webhook URL `/webhook/…`; `/webhook-test/…` only works while "Listen for test event" is on). The error handler needs no activation.
8. Error alerts: in **each** of *Request notification* and *Overdue reminders* open **⋯ → Settings → Error workflow** → select **LendLoop – Error handler** → Save. (Exports can't carry this: it references the instance-specific workflow ID.)

## Behaviour — error handler

- Fires when a workflow execution ends in error (including the deliberate *Stop and Error* / *Report Failures* nodes), not for errors routed to an error output and handled.
- Alert contains workflow name, last node, error message (email addresses redacted, ≤500 chars), execution id + link, time — no payload data, no recipient emails.
- Send Email retries 3× / 5 s. If alerting itself fails, n8n does not recurse; the failed execution is still in **Executions** (`saveDataErrorExecution: all`).
- Convex-side failures (n8n unreachable after all retries) are visible in the app: **Admin → Automation** lists `failed` events first.

## Behaviour — request notification

| Case | Response | Effect |
|---|---|---|
| Bad/missing signature, or timestamp > 300 s off | 401 | nothing sent; Convex does not succeed → retries, then records `failed` |
| Email fails (3 tries, 5 s apart) | 500 | execution errors; Convex retries with the same `eventId` |
| Email sent, write-back OK | 200 | `automationEvents` row `request_notified` (idempotent by `eventId`) |
| Email sent, write-back fails (3 tries) | 200 + execution errors | no Convex retry (avoids duplicate email); failure visible in n8n executions / error workflow |

Convex checks for an existing `request_notified` row before every attempt, so an email whose HTTP response was lost is not sent twice.

## Behaviour — overdue reminders

- GET is signed over `${timestamp}.GET /n8n/overdue-loans` (no body); same headers, secret and 300 s window.
- Convex returns approved loans with `endDate` before today (UTC), max 100, minimal fields, and omits loans already reminded today (`reminderKey = <loanId>:reminder:<YYYY-MM-DD>`). So a re-run the same day (manual or after a crash) only emails loans that weren't confirmed yet: at most one reminder per loan per day.
- Fetch fails after 3 tries → execution fails, nothing sent.
- Per loan: Build Email / Send Email (3×) / write-back (3×) failures go to the error output. Other loans carry on; once every success path has finished, **Report Failures** throws and lists the failed `reminderKey`s, so the run is marked failed.
- Email sent but write-back failed → that loan shows up again on the next run that day (possible duplicate email, never a lost reminder).
- Test now: open the workflow → **Execute workflow** (Manual trigger).
