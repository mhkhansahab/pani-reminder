# ADR 0040: Allow a 60-Second Reminder Start Tolerance

- Status: Accepted
- Date: 2026-06-25

## Context

Operating-system scheduling, event-loop load, and database polling can cause a due reminder to be claimed a few seconds after its exact scheduled instant. Requiring execution at the exact millisecond would incorrectly mark healthy reminders as missed.

## Decision

- A reminder's first send attempt may start from its scheduled instant through 60 seconds afterward.
- If no send attempt starts within that interval, mark the reminder missed.
- Once a timely first attempt starts, transient retries may continue under ADR 0024 until five minutes after the scheduled instant.
- Recheck that the schedule is still active before every attempt.
- Display the announced schedule time, not the actual send-attempt time.

## Consequences

- Normal scheduler jitter does not cause unnecessary missed reminders.
- A reminder may arrive up to approximately one minute after its announced time.
- The scheduler must distinguish first-attempt eligibility from retry expiry.

