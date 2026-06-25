# ADR 0003: Forward Only Actionable Water Updates

- Status: Accepted
- Date: 2026-06-25

## Context

The source group may contain general conversation, status observations, questions, and water schedules. Forwarding every water-related message would create noise and false alerts in the family group.

## Decision

Forward a candidate message only when it communicates at least one actionable event:

- A new water-supply date or time
- A change to an existing schedule
- A delay
- A cancellation

General discussion and non-actionable observations are ignored. Examples include questions, complaints, and statements such as "water pressure is low" without a schedule change.

An actionable message may be forwarded even when its schedule is incomplete. Reminder creation is a separate decision and requires enough time information.

## Consequences

- The family group receives fewer irrelevant messages.
- Classification must distinguish announcements from questions and discussion.
- Forwarding and reminder scheduling must be modeled as separate actions.
- Ambiguous messages must fail safely instead of creating an assumed schedule.

