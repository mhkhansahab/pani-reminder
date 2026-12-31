# ADR 0010: Filter Updates for Home A 224

- Status: Accepted; applied to each configured home by [ADR 0041](0041-multiple-households.md)
- Date: 2026-06-25

## Context

The water-management group may publish schedules for multiple service areas. The household identifier is `A 224`.

## Decision

Apply these eligibility rules after an actionable water update is classified:

- If the message contains a service-area range, process it only when the range includes `A 224`.
- If the message contains one specific service-area identifier, process it only when it matches `A 224`.
- If the message contains no service area, treat it as a general announcement and process it.
- Ignore updates that clearly apply to a different service area.

Normalize equivalent spacing and case, such as `A224`, `A 224`, and `a-224`, before comparing identifiers.

## Consequences

- The family group receives only relevant location-specific updates.
- Incorrect area extraction could suppress a valid update, so original messages and classification results should be retained for auditing.
- Messages without an area may create false positives, but ignoring them risks missing general announcements.

