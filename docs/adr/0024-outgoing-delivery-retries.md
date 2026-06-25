# ADR 0024: Bound Outgoing Delivery Retries

- Status: Accepted
- Date: 2026-06-25

## Context

WhatsApp sends may fail transiently because of connectivity or browser-session problems. Unlimited retries can deliver stale reminders or create duplicate messages.

## Decision

Persist every outgoing delivery and attempt.

- Retry only failures classified as transient.
- Allow at most three send attempts per outgoing message.
- Use increasing delays between attempts with small random jitter.
- For reminders, the first attempt must start within the 60-second tolerance defined in ADR 0040.
- After a timely first attempt, stop retrying five minutes after the scheduled time and mark delivery failed.
- For forwarded updates, stop retrying one hour after the first eligible send time and mark delivery failed.
- Do not retry permanent failures such as an invalid or unavailable destination chat.
- Before each retry, verify that the delivery is still pending and has not already succeeded.
- Keep one stable idempotency key for all attempts of the same logical outgoing message.

## Consequences

- Temporary failures can recover without indefinite stale delivery.
- Some messages will remain failed and require local operational review.
- WhatsApp Web does not provide a platform-level idempotency key, so local state must guard against duplicate attempts.
- Failure classification must default conservatively when the error is unknown.
