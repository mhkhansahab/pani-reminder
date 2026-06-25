# ADR 0007: Support Multiple Active Schedules

- Status: Accepted
- Date: 2026-06-25

## Context

The source group may announce more than one future water-supply window, such as one for the current evening and another for the next morning. Treating all updates as one global schedule could cancel valid reminders.

## Decision

Allow multiple water schedules to be active at the same time.

- Store and schedule each exact date/time independently.
- A correction, delay, or cancellation changes only the schedule it clearly references.
- If correlation is uncertain, forward the actionable update but do not cancel or replace any existing reminder.
- A new schedule must not implicitly replace other active schedules.

## Consequences

- Valid future reminders can coexist.
- Schedule correlation requires date/time and message-context awareness.
- Ambiguous corrections may require human interpretation.
- The data model cannot use a single global "current schedule" record.

