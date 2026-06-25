# ADR 0029: Avoid Historical Replay on First Activation

- Status: Accepted
- Date: 2026-06-25

## Context

WhatsApp Web may expose recent group history when the automation first connects or reconnects. Processing old announcements could forward stale schedules and create confusing reminders.

## Decision

- On first activation, establish a source-group checkpoint and process only messages observed after that baseline.
- Do not import or forward existing group history during initial setup.
- Persist the last processed source checkpoint after successful ingestion.
- After an ordinary restart, inspect only messages newer than the stored checkpoint when the transport makes them available.
- Apply normal idempotency checks to recovered messages.
- Apply ADR 0011 to any recovered schedule whose reminder time has passed.
- If checkpoint state is missing or corrupt after the system has previously run, fail closed and require local operator confirmation before establishing a new baseline.

## Consequences

- Initial activation cannot accidentally replay old announcements.
- A message sent during downtime may be recovered if WhatsApp Web exposes it after reconnection.
- Checkpoint durability is operationally important.
- The application must distinguish first activation from recovery.

