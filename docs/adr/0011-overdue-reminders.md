# ADR 0011: Do Not Send Overdue Reminders

- Status: Accepted
- Date: 2026-06-25

## Context

The automation may be offline or disconnected when a scheduled reminder becomes due. Sending the reminder after reconnecting could falsely imply that the announced water window is starting at that later time.

## Decision

When processing or recovering a schedule whose first-attempt tolerance from ADR 0040 has already passed:

- Do not send the reminder.
- Mark the reminder as missed.
- Forward the original actionable update if it has not already been forwarded.
- Never resend a message or reminder that is already recorded as sent.

Use persisted message identifiers and reminder states to make recovery idempotent.

## Consequences

- Family members do not receive misleading late alerts.
- Downtime can cause reminders to be missed.
- The system must persist forwarding and reminder delivery state.
- Operational monitoring should make prolonged disconnections visible.
