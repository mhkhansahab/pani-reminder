# ADR 0028: Support Multiple Schedules in One Announcement

- Status: Accepted
- Date: 2026-06-25

## Context

One source message may announce multiple distinct water-supply times or windows relevant to `A 224`. Treating the message as one schedule could omit reminders.

## Decision

For one actionable source message:

- Forward one family update.
- Extract every distinct exact point-in-time schedule or supply window relevant to `A 224`.
- Create one independent schedule and reminder for each extracted occurrence.
- Deduplicate identical resolved times or identical windows within the same message.
- List all interpreted schedules in the forwarded family update.
- Store a parent relationship from each schedule to the source message.
- If some schedule clauses are exact and others are ambiguous, create reminders only for exact clauses and clearly identify ambiguous clauses in the family update.

## Consequences

- Complex announcements can produce complete reminder coverage.
- Parsing must represent a list of schedule occurrences rather than one optional timestamp.
- Corrections may target one or several child schedules and require clear correlation.
- Forwarding remains idempotent independently of child reminder creation.

