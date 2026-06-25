# ADR 0020: Handle Duplicates, Edits, and Deletions Conservatively

- Status: Accepted
- Date: 2026-06-25

## Context

WhatsApp messages may be repeated, edited, or deleted. These transport-level actions do not always express a clear water-schedule change.

## Decision

- Ignore a repeated source message that has already been processed.
- Use WhatsApp message identifiers as the primary duplicate key.
- Also detect likely duplicate announcements with identical normalized content and schedule within a bounded time window.
- Treat an edited message as a new revision of the original message.
- Reclassify and reparse an edited message.
- Update or cancel a related reminder only when schedule correlation is clear.
- Do not retract a family update or cancel a reminder solely because the source message was deleted.
- Require an explicit cancellation or correction announcement for schedule changes.
- Record edit and deletion events as non-content audit metadata when available.

## Consequences

- Retries and repeated posts do not spam the family group.
- Edits can correct schedules without losing revision history.
- A deleted incorrect announcement may leave an active reminder until an explicit correction arrives.
- Duplicate detection must avoid merging legitimately repeated schedules on different dates.

