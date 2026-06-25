# ADR 0018: Identify Groups by WhatsApp Chat ID

- Status: Accepted
- Date: 2026-06-25

## Context

WhatsApp group names can change and multiple groups can have the same name. Matching messages by display name could read from or send to the wrong group.

## Decision

Identify the source group and family group by their immutable WhatsApp chat IDs.

- Provide a local setup CLI command that lists groups visible to the dedicated account.
- Display each group's current name and chat ID.
- Save the selected source and family chat IDs in local configuration.
- Use names only for setup and diagnostic display.
- Refuse to start message processing if either configured chat ID is missing.
- Refuse configuration where the source and family chat IDs are identical.

## Consequences

- Group renames do not break routing.
- Initial setup requires an authenticated WhatsApp session.
- If a group is recreated, its new chat ID must be configured explicitly.
- Configuration files containing group IDs should remain local and access-restricted.

