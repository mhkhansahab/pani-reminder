# ADR 0004: Handle Ambiguous Schedules Without Guessing

- Status: Accepted
- Date: 2026-06-25

## Context

Some actionable updates may use vague time expressions such as "tomorrow morning" or may omit the time entirely. Guessing an exact time could create a misleading reminder.

## Decision

When an actionable update does not contain enough information to resolve an exact reminder time:

- Forward the original update to the family group.
- Add: "⚠️ Exact time was not provided, so no reminder was scheduled."
- Do not create a reminder.
- Do not infer a default hour for words such as morning, afternoon, or evening.

The system may resolve relative dates such as "today" and "tomorrow" using the configured local timezone, but only when an exact time is also available.

## Consequences

- The family still receives useful schedule information.
- The system avoids presenting assumptions as facts.
- Some valid updates will require family members to act without an automated reminder.
- Date and time parsing must expose whether the result is exact enough for scheduling.

