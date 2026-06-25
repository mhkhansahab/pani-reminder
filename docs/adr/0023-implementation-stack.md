# ADR 0023: Use TypeScript, WhatsApp Web, and SQLite

- Status: Accepted
- Date: 2026-06-25

## Context

The application needs WhatsApp Web group access, deterministic text parsing, durable state, restart-safe reminders, and a practical local deployment path.

## Decision

Use:

- Node.js on a supported LTS release
- TypeScript with strict type checking
- `whatsapp-web.js` for the dedicated WhatsApp Web session
- SQLite for messages, schedules, reminders, delivery states, and review records
- A database-backed scheduler loop that claims due reminders transactionally
- Database migrations committed with the application

Do not use `node-cron` or in-memory timers as the source of truth for reminder delivery. They may trigger periodic scheduler checks, but all jobs and states must remain durable in SQLite.

Abstract WhatsApp transport and persistence boundaries sufficiently to permit later replacement, but do not introduce unnecessary frameworks or distributed infrastructure.

## Consequences

- One runtime and language cover integration, parser, CLI, and scheduler.
- SQLite is appropriate for one local process and low message volume.
- WhatsApp Web browser dependencies and session behavior require integration testing.
- Horizontal scaling is out of scope; SQLite reminder claiming still needs transactions to prevent duplicate sends.

