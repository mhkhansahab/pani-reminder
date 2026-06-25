# ADR 0015: Limit Stored Message Retention

- Status: Accepted
- Date: 2026-06-25

## Context

Message content is useful for auditing and improving the parser, but retaining private WhatsApp text indefinitely creates unnecessary privacy and security risk.

## Decision

Apply automatic retention rules:

- Delete original and normalized text for successfully processed messages after 30 days.
- Delete low-confidence review records, including message text, after 90 days.
- Permit longer retention of minimal non-content metadata needed for delivery diagnostics, such as hashed message identifiers, timestamps, status, parser version, and failure category.
- Run retention cleanup automatically at least once per day.
- Do not retain unrelated source-group media or message content.

## Consequences

- Privacy exposure is bounded.
- Old message wording cannot be reviewed after expiration.
- Parser examples intended for long-term tests must be manually anonymized before retention cleanup.
- The persistence layer must support removing content without breaking delivery audit records.

