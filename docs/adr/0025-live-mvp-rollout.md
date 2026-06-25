# ADR 0025: Start the MVP with Live Delivery

- Status: Accepted
- Date: 2026-06-25

## Context

A shadow-mode trial would reduce rollout risk but delay the practical value of the automation. The owner prefers to start forwarding qualifying updates and improve the system when real behavior exposes problems.

## Decision

Enable live family-group forwarding and reminders in the MVP.

- Do not require a shadow-mode period before activation.
- Keep confidence-gated parsing and all previously accepted eligibility rules.
- Provide a local kill switch that immediately disables outgoing delivery without deleting schedules or audit records.
- Record the classification, parsed fields, schedule decision, and delivery outcome for every processed candidate.
- Make outbound delivery disabled by default until source and destination chat IDs have been explicitly configured and verified.
- Provide a local test command that sends one clearly labelled test message to the configured family group before enabling live processing.

## Consequences

- The automation provides value immediately.
- Parser defects may produce visible family-group mistakes.
- Safe shutdown and diagnostics become MVP requirements.
- Early operation should be monitored closely and parser rules updated from real failures.

