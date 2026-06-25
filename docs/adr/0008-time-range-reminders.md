# ADR 0008: Remind at the Start of a Time Range

- Status: Accepted
- Date: 2026-06-25

## Context

Some water updates specify an arrival window rather than one exact time, such as 7:00–9:00 AM. The system still needs one deterministic reminder time without implying that water is guaranteed at the first minute.

## Decision

For a schedule with an exact start and end:

- Create one reminder at the start of the range.
- Include the complete announced range in the reminder.
- Use wording that describes the beginning of a window rather than guaranteed availability.

Suggested message:

> 💧 The announced water-supply window starts now (7:00–9:00 AM). Please check the supply.

If either range boundary cannot be resolved exactly, treat the schedule as ambiguous and do not create a reminder.

## Consequences

- Time ranges behave consistently with the one-reminder policy.
- The reminder does not falsely claim that water has definitely arrived.
- The parser must distinguish a time range from multiple independent schedule times.

