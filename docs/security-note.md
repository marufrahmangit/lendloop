# Security note: keeping health data out of automation

In a healthcare product, the riskiest part of workflow automation is the payload: every webhook body, execution log and alert email is another copy of the data, often held by a vendor outside the covered environment. In LendLoop's n8n integration I treated payloads as a data-minimization boundary. Webhooks carry only the fields needed to send one email (event, item name, dates, recipient), and are HMAC-signed with a timestamp in both directions. Failure alerts redact email addresses and carry no payload data. Clients never see other users' emails.

For clinical use I would go further: send only opaque IDs plus a "something changed" event, have the notification step fetch details over an authenticated channel, send no PHI in email bodies (a link to a signed-in view instead), and sign every vendor in the path (automation host, SMTP provider, error monitoring) to a BAA, with execution-log retention kept short.
