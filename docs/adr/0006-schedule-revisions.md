# ADR 0006: Replace or Cancel Superseded Reminders

- Status: Accepted
- Date: 2026-06-25

## Context

Water schedules may be corrected, delayed, or cancelled after the initial announcement. Keeping the old reminder would send incorrect information.

## Decision

When an actionable update refers to an active schedule:

- A correction or delay supersedes the active schedule.
- Cancel the active schedule's pending reminder.
- Forward the correction or delay to the family group.
- Create a replacement reminder only if the new schedule has an exact future time.
- A cancellation closes the active schedule and removes its pending reminder.
- Never create a reminder for a cancelled, ambiguous, or past schedule.

Persist the relationship between the superseding update and the previous schedule for auditing.

## Consequences

- Family members do not receive reminders for obsolete schedules.
- The system must correlate new updates with an existing active schedule.
- Reminder cancellation and replacement must be atomic to avoid duplicate or stale jobs.
- Corrections that cannot be confidently correlated must not silently alter unrelated schedules.

