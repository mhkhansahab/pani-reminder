# ADR 0019: Fail Closed During WhatsApp Disconnection

- Status: Accepted
- Date: 2026-06-25

## Context

Unofficial WhatsApp Web sessions can disconnect, expire, or require QR re-authentication. Continuing as if connected could lose events, duplicate sends, or conceal downtime.

## Decision

When the WhatsApp session is unavailable:

- Stop ingesting and sending messages.
- Mark application health as disconnected.
- Retry transient connections using bounded exponential backoff.
- Do not retry indefinitely at high frequency.
- When authentication expires, stop automatic recovery and require local QR login.
- Show a local desktop notification when operator action is required.
- Persist valid schedules and reminder states.
- After reconnecting, send a pending reminder only if its scheduled time has not passed.
- Apply ADR 0011 to mark overdue reminders as missed.
- Do not construct speculative outgoing messages while disconnected.

## Consequences

- Failure behavior is explicit and limits duplicate or misleading delivery.
- Some source messages may be unavailable after downtime, depending on WhatsApp Web synchronization.
- Desktop notifications depend on runtime-host notification permissions.
- Health state and reconnect transitions need structured operational logging.

